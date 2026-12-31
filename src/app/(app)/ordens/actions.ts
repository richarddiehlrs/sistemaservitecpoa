"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { requirePermissao } from "@/lib/auth-guard";
import { assertOsAtribuida } from "@/lib/os-acesso";
import { atendeCampo, nomeTecnico } from "@/lib/permissoes";
import { onlyDigits, hojeYmdLocal, parseNumForm } from "@/lib/format";
import { calcReceitaFaturamentoOs, calcValorTotalCliente } from "@/lib/os-valores";
import {
  resolverEquipamentosOs,
  salvarVinculosEquipamentosOs,
} from "@/lib/os-equipamentos";
import {
  executarAprovacaoOs,
  orcamentoAprovadoMudou,
  requererReaprovacaoSeValoresMudaram,
  calcValorAprovadoOs,
} from "@/lib/aprovacao-os";
import {
  calcTotaisOs,
  deveEnviarAguardandoAprovacao,
  resolverAbaterVisita,
} from "@/lib/orcamento-os";
import {
  assertSemPagamentoParcialOs,
  garantirReceitaRetornoGarantia,
  sincronizarFinanceiroOs,
  temLancamentoAtivoOs,
  registrarPagamentoReceitaOsCheckout,
} from "@/lib/os-financeiro";
import { transicionarStatusOs } from "@/lib/transicao-os";
import { aplicarEtapaOs } from "@/lib/etapas-os-servidor";
import { lerPagamentoFechamento, type PagamentoFechamento } from "@/lib/pagamento-fechamento";
import { ORDEM_ETAPAS, type EtapaOs } from "@/lib/etapas-os";
import { STATUS_OS_BLOQUEADO_EDICAO } from "@/lib/transicao-status";
import { sincronizarAgendamentoOs } from "@/lib/agenda-os";
import { caminhosFotosOs, limparDadosVinculadosOs, removerFotosStorage } from "@/lib/limpar-os";
import {
  notificarOsNova,
  notificarClienteAusente,
} from "@/lib/notificacoes";
import type { StatusOS, TipoAtendimento, InsertDe } from "@/types/database";
import { isRetornoGarantia, podeAbrirRetornoGarantia } from "@/lib/os-garantia";
import { STATUS_EQUIPE_PODE_APROVAR } from "@/lib/portal-aprovacao";
import { assertFormData, safeAction, type ActionResult } from "@/lib/action-result";

function lerTipoAtendimento(formData: FormData): TipoAtendimento {
  const t = str(formData.get("tipo_atendimento"));
  return t === "oficina" ? "oficina" : "domicilio";
}

async function resolverTecnicoParaOs(
  supabase: Awaited<ReturnType<typeof createClient>>,
  formData: FormData,
  profile: Awaited<ReturnType<typeof requirePermissao>>,
  tipo: TipoAtendimento
): Promise<{ tecnico_id: string | null; tecnico: string | null }> {
  // Técnico que abre a OS é sempre o responsável (o banco só deixa ele ver/editar as OS dele)
  if (profile.papel === "tecnico") {
    return { tecnico_id: profile.id, tecnico: nomeTecnico(profile) };
  }
  if (tipo === "oficina") {
    const tecnico_id = str(formData.get("tecnico_id"));
    if (!tecnico_id) return { tecnico_id: null, tecnico: null };
    const { data: t } = await supabase
      .from("profiles")
      .select("id, nome, email, papel, ativo")
      .eq("id", tecnico_id)
      .single();
    if (!t || !atendeCampo(t.papel) || !t.ativo) {
      throw new Error("Técnico inválido ou inativo.");
    }
    return { tecnico_id: t.id, tecnico: nomeTecnico(t) };
  }
  return resolverTecnico(supabase, formData, profile);
}

type ItemInput = {
  tipo: "servico" | "peca";
  descricao: string;
  quantidade: number;
  valor_unitario: number;
  custo_unitario: number;
};

function num(v: FormDataEntryValue | null): number {
  return parseNumForm(v);
}

function str(v: FormDataEntryValue | null): string | null {
  const s = v == null ? "" : String(v).trim();
  return s === "" ? null : s;
}

async function resolverTecnico(
  supabase: Awaited<ReturnType<typeof createClient>>,
  formData: FormData,
  profile: Awaited<ReturnType<typeof requirePermissao>>
): Promise<{ tecnico_id: string; tecnico: string }> {
  if (profile.papel === "tecnico") {
    return { tecnico_id: profile.id, tecnico: nomeTecnico(profile) };
  }
  const tecnico_id = str(formData.get("tecnico_id"));
  if (!tecnico_id) throw new Error("Selecione o técnico responsável.");
  const { data: t } = await supabase
    .from("profiles")
    .select("id, nome, email, papel, ativo")
    .eq("id", tecnico_id)
    .single();
  if (!t || !atendeCampo(t.papel) || !t.ativo) {
    throw new Error("Técnico inválido ou inativo. Cadastre em Usuários.");
  }
  return { tecnico_id: t.id, tecnico: nomeTecnico(t) };
}

function calcTotais(
  itens: ItemInput[],
  valorVisita: number,
  abaterVisita: boolean,
  desconto: number,
  acrescimo: number
) {
  return calcTotaisOs(itens, valorVisita, abaterVisita, desconto, acrescimo);
}

function lerItens(formData: FormData): ItemInput[] {
  try {
    return JSON.parse(String(formData.get("itens_json") || "[]")).filter(
      (i: ItemInput) => i.descricao && i.descricao.trim()
    );
  } catch {
    throw new Error("Lista de itens inválida. Recarregue a página e tente novamente.");
  }
}

async function resolverCliente(
  supabase: Awaited<ReturnType<typeof createClient>>,
  formData: FormData
): Promise<string> {
  const clienteId = str(formData.get("cliente_id"));
  if (clienteId) return clienteId;

  const nome = str(formData.get("novo_nome"));
  if (!nome) throw new Error("Selecione um cliente ou informe o nome do novo cliente.");

  const dados = {
    nome,
    tipo: "PF" as const,
    cpf_cnpj: str(formData.get("novo_cpf_cnpj")) ? onlyDigits(String(formData.get("novo_cpf_cnpj"))) : null,
    telefone: str(formData.get("novo_telefone")) ? onlyDigits(String(formData.get("novo_telefone"))) : null,
    email: str(formData.get("novo_email")),
    cep: str(formData.get("novo_cep")) ? onlyDigits(String(formData.get("novo_cep"))) : null,
    logradouro: str(formData.get("novo_logradouro")),
    numero: str(formData.get("novo_numero")),
    complemento: str(formData.get("novo_complemento")),
    bairro: str(formData.get("novo_bairro")),
    cidade: str(formData.get("novo_cidade")),
    uf: str(formData.get("novo_uf")),
  };

  const { data, error } = await supabase.from("clientes").insert(dados).select("id").single();
  if (error) throw new Error(error.message);
  return data!.id;
}

