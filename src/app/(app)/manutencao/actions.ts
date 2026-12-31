"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requirePermissao } from "@/lib/auth-guard";
import { excluirAgendamentosOrfaos, excluirLancamentosOrfaos } from "@/lib/orfaos";
import { listarOsInconsistentes, repararOs, repararTodasOs } from "@/lib/reparar-os";
import { safeAction, type ActionResult } from "@/lib/action-result";

async function excluirAgendamentoOrfaoImpl(id: string) {
  await requirePermissao("ordens_excluir");
  await excluirAgendamentosOrfaos(await createClient(), id);
  revalidarManutencao();
}

async function excluirLancamentoOrfaoImpl(id: string) {
  await requirePermissao("ordens_excluir");
  await excluirLancamentosOrfaos(await createClient(), id);
  revalidarManutencao();
}

async function limparTodosOrfaosImpl() {
  await requirePermissao("ordens_excluir");
  const supabase = await createClient();
  await excluirAgendamentosOrfaos(supabase);
  await excluirLancamentosOrfaos(supabase);
  revalidarManutencao();
}

async function repararOsInconsistenteImpl(osId: string) {
  await requirePermissao("ordens_excluir");
  const supabase = await createClient();
  const resultado = await repararOs(supabase, osId);
  revalidarManutencao();
  revalidatePath(`/ordens/${osId}`);
  return resultado;
}

async function repararTodasOsInconsistentesImpl() {
  await requirePermissao("ordens_excluir");
  const supabase = await createClient();
  const resultados = await repararTodasOs(supabase);
  revalidarManutencao();
  revalidatePath("/ordens");
  return resultados;
}

// ===================== Wrappers seguros (ActionResult) =====================

export async function excluirAgendamentoOrfao(id: string): Promise<ActionResult> {
  return safeAction(() => excluirAgendamentoOrfaoImpl(id));
}

export async function excluirLancamentoOrfao(id: string): Promise<ActionResult> {
  return safeAction(() => excluirLancamentoOrfaoImpl(id));
}

export async function limparTodosOrfaos(): Promise<ActionResult> {
  return safeAction(() => limparTodosOrfaosImpl());
}

export async function repararOsInconsistente(
  osId: string
): Promise<ActionResult<Awaited<ReturnType<typeof repararOsInconsistenteImpl>>>> {
  return safeAction(() => repararOsInconsistenteImpl(osId));
}

export async function repararTodasOsInconsistentes(): Promise<
  ActionResult<Awaited<ReturnType<typeof repararTodasOsInconsistentesImpl>>>
> {
  return safeAction(() => repararTodasOsInconsistentesImpl());
}

function revalidarManutencao() {
  revalidatePath("/manutencao");
  revalidatePath("/agenda");
  revalidatePath("/financeiro");
  revalidatePath("/campo");
  revalidatePath("/dashboard");
}

// ===================== CORTE DO FINANCEIRO =====================

/** Encerra em lote OS antigas (antes do início do financeiro), sem gerar lançamentos. */
export async function encerrarOsAntigas(
  formData: FormData
): Promise<ActionResult<{ encerradas: number; erros: string[] }>> {
  return safeAction(async () => {
    await requirePermissao("ordens_excluir");
    const { encerrarOsNoCorte } = await import("@/lib/corte-financeiro");
    const { getConfig } = await import("@/lib/config");
    const supabase = await createClient();
    const config = await getConfig();
    const corte = config.financeiro_inicio;
    if (!corte) throw new Error("Defina a data de início do financeiro em Configurações.");

    const ids = [...new Set(formData.getAll("ids").map(String).filter(Boolean))];
    if (!ids.length) throw new Error("Selecione ao menos uma OS.");
    const modo = String(formData.get("modo")) === "nao_feita" ? "nao_feita" : "feita";

    let encerradas = 0;
    const erros: string[] = [];
    for (const id of ids) {
      try {
        await encerrarOsNoCorte(supabase, id, modo, corte);
        encerradas++;
      } catch (e) {
        erros.push(e instanceof Error ? e.message : String(e));
      }
    }
    for (const p of ["/manutencao", "/manutencao/encerrar-antigas", "/ordens", "/painel", "/financeiro", "/financeiro/pendencias", "/financeiro/fluxo", "/dashboard", "/resultados", "/dre", "/agenda", "/campo"]) {
      revalidatePath(p);
    }
    return { encerradas, erros };
  });
}
