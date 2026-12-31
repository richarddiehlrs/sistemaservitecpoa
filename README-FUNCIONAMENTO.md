# ServitecPoa ERP — Funcionamento completo

Este documento descreve **como o sistema funciona por dentro**: módulos, fluxos, integrações, regras de negócio e métricas financeiras. Para instalação, deploy e variáveis de ambiente, consulte o [README.md](./README.md).

---

## 1. Visão geral da arquitetura

O ServitecPoa é um ERP web para assistência técnica de eletrodomésticos, com dois modos de operação:

| Modo | Descrição |
|------|-----------|
| **Domicílio** | Técnico vai até o cliente; agenda, GPS, check-in e visita são centrais. |
| **Oficina** | Equipamento fica na bancada; etiqueta QR, painel em grade e fluxo sem visita obrigatória. |

```mermaid
flowchart TB
  subgraph erp [ERP interno - login Supabase]
    Dashboard
    Painel
    Ordens
    Agenda
    Campo
    Financeiro
    Conciliacao
    Resultados
    DRE
    Relatorios
  end

  subgraph publico [Público - sem login]
    Portal["/os/token"]
    ImpressaoPortal["/imprimir/portal/token"]
  end

  subgraph dados [Supabase]
    PG[(PostgreSQL)]
    Auth[Auth]
    Storage[Storage fotos]
    RT[Realtime notificações e telas]
  end

  erp --> PG
  publico --> PG
  Portal -->|os_publica RPC| PG
  Portal -->|aprovação| PG
  Portal -->|aprovarOrcamentoPortal| Notif[portal-actions.ts]
  Notif --> PG
  Notif --> RT
```

**Stack:** Next.js 14 (App Router) · TypeScript · Tailwind · Supabase · PWA com Web Push.

---

## 2. Papéis e permissões

| Papel | Foco | Home após login |
|-------|------|-----------------|
| **admin** | Acesso total | `/inicio` |
| **atendente** | Operação + financeiro + relatórios + despesas de campo | `/inicio` |
| **tecnico** | Campo, OS próprias, despesas | `/inicio` |

A matriz de permissões está em `src/lib/permissoes.ts`. O middleware (`src/middleware.ts`) redireciona rotas conforme o papel.

**Regras importantes:**
- Financeiro (lançar, pagar, editar) exige permissão `financeiro` (admin e atendente).
- Técnico pode criar/editar OS, fazer check-in, reagendar visita e lançar despesa de campo, mas não acessa as telas de financeiro nem DRE.
- O responsável por uma visita pode ser um técnico ou um admin ativo (`PAPEIS_ATENDEM_CAMPO`). Os dois assinam a OS como técnico e registram cliente ausente.
- O admin que já tem OS no nome dele abre `/campo` no próprio dia, com atalho para a central, e vem sugerido como responsável na OS nova (`src/lib/campo-perfil.ts`).
- Quando o técnico abre uma OS, ele é sempre o responsável.
- Editar cliente: admin e atendente editam qualquer um; o técnico, só os que têm OS atribuída a ele (migration `0044`). O botão **Editar cliente** na OS volta para a OS ao salvar.
- Exclusão de OS, exclusão de cliente e manutenção exigem `ordens_excluir` (**só admin**).
- O banco repete essas regras com RLS: esconder um botão na tela não é a única proteção.

---

## 3. Ciclo de vida da Ordem de Serviço (OS)

### 3.1 Status disponíveis

```
aberta → em_analise → aguardando_aprovacao → aprovada
    → em_roteiro → em_execucao → concluida → entregue

Desvios: aguardando_peca · cliente_ausente · cancelada · garantia
```

### 3.2 Criação e edição

**Arquivos:** `src/components/ordem-form.tsx` · `src/app/(app)/ordens/actions.ts`

Ao criar ou editar uma OS:

1. Cliente (existente ou novo) e equipamento são vinculados.
2. Itens (serviço/peça) definem `valor_itens` e `custo_total`.
3. Visita técnica, desconto e acréscimo entram na fórmula de total (ver seção 5).
4. **Domicílio:** técnico, data e turno obrigatórios → agenda criada/atualizada automaticamente (`src/lib/agenda-os.ts`). Depois da primeira visita feita, a data é opcional: só abre outra visita se a data ou o turno mudar.
5. **Oficina:** sem agenda obrigatória; após salvar, abre impressão da etiqueta QR.

**Edição com financeiro já lançado:** `sincronizarFinanceiroOs` atualiza os valores da receita e do custo da OS aprovada. Se o total mudar depois da aprovação, a aprovação é desfeita e a OS volta para `aguardando_aprovacao`. A mudança é recusada, sem gravar nada, se já houver pagamento parcial.

OS concluída, entregue ou cancelada só pode ser editada pelo admin.

### 3.3 Mudança de status (motor unificado)

**Arquivos:** `src/lib/transicao-os.ts` · `src/lib/transicao-status.ts`

`transicionarStatusOs` executa em sequência:

