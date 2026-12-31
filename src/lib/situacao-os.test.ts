import { describe, expect, it } from "vitest";
import { situacaoOs, type EntradaSituacao } from "./situacao-os";

const HOJE = "2026-12-31";
const base: EntradaSituacao = {
  status: "em_roteiro",
  aprovado: false,
  tipoAtendimento: "domicilio",
  localEquipamento: "cliente",
  valorTotal: 480,
  valorPago: 0,
  saldo: 480,
  visita: null,
  visitasRealizadas: 0,
  hoje: HOJE,
};
const visita = (v: Partial<NonNullable<EntradaSituacao["visita"]>> = {}) => ({
  status: "agendado",
  tipo: "visita",
  data: HOJE,
  turno: "manha",
  checkin_at: null,
  ...v,
});
const s = (e: Partial<EntradaSituacao>) => situacaoOs({ ...base, ...e });

describe("situacaoOs", () => {
  it("visita de hoje: iniciar, e também dá para reagendar", () => {
    const r = s({ visita: visita() });
    expect(r.titulo).toBe("Visita hoje, manhã");
    expect(r.acao).toEqual({ tipo: "iniciar_visita" });
    expect(r.podeReagendar).toBe(true);
  });

  it("visita em andamento mostra a hora de Porto Alegre", () => {
    const r = s({ status: "em_execucao", visita: visita({ status: "em_atendimento", checkin_at: "2026-12-31T12:05:00Z" }) });
    expect(r.titulo).toBe("Visita em andamento, desde 09:05");
    expect(r.acao).toEqual({ tipo: "encerrar_visita" });
  });

  it("visita de outro dia que ficou aberta pede para encerrar", () => {
    const r = s({ status: "em_execucao", visita: visita({ status: "em_atendimento", data: "2026-12-29" }) });
    expect(r.titulo).toBe("Visita de 29/12/2026 sem encerrar");
    expect(r.acao).toEqual({ tipo: "encerrar_visita" });
  });

  it("visita vencida e cliente ausente pedem nova data", () => {
    expect(s({ visita: visita({ data: "2026-12-28" }) }).acao).toEqual({ tipo: "reagendar" });
    expect(s({ status: "cliente_ausente" }).acao).toEqual({ tipo: "reagendar" });
  });

  it("não oferece iniciar visita quando o check-in seria recusado", () => {
    const r = s({ status: "aguardando_aprovacao", visita: visita(), visitasRealizadas: 1 });
    expect(r.acao).toEqual({ tipo: "lembrar_orcamento" });
  });

  it("orçamento: montar sem valor, enviar com valor, lembrar depois de enviado", () => {
    expect(s({ status: "em_analise", valorTotal: 0 }).acao).toEqual({ tipo: "montar_orcamento" });
    expect(s({ status: "em_analise" }).acao).toEqual({ tipo: "enviar_orcamento" });
    expect(s({ status: "aguardando_aprovacao", valorTotal: 0 }).acao).toEqual({ tipo: "montar_orcamento" });
    expect(s({ status: "aguardando_aprovacao" }).acao).toEqual({ tipo: "lembrar_orcamento" });
  });

  it("aprovada: visita se está com o cliente, reparo se está na oficina", () => {
    expect(s({ status: "aprovada", aprovado: true }).acao).toEqual({ tipo: "marcar_visita" });
    expect(s({ status: "aprovada", aprovado: true, localEquipamento: "oficina" }).acao).toMatchObject({ etapa: "reparo_iniciado" });
  });

  it("concluída: receber enquanto falta dinheiro, depois pedir avaliação", () => {
    const falta = s({ status: "concluida", aprovado: true });
    expect(falta.acao).toEqual({ tipo: "receber" });
    expect(falta.passos.map((p) => p.feito)).toEqual([true, true, true, false]);
    const paga = s({ status: "concluida", aprovado: true, saldo: 0, valorPago: 480 });
    expect(paga.acao).toEqual({ tipo: "pedir_avaliacao" });
    expect(paga.passos.every((p) => p.feito)).toBe(true);
  });

  it("aparelho pronto na oficina pede a entrega antes do resto", () => {
    expect(s({ status: "concluida", aprovado: true, localEquipamento: "oficina" }).acao).toMatchObject({ etapa: "entregue" });
  });

  it("cancelada não tem próximo passo", () => {
    expect(s({ status: "cancelada" }).acao).toBeNull();
  });
});