/** Mensagem clara para erros de permissão do banco (RLS). */
function mensagemErroOs(msg: string): string {
  const m = msg.match(/row-level security policy for table "?(\w+)"?/i);
  if (!m) return msg;
  const tabela: Record<string, string> = {
    equipamentos: "cadastrar o equipamento",
    os_equipamentos: "vincular o equipamento à OS",
    ordens_servico: "criar a ordem de serviço",
    clientes: "cadastrar o cliente",
    os_itens: "salvar os itens da OS",
  };
  return `Sem permissão para ${tabela[m[1]] ?? m[1]}. Peça ao administrador para rodar a migration 0038 no Supabase. (${m[1]})`;
}

async function criarOrdemImpl(formData: FormData) {
  const profile = await requirePermissao("ordens_criar");
  const supabase = await createClient();

  const clienteId = await resolverCliente(supabase, formData);
  const equipamentosNovos: string[] = [];
  const equipamentoIds = await resolverEquipamentosOs(
    supabase,
    clienteId,
    str(formData.get("equipamentos_json")),
    equipamentosNovos
  );
  const equipamentoId = equipamentoIds[0] ?? null;
  // Se a OS não for criada, remove os equipamentos recém-cadastrados para não ficarem soltos
  const desfazerEquipamentos = async () => {
    if (equipamentosNovos.length) {
      await supabase.from("equipamentos").delete().in("id", equipamentosNovos);
    }
  };

  const itens = lerItens(formData);
  const tipo = lerTipoAtendimento(formData);
  const valorVisita = tipo === "domicilio" ? num(formData.get("valor_visita")) : 0;
  const valorItensPrev = itens.reduce(
    (s, i) => s + Number(i.quantidade) * Number(i.valor_unitario),
    0
  );
  const abaterVisita = resolverAbaterVisita(tipo, formData, valorItensPrev);
  const desconto = num(formData.get("desconto"));
  const acrescimo = num(formData.get("acrescimo"));
  const { valorItens, custoItens, total } = calcTotais(itens, valorVisita, abaterVisita, desconto, acrescimo);

  const status = (str(formData.get("status")) as StatusOS) || (tipo === "oficina" ? "em_analise" : "em_roteiro");
  const turno = str(formData.get("turno"));
  const dataVisita = str(formData.get("data_previsao"));
  const { tecnico_id, tecnico } = await resolverTecnicoParaOs(supabase, formData, profile, tipo);

  if (tipo === "domicilio" && !dataVisita) {
    throw new Error("Informe a data da visita — ela entra automaticamente na agenda do técnico.");
  }

  const { data: os, error } = await supabase
    .from("ordens_servico")
    .insert({
      cliente_id: clienteId,
      equipamento_id: equipamentoId,
      tipo_atendimento: tipo,
      local_equipamento: tipo === "oficina" ? "oficina" : "cliente",
      status,
      defeito_relatado: str(formData.get("defeito_relatado")),
      diagnostico: str(formData.get("diagnostico")),
      servico_executado: str(formData.get("servico_executado")),
      acompanha: str(formData.get("acompanha")),
      estado_aparelho: str(formData.get("estado_aparelho")),
      tecnico_id,
      tecnico,
      prioridade: (str(formData.get("prioridade")) as never) || "normal",
      data_previsao: tipo === "domicilio" ? dataVisita : null,
      turno: tipo === "domicilio" ? (turno as never) : null,
      valor_visita: valorVisita,
      abater_visita: abaterVisita,
      desconto,
      acrescimo,
      valor_itens: valorItens,
      custo_total: custoItens,
      valor_total: total,
      forma_pagamento: str(formData.get("forma_pagamento")),
      garantia_dias: Math.round(num(formData.get("garantia_dias"))) || 90,
      observacoes: str(formData.get("observacoes")),
    })
    .select("id, numero")
    .single();

  if (error || !os) {
    await desfazerEquipamentos();
    throw new Error(mensagemErroOs(error?.message ?? "Não foi possível criar a ordem de serviço."));
  }

  if (itens.length > 0) {
    const { error: itensErr } = await supabase.from("os_itens").insert(
      itens.map((i) => ({
        os_id: os!.id,
        tipo: i.tipo,
        descricao: i.descricao,
        quantidade: Number(i.quantidade) || 1,
        valor_unitario: Number(i.valor_unitario) || 0,
        custo_unitario: Number(i.custo_unitario) || 0,
      }))
    );
    if (itensErr) throw new Error(itensErr.message);
  }

  try {
    await salvarVinculosEquipamentosOs(supabase, os!.id, equipamentoIds);
  } catch (e) {
    throw new Error(mensagemErroOs(e instanceof Error ? e.message : String(e)));
  }

  await supabase.from("os_status_historico").insert({
    os_id: os!.id,
    status: "aberta",
    observacao: "Ordem de serviço aberta",
  });

  if (tipo === "domicilio" && dataVisita && tecnico_id) {
    await sincronizarAgendamentoOs(supabase, {
      osId: os!.id,
      clienteId,
      numero: os!.numero,
      data: dataVisita,
      turno: turno || "dia",
      tecnico,
      tecnico_id,
    });
  }

  if (tecnico_id && profile.id !== tecnico_id) {
    const { data: cli } = await supabase.from("clientes").select("nome").eq("id", clienteId).single();
    notificarOsNova({
      tecnicoId: tecnico_id,
      osId: os!.id,
      numero: os!.numero,
      clienteNome: cli?.nome,
      dataVisita: tipo === "domicilio" ? dataVisita : null,
    }).catch(() => {});
  }

  revalidatePath("/ordens");
  revalidatePath("/agenda");
  revalidatePath("/campo");
  revalidatePath("/painel");
  if (tipo === "oficina") {
    redirect(`/ordens/${os!.id}?etiqueta=1`);
  }
  redirect(`/ordens/${os!.id}`);
}

