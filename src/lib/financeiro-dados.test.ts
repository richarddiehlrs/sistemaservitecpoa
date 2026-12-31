import { describe, expect, it } from "vitest";
import { classificarTitulos, somarSaldo, type LinhaTitulo } from "./financeiro-dados";

const t = (p: Partial<LinhaTitulo>): LinhaTitulo => ({
  id: "t",
  tipo: "despesa",
  descricao: "x",
  valor: 100,
  valor_pago: 0,
  juros: 0,
  multa: 0,
  data_vencimento: "2026-12-10",
  forma_pagamento: null,
  origem: "sistema",
  os_id: null,
  clientes: null,
  ordens_servico: null,
  ...p,
});

describe("classificarTitulos", () => {
  it("mostra conta vencida de outro mês e ignora o que é anterior ao corte", () => {
    const r = classificarTitulos(
      [
        t({ id: "futura", data_vencimento: "2027-01-05" }),
        t({ id: "novembro", data_vencimento: "2026-11-10", valor: 444.2 }),
        t({ id: "historico", data_vencimento: "2026-10-01" }),
        t({ id: "hoje", data_vencimento: "2026-12-31" }),
      ],
      "2026-12-31",
      "2026-11-08"
    );
    expect(r.map((x) => [x.id, x.vencido])).toEqual([["novembro", true], ["hoje", false], ["futura", false]]);
  });

  it("conta só o saldo que falta e mantém título sem vencimento", () => {
    const r = classificarTitulos(
      [t({ id: "parcial", valor_pago: 60, juros: 5 }), t({ id: "quitado", valor_pago: 100 }), t({ id: "sem", data_vencimento: null })],
      "2026-12-01",
      "2026-11-08"
    );
    expect(r.map((x) => x.id)).toEqual(["parcial", "sem"]);
    expect(somarSaldo(r)).toBe(145);
  });
});
