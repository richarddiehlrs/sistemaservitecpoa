import type { SupabaseClient } from "@supabase/supabase-js";
import type { Papel } from "@/lib/permissoes";
import { sincronizarAgendaStatusOs } from "@/lib/agenda-os";
import { cancelarLancamentosOs, sincronizarFinanceiroConclusaoOs } from "@/lib/os-financeiro";
import { notificarMudancaStatusOs, notificarWhatsAppClienteSugerido } from "@/lib/notificacoes";
import { eventoAutoPorStatus } from "@/lib/mensagens-cliente";
import { validarTransicaoStatus } from "@/lib/transicao-status";
import type { Database, StatusOS, UpdateDe } from "@/types/database";

type Db = SupabaseClient<Database>;

const NOTIFICAR_STATUS: StatusOS[] = [
  "aguardando_aprovacao",
  "aguardando_peca",
  "aprovada",
  "em_roteiro",
  "em_execucao",
  "concluida",
  "entregue",
];

export type TransicaoOsOpts = {
  osId: string;
  status: StatusOS;
  observacao?: string | null;
  origem?: string;
  skipNotificacao?: boolean;
  skipFinanceiro?: boolean;
  /** Pula validação da matriz (check-in, check-out, portal interno). */
  sistema?: boolean;
  papel?: Papel;
  extras?: UpdateDe<"ordens_servico">;
};

/** Único ponto de mudança de status — histórico, agenda, financeiro e notificações. */
export async function transicionarStatusOs(supabase: Db, opts: TransicaoOsOpts) {
  const { data: osAntes } = await supabase
    .from("ordens_servico")
    .select("numero, status, tecnico_id, aprovado, local_equipamento, data_conclusao, clientes(nome)")
    .eq("id", opts.osId)
    .single();

  if (!osAntes) throw new Error("OS não encontrada.");
  if (osAntes.status === opts.status) return { mudou: false as const };

  if (opts.papel) {
    validarTransicaoStatus(osAntes.status as StatusOS, opts.status, {
      sistema: opts.sistema,
    });
  } else if (opts.sistema) {
    validarTransicaoStatus(osAntes.status as StatusOS, opts.status, {
      sistema: true,
    });
  } else {
    throw new Error("Transição de status requer papel do operador ou flag sistema.");
  }

  const FECHADOS: StatusOS[] = ["concluida", "entregue"];
  const de = osAntes.status as StatusOS;
  const fechando = FECHADOS.includes(opts.status) && !FECHADOS.includes(de);
  const reabrindo = FECHADOS.includes(de) && !FECHADOS.includes(opts.status) && opts.status !== "garantia";

  // Concluir (ou entregar direto) lança/atualiza a receita — idempotente (1 receita ativa por OS)
  if (fechando && !opts.skipFinanceiro) {
    try {
      await sincronizarFinanceiroConclusaoOs(
        supabase,
        opts.osId,
        opts.observacao ?? "Serviço concluído — receita registrada"
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : "";
      if (msg.includes("Não foi possível concluir")) throw err;
      throw new Error(
        msg ||
          "Não foi possível concluir a OS no financeiro. Verifique o orçamento e os pagamentos registrados."
      );
    }
  }

  const update: UpdateDe<"ordens_servico"> = { status: opts.status, ...opts.extras };

  // Já fechada (ou original em garantia): mantém a data, para o serviço não trocar de mês no faturamento
  const manterConclusao = Boolean(osAntes.data_conclusao) && (FECHADOS.includes(de) || de === "garantia");
  if (opts.status === "concluida" && !manterConclusao) update.data_conclusao = new Date().toISOString();
  if (opts.status === "entregue") {
    update.data_entrega = new Date().toISOString();
    if (!manterConclusao) {
      update.data_conclusao = new Date().toISOString();
    }
    const local = osAntes.local_equipamento;
    if (local === "oficina" || local === "transito") update.local_equipamento = "entregue";
  }
  // Reabrir: sai do faturamento até ser concluída de novo (pagamentos ficam)
  if (reabrindo) {
    update.data_conclusao = null;
    update.data_entrega = null;
  }

  const { error } = await supabase.from("ordens_servico").update(update).eq("id", opts.osId);
  if (error) throw new Error(error.message);

  const obsHistorico =
    opts.observacao ||
    (opts.origem ? `Atualizado via ${opts.origem}` : null);

  const { error: histErr } = await supabase.from("os_status_historico").insert({
    os_id: opts.osId,
    status: opts.status,
    observacao: obsHistorico,
  });
  if (histErr) throw new Error(histErr.message);

  await sincronizarAgendaStatusOs(supabase, opts.osId, opts.status);

  if (opts.status === "cancelada") {
    await cancelarLancamentosOs(supabase, opts.osId);
  }

  // Reativar OS cancelada com orçamento aprovado: receita volta a ficar a receber.
  // criarReceitaPendenteOs reaproveita a receita ativa (com pagamentos) — não duplica.
  if (de === "cancelada" && opts.status !== "cancelada" && osAntes.aprovado) {
    const { criarReceitaPendenteOs } = await import("@/lib/os-financeiro");
    await criarReceitaPendenteOs(supabase, opts.osId);
  }

  if (
    !opts.skipNotificacao &&
    NOTIFICAR_STATUS.includes(opts.status)
  ) {
    const clienteNome = osAntes.clientes?.nome as string | undefined;
    notificarMudancaStatusOs({
      osId: opts.osId,
      numero: osAntes.numero,
      status: opts.status,
      clienteNome,
      tecnicoId: osAntes.tecnico_id,
    }).catch(() => {});

    const evento = eventoAutoPorStatus(opts.status);
    if (evento) {
      notificarWhatsAppClienteSugerido({
        osId: opts.osId,
        numero: osAntes.numero,
        clienteNome,
        evento,
      }).catch(() => {});
    }
  }

  return { mudou: true as const, anterior: osAntes.status };
}

/** Registra observação no histórico sem mudar o status. */
export async function registrarHistoricoOs(
  supabase: Db,
  osId: string,
  statusAtual: StatusOS,
  observacao: string
) {
  await supabase.from("os_status_historico").insert({
    os_id: osId,
    status: statusAtual,
    observacao,
  });
}