async function atualizarOrdemImpl(id: string, formData: FormData) {
  const profile = await requirePermissao("ordens_editar");
  const supabase = await createClient();

  const itens = lerItens(formData);
  const tipo = lerTipoAtendimento(formData);
  const valorVisita = tipo === "domicilio" ? num(formData.get("valor_visita")) : 0;
  const valorItensPrev = itens.reduce(
    (s, i) => s + Number(i.quantidade) * Number(i.valor_unitario),
    0
  );
  const abaterVisita = resolverAbaterVisita(tipo, formData, valorItensPrev);
  const desconto = num(formData.get("desconto"));
  const acrescimo = num(formData.get("acrescimo"));
  const { valorItens, custoItens, total } = calcTotais(itens, valorVisita, abaterVisita, desconto, acrescimo);
  const { tecnico_id, tecnico } = await resolverTecnicoParaOs(supabase, formData, profile, tipo);
  const dataVisita = str(formData.get("data_previsao"));
  const turno = str(formData.get("turno"));

  const { data: osAtual } = await supabase
    .from("ordens_servico")
    .select(
      "numero, cliente_id, tecnico_id, tecnico, status, aprovado, valor_aprovado, valor_itens, valor_visita, abater_visita, desconto, acrescimo, data_previsao, turno"
    )
    .eq("id", id)
    .single();

  if (
    osAtual &&
    STATUS_OS_BLOQUEADO_EDICAO.includes(osAtual.status as never) &&
    profile.papel !== "admin"
  ) {
    throw new Error(
      "Esta ordem está finalizada e não pode ser editada. Solicite ao administrador se precisar alterar."
    );
  }

  if (osAtual) {
    assertOsAtribuida(profile, osAtual);
  }

  if (tipo === "domicilio" && !dataVisita) {
    // Depois da primeira visita a data é opcional: só preenche quem quer marcar outra
    const { count } = await supabase
      .from("agendamentos")
      .select("id", { count: "exact", head: true })
      .eq("os_id", id)
      .eq("status", "realizado");
    if (!count) {
      throw new Error("Informe a data da visita — ela entra automaticamente na agenda do técnico.");
    }
  }

  // Conferir antes de gravar: se o valor não pode mudar, nada é salvo
  if (
    osAtual &&
    orcamentoAprovadoMudou(
      { ...osAtual, aprovado: Boolean(osAtual.aprovado) },
      total
    )
  ) {
    await assertSemPagamentoParcialOs(supabase, id);
  }

  const { error } = await supabase
    .from("ordens_servico")
    .update({
      tipo_atendimento: tipo,
      defeito_relatado: str(formData.get("defeito_relatado")),
      diagnostico: str(formData.get("diagnostico")),
      servico_executado: str(formData.get("servico_executado")),
      acompanha: str(formData.get("acompanha")),
      estado_aparelho: str(formData.get("estado_aparelho")),
      tecnico_id,
      tecnico,
      prioridade: (str(formData.get("prioridade")) as never) || "normal",
      data_previsao: tipo === "domicilio" ? dataVisita : null,
      turno: tipo === "domicilio" ? (turno as never) : null,
      valor_visita: valorVisita,
      abater_visita: abaterVisita,
      desconto,
      acrescimo,
      valor_itens: valorItens,
      custo_total: custoItens,
      valor_total: total,
      forma_pagamento: str(formData.get("forma_pagamento")),
      garantia_dias: Math.round(num(formData.get("garantia_dias"))) || 90,
      observacoes: str(formData.get("observacoes")),
    })
    .eq("id", id);

  if (error) throw new Error(error.message);

  if (osAtual) {
    if (tipo === "domicilio" && dataVisita && tecnico_id) {
      await sincronizarAgendamentoOs(supabase, {
        osId: id,
        clienteId: osAtual.cliente_id,
        numero: osAtual.numero,
        data: dataVisita,
        turno: turno || "dia",
        tecnico,
        tecnico_id,
        novaVisitaSeRealizada:
          dataVisita !== osAtual.data_previsao ||
          (osAtual.turno != null && (turno || "dia") !== osAtual.turno),
      });
    } else if (tipo === "oficina") {
      await supabase.from("agendamentos").delete().eq("os_id", id);
      if (
        osAtual &&
        ["em_roteiro", "em_execucao", "cliente_ausente"].includes(osAtual.status)
      ) {
        await transicionarStatusOs(supabase, {
          osId: id,
          status: "em_analise",
          observacao: "Tipo alterado para oficina — visita domicílio removida",
          origem: "erp",
          sistema: true,
          papel: profile.papel,
        });
      }
    }

    if (tipo === "domicilio" && tecnico_id && tecnico_id !== osAtual.tecnico_id) {
      const { data: cli } = await supabase
        .from("clientes")
        .select("nome")
        .eq("id", osAtual.cliente_id)
        .single();
      notificarOsNova({
        tecnicoId: tecnico_id,
        osId: id,
        numero: osAtual.numero,
        clienteNome: cli?.nome,
        dataVisita,
      }).catch(() => {});
    }
  }

  const { error: delItensErr } = await supabase.from("os_itens").delete().eq("os_id", id);
  if (delItensErr) throw new Error(`Não foi possível atualizar itens: ${delItensErr.message}`);

  if (itens.length > 0) {
    const { error: insItensErr } = await supabase.from("os_itens").insert(
      itens.map((i) => ({
        os_id: id,
        tipo: i.tipo,
        descricao: i.descricao,
        quantidade: Number(i.quantidade) || 1,
        valor_unitario: Number(i.valor_unitario) || 0,
        custo_unitario: Number(i.custo_unitario) || 0,
      }))
    );
    if (insItensErr) throw new Error(`Não foi possível salvar itens: ${insItensErr.message}`);
  }

  if (osAtual) {
    const equipamentoIds = await resolverEquipamentosOs(
      supabase,
      osAtual.cliente_id,
      str(formData.get("equipamentos_json"))
    );
    await salvarVinculosEquipamentosOs(supabase, id, equipamentoIds);

    await requererReaprovacaoSeValoresMudaram(
      supabase,
      id,
      {
        aprovado: Boolean(osAtual.aprovado),
        valor_aprovado: osAtual.valor_aprovado != null ? Number(osAtual.valor_aprovado) : null,
        status: osAtual.status as StatusOS,
        valor_itens: Number(osAtual.valor_itens),
        valor_visita: Number(osAtual.valor_visita),
        abater_visita: Boolean(osAtual.abater_visita),
        desconto: Number(osAtual.desconto),
        acrescimo: Number(osAtual.acrescimo),
      },
      total
    );

    const { data: osPosReaprovacao } = await supabase
      .from("ordens_servico")
      .select("aprovado, status")
      .eq("id", id)
      .maybeSingle();

    if (
      osPosReaprovacao &&
      !osPosReaprovacao.aprovado &&
      deveEnviarAguardandoAprovacao({
        tipo,
        aprovado: false,
        status: osPosReaprovacao.status as StatusOS,
        valorItens,
        total,
      })
    ) {
      await transicionarStatusOs(supabase, {
        osId: id,
        status: "aguardando_aprovacao",
        observacao: "Orçamento enviado — aguardando aprovação do cliente",
        origem: "orcamento",
        sistema: true,
        papel: profile.papel,
        skipNotificacao: false,
      });
    }
  }

  const { data: osDepois } = await supabase
    .from("ordens_servico")
    .select("aprovado")
    .eq("id", id)
    .maybeSingle();

  if (osDepois?.aprovado) {
    await sincronizarFinanceiroOs(supabase, id, custoItens);
  }

  revalidatePath(`/ordens/${id}`);
  revalidatePath("/financeiro");
  revalidatePath("/dashboard");
  revalidatePath("/relatorios");
  revalidatePath("/dre");
  revalidatePath("/agenda");
  revalidatePath("/campo");
  revalidatePath("/painel");
  redirect(`/ordens/${id}`);
}

