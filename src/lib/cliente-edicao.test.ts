import { describe, expect, it } from "vitest";
import { destinoAposEditarCliente, hrefEditarCliente } from "@/lib/cliente-edicao";

const OS = "/ordens/3f2b8c1e-0a4d-4c55-9b7e-1234567890ab";

describe("destinoAposEditarCliente", () => {
  it("volta para a OS ou para a edição da OS", () => {
    expect(destinoAposEditarCliente("c1", OS)).toBe(OS);
    expect(destinoAposEditarCliente("c1", `${OS}/editar`)).toBe(`${OS}/editar`);
  });

  it("vai para a ficha do cliente sem origem ou com origem inválida", () => {
    for (const v of [undefined, null, "", "https://evil.com", "//evil.com", "/ordens/x", `${OS}/../../usuarios`]) {
      expect(destinoAposEditarCliente("c1", v)).toBe("/clientes/c1");
    }
  });
});

describe("hrefEditarCliente", () => {
  it("leva a origem na URL", () => {
    expect(hrefEditarCliente("c1")).toBe("/clientes/c1/editar");
    expect(hrefEditarCliente("c1", OS)).toBe(`/clientes/c1/editar?voltar=${encodeURIComponent(OS)}`);
  });
});
