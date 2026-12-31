import { describe, expect, it } from "vitest";
import { calcularPagamentoPortal } from "@/lib/saldo-portal";

const os = { status: "aprovada", valor_itens: 600, valor_visita: 100, abater_visita: true, desconto: 0, acrescimo: 0 };
const receita = (valor: number, valor_pago: number, extra = {}) => ({ valor, valor_pago, juros: 0, multa: 0, ...extra });

describe("calcularPagamentoPortal", () => {
  it("desconta a entrada já paga", () => {
    const semVisita = { ...os, valor_itens: 500, valor_visita: 0 };
    expect(calcularPagamentoPortal(semVisita, receita(500, 200))).toEqual({ situacao: "a_pagar", saldo: 300, pago: 200 });
  });
  it("não desconta a visita abatida duas vezes", () => {
    expect(calcularPagamentoPortal(os, null)).toMatchObject({ saldo: 500 });
    expect(calcularPagamentoPortal(os, receita(600, 100))).toMatchObject({ saldo: 500 });
    expect(calcularPagamentoPortal(os, receita(600, 300))).toMatchObject({ saldo: 300 });
  });
  it("antes da aprovação, a receita só da visita não esconde o orçamento", () => {
    expect(calcularPagamentoPortal(os, receita(100, 100))).toMatchObject({ saldo: 500 });
  });
  it("visita cobrada junto soma ao total", () => {
    expect(calcularPagamentoPortal({ ...os, abater_visita: false }, receita(700, 200))).toMatchObject({ saldo: 500 });
  });
  it("OS quitada não cobra nada", () => {
    expect(calcularPagamentoPortal({ ...os, status: "concluida" }, receita(600, 600))).toEqual({ situacao: "quitado", pago: 600 });
  });
  it("OS concluída segue a conta, com abatimento e juros", () => {
    const fechada = { ...os, status: "entregue" };
    expect(calcularPagamentoPortal(fechada, receita(400, 400))).toMatchObject({ situacao: "quitado" });
    expect(calcularPagamentoPortal(fechada, receita(600, 100, { juros: 10 }))).toMatchObject({ saldo: 510 });
  });
  it("OS fechada com a cobrança cancelada não mostra valor", () => {
    expect(calcularPagamentoPortal({ ...os, status: "entregue" }, null)).toEqual({ situacao: "desconhecido" });
  });
  it("sem orçamento, não mostra valor", () => {
    expect(calcularPagamentoPortal({ ...os, valor_itens: 0, valor_visita: 0 }, null)).toEqual({ situacao: "desconhecido" });
  });
});
