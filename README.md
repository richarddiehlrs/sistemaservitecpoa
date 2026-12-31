# ServitecPoa ERP

ERP completo para assistência técnica de eletrodomésticos — **domicílio** e **oficina**. Gestão de **clientes**, **ordens de serviço**, **painel de atendimentos**, **agenda**, **equipe de campo**, **financeiro**, **DRE**, **portal do cliente** e **notificações profissionais**.

**Stack:** Next.js 14 (App Router) · TypeScript · Tailwind CSS · Supabase (Postgres + Auth + Storage + Realtime) · PWA com notificações push.

**Deploy:** [Vercel](https://vercel.com) · Repositório: [github.com/richarddiehlrs/sistemaservitecpoa](https://github.com/richarddiehlrs/sistemaservitecpoa)

**Funcionamento completo do sistema:** [README-FUNCIONAMENTO.md](./README-FUNCIONAMENTO.md) — arquitetura, fluxos OS, financeiro, portal, alertas e regras de negócio.

---

## Funcionalidades

### Clientes e equipamentos
- Cadastro com busca de endereço por CEP (ViaCEP).
- **Editar** clientes pela lista, pelo cadastro ou pelo botão **Editar cliente** na OS. O técnico edita só os clientes das OS dele. **Excluir** é só do administrador.
- Histórico de ordens de serviço e equipamentos por cliente.
- Múltiplos equipamentos vinculados (tipo, marca, modelo, série, voltagem).

### Ordens de serviço (OS)

**Tipos de atendimento:**
- **Domicílio** — técnico obrigatório, data e turno da visita; agenda automática; status inicial conforme fluxo de campo.
- **Oficina** — técnico opcional, sem agenda obrigatória; status inicial `em_analise`; **etiqueta QR** para impressora de etiquetas.

**Abertura e edição:**
- Cliente existente ou novo (gravado automaticamente).
- Itens de serviço e peças com custo, venda e totais automáticos.
- **Visita técnica** (domicílio) com opção de abater ou somar ao total do cliente.
- Prioridade (baixa, normal, alta, urgente), garantia, forma de pagamento e observações.

**Status completos:**
`aberta` · `em_analise` · `aguardando_aprovacao` · `aprovada` · `em_roteiro` · `em_execucao` · `aguardando_peca` · `cliente_ausente` · `concluida` · `entregue` · `cancelada` · `garantia`

**Campo e documentos:**
- Histórico de mudanças de status.
- **Status livre para correção:** toda a equipe pode mudar para qualquer status (o técnico, nas OS dele); a tela mostra os efeitos antes de confirmar.
- **Linha do tempo por etapas:** coletado, recebido na oficina, diagnóstico, peça solicitada e recebida, reparo iniciado, testes, pronto, saiu para entrega e entregue.
- **Reagendar visita** com motivo, nova data e turno (na OS, na agenda e no campo).
- **Retorno em garantia:** nova OS vinculada à original.
- **Assinatura do cliente** e **assinatura do técnico** (canvas na OS).
- **Cliente ausente:** foto comprobatória + observação (exige assinatura do técnico).
- Fotos do equipamento (antes/depois/outro) no Storage Supabase.
- Envio ao cliente por **WhatsApp** (com prévia editável) ou **e-mail**, com link do portal.
- **Impressão / PDF** A4 com 2 vias (cliente + empresa), QR do portal, assinaturas e bloco cliente ausente.
- **QR PIX** (CNPJ) e **QR Google Avaliações** na OS impressa e no portal.

**Oficina — etiqueta e leitura QR:**
- Ao criar OS de oficina, abre automaticamente a **impressão da etiqueta** (formato 100×50 mm).
- Etiqueta com QR + dados do cliente, equipamento e defeito.
- Botão **Etiqueta QR** na página da OS (oficina).
- Página **`/escanear`** — leitura por câmera ou digitação; abre a OS direto.
- Ícone de QR na barra superior; busca global aceita código/URL do QR.

**Gestão:**
- Lista com filtros por status, coluna de técnico e busca por cliente, telefone, endereço, produto, defeito ou número da OS. Ignora acentos e aceita combinar palavras ("geladeira maria").
- **Exclusão em cascata** (só administrador) — remove agendamentos, lançamentos financeiros, pagamentos e dados vinculados. É bloqueada se houver pagamento conciliado com o banco.
- Edição e exclusão de lançamentos no financeiro.

### Painel de atendimentos (`/painel`)
- Visão operacional em tempo real.
- **Metade domicílio** — kanban por status (análise, orçamento, roteiro, peça, ausente, garantia).
- **Metade oficina** — grade 12×14 com posições coloridas por status, e lista da bancada com etapa e dias parado. Inclui aparelhos coletados em visita e prontos aguardando entrega.
- Link direto para cada OS; contador e legenda de status.

### Agenda
- Visualização semanal (manhã / tarde) de todos os técnicos.
- Visitas **criadas automaticamente** ao abrir/editar OS de domicílio.
- Sincronização de status OS ↔ agenda.
- Check-in e check-out com **GPS**.
- **Excluir visita** na agenda (administrador e atendente).
- **Reagendar:** a visita original fica marcada como "Reagendado" e uma nova é criada.
- **Agendar devolução** do aparelho pronto na oficina (administrador e atendente, pela OS).
- Filtro por técnico; link direto para a OS em cada card.

### Início (`/inicio`)
- Tela de abertura de todos os logins, no celular e no computador.
- **Visitas de hoje:** a próxima em destaque, com rota no Waze e iniciar ou encerrar visita. O técnico vê as dele.
- **Precisa de você:** visitas sem encerrar ou para remarcar, orçamentos parados e valores a receber (este só para admin e atendente).
- Atalhos: nova OS, despesa e ler etiqueta.

### No celular
- Menu fixo embaixo: Início, Agenda, Ordens, Clientes e Mais (abre o menu completo).
- **Ordens** em cartões, com busca no topo.
- **Tela da OS:** ligar, mensagem e rota no Waze; situação atual com o próximo passo em um botão; "Mudar situação" para trocar o status à mão; abas Orçamento, Fotos, Pagamento e Histórico. No computador a tela da OS continua em colunas.

### Campo (técnicos e admin)

**Técnico (`/campo`):**
- Visitas de hoje em destaque, com check-in/out e link para a OS.
- Atalhos: nova OS, despesa, escanear e agenda.
- Pendências: OS atrasadas, visitas sem check-in e OS sem assinatura.
- **Minhas OS (`/campo/ordens`)** em abas: em aberto, atrasadas, sem assinatura, cliente ausente e concluídas (30 dias).
- Check-out com quatro resultados: serviço concluído, só avaliação, precisa de peça ou aparelho levado para a oficina. Se o orçamento ainda não foi aprovado, é preciso responder se o cliente aprovou. Dá para registrar o pagamento na mesma tela, e o resumo mostra para onde a ordem vai antes de confirmar.
- **Despesas de campo:** categoria, foto do comprovante, km, litros e OS opcional. Entram já pagas no financeiro. Sem sinal, ficam guardadas no celular e são enviadas depois, sem duplicar.
- Compartilhamento de GPS em tempo real.
- **Pull-to-refresh** para atualizar dados no celular.

**Admin / atendente (Central de campo):**
- Mapa com última posição GPS dos técnicos.
- Equipe técnica, atendimentos do dia e ordens em campo.
- **Pull-to-refresh** na central.

### Portal público do cliente (`/os/[token]`)
- Acompanhamento da OS sem login (token único).
- Status da visita com etapas visuais.
- **Linha do tempo por etapas** do atendimento. O histórico interno, com observações da equipe, não aparece para o cliente.
- Orçamento com itens e total.
- Endereço completo do atendimento a domicílio enquanto a OS está em andamento; depois, só bairro e cidade.
- Aprovação do orçamento no topo da página, com assinatura digital → **notifica admin/atendente**.
- Bloco **cliente ausente** com assinatura do técnico e foto.
- **QR PIX** (com botão para copiar o código) e **QR Google** para pagamento e avaliação.
- **Nota de satisfação (NPS)** depois do serviço concluído.
- Aviso de retorno agendado e de retorno em garantia.
- Impressão completa da página (`/imprimir/portal/[token]`).

### Financeiro
Um item só no menu. As telas antigas (DRE, Resultados, Relatórios, Fluxo de caixa e Despesas de campo) continuam no ar por enquanto, em "Telas antigas" no fim de Quanto sobrou.

- **Financeiro** (`/financeiro`): quanto entrou e saiu no mês, meta do mês e contas em aberto.
- **Lançamentos** (`/financeiro/lancamentos`): tudo, entrou, saiu ou em aberto, com busca em todos os meses, baixa ou encerramento em lote dos vencidos e exportação CSV.
- **Quanto sobrou** (`/financeiro/resultado`): resultado do mês ou do ano, por mês, gasto, serviço, cliente ou técnico, com planilha para o contador. Sem nenhum gasto lançado no período, a tela não mostra lucro.
- Lançamentos de receita e despesa, com edição, cancelamento e exclusão. Lançamento com pagamento registrado não pode ser cancelado nem excluído pela tela do financeiro.
- **Livro de pagamentos:** cada recebimento ou pagamento é uma linha, com data, conta, forma e taxa. O valor pago e a situação do título são calculados a partir dele.
- Contas a receber e **a pagar** com vencimento, juros, multa e pagamento parcial.
- **Contas financeiras** (`/financeiro/contas`): banco, maquininha e caixa. A forma de pagamento escolhe a conta.
- **Conciliação bancária** (`/financeiro/conciliacao`): importa extrato OFX, CSV ou PDF, sugere correspondências e gera relatório mensal para o contador.
- **Fluxo de caixa** (`/financeiro/fluxo`): realizado e previsto do mês, saldo e próximos meses.
- **Despesas de campo** (`/financeiro/despesas-campo`): por categoria, custo por km e despesas sem comprovante.
- **Contas de todo mês** (`/financeiro/recorrentes`), geradas por mês sem duplicar.
- **Início do controle financeiro:** data de corte em Configurações. Títulos vencidos antes dela não entram em pendências, no "a receber" do dashboard nem no previsto do fluxo.
- Lançamento automático da OS (receita + custo de peças).

### Resultados, relatórios e DRE
- **Resultados e metas** (`/resultados`, tela antiga): meta do mês com ritmo e projeção, 12 meses de histórico, gastos por categoria, gastos do técnico e peças por OS.
- DRE por mês ou ano (regime de competência). A receita e o custo de peças da OS entram quando o serviço é concluído.
- Relatórios gerenciais: clientes, lucratividade, comissão por técnico e retornos em garantia.
- **Produtividade por técnico** (`/relatorios/produtividade`).
- **Dashboard** (`/dashboard`): serviços concluídos no mês, últimos 6 meses e o que está em andamento, usando a mesma regra de resultado da DRE.

### Catálogo, configurações e usuários
- Catálogo de serviços e peças.
- Configurações da empresa (logo, termos, mensagem WhatsApp, comissão, percentual de sinal, início do controle financeiro).
- Usuários com papéis: **admin**, **atendente**, **tecnico**.
- **Manutenção** (`/manutencao`, só administrador) — reparo de OS inconsistentes, limpeza de agendamentos e lançamentos órfãos e **encerramento em lote de OS antigas** (`/manutencao/encerrar-antigas`).
- Busca global: clientes e OS, pelos mesmos campos da lista de ordens. Enter abre a primeira OS; QR ou link colado abre direto.

### Alertas e notificações (centro profissional)

**Sino no topo** — atualização em tempo real (Supabase Realtime) + polling:

| Alerta | Quem vê |
|--------|---------|
| Eventos recentes (histórico) | Todos |
| OS com visita atrasada | Todos (técnico: só as suas) |
| Oficina parada (análise/peça há X dias) | Admin / atendente |
| Aguardando aprovação do cliente | Admin / atendente |
| Cliente ausente — reagendar | Admin / atendente |
| Despesas de campo pendentes (as do app já entram pagas) | Admin / atendente |
| Visitas pendentes hoje | Todos |
| Contas a receber e **a pagar** | Quem tem financeiro |
| Meta de faturamento abaixo de 70% | Quem tem financeiro |

**Eventos que geram notificação + push:**
- Nova OS atribuída ao técnico
- Cliente aprova orçamento no portal
- Técnico registra cliente ausente
- Despesa de campo lançada
- Mudança de status relevante da OS

**Preferências por usuário** (`/configuracoes/alertas`):
- Ativar/desativar cada tipo de alerta.
- Push no celular (admin, atendente e técnico).
- Dias para alerta de oficina parada.
- E-mail resumo diário (opcional, via Resend).

**Ações no sino:**
- Marcar evento como lido ao clicar.
- Marcar todas como lidas.
- Link para configurar alertas.

### PWA e tempo real
- As telas se atualizam sozinhas quando OS, etapas, pagamentos, lançamentos ou agenda mudam.
- Instalável no celular, com guia para adicionar à Tela de Início no iPhone.
- Cache network-first para uso em campo; ao sair, as telas e a agenda guardadas no aparelho são apagadas (despesas ainda não enviadas ficam).
- Notificações push (Web Push + VAPID) para todos os perfis.

---

## Perfis de acesso

| Papel | Acesso principal |
|-------|------------------|
| **Admin** | Tudo: dashboard, painel, agenda, OS, clientes, financeiro, DRE, usuários, configurações, manutenção, central de campo, alertas |
| **Atendente** | Operação + financeiro + relatórios + despesas de campo + central de campo + alertas (sem usuários, configurações da empresa, manutenção e exclusão de OS ou cliente) |
| **Técnico** | Campo, agenda própria, OS próprias, clientes, despesas de campo, escanear OS, alertas |

---

## Pré-requisitos

- Node.js 18.18+ (recomendado 20+)
- Conta no [Supabase](https://supabase.com)
- Conta no [GitHub](https://github.com) e [Vercel](https://vercel.com) (deploy)

---

## Instalação

```bash
npm install
```

---

## Configurar o Supabase

1. Crie um projeto em https://supabase.com.
2. No **SQL Editor**, execute **todas** as migrations de `supabase/migrations/` **na ordem numérica**. O deploy na Vercel não executa migrations: quando uma atualização trouxer arquivo novo, rode-o no Supabase.

| Ordem | Arquivo | Conteúdo principal |
|-------|---------|-------------------|
| 1 | `0001_init.sql` | Tabelas base, RLS, categorias financeiras, views DRE |
| 2 | `0002_agenda.sql` | Agenda de atendimentos |
| 3 | `0003_pro.sql` | Portal público (`os_publica`, aprovação) |
| 4 | `0004_storage.sql` | Bucket de fotos da OS |
| 5 | `0005_turnos_custo.sql` | Turnos e custo nos itens |
| 6 | `0006_status_roteiro.sql` | Status em roteiro |
| 7 | `0007_financeiro_pro.sql` | Financeiro avançado |
| 8 | `0008_tecnico_permissoes.sql` | Perfis, check-in, despesas de campo |
| 9 | `0009_tecnico_gps.sql` | GPS e posições do técnico |
| 10 | `0010_os_tecnico_assinatura.sql` | Assinatura do técnico, cliente ausente |
| 11 | `0011_integracao_tecnico.sql` | `tecnico_id` na agenda e na OS |
| 12 | `0012_push_portal.sql` | Push subscriptions, histórico no portal |
| 13 | `0013_tipo_atendimento.sql` | Tipo domicílio/oficina na OS |
| 14 | `0014_notificacoes.sql` | Centro de notificações, preferências, Realtime |
| 15 | `0015_portal_print.sql` | Dados completos para impressão no portal |
| 16 | `0016_financeiro_integridade.sql` | Uma receita ativa por OS, views financeiras corrigidas |
| 17 | `0017_alertas_os_status.sql` | Preferência separada para mudança de status |
| 18 | `0018_os_aprovar_idempotente.sql` | Aprovação sem histórico duplicado |
| 19 | `0019_rls_financeiro_papel.sql` | Acesso ao financeiro por papel |
| 20 | `0020_os_equipamentos.sql` | Vários equipamentos por OS |
| 21 | `0021_valor_aprovado.sql` | Valor do orçamento no momento da aprovação |
| 22 | `0022_alertas_dispensados.sql` | Botão "Limpar alertas" |
| 23 | `0023_portal_marketing.sql` | NPS e próximo agendamento no portal |
| 24 | `0024_correcoes_seguranca.sql` | Correções de acesso (GPS, receita, portal) |
| 25 | `0025_rls_operacional.sql` | Acesso a OS, agenda, clientes e itens por papel |
| 26 | `0026_rls_tecnico_atribuicao.sql` | Técnico assume OS/agenda sem responsável |
| 27 | `0027_rls_tecnico_financeiro_equip.sql` | Lançamentos da OS do técnico e equipamentos |
| 28 | `0028_portal_aprovacao_retorno.sql` | Aprovação do portal por função no banco |
| 29 | `0029_financeiro_checkout_tecnico.sql` | Financeiro no check-out do técnico |
| 30 | `0030_portal_aprovacao_sem_financeiro.sql` | Portal aprova sem gerar receita |
| 31 | `0031_financeiro_faturamento_visita.sql` | Visita abatida não reduz o faturamento |
| 32 | `0032_checkout_pagamento_os.sql` | Pagamento no check-out |
| 33 | `0033_retorno_garantia.sql` | Retorno em garantia vinculado à OS original |
| 34 | `0034_portal_retorno_garantia.sql` | Retorno em garantia no portal |
| 35 | `0035_seguranca_plano_b.sql` | Reforço de acesso em OS, agenda e fotos |
| 36 | `0036_financeiro_pagamentos_integrados.sql` | Visita, sinal e pagamentos parciais; percentual de sinal |
| 37 | `0037_livro_pagamentos_conciliacao.sql` | Livro de pagamentos, contas e conciliação bancária |
| 38 | `0038_permissoes_tecnico_equipamentos.sql` | Técnico cadastra e vincula equipamento |
| 39 | `0039_despesas_campo_app.sql` | Despesas de campo pelo celular e comprovantes |
| 40 | `0040_etapas_os_oficina.sql` | Etapas da OS e local do aparelho |
| 41 | `0041_corte_financeiro.sql` | Início do controle financeiro, OS encerradas no corte |
| 42 | `0042_realtime_operacao.sql` | Atualização das telas em tempo real |
| 43 | `0043_reagendamento.sql` | Reagendamento de visita |
| 44 | `0044_tecnico_edita_cliente.sql` | Técnico edita os clientes das OS dele |
| 45 | `0045_seguranca_acessos.sql` | Fecha acessos sem login e corta o acesso de usuário desativado |
| 46 | `0046_portal_sem_observacao_interna.sql` | Link do cliente sem as observações internas do histórico |
| 50 | `0050_nota_fiscal.sql` | Nota fiscal de serviço (NFS-e): dados fiscais, certificado e notas |

   > **Banco já em uso:** faça um backup antes da `0037`. Ela alinha pagamentos antigos ao livro, remove visitas duplicadas e registra os ajustes em `financeiro_migracao_0037_log`.

3. Em **Authentication → Users**, crie usuários e defina o papel em **Usuários** do sistema.
4. Quem atende visitas: `papel: tecnico` ou `admin`, com `ativo: true`, para aparecer no select da OS.
5. Em **Financeiro → Contas**, informe o saldo inicial de cada conta. Sem ele, o fluxo de caixa não mostra saldo.
6. Copie **Project URL** e **anon key** em Project Settings → API.

---

## Variáveis de ambiente

Copie `.env.example` para `.env.local`:

```bash
cp .env.example .env.local
```

| Variável | Obrigatória | Uso |
|----------|-------------|-----|
| `NEXT_PUBLIC_SUPABASE_URL` | Sim | URL do Supabase |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Sim | Chave pública |
| `NEXT_PUBLIC_SITE_URL` | Sim | URL do site (QR, portal, etiquetas) |
| `NEXT_PUBLIC_EMPRESA_*` | Não | Cabeçalho da OS em PDF |
| `NEXT_PUBLIC_VAPID_PUBLIC_KEY` | Push | Chave pública Web Push |
| `VAPID_PRIVATE_KEY` | Push | Chave privada Web Push |
| `VAPID_SUBJECT` | Push | `mailto:seu@email.com` |
| `SUPABASE_SERVICE_ROLE_KEY` | Sim* | Notificações, push e ações server-side |
| `NFSE_CHAVE` | Nota fiscal | Opcional: criptografa o certificado A1 (32 caracteres ou mais). Sem ela, usa uma chave derivada de `VAPID_PRIVATE_KEY` |
| `CRON_SECRET` | E-mail | Protege cron de resumo diário |
| `RESEND_API_KEY` | E-mail | Envio de e-mail resumo (opcional) |
| `EMAIL_FROM` | E-mail | Remetente (ex.: `ServitecPoa <noreply@empresa.com>`) |

\* Obrigatória para push e centro de notificações em produção.

Gerar chaves VAPID:

```bash
node scripts/gen-vapid.mjs
```

Ou: `npx web-push generate-vapid-keys`

---

## Rodar localmente

```bash
npm run dev
```

Acesse http://localhost:3000 — todos os papéis abrem em `/inicio`.

---

## Testes

```bash
npm test            # testes das regras de negócio (Vitest)
npm run typecheck   # checagem de tipos
```

Erro de tipo impede a publicação. Ao criar uma migration que muda tabelas ou funções, atualize também `src/types/database.ts`.

---

## Deploy (Vercel)

1. Importe o repositório na Vercel.
2. Configure **todas** as variáveis de ambiente.
3. O `vercel.json` inclui cron diário às 7h UTC (4h em Porto Alegre) para e-mail resumo (`/api/cron/resumo-diario`).
4. Faça **Redeploy** após alterar variáveis. Rode as migrations novas no Supabase.
5. No Supabase → **Authentication → URL Configuration**, adicione a URL da Vercel.

---

## Estrutura do projeto

```
supabase/migrations/       # Scripts SQL (rodar na ordem no Supabase)
scripts/gen-vapid.mjs      # Gera chaves push no .env.local
public/sw.js               # Service worker (cache + push)
vercel.json                # Cron resumo diário de alertas
src/
  middleware.ts            # Auth e redirecionamento por papel
  lib/
    permissoes.ts          # Matriz admin / atendente / técnico
    agenda-os.ts           # Sincronização OS → agenda
    limpar-os.ts           # Exclusão em cascata da OS
    etapas-os.ts           # Linha do tempo da OS
    reagendamento.ts       # Motivos de reagendamento
    resultado.ts           # Regra única de resultado (DRE, metas, dashboard)
    fluxo-caixa.ts         # Realizado e previsto
    conciliacao.ts         # Sugestões de conciliação bancária
    extrato/               # Leitura de extrato OFX, CSV e PDF
    situacao-os.ts         # Situação e próximo passo da OS no celular
    inicio-pendencias.ts   # Lista "Precisa de você"
    visitas-dia.ts         # Visitas do dia (Início e Campo)
    previa-checkout.ts     # Prévia do status no check-out
    fila-offline.ts        # Despesas guardadas no celular sem sinal
    corte-financeiro.ts    # Encerramento de OS antigas
    mensagens-cliente.ts   # Textos de WhatsApp
    push.ts                # Web Push (VAPID)
    notificacoes.ts        # Centro de notificações + push integrado
    alertas.ts             # Regras de alertas operacionais
    os-scan.ts             # Parse de QR/código da OS
    email-resumo.ts        # E-mail resumo diário (Resend)
    pix.ts / qrcode.ts     # QR PIX e imagens QR
  types/database.ts
  components/
    nav-mobile.tsx         # Menu de baixo no celular
    os-celular.tsx         # Cabeçalho, situação e abas da OS no celular
    notifications.tsx      # Sino com Realtime
    painel-atendimentos.tsx
    preferencias-alertas-form.tsx
    os-qr-scanner.tsx
    etiqueta-os-print.tsx
    pull-to-refresh.tsx
    portal-qr-codes.tsx
  app/
    login/
    os/[token]/            # Portal público do cliente
    api/cron/resumo-diario/
    imprimir/
      os/[id]/             # Impressão 2 vias A4
      portal/[token]/      # Impressão portal
      etiqueta-os/[id]/    # Etiqueta oficina 100×50mm
      recibo/[id]/         # Recibo de pagamento
      conciliacao/         # Relatório mensal da conciliação
    (app)/
      inicio/              # Tela de abertura
      dashboard/
      painel/              # Painel domicílio + oficina
      escanear/            # Leitor QR da OS
      agenda/
      ordens/
      clientes/
      campo/               # Técnico + central admin
        ordens/            # Minhas OS
      financeiro/          # contas, conciliacao, fluxo, pendencias, recorrentes, despesas-campo
      resultados/          # Resultados e metas
      dre/
      relatorios/
      catalogo/
      manutencao/          # Reparo de OS, órfãos e OS antigas
      usuarios/
      configuracoes/
        alertas/           # Preferências de notificações
      notificacoes/        # Actions marcar lida
```

---

## Fluxos operacionais

### Domicílio
1. Admin/atendente abre **Nova OS** → tipo **Domicílio** → técnico, data e turno. O técnico também pode abrir OS, e fica como responsável.
2. Visita entra na **Agenda** e no **Campo** do técnico (push se ativado).
3. Técnico faz check-in, registra o diagnóstico e faz o check-out com o resultado da visita.
4. Cliente aprova o orçamento no local (marcado no check-out ou na OS) ou pelo **portal** → notificação para a loja.
5. Técnico conclui o serviço (ou a OS conclui sozinha, se o serviço já foi feito e só faltava a aprovação) → receita no **financeiro** → **DRE** e **Resultados**.

### Oficina
1. Abrir OS → tipo **Oficina** → impressão automática da **etiqueta QR**. Um aparelho coletado em visita também entra na oficina, sem mudar o tipo da OS.
2. Colar etiqueta no equipamento.
3. Técnico/atendente **escaneia QR** (`/escanear`) → abre a OS.
4. Registrar as **etapas** na linha do tempo e acompanhar no **Painel**.
5. Aparelho pronto → agendar a devolução → registrar **Entregue**.

### Cliente ausente
1. Técnico assina a OS e registra ausência com foto.
2. Admin/atendente recebe **push + notificação**.
3. Usar **Reagendar visita** na OS e avisar o cliente pela prévia do WhatsApp.

---

## Rotas principais

| Rota | Descrição |
|------|-----------|
| `/inicio` | Tela de abertura: visitas de hoje e o que precisa de você |
| `/dashboard` | Serviços concluídos, últimos 6 meses e o que está em andamento |
| `/painel` | Kanban domicílio + grade oficina |
| `/ordens` | Lista e gestão de OS |
| `/escanear` | Abrir OS pelo QR da etiqueta |
| `/campo` | Painel técnico ou central admin |
| `/agenda` | Calendário semanal |
| `/campo/ordens` | Minhas OS, em abas |
| `/financeiro` | Entrou, saiu, meta do mês e contas em aberto |
| `/financeiro/lancamentos` | Lista, busca e baixa em lote |
| `/financeiro/resultado` | Quanto sobrou, no mês ou no ano |
| `/financeiro/contas` | Contas e saldos iniciais |
| `/financeiro/conciliacao` | Extrato bancário e conciliação |
| `/financeiro/fluxo` | Fluxo de caixa (tela antiga) |
| `/financeiro/pendencias` | Leva a Lançamentos, em aberto |
| `/financeiro/recorrentes` | Contas de todo mês |
| `/financeiro/despesas-campo` | Gastos lançados pelo celular (tela antiga) |
| `/resultados` | Resultados e metas (tela antiga) |
| `/dre` | DRE (tela antiga) |
| `/relatorios` | Relatórios gerenciais e produtividade (tela antiga) |
| `/manutencao` | Reparar OS, limpar órfãos, encerrar OS antigas |
| `/configuracoes/alertas` | Preferências de notificações |
| `/os/[token]` | Portal do cliente (público) |
| `/imprimir/etiqueta-os/[id]` | Etiqueta QR oficina |

---

## Próximas melhorias (sugeridas)

- Controle de estoque de peças.
- NFS-e Porto Alegre (certificado A1/A3).
- WhatsApp automático (hoje a mensagem é aberta pronta e enviada por uma pessoa).
- Bloqueio de conclusão sem assinatura/check-out.
- Reagendamento automático após cliente ausente (hoje é manual).

---

© ServitecPoa — Sistema de gestão para assistência técnica.