async function alterarStatusFormImpl(id: string, formData: FormData) {
  const fd = assertFormData(formData);
  const status = String(fd.get("status") || "aberta") as StatusOS;
  const observacao = str(fd.get("observacao")) || undefined;
  await alterarStatusImpl(id, status, observacao, fd);
}

async function alterarStatusImpl(
  id: string,
  status: StatusOS,
  observacao?: string,
  formData?: FormData
) {
  const profile = await requirePermissao("ordens_editar");
  const supabase = await createClient();

  const { data: osAtual } = await supabase
    .from("ordens_servico")
    .select(
      "status, tecnico_id, tecnico, aprovado, motivo_atendimento, valor_itens, valor_visita, abater_visita, desconto, acrescimo"
    )
    .eq("id", id)
    .single();
  if (!osAtual) throw new Error("OS não encontrada.");

  assertOsAtribuida(profile, osAtual);

  const fechar = status === "concluida" || status === "entregue";
  const temItens = Number(osAtual.valor_itens) > 0;
  // Concluir ou entregar com valores e sem aprovação: quem muda está confirmando que o cliente aprovou
  const aprovar =
    !osAtual.aprovado &&
    (status === "aprovada" || (fechar && temItens && !isRetornoGarantia(osAtual)));

  if (aprovar && calcValorAprovadoOs(osAtual) <= 0) {
    throw new Error("Informe os valores (serviços/peças ou visita) antes de aprovar.");
  }

  const pagamento = fechar && osAtual.status !== status ? await conferirPagamentoFechamento(supabase, id, formData) : null;

  // Cancelada, ausente ou finalizada: reabre antes de aprovar ou de lançar no financeiro
  if (
    (aprovar && !STATUS_EQUIPE_PODE_APROVAR.includes(osAtual.status)) ||
    (osAtual.status === "cancelada" && fechar && (temItens || osAtual.aprovado))
  ) {
    await transicionarStatusOs(supabase, {
      osId: id,
      status: "em_analise",
      observacao: "Reaberta para mudar o status",
      origem: "erp",
      papel: profile.papel,
      skipNotificacao: true,
    });
  }

  if (aprovar) {
    const result = await executarAprovacaoOs(supabase, {
      osId: id,
      obs: observacao ?? null,
      origem: "erp",
    });
    if (!result.ok) throw new Error(result.erro);

    if (status === "aprovada") {
      // Com visita marcada ou em andamento a aprovação não muda o status: aplica o escolhido
      if (["em_roteiro", "em_execucao", "aguardando_peca"].includes(osAtual.status)) {
        await transicionarStatusOs(supabase, {
          osId: id,
          status: "aprovada",
          observacao,
          origem: "erp",
          papel: profile.papel,
        });
      }

      revalidatePath("/financeiro");
      revalidatePath("/dashboard");
      revalidatePath("/dre");
      revalidatePath("/relatorios");
      revalidatePath("/financeiro/fluxo");
      revalidatePath(`/ordens/${id}`);
      revalidatePath("/ordens");
      revalidatePath("/agenda");
      revalidatePath("/campo");
      revalidatePath("/painel");
      return;
    }
  }

  const result = await transicionarStatusOs(supabase, {
    osId: id,
    status,
    observacao,
    origem: "erp",
    papel: profile.papel,
  });

  if (
    result.mudou &&
    status === "aguardando_peca" &&
    osAtual.aprovado &&
    formData?.get("registrar_pagamento_peca") === "on"
  ) {
    const valor = parseNumForm(formData.get("valor_recebido"));
    if (valor > 0) {
      const { garantirReceitaOs } = await import("@/lib/os-pagamentos");
      await garantirReceitaOs(supabase, id);

      await registrarPagamentoReceitaOsCheckout(
        supabase,
        id,
        valor,
        str(formData.get("forma_pagamento")),
        "Pagamento recebido no pedido de peça",
        "sinal"
      );

      revalidatePath("/financeiro");
      revalidatePath("/dashboard");
      revalidatePath("/dre");
      revalidatePath("/relatorios");
      revalidatePath("/financeiro/fluxo");
    }
  }

  if (pagamento) await registrarPagamentoFechamento(supabase, id, pagamento);

  if (result.mudou && (status === "cancelada" || fechar)) {
    revalidatePath("/financeiro");
    revalidatePath("/dashboard");
    revalidatePath("/dre");
    revalidatePath("/relatorios");
    revalidatePath("/financeiro/fluxo");
  }

  revalidatePath(`/ordens/${id}`);
  revalidatePath("/ordens");
  revalidatePath("/agenda");
  revalidatePath("/campo");
  revalidatePath("/painel");
}

