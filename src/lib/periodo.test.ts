import { describe, expect, it } from "vitest";
import { deslocarMes, mesCurto, mesDoEndereco, nomeMesAno } from "./periodo";

describe("periodo", () => {
  it("usa o mês de hoje quando o endereço não traz um mês válido", () => {
    expect(mesDoEndereco("2026-11", "2026-12-31")).toBe("2026-11");
    for (const v of [undefined, "", "2026-13", "2026-1", "abc"]) expect(mesDoEndereco(v, "2026-12-31")).toBe("2026-12");
  });

  it("atravessa a virada do ano", () => {
    expect(deslocarMes("2026-12", 1)).toBe("2027-01");
    expect(deslocarMes("2026-01", -1)).toBe("2025-12");
  });

  it("escreve o mês por extenso e curto", () => {
    expect(nomeMesAno("2026-03")).toBe("Março de 2026");
    expect(mesCurto("2026-12")).toBe("dez");
  });
});
