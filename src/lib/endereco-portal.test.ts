import { describe, expect, it } from "vitest";
import { linhaEndereco, mostraEnderecoCompleto } from "@/lib/endereco-portal";

describe("mostraEnderecoCompleto", () => {
  it("mostra em atendimento a domicílio em andamento", () => {
    for (const status of ["aberta", "aguardando_aprovacao", "aprovada", "em_roteiro", "aguardando_peca"]) {
      expect(mostraEnderecoCompleto({ tipo_atendimento: "domicilio", status })).toBe(true);
    }
  });

  it("esconde depois de concluída e na oficina", () => {
    for (const status of ["concluida", "entregue", "cancelada"]) {
      expect(mostraEnderecoCompleto({ tipo_atendimento: "domicilio", status })).toBe(false);
    }
    expect(mostraEnderecoCompleto({ tipo_atendimento: "oficina", status: "aberta" })).toBe(false);
  });
});

describe("linhaEndereco", () => {
  it("monta a linha completa", () => {
    expect(
      linhaEndereco({ logradouro: "Rua A", numero: "10", complemento: "Ap 2", bairro: "Centro", cidade: "Porto Alegre", uf: "RS" })
    ).toBe("Rua A, 10, Ap 2, Centro, Porto Alegre/RS");
  });

  it("ignora campos vazios", () => {
    expect(linhaEndereco({ logradouro: " ", bairro: "Centro", cidade: "Porto Alegre", uf: null })).toBe("Centro, Porto Alegre");
    expect(linhaEndereco({})).toBe("");
    expect(linhaEndereco(null)).toBe("");
  });
});