1. Ao concluir (ou entregar direto), lança ou atualiza a receita no financeiro. Se isso falhar, o status não muda.
2. Atualiza `ordens_servico`, com datas de conclusão e entrega.
3. Insere linha em `os_status_historico`.
4. Sincroniza a agenda (`sincronizarAgendaStatusOs`).
5. Se `cancelada`, cancela os lançamentos da OS sem pagamento (despesas de campo ficam).
6. Notifica admin, atendente e técnico, e sugere a mensagem de WhatsApp.

**Quem pode mudar o quê:**

| Quem | Regra |
|------|-------|
| Admin, atendente e técnico (nas OS dele) | Qualquer status. A tela separa "Próximo passo" de "Corrigir para" e mostra os efeitos antes de confirmar |
| Sistema | Check-in, check-out, etapas e reagendamento, com matriz própria |

**Efeitos para saber:**
- Há no máximo **uma receita ativa por OS**.
- Reabrir uma OS concluída limpa a data de conclusão: ela sai do faturamento até ser concluída de novo.
- Trocar entre `concluida` e `entregue`, ou voltar de `garantia`, mantém a data de conclusão que já existia.
- Concluir ou entregar já vem com a **baixa automática** do que falta receber, incluindo a visita ainda não paga ("Sim, tudo"); dá para trocar por "Uma parte" ou "Ainda não". Vale na mudança de status, na linha do tempo e no check-out com serviço concluído. OS só com visita também conclui assim, com a visita paga por inteiro. Exceções: "Pronto" com o aparelho fora da casa do cliente vem em "Ainda não", e retorno em garantia não tem baixa automática. O valor é conferido (`lerPagamentoFechamento`) antes de mudar o status.
- Aprovação pelo portal nunca dá baixa: só a equipe confirma recebimento.
- Lançamento com dinheiro recebido ou pago **nunca** é cancelado pela mudança de status.
- Reativar uma OS cancelada já aprovada reaproveita a receita, sem duplicar.
- Na mudança manual, concluir ou entregar uma OS com valores ainda não aprovados marca o orçamento como aprovado; `aguardando_peca` sem aprovação mantém o orçamento em aberto.
- No check-out, pedir peça com itens não aprovados leva a OS para `aguardando_aprovacao`.

A aprovação tem caminho próprio: `executarAprovacaoOs` (`src/lib/aprovacao-os.ts`) no ERP e a função `portal_aprovar_orcamento` no portal. A equipe também aprova com a visita marcada ou em andamento; o portal, não.

**Serviço feito antes da aprovação:** se o check-out foi "Serviço concluído" e só faltava o cliente aprovar, a aprovação conclui a OS e gera a receita (`concluirServicoJaExecutado`). No portal, isso depende da variável `SUPABASE_SERVICE_ROLE_KEY`.

### 3.4 Cliente ausente

1. Técnico assina a OS no canvas.
2. Registra ausência com foto obrigatória (`registrarClienteAusente`).
3. Status → `cliente_ausente`; notificação urgente para admin/atendente.
4. Portal exibe bloco com foto, assinatura do técnico e observação.
5. Equipe usa **Reagendar visita** (seção 6.4); a OS volta para `em_roteiro`.

### 3.5 Exclusão

`excluirOrdem` chama `limparDadosVinculadosOs` (`src/lib/limpar-os.ts`): remove fotos, lançamentos financeiros (com os pagamentos deles) e agendamentos; itens e histórico saem junto com a OS. Só o admin pode excluir. O banco bloqueia a exclusão se houver pagamento **conciliado** com o extrato.

### 3.6 Retorno em garantia

**Arquivos:** `src/lib/os-garantia.ts` · `src/app/(app)/ordens/actions.ts` (action `abrirRetornoGarantia`) · migration `0033_retorno_garantia.sql`

Fluxo integrado (não reutiliza a mesma linha financeira do serviço original):

1. OS **concluída/entregue** dentro de `garantia_dias` → botão **Abrir retorno em garantia** na OS original.
2. Cria **nova OS** com `motivo_atendimento = retorno_garantia` e `os_origem_id` apontando para a original.
3. Original vai para status `garantia`; retorno entra na agenda (domicílio) com prioridade alta.
4. **Sem receita automática** na aprovação — custo de peças vira despesa `Custo retorno garantia`.
5. **Pagamento do cliente é manual** no check-out ou no quadro Financeiro da OS do retorno. Só então a receita é criada, no valor informado.
   A OS original (status `garantia`) não aceita mais etapas: o andamento fica na OS do retorno. Retorno de oficina já entra como `aprovada`, no painel da oficina.
6. **Prejuízo** = custo do retorno − valor recebido (card no Financeiro e tabela em Relatórios).

Alertas: Dashboard lista OS com garantia expirando em até 15 dias (`DIAS_AVISO_GARANTIA`).

Portal: banner “Retorno em garantia” + número da OS original (migration `0034_portal_retorno_garantia.sql`).

---

### 3.7 Linha do tempo por etapas

