import type { createClient } from "@/lib/supabase/server";

type Supabase = Awaited<ReturnType<typeof createClient>>;

/** Caminhos das fotos da OS. Ler antes de excluir a OS: os registros somem com ela. */
export async function caminhosFotosOs(supabase: Supabase, osId: string): Promise<string[]> {
  const { data: anexos, error } = await supabase.from("os_anexos").select("path").eq("os_id", osId);
  if (error) throw new Error(`Erro ao listar fotos: ${error.message}`);
  return (anexos ?? []).map((a) => a.path).filter((p): p is string => Boolean(p?.trim()));
}

/** Apaga os arquivos. Só chamar depois que a exclusão no banco deu certo: não há como desfazer. */
export async function removerFotosStorage(supabase: Supabase, paths: string[]) {
  if (paths.length > 0) await supabase.storage.from("os-fotos").remove(paths);
}

/** Remove agenda e financeiro antes de excluir a OS. */
export async function limparDadosVinculadosOs(
  supabase: Supabase,
  osId: string,
  numero?: number | null
) {
  const { error: errLanc } = await supabase
    .from("lancamentos_financeiros")
    .delete()
    .eq("os_id", osId);
  if (errLanc) throw new Error(`Erro ao remover lançamentos: ${errLanc.message}`);

  if (numero != null) {
    const numeroFmt = `OS-${String(numero).padStart(5, "0")}`;
    await supabase
      .from("lancamentos_financeiros")
      .delete()
      .or(`descricao.eq.Receita ${numeroFmt},descricao.eq.Custo ${numeroFmt}`);
  }

  const { error: errAgenda } = await supabase
    .from("agendamentos")
    .delete()
    .eq("os_id", osId);
  if (errAgenda) throw new Error(`Erro ao remover agendamentos: ${errAgenda.message}`);

  if (numero != null) {
    const numeroFmt = `OS-${String(numero).padStart(5, "0")}`;
    await supabase.from("agendamentos").delete().ilike("titulo", `%Visita ${numeroFmt}%`);
  }
}
