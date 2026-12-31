import { describe, expect, it } from "vitest";
import { mapTecnicos } from "@/lib/tecnicos";
import { atendeCampo, podeAcessarRota, temPermissao, type Papel } from "@/lib/permissoes";

const perfil = (id: string, papel: Papel, ativo = true) => ({ id, nome: id, email: null, papel, ativo });

describe("quem pode ser responsável por visita", () => {
  it("lista dono e técnico ativos, sem atendente nem inativos", () => {
    const lista = mapTecnicos([
      perfil("dono", "admin"),
      perfil("atendente", "atendente"),
      perfil("tecnico", "tecnico"),
      perfil("antigo", "tecnico", false),
      perfil("ex-dono", "admin", false),
    ]);
    expect(lista.map((t) => t.id)).toEqual(["dono", "tecnico"]);
    expect(atendeCampo("atendente")).toBe(false);
  });
});

describe("atendente", () => {
  it("lança despesa de campo e cuida do financeiro", () => {
    expect(temPermissao("atendente", "despesas_campo")).toBe(true);
    expect(temPermissao("atendente", "financeiro")).toBe(true);
  });
  it("não exclui OS nem mexe em usuários e configurações", () => {
    expect(temPermissao("atendente", "ordens_excluir")).toBe(false);
    expect(podeAcessarRota("atendente", "/usuarios")).toBe(false);
    expect(podeAcessarRota("atendente", "/configuracoes")).toBe(false);
  });
});
