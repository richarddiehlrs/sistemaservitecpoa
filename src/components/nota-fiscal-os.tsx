import { createClient } from "@/lib/supabase/server";
import { requireProfile } from "@/lib/auth-guard";
import { temPermissao } from "@/lib/permissoes";
import { formatNumeroOS, onlyDigits } from "@/lib/format";
import { hojeBrasilia } from "@/lib/nfse/dps";
import { descricaoSugerida, valorServicosOs } from "@/lib/nfse/valor";
import { linkWhatsApp } from "@/lib/whatsapp";
import { NotaFiscalPainel } from "@/components/nota-fiscal-painel";
import type { Cliente, OrdemServico, OsItem } from "@/types/database";

/** Cartão "Nota fiscal" da OS. Não aparece para técnico nem antes da migration 0050. */
export async function NotaFiscalOs({
  os,
  itens,
  cliente,
  empresa,
}: {
  os: OrdemServico;
  itens: OsItem[];
  cliente: Cliente | null;
  empresa: string;
}) {
  const profile = await requireProfile();
  if (!temPermissao(profile.papel, "nota_fiscal")) return null;
  const supabase = await createClient();
  const [{ data: config }, { data: notas }] = await Promise.all([
    supabase.from("nfse_config").select("ambiente").eq("id", 1).maybeSingle(),
    supabase
      .from("notas_fiscais")
      .select("id, ambiente, status, valor, numero_nfse, chave_acesso, motivo, competencia, created_at")
      .eq("os_id", os.id)
      .order("created_at", { ascending: false }),
  ]);
  if (!config || !notas) return null;

  const { total, pecas, sugerido } = valorServicosOs(os, itens);
  const emitido = notas
    .filter((n) => n.ambiente === config.ambiente && n.status === "autorizada")
    .reduce((s, n) => s + Number(n.valor), 0);
  const hoje = hojeBrasilia();
  const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL || "").replace(/\/$/, "");
  const conclusao = os.data_conclusao ? hojeBrasilia(new Date(os.data_conclusao)) : hoje;

  return (
    <NotaFiscalPainel
      osId={os.id}
      teste={config.ambiente === "homologacao"}
      pecas={pecas}
      total={total}
      sugerido={Math.max(0, Math.round((sugerido - emitido) * 100) / 100)}
      descricao={descricaoSugerida(os, itens)}
      competencia={conclusao > hoje ? hoje : conclusao}
      hoje={hoje}
      clienteNome={cliente?.nome ?? ""}
      clienteTemDocumento={Boolean(onlyDigits(cliente?.cpf_cnpj || ""))}
      cancelada={os.status === "cancelada"}
      ehAdmin={profile.papel === "admin"}
      notas={notas.map((n) => {
        // Abre o PDF direto: a consulta da Receita pede a chave e confunde o cliente.
        const link = siteUrl && n.chave_acesso ? `${siteUrl}/os/${os.aprovacao_token}/nota/${n.id}` : null;
        return {
          ...n,
          valor: Number(n.valor),
          // Nota de teste não vale nada: não oferece envio ao cliente.
          whatsapp:
            link && n.status === "autorizada" && n.ambiente === "producao"
              ? linkWhatsApp(
                  cliente?.telefone,
                  `Olá! Aqui é da *${empresa}*. Segue a nota fiscal de serviço da ${formatNumeroOS(os.numero)}, em PDF:\n${link}`
                )
              : null,
        };
      })}
    />
  );
}
