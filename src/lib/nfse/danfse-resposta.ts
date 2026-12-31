import type { NotaFiscal } from "@/types/database";
import { gerarDanfse } from "./danfse";

export const CAMPOS_PDF = "ambiente, status, numero_nfse, xml_nfse, ordens_servico(clientes(cidade, uf))" as const;

type NotaPdf = Pick<NotaFiscal, "ambiente" | "status" | "numero_nfse" | "xml_nfse"> & {
  ordens_servico: { clientes: { cidade: string | null; uf: string | null } | null } | null;
};

export const nomeArquivoPdf = (n: Pick<NotaFiscal, "ambiente" | "numero_nfse">) =>
  `nota-fiscal-${n.numero_nfse ?? "servico"}${n.ambiente === "homologacao" ? "-teste" : ""}.pdf`;

/** PDF montado na hora: se a nota foi cancelada, já sai com a marca. */
export async function responderPdf(nota: NotaPdf | null): Promise<Response> {
  if (!nota?.xml_nfse) return new Response("Nota não encontrada", { status: 404 });
  const cliente = nota.ordens_servico?.clientes;
  const pdf = await gerarDanfse({
    xml: nota.xml_nfse,
    cancelada: nota.status === "cancelada",
    cidadeTomador: cliente?.cidade ? [cliente.cidade, cliente.uf].filter(Boolean).join(" / ") : null,
  });
  return new Response(Buffer.from(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="${nomeArquivoPdf(nota)}"`,
      "Cache-Control": "private, no-store",
      "X-Robots-Tag": "noindex",
    },
  });
}
