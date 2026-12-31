"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { requirePermissao } from "@/lib/auth-guard";
import { onlyDigits } from "@/lib/format";
import { destinoAposEditarCliente } from "@/lib/cliente-edicao";
import { safeAction, type ActionResult } from "@/lib/action-result";

function parseCliente(formData: FormData) {
  const get = (k: string) => {
    const v = formData.get(k);
    const s = v == null ? "" : String(v).trim();
    return s === "" ? null : s;
  };

  return {
    tipo: (get("tipo") as "PF" | "PJ") || "PF",
    nome: String(formData.get("nome") || "").trim(),
    cpf_cnpj: get("cpf_cnpj") ? onlyDigits(get("cpf_cnpj")!) : null,
    rg_ie: get("rg_ie"),
    telefone: get("telefone") ? onlyDigits(get("telefone")!) : null,
    telefone2: get("telefone2") ? onlyDigits(get("telefone2")!) : null,
    email: get("email"),
    cep: get("cep") ? onlyDigits(get("cep")!) : null,
    logradouro: get("logradouro"),
    numero: get("numero"),
    complemento: get("complemento"),
    bairro: get("bairro"),
    cidade: get("cidade"),
    uf: get("uf"),
    ponto_referencia: get("ponto_referencia"),
    observacoes: get("observacoes"),
  };
}

async function criarClienteImpl(formData: FormData) {
  await requirePermissao("clientes_criar");
  const dados = parseCliente(formData);
  if (!dados.nome) throw new Error("Informe o nome do cliente.");

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("clientes")
    .insert(dados)
    .select("id")
    .single();

  if (error) throw new Error(error.message);

  revalidatePath("/clientes");
  redirect(`/clientes/${data!.id}`);
}

async function atualizarClienteImpl(id: string, voltar: string | null, formData: FormData) {
  const profile = await requirePermissao("clientes_criar");
  const dados = parseCliente(formData);
  if (!dados.nome) throw new Error("Informe o nome do cliente.");

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("clientes")
    .update(dados)
    .eq("id", id)
    .select("id");

  if (error) throw new Error(error.message);
  // O RLS não gera erro quando bloqueia um update: só não altera nenhuma linha.
  if (!data || data.length === 0) {
    throw new Error(
      profile.papel === "tecnico"
        ? "Alteração não salva: você só pode editar clientes das suas OS. Se este cliente é de uma OS sua, peça ao administrador para rodar a migration 0044 no Supabase."
        : "Alteração não salva: cliente não encontrado ou sem permissão para editar."
    );
  }

  revalidatePath("/clientes");
  revalidatePath(`/clientes/${id}`);
  revalidatePath("/ordens", "layout");
  revalidatePath("/agenda");
  revalidatePath("/campo");
  revalidatePath("/painel");
  redirect(destinoAposEditarCliente(id, voltar));
}

async function excluirClienteImpl(id: string) {
  await requirePermissao("ordens_excluir");
  const supabase = await createClient();

  const { count } = await supabase
    .from("ordens_servico")
    .select("*", { count: "exact", head: true })
    .eq("cliente_id", id);

  if (count && count > 0) {
    throw new Error(
      `Este cliente possui ${count} ordem(ns) de serviço. Exclua as OS antes de remover o cliente.`
    );
  }

  const { error } = await supabase.from("clientes").delete().eq("id", id);
  if (error) throw new Error(error.message);

  revalidatePath("/clientes");
  redirect("/clientes");
}

// ===================== Wrappers seguros (ActionResult) =====================

export async function criarCliente(formData: FormData): Promise<ActionResult> {
  return safeAction(() => criarClienteImpl(formData));
}

export async function atualizarCliente(
  id: string,
  voltar: string | null,
  formData: FormData
): Promise<ActionResult> {
  return safeAction(() => atualizarClienteImpl(id, voltar, formData));
}

export async function excluirCliente(id: string): Promise<ActionResult> {
  return safeAction(() => excluirClienteImpl(id));
}
