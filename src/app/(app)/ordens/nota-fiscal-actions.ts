"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requirePermissao } from "@/lib/auth-guard";
import { getConfig } from "@/lib/config";
import { assertFormData, safeAction, type ActionResult } from "@/lib/action-result";
import { onlyDigits } from "@/lib/format";
import { hojeBrasilia } from "@/lib/nfse/dps";
import { valorServicosOs } from "@/lib/nfse/valor";
import { cancelarNota, conferirNota, emitirNota, exigirBanco, type ResultadoNota } from "@/lib/nfse/servidor";

async function buscarNota(id: string) {
  const { data } = await exigirBanco().from("notas_fiscais").select("*").eq("id", id).maybeSingle();
  if (!data) throw new Error("Nota não encontrada.");
  return data;
}

export async function emitirNotaOs(osId: string, formData: FormData): Promise<ActionResult<ResultadoNota>> {
  return safeAction(async () => {
    const profile = await requirePermissao("nota_fiscal");
    const fd = assertFormData(formData);
    const supabase = await createClient();
    const [{ data: os }, { data: itens }, empresa] = await Promise.all([
      supabase.from("ordens_servico").select("*, clientes(*)").eq("id", osId).single(),
      supabase.from("os_itens").select("tipo, descricao, subtotal").eq("os_id", osId),
      getConfig(),
    ]);
    if (!os || !os.clientes || !itens) throw new Error("Ordem não encontrada.");
    if (os.status === "cancelada") throw new Error("Esta OS está cancelada.");

    const bruto = String(fd.get("valor") || "").trim();
    const valor = Math.round(Number(bruto.includes(",") ? bruto.replace(/\./g, "").replace(",", ".") : bruto) * 100) / 100;
    if (!Number.isFinite(valor) || valor <= 0) throw new Error("Informe o valor da nota.");
    const descricao = String(fd.get("descricao") || "").trim();
    if (descricao.length < 5 || descricao.length > 2000) throw new Error("Descreva o serviço (de 5 a 2000 letras).");
    const competencia = String(fd.get("competencia") || "");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(competencia) || competencia > hojeBrasilia())
      throw new Error("A data do serviço não pode ser no futuro.");

    const r = await emitirNota({
      osId,
      cliente: os.clientes,
      cnpj: onlyDigits(empresa.cnpj),
      identificar: fd.get("identificar") === "on",
      valor,
      limite: valorServicosOs(os, itens).total,
      descricao,
      competencia,
      usuarioId: profile.id,
    });
    revalidatePath(`/ordens/${osId}`);
    return r;
  });
}

export async function conferirNotaOs(id: string): Promise<ActionResult<ResultadoNota>> {
  return safeAction(async () => {
    await requirePermissao("nota_fiscal");
    const nota = await buscarNota(id);
    const r = await conferirNota(nota, onlyDigits((await getConfig()).cnpj));
    if (nota.os_id) revalidatePath(`/ordens/${nota.os_id}`);
    return r;
  });
}

export async function cancelarNotaOs(id: string, formData: FormData): Promise<ActionResult<ResultadoNota>> {
  return safeAction(async () => {
    await requirePermissao("nota_fiscal");
    const fd = assertFormData(formData);
    const motivo = String(fd.get("motivo") || "");
    const justificativa = String(fd.get("justificativa") || "").trim();
    if (motivo !== "1" && motivo !== "2" && motivo !== "9") throw new Error("Escolha o motivo.");
    if (justificativa.length < 15 || justificativa.length > 255)
      throw new Error("Explique o motivo com pelo menos 15 letras.");
    const nota = await buscarNota(id);
    const r = await cancelarNota(nota, onlyDigits((await getConfig()).cnpj), motivo, justificativa);
    if (nota.os_id) revalidatePath(`/ordens/${nota.os_id}`);
    return r;
  });
}
