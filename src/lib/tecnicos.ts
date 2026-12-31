import type { Profile } from "@/types/database";
import { atendeCampo, nomeTecnico } from "@/lib/permissoes";

export type TecnicoOpcao = { id: string; nome: string; email: string | null };

export function mapTecnicos(
  profiles: Pick<Profile, "id" | "nome" | "email" | "papel" | "ativo">[]
): TecnicoOpcao[] {
  return profiles
    .filter((p) => atendeCampo(p.papel) && p.ativo)
    .map((p) => ({
      id: p.id,
      nome: nomeTecnico(p),
      email: p.email,
    }))
    .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
}
