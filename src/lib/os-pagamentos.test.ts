import { describe, expect, it } from "vitest";
import { calcValorSinal } from "@/lib/os-pagamentos";
import { calcSaldoAReceber, saldoNoCheckout } from "@/lib/os-valores";

describe("calcValorSinal", () => {
  it("calcula 50% de 400", () => {
    expect(calcValorSinal(400, 50)).toBe(200);
  });

  it("calcula 30% de 1000", () => {
    expect(calcValorSinal(1000, 30)).toBe(300);
  });

  it("retorna 0 para saldo zero", () => {
    expect(calcValorSinal(0, 50)).toBe(0);
  });
});

describe("calcSaldoAReceber (itens 600, visita 100 abatida)", () => {
  const saldo = (valorPago: number) => calcSaldoAReceber({ totalCliente: 500, faturamento: 600, valorPago });

  it("não desconta a visita duas vezes", () => {
    expect(saldo(0)).toBe(500);
    expect(saldo(100)).toBe(500);
    expect(saldo(300)).toBe(300);
  });

  it("nunca fica negativo", () => {
    expect(saldo(700)).toBe(0);
  });
});

describe("saldoNoCheckout", () => {
  const os = { valor_itens: 600, valor_visita: 100, abater_visita: false, desconto: 0, acrescimo: 0 };

  it("sem aprovação: visita paga abate do reparo; não paga soma", () => {
    const opts = { aprovado: false, valorPago: 0 };
    expect(saldoNoCheckout(os, { ...opts, visitaPagaAgora: true })).toEqual({ abaterVisita: true, totalCliente: 500, saldo: 500 });
    expect(saldoNoCheckout({ ...os, abater_visita: true }, { ...opts, visitaPagaAgora: false })).toEqual({
      abaterVisita: false,
      totalCliente: 700,
      saldo: 700,
    });
  });

  it("já aprovado: o valor combinado não muda, a visita paga só reduz o saldo", () => {
    expect(saldoNoCheckout(os, { aprovado: true, valorPago: 0, visitaPagaAgora: true })).toEqual({
      abaterVisita: false,
      totalCliente: 700,
      saldo: 600,
    });
  });
});
