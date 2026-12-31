import { describe, expect, it } from "vitest";
import { filtrarOs, osCorresponde, type OsBusca } from "@/lib/busca-os";

const os: OsBusca = {
  numero: 123,
  defeito_relatado: "Não gela",
  clientes: {
    nome: "João da Silva",
    telefone: "(51) 98888-7777",
    telefone2: null,
    cpf_cnpj: "12345678900",
    logradouro: "Av. Protásio Alves",
    numero: "4500",
    bairro: "Petrópolis",
    cidade: "Porto Alegre",
  },
  equipamentos: { tipo: "Geladeira", marca: "Brastemp", modelo: "BRM44" },
  os_equipamentos: [{ equipamentos: { tipo: "Fogão", marca: "Electrolux" } }],
};

describe("osCorresponde", () => {
  it.each([
    ["nome sem acento", "joao"],
    ["telefone sem formatação", "51988887777"],
    ["telefone formatado e com +55", "+55 (51) 98888-7777"],
    ["parte do telefone", "8888"],
    ["rua e número", "protasio alves, 4500"],
    ["bairro", "Petropolis"],
    ["produto", "geladeira"],
    ["marca e modelo", "brastemp brm44"],
    ["segundo equipamento", "fogao electrolux"],
    ["campos diferentes juntos", "geladeira joao"],
    ["defeito", "nao gela"],
    ["número", "123"],
    ["número com prefixo", "OS-00123"],
  ])("acha por %s", (_n, q) => expect(osCorresponde(os, q)).toBe(true));

  it.each(["maria", "geladeira maria", "12", "OS 124", "45", "51900000000", "-", "%"])(
    "não acha %s",
    (q) => expect(osCorresponde(os, q)).toBe(false)
  );

  it("não quebra sem cliente nem equipamento", () => {
    expect(osCorresponde({ numero: 9 }, "maria")).toBe(false);
    expect(osCorresponde({ numero: 9 }, "9")).toBe(true);
  });
});

it("filtrarOs põe o número exato antes de quem só tem o telefone", () => {
  const outra: OsBusca = { numero: 7, clientes: { telefone: "51 91234-0000" } };
  const exata: OsBusca = { numero: 1234 };
  expect(filtrarOs([outra, exata], "1234")).toEqual([exata, outra]);
});