**Arquivos:** `src/lib/etapas-os.ts` · `src/lib/etapas-os-servidor.ts` · migration `0040`

O status diz em que fase a OS está; a **etapa** registra o marco do atendimento, com data, observação e, em alguns casos, previsão. A tela só oferece as etapas que fazem sentido no momento.

| Etapa | Efeito no status | Local do aparelho |
|-------|------------------|-------------------|
| Coletado para a oficina | `em_analise` ou `aprovada`; se a OS já aguarda aprovação ou peça, não muda | Oficina |
| Recebido na oficina | Não muda | Oficina |
| Diagnóstico concluído | `aguardando_aprovacao`, se ainda não aprovada | Não muda |
| Peça solicitada | `aguardando_peca` | Não muda |
| Peça recebida | `aprovada` ou `em_analise` | Não muda |
| Reparo iniciado | `em_execucao` | Não muda |
| Em testes | Não muda | Não muda |
| Pronto | `concluida` | Não muda |
| Saiu para entrega | Não muda | Em trânsito |
| Entregue | `entregue` | Devolvido ao cliente |

Um aparelho coletado em visita aparece no painel da oficina **sem mudar o tipo da OS**.

---

## 4. Fluxos operacionais completos

### 4.1 Domicílio (ponta a ponta)

```mermaid
sequenceDiagram
  participant A as Atendente
  participant S as Sistema
  participant T as Técnico
  participant C as Cliente

  A->>S: Nova OS domicílio + itens + visita
  S->>S: Agenda automática
  S->>T: Push "Nova OS atribuída"
  T->>S: Check-in GPS
  S->>S: Status em_execucao + histórico
  T->>S: Diagnóstico, itens, assinaturas
  A->>S: Status aguardando_aprovacao
  C->>S: Portal aprova orçamento
  S->>A: Notificação os_aprovada
  S->>T: Notificação "pode executar"
  T->>S: Check-out: serviço concluído
  S->>S: Receita + custo no financeiro
  T->>S: Pagamento no check-out (opcional)
  A->>S: Registrar saldo no financeiro
```

### 4.2 Oficina

1. OS tipo **oficina** → status inicial `em_analise`.
2. Impressão automática da **etiqueta QR** (100×50 mm).
3. Equipamento identificado via `/escanear` ou busca global.
4. Etapas registradas na linha do tempo (seção 3.7) e acompanhamento no **Painel**.
5. Alertas de **oficina parada** quando OS fica parada em análise/peça por X dias.
6. Aparelho pronto: agendar a devolução e registrar **Entregue**.

### 4.3 Portal do cliente

**URL:** `/os/[token]` (token único por OS, sem login).

| Funcionalidade | Detalhe |
|----------------|---------|
| Dados da OS | Cliente, equipamento, defeito, diagnóstico, orçamento |
| Endereço | Domicílio em andamento: endereço completo do cadastro (`carregarEnderecoPortal`). Oficina ou OS concluída: só bairro e cidade |
| Acompanhamento | `PortalAcompanhamento` — jornada visual resumida |
| Linha do tempo | `PortalLinhaTempo` — etapas da seção 3.7. O histórico interno, com observações, **não** aparece |
| Aprovação | Botão no **topo** da página, com o total e os itens logo abaixo. O toque abre a confirmação, com assinatura opcional + RPC `portal_aprovar_orcamento` |
| Pós-aprovação | Notificações. A receita só nasce na conclusão (seção 5.2) |
| QR PIX / Google | PIX com o **saldo que falta pagar** (com botão de copiar) e avaliação. OS quitada não mostra PIX; se não der para consultar os pagamentos, o PIX sai sem valor |
| Nota fiscal | `PortalNotas`: **Baixar nota fiscal**, só quando a OS tem nota de verdade autorizada. Nota de teste ou cancelada não aparece. O PDF traz o CPF e o endereço do cliente que constam na nota, mesmo com a OS concluída |
| NPS | Nota e comentário, com a OS concluída ou entregue |
| Retorno | Próxima visita agendada e aviso de retorno em garantia |
| Impressão | `/imprimir/portal/[token]` — dados completos, assinaturas, empresa |

**Dados públicos:** função SQL `os_publica` (ajustada em várias migrations até a `0034`) e `os_publica_etapas` (`0040`).

---

## 5. Regras financeiras

### 5.1 Fórmula do orçamento (total do cliente)

**Arquivo:** `src/lib/os-valores.ts`

```
base = valor_itens + acréscimo - desconto

Se abater_visita = true  → total = base - valor_visita  (visita já paga, abate do serviço)
Se abater_visita = false → total = base + valor_visita  (visita cobrada no total)

total = max(0, arredondado)
```

Usada em: formulário da OS, detalhe, portal, impressão e lançamentos.

### 5.2 Integração OS → Financeiro

**Arquivos:** `src/lib/os-financeiro.ts` · `src/lib/aprovacao-os.ts`