/** "O cliente pagou?" ao concluir ou entregar: confere antes de mudar o status. */
async function conferirPagamentoFechamento(supabase: Awaited<ReturnType<typeof createClient>>, osId: string, fd?: FormData) {
  if (!["tudo", "parte"].includes(String(fd?.get("cliente_pagou")))) return null;
  const { data: os } = await supabase
    .from("ordens_servico")
    .select("id, valor_itens, valor_visita, abater_visita, desconto, acrescimo, aprovado, motivo_atendimento")
    .eq("id", osId)
    .single();
  if (!os) throw new Error("OS não encontrada.");
  if (isRetornoGarantia(os)) throw new Error("No retorno em garantia, registre o valor em Registrar pagamento.");
  const { resumoFinanceiroOsCompleto } = await import("@/lib/os-pagamentos");
  const { saldoFechamento, soVisita, valorPago } = await resumoFinanceiroOsCompleto(supabase, os);
  const pagamento = lerPagamentoFechamento(fd, saldoFechamento);
  if (!pagamento || !soVisita) return pagamento;

  // Só visita: a OS só conclui com a visita paga, então ela entra no financeiro antes
  if (pagamento.valor + 0.004 < saldoFechamento) {
    throw new Error("Esta OS só tem a visita. Para concluir, a visita precisa estar paga por inteiro.");
  }
  const { registrarReceitaVisitaCheckout } = await import("@/lib/os-financeiro");
  const ok = await registrarReceitaVisitaCheckout(supabase, osId, valorPago + saldoFechamento, pagamento.forma, pagamento.data);
  if (!ok) throw new Error("Não foi possível registrar a visita paga no financeiro.");
  return null;
}

/** Depois do status mudado (a receita já existe no financeiro). */
async function registrarPagamentoFechamento(supabase: Awaited<ReturnType<typeof createClient>>, osId: string, p: PagamentoFechamento) {
  const { registrarPagamentoOsComHistorico } = await import("@/lib/os-pagamentos");
  try {
    await registrarPagamentoOsComHistorico(supabase, {
      osId,
      valor: p.valor,
      tipo: "saldo",
      formaPagamento: p.forma,
      dataPagamento: p.data,
      observacao: "Recebido ao concluir ou entregar a OS",
    });
  } catch (err) {
    revalidatePath(`/ordens/${osId}`);
    throw new Error(
      `O status mudou, mas o pagamento não foi registrado. Use "Registrar pagamento" na OS. ${err instanceof Error ? err.message : ""}`
    );
  }
}

// Lança a OS no financeiro: receita (valor total) + custo (despesa pendente).
async function lancarFinanceiroImpl(id: string, formData: FormData) {
  await requirePermissao("financeiro");
  const supabase = await createClient();

  const { data: os } = await supabase
    .from("ordens_servico")
    .select(
      "id, numero, cliente_id, status, aprovado, tipo_atendimento, valor_itens, valor_visita, abater_visita, desconto, acrescimo, valor_total, custo_total, forma_pagamento"
    )
    .eq("id", id)
    .single();
  if (!os) throw new Error("OS não encontrada.");
  if (os.status === "cancelada") throw new Error("Não é possível lançar financeiro de OS cancelada.");

  if (
    os.tipo_atendimento === "domicilio" &&
    !os.aprovado &&
    Number(os.valor_itens) > 0
  ) {
    throw new Error(
      "Ordem domicílio com orçamento precisa de aprovação do cliente antes de lançar no financeiro."
    );
  }

  if (await temLancamentoAtivoOs(supabase, id)) {
    throw new Error("Esta OS já possui receita financeira. Edite os valores na OS para sincronizar.");
  }

  const valorFaturamento = calcReceitaFaturamentoOs(
    Number(os.valor_itens),
    Number(os.valor_visita),
    os.abater_visita,
    Number(os.desconto),
    Number(os.acrescimo)
  );
  const saldoCliente = calcValorTotalCliente(
    Number(os.valor_itens),
    Number(os.valor_visita),
    os.abater_visita,
    Number(os.desconto),
    Number(os.acrescimo)
  );

  const status = formData.get("status_pagamento") === "pago" ? "pago" : "pendente";
  const dataVencimento = str(formData.get("data_vencimento"));
  const formaPagamento = str(formData.get("forma_pagamento")) || os.forma_pagamento;
  const numeroFmt = `OS-${String(os.numero).padStart(5, "0")}`;
  const hoje = hojeYmdLocal();

  const [{ data: catReceita }, { data: catCusto }] = await Promise.all([
    supabase.from("categorias_financeiras").select("id").eq("nome", "Serviços de assistência técnica").limit(1).single(),
    supabase.from("categorias_financeiras").select("id").eq("nome", "Compra de peças").limit(1).single(),
  ]);

  const jaPago = status === "pago";
  const lancamentos: InsertDe<"lancamentos_financeiros">[] = [
    {
      tipo: "receita",
      descricao: `Receita ${numeroFmt}`,
      categoria_id: catReceita?.id ?? null,
      os_id: os.id,
      cliente_id: os.cliente_id,
      valor: valorFaturamento,
      valor_pago: jaPago ? valorFaturamento : 0,
      valor_liquido: jaPago ? valorFaturamento : null,
      data_competencia: hoje,
      data_vencimento: dataVencimento || hoje,
      data_pagamento: jaPago ? hoje : null,
      status,
      forma_pagamento: formaPagamento,
    },
  ];

  if (valorFaturamento <= 0) throw new Error("Valor da receita deve ser maior que zero.");

  if (saldoCliente !== Number(os.valor_total)) {
    await supabase.from("ordens_servico").update({ valor_total: saldoCliente }).eq("id", id);
  }

  // Custo da OS -> despesa sempre pendente (cliente pagar ≠ fornecedor pago)
  if (Number(os.custo_total) > 0) {
    const custo = Number(os.custo_total);
    lancamentos.push({
      tipo: "despesa",
      descricao: `Custo ${numeroFmt}`,
      categoria_id: catCusto?.id ?? null,
      os_id: os.id,
      cliente_id: os.cliente_id,
      valor: custo,
      valor_pago: 0,
      data_competencia: hoje,
      data_vencimento: hoje,
      status: "pendente",
      forma_pagamento: formaPagamento,
      observacoes: "Custo de peças/serviços da OS — pagar ao fornecedor separadamente",
    });
  }

  const { error } = await supabase.from("lancamentos_financeiros").insert(lancamentos);
  if (error) throw new Error(error.message);

  revalidatePath(`/ordens/${id}`);
  revalidatePath("/financeiro");
  revalidatePath("/dashboard");
  revalidatePath("/relatorios");
  revalidatePath("/dre");
  revalidatePath("/financeiro/fluxo");
  redirect(`/ordens/${id}`);
}

