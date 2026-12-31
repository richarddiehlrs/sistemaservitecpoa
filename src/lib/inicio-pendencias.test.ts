import { describe, expect, it } from "vitest";
import { montarPendencias, type OsParada, type ReceitaAberta, type VisitaPassada } from "./inicio-pendencias";

const cliente = { nome: "Maria", telefone: "51999990000" };
const vazio = {
  hoje: "2026-12-31",
  siteUrl: "https://exemplo.com",
  visitasPassadas: [] as VisitaPassada[],
  osParadas: [] as OsParada[],
  osComVisitaFutura: new Set<string>(),
  receitas: [] as ReceitaAberta[],
  corteFinanceiro: null,
};
const visita = (v: Partial<VisitaPassada>): VisitaPassada => ({
  id: "v1", titulo: "Visita", status: "agendado", data: "2026-12-28", os_id: "o1", tecnico: null,
  clientes: cliente, ordens_servico: { numero: 1, status: "em_roteiro" }, ...v,
});
const os = (o: Partial<OsParada>): OsParada => ({
  id: "o1", numero: 1, status: "aguardando_aprovacao", aprovacao_token: "tok", tecnico: null, clientes: cliente,
  equipamentos: null, valor_itens: 300, valor_visita: 100, abater_visita: true, desconto: 0, acrescimo: 0, ...o,
});
const receita = (r: Partial<ReceitaAberta>): ReceitaAberta => ({
  id: "r1", descricao: "Receita OS-00001", valor: 320, valor_pago: 0, juros: 0, multa: 0, data_vencimento: null,
  os_id: "o1", clientes: cliente, ordens_servico: { numero: 1, status: "concluida" }, ...r,
});

describe("montarPendencias", () => {
  it("sem nada parado, não mostra grupo", () => {
    expect(montarPendencias(vazio)).toEqual([]);
  });

  it("ignora visita antiga de OS cancelada e separa a que ficou aberta", () => {
    const g = montarPendencias({
      ...vazio,
      visitasPassadas: [
        visita({ id: "a", data: "2026-12-29" }),
        visita({ id: "b", data: "2026-12-12" }),
        visita({ id: "c", ordens_servico: { numero: 3, status: "cancelada" } }),
        visita({ id: "d", status: "em_atendimento" }),
      ],
    });
    expect(g.map((x) => x.chave)).toEqual(["sem_encerrar", "vencidas"]);
    expect(g[1].titulo).toBe("2 visitas para remarcar");
    expect(g[1].detalhe).toBe("A mais antiga é de 12/12/2026");
    expect(g[1].itens.map((i) => i.id)).toEqual(["b", "a"]);
  });

  it("cliente ausente só entra se ainda não tem nova visita", () => {
    const ausente = os({ status: "cliente_ausente" });
    expect(montarPendencias({ ...vazio, osParadas: [ausente] })[0].titulo).toBe("1 cliente ausente");
    expect(montarPendencias({ ...vazio, osParadas: [ausente], osComVisitaFutura: new Set(["o1"]) })).toEqual([]);
  });

  it("orçamento sem valor não vira lembrete para o cliente", () => {
    const g = montarPendencias({ ...vazio, osParadas: [os({}), os({ id: "o2", valor_itens: 0, valor_visita: 0 })] });
    expect(g.map((x) => [x.chave, x.itens.length])).toEqual([["orcamentos", 1], ["sem_valor", 1]]);
    expect(g[0].itens[0].acao).toMatchObject({ valor: 200, portalUrl: "https://exemplo.com/os/tok" });
  });

  it("a receber: só serviço terminado ou vencido, e respeita o início do controle financeiro", () => {
    const g = montarPendencias({
      ...vazio,
      corteFinanceiro: "2026-10-01",
      receitas: [
        receita({ valor_pago: 120 }),
        receita({ id: "r2", ordens_servico: { numero: 2, status: "aprovada" } }),
        receita({ id: "r3", ordens_servico: null, data_vencimento: "2026-12-01" }),
        receita({ id: "r4", data_vencimento: "2026-05-01" }),
      ],
    });
    expect(g[0].itens.map((i) => i.id)).toEqual(["r1", "r3"]);
    expect(g[0].titulo.replace(/\s/g, " ")).toBe("R$ 520,00 para receber");
  });
});