| Evento | O que acontece no financeiro |
|--------|------------------------------|
| Cliente aprova no **portal** | **Não** gera receita. Só registra a aprovação |
| Aprovação feita no **ERP** pela equipe | Cria receita e custo de peças **pendentes** ("a receber") |
| Visita paga no check-out, ou sinal com orçamento aprovado | Registra o pagamento e cria a receita, se ainda não existir |
| **Conclusão** do serviço (check-out, etapa "Pronto" ou status) | Cria a receita, se faltar, ou atualiza a existente. Nunca duplica |
| **Retorno em garantia** concluído | RPC `sincronizar_financeiro_retorno_garantia` — só custo; receita é manual |
| **Editar OS** aprovada | Atualiza os valores dos títulos (seção 3.2) |
| **Cancelar OS** | Cancela os lançamentos da OS sem pagamento. Despesas de campo ficam |

> **Saldo do cliente** (`calcSaldoAReceber`): o menor entre o total do cliente e (faturamento − tudo o que já foi pago), nunca abaixo de zero. Assim a visita paga não é descontada duas vezes.

> **Título e resultado são coisas diferentes.** A receita pode existir como "a receber" antes da conclusão, mas só entra no faturamento, na DRE e na meta quando o serviço é **concluído** (seção 5.5).

**Regra de negócio:** recebimento do cliente e pagamento ao fornecedor são **independentes**. Marcar receita como "paga" não marca o custo de peças como pago.

**Visita abatida:** entra como pagamento e não reduz o faturamento. Exemplo: serviço de R$ 300 com visita de R$ 80 já paga gera receita de R$ 300 e saldo de R$ 220.

**Proteções:**
- Índice único no banco impede duas receitas ativas na mesma OS (migration `0016`).
- `lancarFinanceiro` (lançamento manual) exige permissão `financeiro`.

### 5.3 Os dois regimes

| Regime | Base | Onde aparece |
|--------|------|--------------|
| **Competência** | Data de conclusão da OS, ou data de competência dos demais lançamentos | Quanto sobrou, "Serviços concluídos" do Dashboard e do Financeiro, meta do mês, DRE |
| **Caixa** | Cada pagamento, na data em que ocorreu | "Entrou" e "Saiu" do Financeiro, Fluxo de caixa, conciliação |

Os cards dos Relatórios (`/relatorios`, tela antiga) usam `metricas-financeiras.ts`, que soma os lançamentos pela data de competência deles. Por isso podem diferir do Quanto sobrou quando há OS aprovada e ainda não concluída.

**Prejuízo (garantia)** = custo dos retornos − receita paga nos retornos (`calcPrejuizoGarantiaPeriodo`).

### 5.4 Livro de pagamentos

**Tabela:** `os_pagamentos` · migration `0037`

Cada recebimento ou pagamento é **uma linha**, com ou sem OS: data, valor, taxa, forma, conta e tipo (visita, sinal, saldo, parcial, baixa ou outro).

- `valor_pago`, situação, data de pagamento e valor líquido do lançamento são **calculados pelo banco** a partir dessas linhas. Editar ou excluir um pagamento refaz a conta.
- **Valor devido** = `valor + juros + multa`. **Saldo em aberto** = devido − `valor_pago`.
- Situação: `pendente` → `parcial` → `pago` (ou `cancelado`).
- O banco recusa pagamento maior que o saldo e pagamento em lançamento cancelado.
- Admin e atendente editam qualquer pagamento não conciliado. O técnico só edita o que ele mesmo lançou, no mesmo dia.
- Pagamento conciliado não muda de valor, data ou conta, nem é excluído, sem antes desfazer a conciliação.

**Contas** (`/financeiro/contas`): banco, maquininha e caixa. Cada conta tem formas de pagamento padrão, que preenchem a conta do pagamento. A `0037` cria Bradesco, InfinitePay e Caixa.

### 5.5 Resultado e DRE

**Arquivos:** `src/lib/resultado.ts` · `src/lib/resultado-dados.ts` · `src/lib/financeiro-dados.ts` · **Rotas:** `/financeiro/resultado`, `/dashboard` e, por enquanto, `/dre` e `/resultados`

Quanto sobrou, Dashboard, Financeiro, DRE e Resultados usam **a mesma regra**:

- Receita e custo de peças da OS entram na **data de conclusão**. OS com receita e ainda não concluída aparece como "a realizar".
- Se houver peça comprada em campo ligada à OS, vale o **custo real**, no lugar do custo do orçamento.
- O **custo de garantia** (retorno sem cobrança) é descontado do resultado.
- Sem nenhum gasto lançado no período, as telas novas não mostram lucro: pedem os gastos antes.
- Taxas da maquininha entram como despesa financeira, na data do recebimento.
- Demais lançamentos entram pela data de competência. Cancelados ficam de fora.

```
Receita bruta
(-) Impostos
(=) Receita líquida
(-) Custos (peças + serviços)
(=) Lucro bruto
(-) Despesas operacionais / administrativas / financeiras
(=) Resultado líquido
```

