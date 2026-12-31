"use server";

import { revalidatePath } from "next/cache";
import { requirePermissao } from "@/lib/auth-guard";
import { getConfig } from "@/lib/config";
import { assertFormData, safeAction, type ActionResult } from "@/lib/action-result";
import { onlyDigits } from "@/lib/format";
import { abrirCertificado, cifrarCertificado, conferirCertificado } from "@/lib/nfse/certificado";
import { hojeBrasilia, pendenciasFiscais } from "@/lib/nfse/dps";
import { carregarConfigNfse, exigirBanco } from "@/lib/nfse/servidor";
import type { UpdateDe } from "@/types/database";

const PAGINA = "/configuracoes/nota-fiscal";

export async function salvarDadosFiscais(formData: FormData): Promise<ActionResult> {
  return safeAction(async () => {
    await requirePermissao("configuracoes");
    const fd = assertFormData(formData);
    const texto = (nome: string) => String(fd.get(nome) || "").trim() || null;
    const digitos = (nome: string, tamanho: number, rotulo: string) => {
      const d = onlyDigits(texto(nome) || "");
      if (d && d.length !== tamanho) throw new Error(`${rotulo} precisa ter ${tamanho} números.`);
      return d || null;
    };
    const opcao = <T extends string>(nome: string, validas: readonly T[]): T | null =>
      validas.find((v) => v === texto(nome)) ?? null;

    const pct = texto("p_tot_trib_sn");
    const percentual = pct == null ? null : Number(pct.replace(",", "."));
    if (percentual != null && !(percentual >= 0 && percentual < 100)) throw new Error("Percentual de tributos inválido.");
    const serie = Number(texto("serie") || "1");
    if (!Number.isInteger(serie) || serie < 1 || serie > 49999) throw new Error("A série vai de 1 a 49999.");
    const im = texto("inscricao_municipal");
    if (im && im.length > 15) throw new Error("Inscrição municipal inválida.");

    const dados: UpdateDe<"nfse_config"> = {
      versao_leiaute: opcao("versao_leiaute", ["1.01", "1.02"] as const) ?? "1.01",
      serie,
      inscricao_municipal: im,
      op_simp_nac: opcao("op_simp_nac", ["2", "3"] as const),
      reg_ap_trib_sn: opcao("reg_ap_trib_sn", ["1", "2", "3"] as const),
      c_trib_nac: digitos("c_trib_nac", 6, "O código de tributação nacional"),
      c_trib_mun: digitos("c_trib_mun", 3, "O código municipal"),
      c_nbs: digitos("c_nbs", 9, "O código NBS"),
      p_tot_trib_sn: percentual,
      ibs_cst: digitos("ibs_cst", 3, "O CST do IBS/CBS"),
      ibs_c_class_trib: digitos("ibs_c_class_trib", 6, "A classificação do IBS/CBS"),
      ibs_c_ind_op: digitos("ibs_c_ind_op", 6, "O indicador da operação"),
    };
    const { error } = await exigirBanco().from("nfse_config").update(dados).eq("id", 1);
    if (error) throw new Error(error.message);
    revalidatePath(PAGINA);
  });
}

export async function enviarCertificado(formData: FormData): Promise<ActionResult> {
  return safeAction(async () => {
    await requirePermissao("configuracoes");
    const fd = assertFormData(formData);
    const arquivo = fd.get("certificado");
    if (!(arquivo instanceof File) || arquivo.size === 0) throw new Error("Escolha o arquivo do certificado.");
    if (arquivo.size > 100_000) throw new Error("Este arquivo é grande demais para ser um certificado A1.");
    const senha = String(fd.get("senha") || "");
    const pfx = Buffer.from(await arquivo.arrayBuffer());
    const cert = abrirCertificado(pfx, senha);
    conferirCertificado(cert, onlyDigits((await getConfig()).cnpj));

    const { error } = await exigirBanco().from("nfse_certificado").upsert({
      id: 1,
      conteudo_cifrado: cifrarCertificado(pfx, senha),
      titular: cert.titular,
      cnpj: cert.cnpj,
      valido_ate: cert.validoAte.toISOString(),
      updated_at: new Date().toISOString(),
    });
    if (error) throw new Error(error.message);
    revalidatePath(PAGINA);
  });
}

export async function removerCertificado(): Promise<ActionResult> {
  return safeAction(async () => {
    await requirePermissao("configuracoes");
    const { error } = await exigirBanco().from("nfse_certificado").delete().eq("id", 1);
    if (error) throw new Error(error.message);
    revalidatePath(PAGINA);
  });
}

export async function mudarAmbiente(formData: FormData): Promise<ActionResult> {
  return safeAction(async () => {
    await requirePermissao("configuracoes");
    const fd = assertFormData(formData);
    const ambiente = fd.get("ambiente") === "producao" ? "producao" : "homologacao";
    const db = exigirBanco();
    if (ambiente === "producao") {
      if (fd.get("confirmo") !== "on") throw new Error("Marque a confirmação para usar notas de verdade.");
      const falta = pendenciasFiscais(await carregarConfigNfse(db), onlyDigits((await getConfig()).cnpj), hojeBrasilia());
      if (falta.length) throw new Error(`Falta preencher: ${falta.join("; ")}.`);
      const { data } = await db.from("nfse_certificado").select("valido_ate").eq("id", 1).maybeSingle();
      if (!data || new Date(data.valido_ate) <= new Date()) throw new Error("Falta um certificado A1 dentro da validade.");
    }
    const { error } = await db.from("nfse_config").update({ ambiente }).eq("id", 1);
    if (error) throw new Error(error.message);
    revalidatePath(PAGINA);
  });
}