async function aprovarOrcamentoComAssinaturaImpl(
  id: string,
  assinatura: string | null,
  obs: string | null
) {
  const profile = await requirePermissao("ordens_editar");
  const supabase = await createClient();

  if (profile.papel === "tecnico") {
    const { data: os } = await supabase
      .from("ordens_servico")
      .select("tecnico_id, tecnico")
      .eq("id", id)
      .single();
    if (!os) throw new Error("Ordem não encontrada.");
    assertOsAtribuida(profile, os);
  }

  const result = await executarAprovacaoOs(supabase, {
    osId: id,
    assinatura,
    obs,
    origem: profile.papel === "tecnico" ? "técnico no local" : "ERP",
  });

  if (!result.ok) throw new Error(result.erro);

  revalidatePath(`/ordens/${id}`);
  revalidatePath("/ordens");
  revalidatePath("/financeiro");
  revalidatePath("/dashboard");
  revalidatePath("/campo");
  revalidatePath("/agenda");
  revalidatePath("/painel");
}

async function salvarAssinaturaImpl(id: string, dataUrl: string) {
  const profile = await requirePermissao("ordens_editar");
  const supabase = await createClient();

  if (profile.papel === "tecnico") {
    const { data: os } = await supabase
      .from("ordens_servico")
      .select("tecnico_id, tecnico")
      .eq("id", id)
      .single();
    if (!os) throw new Error("Ordem não encontrada.");
    const nome = nomeTecnico(profile);
    const atribuido =
      os.tecnico_id === profile.id ||
      (os.tecnico?.toLowerCase().includes(nome.toLowerCase()) ?? false);
    if (!atribuido) throw new Error("Esta ordem não está atribuída a você.");
  }

  const { error } = await supabase
    .from("ordens_servico")
    .update({ assinatura_cliente: dataUrl })
    .eq("id", id);
  if (error) throw new Error(error.message);
  revalidatePath(`/ordens/${id}`);
  revalidatePath("/imprimir/os/" + id);
}

async function salvarAssinaturaTecnicoImpl(id: string, dataUrl: string) {
  const profile = await requirePermissao("ordens_editar");
  const supabase = await createClient();

  if (profile.papel === "tecnico") {
    const { data: os } = await supabase
      .from("ordens_servico")
      .select("tecnico_id, tecnico")
      .eq("id", id)
      .single();
    if (!os) throw new Error("Ordem não encontrada.");
    assertOsAtribuida(profile, os);
  }

  const { error } = await supabase
    .from("ordens_servico")
    .update({ assinatura_tecnico: dataUrl })
    .eq("id", id);
  if (error) throw new Error(error.message);
  revalidatePath(`/ordens/${id}`);
  revalidatePath("/imprimir/os/" + id);
}

async function registrarClienteAusenteImpl(id: string, formData: FormData) {
  const profile = await requirePermissao("ordens_editar");
  const supabase = await createClient();

  const observacao = str(formData.get("observacao"));
  const fotoUrl = str(formData.get("foto_url"));
  const fotoPath = str(formData.get("foto_path"));

  const { data: osAtual } = await supabase
    .from("ordens_servico")
    .select("assinatura_tecnico, tecnico_id, tecnico")
    .eq("id", id)
    .single();
  if (!osAtual?.assinatura_tecnico) {
    throw new Error("O técnico deve assinar a ordem de serviço antes de registrar cliente ausente.");
  }
  if (profile.papel === "tecnico") {
    assertOsAtribuida(profile, osAtual);
  }
  if (!fotoUrl) throw new Error("Foto comprobatória é obrigatória.");

  const agora = new Date().toISOString();

  await supabase.from("os_anexos").insert({
    os_id: id,
    url: fotoUrl,
    path: fotoPath || "",
    momento: "cliente_ausente",
    descricao: observacao || "Cliente ausente — foto comprobatória",
  });

  await transicionarStatusOs(supabase, {
    osId: id,
    status: "cliente_ausente",
    observacao:
      observacao || `Cliente ausente — registrado por ${nomeTecnico(profile)}`,
    origem: "cliente-ausente",
    sistema: true,
    papel: profile.papel,
    skipNotificacao: true,
    extras: {
      observacao_cliente_ausente: observacao,
      cliente_ausente_registrado_at: agora,
    },
  });

  const [{ data: osInfo }, { data: cli }] = await Promise.all([
    supabase.from("ordens_servico").select("numero").eq("id", id).single(),
    supabase.from("ordens_servico").select("clientes(nome)").eq("id", id).single(),
  ]);
  const clienteNome = cli?.clientes?.nome as string | undefined;
  notificarClienteAusente({
    osId: id,
    numero: osInfo?.numero ?? 0,
    clienteNome,
    tecnicoNome: nomeTecnico(profile),
  }).catch(() => {});

  revalidatePath(`/ordens/${id}`);
  revalidatePath("/ordens");
  revalidatePath("/campo");
  revalidatePath("/agenda");
  revalidatePath("/imprimir/os/" + id);
}

