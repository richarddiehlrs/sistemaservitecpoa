import { CAMPOS_PDF, responderPdf } from "@/lib/nfse/danfse-resposta";
import { bancoServidor } from "@/lib/nfse/servidor";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** PDF para o cliente, sem login: o endereço leva o código secreto da OS e o da nota. Nota de teste não sai por aqui. */
export async function GET(_req: Request, { params }: { params: Promise<{ token: string; id: string }> }) {
  const { token, id } = await params;
  const db = bancoServidor();
  if (!UUID.test(token) || !UUID.test(id) || !db) return new Response("Nota não encontrada", { status: 404 });
  const { data: os } = await db.from("ordens_servico").select("id").eq("aprovacao_token", token).maybeSingle();
  if (!os) return new Response("Nota não encontrada", { status: 404 });
  const { data } = await db
    .from("notas_fiscais")
    .select(CAMPOS_PDF)
    .eq("id", id)
    .eq("os_id", os.id)
    .eq("ambiente", "producao")
    .maybeSingle();
  return responderPdf(data);
}