**Meta do mês:** definida em `/financeiro`, que mostra quanto falta. Conta os serviços concluídos no mês.

### 5.6 Despesas de campo

**Arquivos:** `src/components/despesa-campo-app.tsx` · `src/lib/fila-offline.ts` · migration `0039`

1. A despesa é lançada no celular com categoria, valor, forma, foto do comprovante, km, litros e OS opcional.
2. Entra no financeiro **já paga** (`origem: campo`), na conta escolhida ou na conta padrão da forma de pagamento, e segue para a conciliação.
3. Peça ligada a uma OS conta como custo daquela OS. As demais entram como despesa operacional.
4. Sem sinal, a despesa fica guardada no aparelho e é enviada depois. O identificador gerado no celular impede duplicação.

O comprovante fica em área privada: só quem enviou e o financeiro podem abrir. O técnico só exclui despesa lançada por ele no mesmo dia, e nunca a já conciliada.

### 5.7 Despesas recorrentes

Cadastro em `/financeiro/recorrentes`. A geração cria os lançamentos do mês a partir das despesas fixas ativas e pula as que já foram geradas. As ainda não geradas entram no previsto do fluxo de caixa.

### 5.8 Fluxo de caixa

**Arquivo:** `src/lib/fluxo-caixa.ts` · **Rota:** `/financeiro/fluxo`

- **Realizado:** cada pagamento na sua data, descontada a taxa.
- **Previsto:** títulos que vencem de hoje em diante, mais as despesas fixas ainda não geradas.
- Títulos vencidos ficam em quadro separado, fora da projeção.
- O saldo só aparece com o **saldo inicial** das contas informado.

### 5.9 Conciliação bancária

**Arquivos:** `src/lib/conciliacao.ts` · `src/lib/extrato/` · **Rota:** `/financeiro/conciliacao`

1. Importar o extrato da conta em **OFX, CSV ou PDF** e conferir a prévia. Linhas já importadas são ignoradas.
2. Conciliar cada linha com os pagamentos do sistema:
   - **Automático:** só quando existe um único pagamento com valor exato e até 3 dias de diferença.
   - **Sugestões:** valor e data próximos, valor menos a taxa da maquininha (até 10%) ou soma de vários pagamentos.
3. Para o que não existe no sistema, criar o lançamento a partir da linha (ex.: tarifa) ou ignorar (ex.: transferência entre contas).
4. Emitir o relatório mensal em `/imprimir/conciliacao`.

Toda conciliação pode ser desfeita.

### 5.10 Contas em aberto e início do controle financeiro

**Arquivos:** `src/lib/corte-financeiro.ts` · `src/components/pendencias-lista.tsx` · migration `0041`

**Em aberto** (`/financeiro/lancamentos?ver=aberto`; o endereço antigo `/financeiro/pendencias` leva para lá) trata em lote os títulos vencidos e os de OS já concluída ou entregue: dar baixa no que já foi pago, ou encerrar o que não será cobrado. Encerrar cancela o título sem pagamento e reduz o parcial ao valor já pago.

**Início do controle financeiro** é uma data em Configurações. Títulos vencidos antes dela não entram em "Em aberto", no "a receber" nem no previsto e nos vencidos do fluxo. O histórico continua consultável.

**Encerrar OS antigas** (`/manutencao/encerrar-antigas`, só admin) fecha em lote as OS ainda abertas de antes dessa data:

| Opção | Status | Receita |
|-------|--------|---------|
| Já foi feita | `entregue` | Sem pagamento: cancelada. Com pagamento parcial: reduzida ao valor pago |
| Não foi feita | `cancelada` | Igual |

Nenhum pagamento é criado ou apagado.

---

### 5.11 Nota fiscal de serviço (NFS-e)

Emissão direta no emissor nacional (Sefin Nacional), com o certificado A1 da empresa. Código em `src/lib/nfse`.

- **Quem emite:** admin e atendente, no cartão **Nota fiscal de serviço** da OS. Dados fiscais, certificado e a troca entre teste e produção: só admin, em **Configurações > Nota fiscal**.
- **Modo teste:** é o padrão (ambiente de produção restrita da Receita). Notas de teste não têm valor e não contam no total da OS.
- **Valor sugerido:** faturamento da OS sem as peças (item 14.01 da LC 116: peça paga ICMS). Sem orçamento aprovado, sugere só a visita. A soma das notas não passa do total da OS.
- **Descrição sugerida:** o campo **Serviço executado** da OS; se estiver vazio, os serviços do orçamento. Dá para editar antes de emitir.
- **Sem resposta:** se a conexão cair, a nota fica em andamento e a OS não aceita outra. **Conferir** pergunta à Receita se a nota existe e, se não existir, reenvia a mesma, sem duplicar.
- **Certificado:** criptografado (AES-256-GCM) com `NFSE_CHAVE` ou, sem ela, com uma chave derivada de `VAPID_PRIVATE_KEY` (as duas só existem na Vercel, nunca no banco); só o servidor lê. Se a chave usada mudar, é preciso enviar o certificado de novo. A nota continua guardada se a OS for excluída.
- **Versão do arquivo:** notas novas saem no leiaute 1.02 (NT 009), no teste e na produção. O ambiente de teste recusa a 1.01 com E1235.
- **PDF da nota (DANFSe):** montado pelo sistema a partir do XML autorizado, no modelo da NT 008 (`src/lib/nfse/danfse.ts`), porque a Receita desligou o serviço que entregava o PDF. Nota cancelada sai com a marca CANCELADA. **Baixar PDF** fica na OS; **Enviar por WhatsApp** manda o endereço `/os/<código da OS>/nota/<id>`, que abre o PDF sem login (nota de teste não abre por ele).
- **Limites atuais:** Simples Nacional (ME/EPP e MEI), serviço prestado em Porto Alegre, sem retenção de ISS. Não emite nota de produto (NF-e).
- **IBS/CBS:** ME/EPP passa a informar em serviços a partir de 01/03/2027 (Ato Conjunto RFB/CGIBS 27/2026); o sistema bloqueia a emissão se faltarem os códigos.

