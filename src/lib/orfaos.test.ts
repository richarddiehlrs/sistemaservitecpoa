import { describe, expect, it } from "vitest";
import { excluirAgendamentosOrfaos, excluirLancamentosOrfaos } from "@/lib/orfaos";
import { ehPapel } from "@/lib/permissoes";

/** Cliente falso que anota os filtros aplicados em cada exclusão. */
function clienteFalso() {
  const passos: string[] = [];
  const q: Record<string, unknown> = {};
  for (const m of ["delete", "is", "ilike", "or", "eq"]) {
    q[m] = (...a: unknown[]) => {
      passos.push([m, ...a].join(" "));
      return q;
    };
  }
  q.then = (ok: (v: unknown) => void) => ok({ error: null });
  return { passos, cliente: { from: () => q } as never };
}

describe("limpeza de órfãos", () => {
  it("nunca alcança registro ligado a uma OS, em lote ou por id", async () => {
    for (const excluir of [excluirAgendamentosOrfaos, excluirLancamentosOrfaos]) {
      for (const id of [undefined, "x"]) {
        const { passos, cliente } = clienteFalso();
        await excluir(cliente, id);
        expect(passos).toContain("is os_id ");
        expect(passos.some((p) => p.includes("OS-%"))).toBe(true);
        expect(passos.includes("eq id x")).toBe(id === "x");
      }
    }
  });
});

describe("papel do usuário", () => {
  it("só aceita os papéis que existem", () => {
    expect(ehPapel("admin")).toBe(true);
    expect(ehPapel("dono")).toBe(false);
    expect(ehPapel("toString")).toBe(false);
    expect(ehPapel("")).toBe(false);
  });
});
