import { createBrowserClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database";

export function createClient() {
  // @supabase/ssr 0.5 declara os genéricos do SupabaseClient na ordem antiga; com o
  // supabase-js instalado isso transformava toda consulta em `never`. A conversão
  // é só de tipo: o cliente em execução é o mesmo.
  return createBrowserClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
  ) as unknown as SupabaseClient<Database>;
}