---

## 6. Agenda e campo

### 6.1 Agenda

- Criada/atualizada automaticamente para OS **domicílio** (`sincronizarAgendamentoOs`).
- Visualização semanal por técnico e turno (manhã/tarde).
- Status da agenda sincroniza com status da OS.
- Status da visita: `agendado`, `confirmado`, `em_atendimento`, `realizado`, `cancelado` e `reagendado`.
- A devolução de um aparelho pronto pode ser agendada pela OS (admin e atendente).

### 6.2 Check-in / Check-out

**Arquivo:** `src/app/(app)/agenda/actions.ts`

| Ação | Agenda | OS | GPS |
|------|--------|-----|-----|
| Check-in | `em_atendimento` | `em_execucao` + histórico + notificação | Salva posição |
| Check-out | `realizado` | Depende do resultado (abaixo) | Atualiza posição |

Se o usuário negar a localização, o check-in e o check-out seguem sem GPS. O técnico só pode ter uma visita em atendimento por vez.

**Resultado do check-out em OS de domicílio:**

| Resultado | Com orçamento aprovado | Com itens, sem aprovação | Sem itens |
|-----------|------------------------|--------------------------|-----------|
| Serviço concluído | `concluida` | `aguardando_aprovacao` (conclui sozinha ao aprovar) | `concluida` se a visita foi paga; senão é recusado |
| Só avaliação | `aprovada` | `aguardando_aprovacao` | `em_analise`, ou `em_roteiro` se o retorno foi marcado |
| Precisa de peça | `aguardando_peca` | `aguardando_aprovacao` | `aguardando_peca` |
| Levei para a oficina | `aprovada` | `em_analise` | `em_analise` |

Nenhum resultado vem marcado. Na mesma tela:

- **O cliente aprovou o orçamento aqui no local?** precisa ser respondida quando há orçamento sem aprovação. "Sim" aprova antes de aplicar o resultado, então vale a coluna "aprovado".
- **O cliente pagou a visita?** aparece se a visita ainda não consta como paga. Orçamento já aprovado não muda de valor: a visita paga só reduz o saldo. Sem aprovação, visita paga abate do reparo e visita não paga soma.
- **Pagamento** do saldo, todo ou parte. Exige orçamento aprovado e não pode passar do saldo.

Antes de confirmar, o resumo mostra para qual status a ordem vai (`previa-checkout.ts`). Se a regra do check-out mudar em `transicao-os.ts`, mude a prévia junto.

Tudo é conferido antes de gravar. Se só o pagamento falhar no fim, a visita fica finalizada e aparece um aviso para registrar o valor na OS.

Em "Só avaliação" e "Precisa de peça" dá para agendar o retorno; sem data de retorno, a OS fica sem visita marcada.

### 6.3 Início e Campo

**Início (`/inicio`):** abre para todos os papéis. Mostra as visitas de hoje (o técnico vê as dele) e a lista **Precisa de você**, montada em `inicio-pendencias.ts`: visitas passadas em atendimento, visitas vencidas ou cliente ausente sem nova data, orçamentos aguardando resposta, orçamentos sem valor e contas a receber (admin e atendente). Cada item tem o botão que resolve.

**Tela da OS no celular:** `situacao-os.ts` escolhe a frase da situação e o botão principal a partir do status, da visita e do pagamento. Ela não muda regra nenhuma: o botão usa as mesmas ações de visita, etapa e pagamento, e "Mudar situação" abre o controle de status.

**Rota:** os botões de rota do Início, da OS no celular e do Campo abrem o Waze com o endereço do cliente, sem o complemento (`geo.ts`). A posição dos técnicos e do check-in continua no Google Maps, porque serve para ver um ponto, não para ir até ele.

**Campo (`/campo`):**

**Técnico:** visitas do dia, atalhos, pendências, despesas, GPS, pull-to-refresh. As OS ficam em **Minhas OS** (`/campo/ordens`), em abas.

