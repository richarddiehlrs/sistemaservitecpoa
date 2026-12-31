import { createClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import { sincronizarAgendamentoOs, sincronizarAgendaStatusOs } from "./agenda-os";

type Visita = { id: string; status: string; data: string; turno: string };

/** Cliente Supabase real com a rede simulada: aplica o filtro de status como o PostgREST. */
function clienteFalso(visitas: Visita[]) {
  const escritas: { metodo: string; url: URL; corpo: Record<string, unknown> }[] = [];
  const fetchFalso = async (entrada: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(entrada));
    const metodo = init?.method ?? "GET";
    let corpo: unknown = [];
    if (url.pathname.endsWith("/agendamentos")) {
      if (metodo === "GET") {
        const filtro = url.searchParams.get("status") ?? "";
        const fora = filtro.match(/^not\.in\.\((.*)\)$/)?.[1].split(",") ?? [filtro.replace(/^neq\./, "")];
        corpo = visitas.filter((v) => !fora.includes(v.status)).slice(0, 1);
      } else {
        escritas.push({ metodo, url, corpo: JSON.parse(String(init?.body)) });
        corpo = { id: "nova" };
      }
    }
    return new Response(JSON.stringify(corpo), { status: 200, headers: { "content-type": "application/json" } });
  };
  const supabase = createClient("http://teste.local", "chave", { global: { fetch: fetchFalso as typeof fetch } });
  return { supabase: supabase as never, escritas };
}

const opts = {
  osId: "os1",
  clienteId: "c1",
  numero: 7,
  data: "2027-01-10",
  turno: "manha",
  tecnico: "Ana",
  tecnico_id: "t1",
};

describe("agenda da OS com visita reagendada", () => {
  it("editar sem mudar a data não abre outra visita depois da realizada", async () => {
    const { supabase, escritas } = clienteFalso([{ id: "v1", status: "realizado", data: "2027-01-10", turno: "manha" }]);
    expect(await sincronizarAgendamentoOs(supabase, { ...opts, novaVisitaSeRealizada: false })).toBe("v1");
    expect(escritas).toHaveLength(0);
  });

  it("cria uma visita nova quando só resta a reagendada", async () => {
    const { supabase, escritas } = clienteFalso([
      { id: "antiga", status: "reagendado", data: "2027-01-05", turno: "manha" },
    ]);
    await sincronizarAgendamentoOs(supabase, opts);
    expect(escritas).toHaveLength(1);
    expect(escritas[0].metodo).toBe("POST");
    expect(escritas[0].corpo).toMatchObject({ data: "2027-01-10", status: "agendado" });
  });

  it("atualiza a visita pendente em vez de criar outra", async () => {
    const { supabase, escritas } = clienteFalso([
      { id: "antiga", status: "reagendado", data: "2027-01-05", turno: "manha" },
      { id: "atual", status: "agendado", data: "2027-01-08", turno: "manha" },
    ]);
    await sincronizarAgendamentoOs(supabase, opts);
    expect(escritas).toHaveLength(1);
    expect(escritas[0].metodo).toBe("PATCH");
    expect(escritas[0].url.searchParams.get("id")).toBe("eq.atual");
  });

  it("cancelar a OS só mexe nas visitas pendentes", async () => {
    const { supabase, escritas } = clienteFalso([]);
    await sincronizarAgendaStatusOs(supabase, "os1", "cancelada");
    expect(escritas[0].url.searchParams.get("status")).toBe("in.(agendado,confirmado,em_atendimento)");
  });
});
