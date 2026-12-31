import { createClient } from "@/lib/supabase/server";
import { CAMPOS_PDF, responderPdf } from "@/lib/nfse/danfse-resposta";

/** PDF para a equipe. A regra do banco só deixa admin e atendente lerem. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new Response("Nota não encontrada", { status: 404 });
  const supabase = await createClient();
  const { data } = await supabase.from("notas_fiscais").select(CAMPOS_PDF).eq("id", id).maybeSingle();
  return responderPdf(data);
}