**Central (admin/atendente):** mapa com posição dos técnicos, equipe, atendimentos do dia, ordens em campo.

### 6.4 Reagendamento de visita

**Arquivos:** `src/lib/reagendamento.ts` · `src/app/(app)/agenda/actions.ts` · migration `0043`

Disponível no campo, na agenda e na OS, para visita ainda não finalizada:

1. Escolher o motivo, a nova data (não pode ser no passado) e o turno.
2. A visita original vira `reagendado`, com o motivo e a nova data. Fica só como histórico: não entra na agenda do dia da central nem aceita check-in.
3. Uma nova visita é criada, com o mesmo técnico.
4. A OS recebe a nova data e uma linha no histórico. Se estava em execução ou com cliente ausente, volta para `em_roteiro`.
5. Abre a prévia do WhatsApp para avisar o cliente.

Pela OS também é possível reagendar quando não há visita pendente, como depois de um cliente ausente.

### 6.5 Mensagens de WhatsApp

**Arquivo:** `src/lib/mensagens-cliente.ts`

O sistema monta o texto (orçamento, visita, técnico a caminho, peça, retorno, conclusão, avaliação, etapas, cobrança) e mostra uma **prévia editável**. Nada é enviado sozinho: a pessoa abre o WhatsApp e envia. O modelo de Configurações vale só para "Avisar status atual".

---

## 7. Notificações e alertas

O sino (`src/components/notifications.tsx`) combina **duas camadas**:

### 7.1 Eventos persistidos (tabela `notificacoes`)

Gerados por `src/lib/notificacoes.ts` via `SUPABASE_SERVICE_ROLE_KEY`:

| Tipo | Quando dispara | Quem recebe |
|------|----------------|-------------|
| `os_nova` | OS atribuída ao técnico | Técnico |
| `os_aprovada` | Cliente aprova no portal | Admin, atendente **e técnico** |
| `os_status` | Mudança de status relevante | Admin, atendente, técnico da OS |
| `cliente_ausente` | Técnico registra ausência | Admin, atendente |
| `despesa_campo` | Despesa de campo lançada | Admin, atendente |

Atualização em tempo real via Supabase Realtime + polling a cada 60s.

As **telas** também se atualizam sozinhas quando OS, etapas, pagamentos, lançamentos ou agenda mudam (`atualizacao-tempo-real.tsx`, migration `0042`).

### 7.2 Alertas operacionais (consulta ao vivo)

Calculados na hora, sem gravar no banco:

| Alerta | Condição |
|--------|----------|
| OS com visita atrasada | `data_previsao` &lt; hoje |
| Aguardando aprovação | status = `aguardando_aprovacao` |
| Aprovadas — aguardando execução | status = `aprovada` |
| Cliente ausente | status = `cliente_ausente` |
| Oficina parada | Oficina em análise/peça há X dias |
| Contas vencendo | Lançamentos com vencimento próximo |
| Meta de faturamento | Realizado &lt; 70% da meta do mês |
| Visitas hoje | Agenda do dia |

**Preferências:** `/configuracoes/alertas` — cada usuário ativa/desativa tipos, push e e-mail resumo.

**Deduplicação:** alertas operacionais de cliente ausente e despesa de campo não aparecem se já existe evento não lido do mesmo tipo.

---

## 8. Painel de atendimentos (`/painel`)

Visão operacional em tempo real:

| Metade | Visualização | Status agrupados |
|--------|--------------|------------------|
| **Domicílio** | Kanban por coluna | Análise, orçamento, roteiro, peça, ausente, garantia, concluído |
| **Oficina** | Grade 12×14 e lista da bancada | Cores por status, etapa atual e dias parado |

A oficina inclui aparelhos coletados em visita e aparelhos prontos aguardando entrega.

Configuração em `src/lib/painel-atendimento.ts`.

---

## 9. Impressão e documentos

| Rota | Conteúdo |
|------|----------|
| `/imprimir/os/[id]` | 2 vias A4 (cliente + empresa), acompanhamento resumido, QR portal, PIX, assinaturas |
| `/imprimir/portal/[token]` | Via do cliente com dados completos |
| `/imprimir/etiqueta-os/[id]` | Etiqueta 100×50 mm com QR |
| `/imprimir/recibo/[id]` | Recibo de pagamento |
| `/imprimir/conciliacao` | Relatório mensal da conciliação |

Componente compartilhado: `src/components/os-via-print.tsx`.

---

## 10. Módulos auxiliares

| Módulo | Rota | Função |
|--------|------|--------|
| Clientes | `/clientes` | Cadastro, equipamentos, histórico de OS |
| Catálogo | `/catalogo` | Serviços/peças pré-cadastrados para incluir na OS |
| Usuários | `/usuarios` | Papéis admin/atendente/técnico |
| Configurações | `/configuracoes` | Empresa, logo, termos, comissão, WhatsApp, percentual de sinal, início do controle financeiro |
| Manutenção | `/manutencao` | Reparar OS inconsistentes, limpar órfãos, encerrar OS antigas |
| Produtividade | `/relatorios/produtividade` | Visitas, OS concluídas e comissão por técnico |
| Escanear | `/escanear` | Abrir OS pelo QR da etiqueta |

