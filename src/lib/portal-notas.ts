import { bancoServidor } from "@/lib/nfse/servidor";

export type NotaPortal = { id: string; numero_nfse: string | null; valor: number };

/**
 * Notas que o cliente pode baixar no portal: só as de verdade e em vigor. Nota de teste,
 * recusada, em andamento ou cancelada não aparece. Se a leitura falhar, o portal segue sem o botão.
 */
export async function carregarNotasPortal(token: string): Promise<NotaPortal[]> {
  const db = bancoServidor();
  if (!db) return [];
  const { data, error } = await db
    .from("notas_fiscais")
    .select("id, numero_nfse, valor, ordens_servico!inner(aprovacao_token)")
    .eq("ordens_servico.aprovacao_token", token)
    .eq("ambiente", "producao")
    .eq("status", "autorizada")
    .not("xml_nfse", "is", null)
    .order("created_at");
  if (error) console.error("[portal] Não foi possível consultar as notas da OS:", error.message);
  return (data ?? []).map(({ id, numero_nfse, valor }) => ({ id, numero_nfse, valor }));
}
