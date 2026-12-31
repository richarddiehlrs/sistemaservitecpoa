"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requirePermissao } from "@/lib/auth-guard";
import { salvarPosicaoTecnico } from "@/lib/posicao-tecnico";
import { safeAction, type ActionResult } from "@/lib/action-result";

function str(v: FormDataEntryValue | null): string | null {
  const s = v == null ? "" : String(v).trim();
  return s === "" ? null : s;
}

function coord(v: FormDataEntryValue | null): number | null {
  if (v == null || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

async function registrarPosicaoTecnicoImpl(formData: FormData) {
  const profile = await requirePermissao("despesas_campo");
  const lat = coord(formData.get("lat"));
  const lng = coord(formData.get("lng"));
  if (lat == null || lng == null) throw new Error("Coordenadas inválidas.");

  const supabase = await createClient();
  await salvarPosicaoTecnico(supabase, profile, {
    lat,
    lng,
    precisao: coord(formData.get("precisao")),
    emAtendimento: formData.get("em_atendimento") === "1",
    agendamentoId: str(formData.get("agendamento_id")),
  });

  revalidatePath("/campo");
  revalidatePath("/agenda");
}

// ===================== Wrappers seguros (ActionResult) =====================

export async function registrarPosicaoTecnico(
  formData: FormData
): Promise<ActionResult> {
  return safeAction(() => registrarPosicaoTecnicoImpl(formData));
}
