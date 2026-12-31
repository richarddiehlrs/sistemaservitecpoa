import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database";
import { atendeCampo, type Papel } from "@/lib/permissoes";

/**
 * Este login atende visitas? O técnico sempre; o administrador, quando já tem
 * OS no nome dele. Assim um admin que só cuida do escritório não vira o
 * responsável por engano nem perde a central de campo.
 */
export async function perfilAtendeCampo(
  supabase: SupabaseClient<Database>,
  profile: { id: string; papel: Papel }
): Promise<boolean> {
  if (profile.papel === "tecnico") return true;
  if (!atendeCampo(profile.papel)) return false;
  const { data } = await supabase
    .from("ordens_servico")
    .select("id")
    .eq("tecnico_id", profile.id)
    .limit(1);
  return (data?.length ?? 0) > 0;
}
