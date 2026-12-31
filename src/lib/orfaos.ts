import type { createClient } from "@/lib/supabase/server";

type Supabase = Awaited<ReturnType<typeof createClient>>;

/**
 * Visitas e lançamentos que sobraram de uma OS excluída.
 * Ao excluir a OS, o banco esvazia o os_id (on delete set null). Por isso órfão é
 * só o registro sem os_id com título/descrição de OS: quem tem os_id aponta sempre
 * para uma OS que existe, e nunca pode ser apagado por esta limpeza.
 */
const TITULO_VISITA_OS = "%Visita OS-%";
const DESCRICAO_LANCAMENTO_OS = "descricao.ilike.Receita OS-%,descricao.ilike.Custo OS-%";

export async function listarOrfaos(supabase: Supabase) {
  const [ag, lanc] = await Promise.all([
    supabase
      .from("agendamentos")
      .select("id, titulo, data, status, tecnico")
      .is("os_id", null)
      .ilike("titulo", TITULO_VISITA_OS)
      .order("data", { ascending: false }),
    supabase
      .from("lancamentos_financeiros")
      .select("id, descricao, tipo, valor, status, data_competencia")
      .is("os_id", null)
      .or(DESCRICAO_LANCAMENTO_OS)
      .order("data_competencia", { ascending: false }),
  ]);
  const erro = ag.error || lanc.error;
  if (erro) throw new Error(erro.message);
  return { agendamentos: ag.data ?? [], lancamentos: lanc.data ?? [] };
}

/** Exclui visitas órfãs: todas, ou só a do id. Os filtros valem nos dois casos. */
export async function excluirAgendamentosOrfaos(supabase: Supabase, id?: string) {
  let q = supabase.from("agendamentos").delete().is("os_id", null).ilike("titulo", TITULO_VISITA_OS);
  if (id) q = q.eq("id", id);
  const { error } = await q;
  if (error) throw new Error(error.message);
}

/** Exclui lançamentos órfãos: todos, ou só o do id. Os filtros valem nos dois casos. */
export async function excluirLancamentosOrfaos(supabase: Supabase, id?: string) {
  let q = supabase
    .from("lancamentos_financeiros")
    .delete()
    .is("os_id", null)
    .or(DESCRICAO_LANCAMENTO_OS);
  if (id) q = q.eq("id", id);
  const { error } = await q;
  if (error) throw new Error(error.message);
}
