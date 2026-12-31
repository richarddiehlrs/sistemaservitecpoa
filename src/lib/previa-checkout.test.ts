import { describe, expect, it } from "vitest";
import { previaCheckout } from "./previa-checkout";

const base = {
  resultado: "servico_concluido" as const,
  tipoAtendimento: "domicilio",
  aprovado: true,
  temOrcamento: true,
  valorVisita: 100,
  visitaPendente: false,
  visitaPagaAgora: false,
  retornoAgendado: false,
  saldo: 480,
  recebidoAgora: 0,
  retornoGarantia: false,
};
const p = (e: Partial<Parameters<typeof previaCheckout>[0]>) => {
  const r = previaCheckout({ ...base, ...e });
  return { ...r, dinheiro: r.dinheiro.replace(/\u00a0/g, " ") };
};

describe("previaCheckout", () => {
  it("concluído e pago", () => {
    expect(p({ recebidoAgora: 480 })).toEqual({
      status: "concluida",
      dinheiro: "R$ 480,00 entram no financeiro como recebidos.",
      falta: null,
    });
  });
  it("pagou uma parte: mostra o que entra e o que falta", () => {
    expect(p({ recebidoAgora: 200 }).dinheiro).toBe(
      "R$ 200,00 entram no financeiro como recebidos. R$ 280,00 ficam a receber."
    );
  });
  it("sem aprovação, não promete dinheiro a receber", () => {
    expect(p({ aprovado: false })).toMatchObject({
      status: "aguardando_aprovacao",
      dinheiro: "Nada entra no financeiro agora.",
    });
  });
  it("só a visita paga", () => {
    expect(
      p({ resultado: "visita", aprovado: false, temOrcamento: false, visitaPendente: true, visitaPagaAgora: true })
    ).toMatchObject({ status: "em_analise", dinheiro: "R$ 100,00 entram no financeiro como recebidos." });
  });
  it("avisa quando o servidor recusaria", () => {
    expect(p({ aprovado: false, temOrcamento: false, visitaPendente: true }).falta).toContain("Só avaliação");
  });
  it("levou para a oficina", () => {
    expect(p({ resultado: "coletado_oficina" }).status).toBe("aprovada");
    expect(p({ resultado: "coletado_oficina", aprovado: false }).status).toBe("em_analise");
  });
  it("OS de oficina não muda de situação pelo check-out", () => {
    expect(p({ tipoAtendimento: "oficina" }).status).toBeNull();
  });
});
