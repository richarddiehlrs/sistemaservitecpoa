import { createClient } from "@/lib/supabase/server";

/** XML autorizado, para o contador. A regra do banco só deixa admin e atendente lerem. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new Response("Nota não encontrada", { status: 404 });
  const supabase = await createClient();
  const { data } = await supabase.from("notas_fiscais").select("xml_nfse, chave_acesso").eq("id", id).maybeSingle();
  if (!data?.xml_nfse) return new Response("Nota não encontrada", { status: 404 });
  return new Response(data.xml_nfse, {
    headers: {
      "Content-Type": "application/xml; charset=utf-8",
      "Content-Disposition": `attachment; filename="NFSe-${data.chave_acesso}.xml"`,
      "Cache-Control": "private, no-store",
    },
  });
}