/** Abre nova OS de retorno em garantia vinculada à original (dentro do prazo). */
async function abrirRetornoGarantiaImpl(osOrigemId: string, formData: FormData) {
  await requirePermissao("ordens_editar");
  const supabase = await createClient();

  const { data: origem } = await supabase
    .from("ordens_servico")
    .select(
      "id, numero, cliente_id, equipamento_id, tipo_atendimento, tecnico, tecnico_id, forma_pagamento, garantia_dias, data_conclusao, status, motivo_atendimento, defeito_relatado, diagnostico, servico_executado"
    )
    .eq("id", osOrigemId)
    .single();

  if (!origem) throw new Error("OS original não encontrada.");

  const check = podeAbrirRetornoGarantia(origem);
  if (!check.ok) throw new Error(check.motivo || "Não é possível abrir retorno em garantia.");

  const { data: retornoAberto } = await supabase
    .from("ordens_servico")
    .select("id, numero")
    .eq("os_origem_id", osOrigemId)
    .in("status", [
      "aberta",
      "em_analise",
      "aguardando_aprovacao",
      "aprovada",
      "em_roteiro",
      "em_execucao",
      "aguardando_peca",
      "cliente_ausente",
      "garantia",
    ])
    .maybeSingle();

  if (retornoAberto) {
    throw new Error(
      `Já existe retorno em aberto: OS-${String(retornoAberto.numero).padStart(5, "0")}.`
    );
  }

  const dataVisita = str(formData.get("data_previsao")) || hojeYmdLocal();
  const turno = (str(formData.get("turno")) || "manha") as "manha" | "tarde" | "dia";
  const defeito = str(formData.get("defeito_relatado")) || origem.defeito_relatado || "Retorno em garantia";
  const obsExtra = str(formData.get("observacoes"));
  const numeroFmt = `OS-${String(origem.numero).padStart(5, "0")}`;

  const { data: nova, error } = await supabase
    .from("ordens_servico")
    .insert({
      cliente_id: origem.cliente_id,
      equipamento_id: origem.equipamento_id,
      tipo_atendimento: origem.tipo_atendimento,
      local_equipamento: origem.tipo_atendimento === "oficina" ? "oficina" : "cliente",
      motivo_atendimento: "retorno_garantia",
      os_origem_id: origem.id,
      // Já nasce aprovado (sem custo): na oficina segue direto para o reparo
      status: origem.tipo_atendimento === "domicilio" ? "em_roteiro" : "aprovada",
      defeito_relatado: defeito,
      diagnostico: origem.diagnostico,
      servico_executado: null,
      tecnico_id: origem.tecnico_id,
      tecnico: origem.tecnico,
      prioridade: "alta",
      data_previsao: origem.tipo_atendimento === "domicilio" ? dataVisita : null,
      turno: origem.tipo_atendimento === "domicilio" ? turno : null,
      valor_visita: 0,
      abater_visita: false,
      desconto: 0,
      acrescimo: 0,
      valor_itens: 0,
      custo_total: 0,
      valor_total: 0,
      valor_aprovado: 0,
      aprovado: true,
      data_aprovacao: new Date().toISOString(),
      forma_pagamento: origem.forma_pagamento,
      garantia_dias: origem.garantia_dias,
      observacoes: obsExtra || `Retorno em garantia da ${numeroFmt}`,
    })
    .select("id, numero")
    .single();

  if (error) throw new Error(error.message);

  await supabase.from("os_status_historico").insert({
    os_id: nova!.id,
    status: origem.tipo_atendimento === "domicilio" ? "em_roteiro" : "aprovada",
    observacao: `Retorno em garantia aberto — referência ${numeroFmt}`,
  });

  if (origem.tipo_atendimento === "domicilio" && origem.tecnico_id) {
    await sincronizarAgendamentoOs(supabase, {
      osId: nova!.id,
      clienteId: origem.cliente_id,
      numero: nova!.numero,
      data: dataVisita,
      turno,
      tecnico: origem.tecnico || "",
      tecnico_id: origem.tecnico_id,
    });
  }

  await transicionarStatusOs(supabase, {
    osId: origem.id,
    status: "garantia",
    observacao: `Retorno em garantia aberto — nova OS ${nova!.numero}`,
    origem: "retorno-garantia",
    sistema: true,
    papel: "admin",
    skipNotificacao: true,
  });

  revalidatePath(`/ordens/${osOrigemId}`);
  revalidatePath("/ordens");
  revalidatePath("/agenda");
  revalidatePath("/campo");
  revalidatePath("/painel");
  revalidatePath("/financeiro");
  redirect(`/ordens/${nova!.id}/editar`);
}

