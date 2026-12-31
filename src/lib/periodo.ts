/** Mês das telas de gestão, sempre como "AAAA-MM" e sem depender do fuso do servidor. */

const NOMES = [
  "Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho",
  "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro",
];

const partes = (mes: string) => mes.split("-").map(Number) as [number, number];

/** Mês pedido no endereço, ou o mês de `hoje` (AAAA-MM-DD) quando faltar ou for inválido. */
export function mesDoEndereco(valor: string | undefined, hoje: string): string {
  return /^\d{4}-(0[1-9]|1[0-2])$/.test(valor ?? "") ? valor! : hoje.slice(0, 7);
}

export function deslocarMes(mes: string, n: number): string {
  const [a, m] = partes(mes);
  const d = new Date(Date.UTC(a, m - 1 + n, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

/** "2026-12" → "Dezembro" */
export function nomeMes(mes: string): string {
  return NOMES[partes(mes)[1] - 1];
}

/** "2026-12" → "Dezembro de 2026" */
export function nomeMesAno(mes: string): string {
  return `${nomeMes(mes)} de ${partes(mes)[0]}`;
}

/** "2026-12" → "dez" */
export function mesCurto(mes: string): string {
  return nomeMes(mes).slice(0, 3).toLowerCase();
}
