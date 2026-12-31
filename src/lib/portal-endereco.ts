import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database";
import { mostraEnderecoCompleto, type EnderecoCliente } from "@/lib/endereco-portal";

/**
 * Endereço do cadastro do cliente, para o portal. A função os_publica só devolve bairro e
 * cidade, e o endereço da agenda só existe enquanto há visita futura; por isso a leitura é
 * feita no servidor, pelo token da OS. Devolve null quando o endereço completo não deve
 * aparecer ou não pôde ser lido: a página então mostra só bairro e cidade.
 */
export async function carregarEnderecoPortal(token: string): Promise<EnderecoCliente | null> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;

  const { data, error } = await createSupabaseClient<Database>(url, key, { auth: { persistSession: false } })
    .from("ordens_servico")
    .select("status, tipo_atendimento, clientes(logradouro, numero, complemento, bairro, cidade, uf, cep)")
    .eq("aprovacao_token", token)
    .maybeSingle();

  if (error) console.error("[portal] Não foi possível consultar o endereço da OS:", error.message);
  if (!data || !mostraEnderecoCompleto(data)) return null;
  return data.clientes?.logradouro?.trim() ? data.clientes : null;
}