/** Data informada no formulário (pagamento recebido em outro dia); nunca no futuro. */
function dataPagamentoForm(v: string | null): string | null {
  if (!v || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return null;
  if (v > hojeYmdLocal()) throw new Error("A data do pagamento não pode ser no futuro.");
  return v;
}

async function registrarPagamentoOsImpl(osId: string, formData: FormData) {
  await requirePermissao("ordens");
  const fd = assertFormData(formData);
  const supabase = await createClient();

  const { data: os } = await supabase
    .from("ordens_servico")
    .select("id, aprovado, status, motivo_atendimento")
    .eq("id", osId)
    .single();

  if (!os) throw new Error("Ordem não encontrada.");
  if (os.status === "cancelada") throw new Error("OS cancelada.");
  const valor = parseNumForm(fd.get("valor"));
  if (valor <= 0) throw new Error("Informe um valor maior que zero.");

  const tipoRaw = String(fd.get("tipo") || "sinal");
  const tipo = (["visita", "sinal", "saldo", "parcial", "outro"].includes(tipoRaw)
    ? tipoRaw
    : "sinal") as "visita" | "sinal" | "saldo" | "parcial" | "outro";

  if (tipo === "sinal" && !os.aprovado) {
    throw new Error("Registre o sinal somente após a aprovação do orçamento pelo cliente.");
  }

  const { registrarPagamentoOsComHistorico } = await import("@/lib/os-pagamentos");
  const retorno = os.motivo_atendimento === "retorno_garantia";
  if (retorno) await garantirReceitaRetornoGarantia(supabase, osId, valor);
  await registrarPagamentoOsComHistorico(supabase, {
    osId,
    valor,
    tipo,
    garantirReceita: !retorno,
    formaPagamento: str(fd.get("forma_pagamento")),
    observacao: str(fd.get("observacao")) ?? undefined,
    dataPagamento: dataPagamentoForm(str(fd.get("data_pagamento"))),
  });

  revalidatePath(`/ordens/${osId}`);
  revalidatePath("/financeiro");
  revalidatePath("/campo");
  revalidatePath("/dashboard");
}

async function excluirOrdemImpl(id: string) {
  await requirePermissao("ordens_excluir");
  const supabase = await createClient();

  const { data: os } = await supabase
    .from("ordens_servico")
    .select("numero")
    .eq("id", id)
    .single();

  const fotos = await caminhosFotosOs(supabase, id);
  await limparDadosVinculadosOs(supabase, id, os?.numero);

  const { error } = await supabase.from("ordens_servico").delete().eq("id", id);
  if (error) throw new Error(error.message);
  // Por último: se algo acima falhar, a OS continua com as fotos
  await removerFotosStorage(supabase, fotos);

  revalidatePath("/ordens");
  revalidatePath("/financeiro");
  revalidatePath("/agenda");
  revalidatePath("/campo");
  revalidatePath("/dashboard");
  revalidatePath("/painel");
  redirect("/ordens");
}

// ===================== Wrappers seguros (ActionResult) =====================

export async function criarOrdem(formData: FormData): Promise<ActionResult> {
  return safeAction(() => criarOrdemImpl(formData));
}

export async function atualizarOrdem(
  id: string,
  formData: FormData
): Promise<ActionResult> {
  return safeAction(() => atualizarOrdemImpl(id, formData));
}

export async function alterarStatusForm(
  id: string,
  formData: FormData
): Promise<ActionResult> {
  return safeAction(() => alterarStatusFormImpl(id, formData));
}

export async function alterarStatus(
  id: string,
  status: StatusOS,
  observacao?: string
): Promise<ActionResult> {
  return safeAction(() => alterarStatusImpl(id, status, observacao));
}

export async function lancarFinanceiro(
  id: string,
  formData: FormData
): Promise<ActionResult> {
  return safeAction(() => lancarFinanceiroImpl(id, formData));
}

export async function aprovarOrcamentoComAssinatura(
  id: string,
  assinatura: string | null,
  obs: string | null
): Promise<ActionResult> {
  return safeAction(() => aprovarOrcamentoComAssinaturaImpl(id, assinatura, obs));
}

export async function salvarAssinatura(
  id: string,
  dataUrl: string
): Promise<ActionResult> {
  return safeAction(() => salvarAssinaturaImpl(id, dataUrl));
}

export async function salvarAssinaturaTecnico(
  id: string,
  dataUrl: string
): Promise<ActionResult> {
  return safeAction(() => salvarAssinaturaTecnicoImpl(id, dataUrl));
}

export async function registrarClienteAusente(
  id: string,
  formData: FormData
): Promise<ActionResult> {
  return safeAction(() => registrarClienteAusenteImpl(id, formData));
}

export async function abrirRetornoGarantia(
  osOrigemId: string,
  formData: FormData
): Promise<ActionResult> {
  return safeAction(() => abrirRetornoGarantiaImpl(osOrigemId, formData));
}

export async function registrarPagamentoOs(
  osId: string,
  formData: FormData
): Promise<ActionResult> {
  return safeAction(() => registrarPagamentoOsImpl(osId, formData));
}

export async function excluirOrdem(id: string): Promise<ActionResult> {
  return safeAction(() => excluirOrdemImpl(id));
}

// ===================== LINHA DO TEMPO (ETAPAS) =====================

async function registrarEtapaOsImpl(osId: string, formData: FormData) {
  const profile = await requirePermissao("ordens");
  const fd = assertFormData(formData);
  const supabase = await createClient();

  const { data: os } = await supabase
    .from("ordens_servico")
    .select("tecnico_id, tecnico")
    .eq("id", osId)
    .single();
  if (!os) throw new Error("Ordem não encontrada.");
  assertOsAtribuida(profile, os);

  const etapa = String(fd.get("etapa") || "") as EtapaOs;
  if (!ORDEM_ETAPAS.includes(etapa)) throw new Error("Etapa inválida.");
  const previsao = str(fd.get("previsao"));
  if (previsao && !/^\d{4}-\d{2}-\d{2}$/.test(previsao)) throw new Error("Data prevista inválida.");

  const fecha = etapa === "pronto" || etapa === "entregue";
  const pagamento = fecha ? await conferirPagamentoFechamento(supabase, osId, fd) : null;

  const r = await aplicarEtapaOs(supabase, {
    osId,
    etapa,
    observacao: str(fd.get("observacao")),
    previsao,
    origem: profile.papel === "tecnico" ? "técnico" : "ERP",
  });
  if (pagamento) await registrarPagamentoFechamento(supabase, osId, pagamento);

  revalidatePath(`/ordens/${osId}`);
  revalidatePath("/ordens");
  revalidatePath("/painel");
  revalidatePath("/campo");
  revalidatePath("/agenda");
  if (r.status === "concluida" || r.status === "entregue") {
    revalidatePath("/financeiro");
    revalidatePath("/resultados");
    revalidatePath("/dashboard");
  }
}

export async function registrarEtapaOs(osId: string, formData: FormData): Promise<ActionResult> {
  return safeAction(() => registrarEtapaOsImpl(osId, formData));
}

/** Agenda a devolução (entrega) do aparelho que está pronto na oficina. */
async function agendarDevolucaoOsImpl(osId: string, formData: FormData) {
  const profile = await requirePermissao("agenda_criar");
  const fd = assertFormData(formData);
  const supabase = await createClient();

  const data = str(fd.get("data"));
  if (!data || !/^\d{4}-\d{2}-\d{2}$/.test(data)) throw new Error("Informe a data da entrega.");
  if (data < hojeYmdLocal()) throw new Error("A data da entrega não pode ser no passado.");
  const turno = (["manha", "tarde", "dia"].includes(String(fd.get("turno"))) ? String(fd.get("turno")) : "dia") as "manha" | "tarde" | "dia";

  const { data: os } = await supabase
    .from("ordens_servico")
    .select("numero, cliente_id, tecnico, tecnico_id, clientes(nome, logradouro, numero, complemento, bairro, cidade, uf)")
    .eq("id", osId)
    .single();
  if (!os) throw new Error("Ordem não encontrada.");
  assertOsAtribuida(profile, os);

  const cli = (os as unknown as { clientes?: Record<string, string | null> | null }).clientes;
  const endereco = cli
    ? [cli.logradouro, cli.numero, cli.complemento, cli.bairro, cli.cidade && `${cli.cidade}/${cli.uf ?? ""}`].filter(Boolean).join(", ")
    : null;
  const { horarioTurno } = await import("@/lib/turnos");
  const { inicio, fim } = horarioTurno(turno);

  const { error } = await supabase.from("agendamentos").insert({
    os_id: osId,
    cliente_id: os.cliente_id,
    titulo: `Entrega OS-${String(os.numero).padStart(5, "0")}${cli?.nome ? ` - ${cli.nome}` : ""}`,
    tipo: "entrega",
    turno,
    data,
    hora_inicio: inicio,
    hora_fim: fim,
    tecnico: os.tecnico,
    tecnico_id: os.tecnico_id,
    endereco,
    status: "agendado",
  } as never);
  if (error) throw new Error(error.message);

  revalidatePath(`/ordens/${osId}`);
  revalidatePath("/agenda");
  revalidatePath("/campo");
}

export async function agendarDevolucaoOs(osId: string, formData: FormData): Promise<ActionResult> {
  return safeAction(() => agendarDevolucaoOsImpl(osId, formData));
}
