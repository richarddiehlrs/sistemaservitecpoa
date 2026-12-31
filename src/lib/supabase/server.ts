import { createServerClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import type { CookiesParaGravar } from "@/lib/supabase/cookies";
import type { Database } from "@/types/database";

export async function createClient() {
  const cookieStore = await cookies();

  // @supabase/ssr 0.5 declara os genéricos do SupabaseClient na ordem antiga; com o
  // supabase-js instalado isso transformava toda consulta em `never`. A conversão
  // é só de tipo: o cliente em execução é o mesmo.
  return createServerClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet: CookiesParaGravar) {
          try {
            cookiesToSet.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, options)
            );
          } catch {
            // Chamado a partir de um Server Component - pode ser ignorado
            // quando o proxy (src/proxy.ts) atualiza a sessão.
          }
        },
      },
    }
  ) as unknown as SupabaseClient<Database>;
}