---

## 11. Banco de dados — migrations

A lista completa, da `0001` à `0046`, mais a `0050` (nota fiscal), está no [README.md](./README.md#configurar-o-supabase). Elas são executadas **à mão** no SQL Editor do Supabase, na ordem; o deploy na Vercel não faz isso.

O que deixa de funcionar sem as mais recentes:

| Migration | Depende dela |
|-----------|--------------|
| `0037` | Livro de pagamentos, contas e conciliação |
| `0038` | Técnico cadastrar equipamento ao abrir a OS |
| `0039` | Despesas de campo pelo celular |
| `0040` | Etapas da OS, coleta e painel da oficina |
| `0041` | Início do controle financeiro e encerramento de OS antigas |
| `0042` | Atualização automática das telas |
| `0043` | Reagendamento de visita |
| `0044` | Técnico editar os clientes das OS dele |
| `0045` | Fechar totais do financeiro e lista de fotos para quem não fez login; usuário desativado perde o acesso ao banco |
| `0046` | Link do cliente não receber as observações internas do histórico |
| `0050` | Emitir nota fiscal de serviço |

---

## 12. Bibliotecas internas (mapa rápido)

| Arquivo | Responsabilidade |
|---------|------------------|
| `os-valores.ts` | Fórmula do total do cliente |
| `busca-os.ts` | Busca de OS por cliente, telefone, endereço, produto, defeito ou número |
| `os-financeiro.ts` | Receita/custo automáticos, sync na edição |
| `metricas-financeiras.ts` | Cards do Financeiro e dos Relatórios |
| `transicao-os.ts` · `transicao-status.ts` | Motor e regras de mudança de status |
| `aprovacao-os.ts` | Aprovação e reaprovação do orçamento |
| `etapas-os.ts` | Linha do tempo da OS |
| `situacao-os.ts` | Situação e próximo passo da OS no celular |
| `inicio-pendencias.ts` · `visitas-dia.ts` | Tela Início |
| `previa-checkout.ts` | Prévia do status no check-out |
| `reagendamento.ts` | Motivos de reagendamento |
| `resultado.ts` | Regra única de resultado e metas |
| `fluxo-caixa.ts` | Realizado e previsto |
| `os-pagamentos.ts` | Pagamentos da OS |
| `conciliacao.ts` · `extrato/` | Conciliação e leitura de extrato |
| `corte-financeiro.ts` | Encerramento de OS antigas |
| `fila-offline.ts` | Despesas sem sinal |
| `mensagens-cliente.ts` | Textos de WhatsApp |
| `pix.ts` | PIX copia e cola (chave da empresa fixa no arquivo) |
| `reparar-os.ts` | Diagnóstico e reparo de OS inconsistentes |
| `action-result.ts` | Padrão de retorno das ações do servidor |
| `agenda-os.ts` | OS ↔ agenda |
| `notificacoes.ts` | Eventos + push |
| `limpar-os.ts` | Exclusão em cascata |
| `permissoes.ts` | Matriz de acesso |
| `portal-visita.tsx` · `portal-linha-tempo.tsx` (em `components/`) | Acompanhamento e etapas no portal |

---

## 13. Variáveis críticas para produção

Sem estas, partes do sistema **silenciosamente não funcionam**:

| Item | Impacto se ausente |
|----------|-------------------|
| `SUPABASE_SERVICE_ROLE_KEY` | Notificações de aprovação, push server-side |
| Migrations em dia | Ver seção 11 |
| `CRON_SECRET`, `RESEND_API_KEY` | E-mail resumo diário |
| VAPID keys | Push no celular |
| `NEXT_PUBLIC_SITE_URL` | QR codes, links do portal e etiquetas |

---

## 14. Resumo executivo

O ServitecPoa conecta **operação** (OS, agenda, campo), **cliente** (portal, aprovação, timeline) e **financeiro** (receita, custo, lucro) em um fluxo contínuo:

1. **Abre a OS** → calcula orçamento, cria agenda (domicílio).
2. **Cliente aprova** no portal → a equipe é avisada.
3. **Técnico executa** → check-in, assinaturas, fotos, etapas. A conclusão lança a receita e o custo.
4. **Pagamento** → registrado no livro (visita, sinal, parcial ou saldo) e conciliado com o banco.
5. **Gestão** → resultados e metas, DRE e fluxo de caixa mostram o lucro e o dinheiro em caixa.

O sistema foi desenhado para assistência técnica real: visita abatida, custo de peça separado do recebimento, técnico no celular e cliente acompanhando pelo portal sem precisar ligar na loja.

---

*Última revisão: dezembro de 2026, alinhada ao código até a migration 0046 e a 0050 (nota fiscal). Ao mudar uma regra de negócio ou criar uma migration, atualize este documento na mesma alteração.*
