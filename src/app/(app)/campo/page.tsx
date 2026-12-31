import { PullToRefresh } from "@/components/pull-to-refresh";
import { requireProfile } from "@/lib/auth-guard";
import { temPermissao } from "@/lib/permissoes";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { perfilAtendeCampo } from "@/lib/campo-perfil";
import { CampoCentral } from "./campo-central";
import { CampoTecnico } from "./campo-tecnico";
import { MinhasDespesasCampo } from "./minhas-despesas";

export const dynamic = "force-dynamic";

export default async function CampoPage({
  searchParams,
}: {
  searchParams: Promise<{ ver?: string }>;
}) {
  const { ver } = await searchParams;
  const profile = await requireProfile();
  const verCentral = temPermissao(profile.papel, "campo_central");
  const atende = await perfilAtendeCampo(await createClient(), profile);

  // Dono que atende visitas: abre no dia dele, com atalho para a central
  if (verCentral && atende && ver !== "central") {
    return (
      <PullToRefresh>
        <CampoTecnico profile={profile} />
        <p className="pb-6 text-center text-sm">
          <Link href="/campo?ver=central" className="font-medium text-brand-600 hover:underline">
            Ver central de campo
          </Link>
        </p>
      </PullToRefresh>
    );
  }

  if (verCentral) {
    return (
      <PullToRefresh>
        {temPermissao(profile.papel, "despesas_campo") && <MinhasDespesasCampo profileId={profile.id} />}
        <CampoCentral />
      </PullToRefresh>
    );
  }

  if (!temPermissao(profile.papel, "despesas_campo")) {
    const { redirect } = await import("next/navigation");
    const { homePorPapel } = await import("@/lib/permissoes");
    redirect(`${homePorPapel(profile.papel)}?erro=sem_permissao`);
  }

  return (
    <PullToRefresh>
      <CampoTecnico profile={profile} />
    </PullToRefresh>
  );
}
