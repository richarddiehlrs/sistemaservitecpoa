import { describe, expect, it } from "vitest";
import { enderecoParaRota, linkRotaCoordenadas, linkRotaEndereco } from "./geo";

describe("rota no Waze", () => {
  it("monta o link com o endereço codificado", () => {
    expect(linkRotaEndereco("Rua A & B, 10, Porto Alegre/RS")).toBe(
      "https://waze.com/ul?q=Rua%20A%20%26%20B%2C%2010%2C%20Porto%20Alegre%2FRS&navigate=yes"
    );
    expect(linkRotaCoordenadas(-30.03, -51.2)).toBe("https://waze.com/ul?ll=-30.03,-51.2&navigate=yes");
  });

  it("tira só o complemento do endereço", () => {
    expect(enderecoParaRota("Rua A, 10, Apt 302, Centro, Porto Alegre/RS", "Apt 302")).toBe(
      "Rua A, 10, Centro, Porto Alegre/RS"
    );
    expect(enderecoParaRota("Rua A, 302, 302, Centro", "302")).toBe("Rua A, 302, Centro");
    expect(enderecoParaRota("Rua Casa Branca, 10, Centro", "casa")).toBe("Rua Casa Branca, 10, Centro");
  });

  it("aceita endereço vazio", () => {
    expect(enderecoParaRota(null, "casa")).toBeNull();
    expect(enderecoParaRota("  ")).toBeNull();
  });
});
