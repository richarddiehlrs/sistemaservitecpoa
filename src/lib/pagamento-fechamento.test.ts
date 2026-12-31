import { describe, expect, it } from "vitest";
import { lerPagamentoFechamento } from "./pagamento-fechamento";

const fd = (o: Record<string, string>) => {
  const f = new FormData();
  for (const k in o) f.set(k, o[k]);
  return f;
};
const ler = (o: Record<string, string>, saldo = 300) => lerPagamentoFechamento(fd(o), saldo, "2026-12-31");

describe("lerPagamentoFechamento", () => {
  it("sem resposta ou 'ainda não' não registra pagamento", () => {
    expect(lerPagamentoFechamento(undefined, 300)).toBeNull();
    expect(ler({})).toBeNull();
    expect(ler({ cliente_pagou: "nao", valor_recebido: "300" })).toBeNull();
  });
  it("tudo usa o saldo da OS, não o valor da tela", () => {
    expect(ler({ cliente_pagou: "tudo", valor_recebido: "999", forma_pagamento: "PIX", data_pagamento: "2026-12-16" })).toEqual({
      valor: 300,
      forma: "PIX",
      data: "2026-12-16",
    });
  });
  it("parte exige valor entre zero e o saldo", () => {
    expect(ler({ cliente_pagou: "parte", valor_recebido: "120.50" })?.valor).toBe(120.5);
    expect(() => ler({ cliente_pagou: "parte" })).toThrow("quanto o cliente pagou");
    expect(() => ler({ cliente_pagou: "parte", valor_recebido: "301" })).toThrow("maior");
  });
  it("recusa data futura e OS sem saldo", () => {
    expect(() => ler({ cliente_pagou: "tudo", data_pagamento: "2027-01-01" })).toThrow("futuro");
    expect(() => ler({ cliente_pagou: "tudo" }, 0)).toThrow("não tem valor a receber");
  });
});
