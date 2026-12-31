import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database";
import { calcularPagamentoPortal, type OsValoresPortal, type PagamentoPortal } from "@/lib/saldo-portal";

/**
 * Quanto falta pagar, para o PIX do portal. O cliente não tem login e a função
 * os_publica não devolve pagamentos; por isso a leitura é feita no servidor, pelo
 * token da OS, e só o saldo vai para a página.
 * Se a consulta falhar, devolve "desconhecido": o PIX sai sem valor, nunca com o total.
 */
export async function carregarPagamentoPortal(token: string, os: OsValoresPortal): Promise<PagamentoPortal> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return { situacao: "desconhecido" };

  const { data, error } = await createSupabaseClient<Database>(url, key, { auth: { persistSession: false } })
    .from("ordens_servico")
    .select("id, lancamentos_financeiros(tipo, status, valor, valor_pago, juros, multa)")
    .eq("aprovacao_token", token)
    .maybeSingle();

  if (error || !data) {
    console.error("[portal] Não foi possível consultar os pagamentos da OS:", error?.message);
    return { situacao: "desconhecido" };
  }
  const receita = data.lancamentos_financeiros.find((l) => l.tipo === "receita" && l.status !== "cancelado");
  return calcularPagamentoPortal(os, receita ?? null);
}
