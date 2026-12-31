import { calcReceitaFaturamentoOs } from "@/lib/os-valores";

type Item = { tipo: string; descricao: string; subtotal: number | null };
type Os = {
  valor_itens: number;
  valor_visita: number;
  abater_visita: boolean;
  desconto: number;
  acrescimo: number;
  aprovado: boolean;
  servico_executado?: string | null;
  numero: number;
};

const r2 = (n: number) => Math.round(n * 100) / 100;

/**
 * Quanto da OS vai na nota de serviço. Peça fica de fora: pelo item 14.01 da LC 116,
 * peças empregadas no conserto pagam ICMS, não ISS.
 * `sugerido`: sem orçamento aprovado, só a visita foi prestada.
 */
export function valorServicosOs(
  os: Os,
  itens: Item[]
): { total: number; pecas: number; sugerido: number } {
  const visita = Number(os.valor_visita) || 0;
  const faturamento = calcReceitaFaturamentoOs(
    Number(os.valor_itens),
    visita,
    Boolean(os.abater_visita),
    Number(os.desconto),
    Number(os.acrescimo)
  );
  // Visita "abatida" some do faturamento; se o reparo não foi feito, ela continua sendo o serviço prestado.
  const total = Math.max(faturamento, visita);
  const pecas = r2(itens.filter((i) => i.tipo === "peca").reduce((s, i) => s + Number(i.subtotal), 0));
  const servicos = Math.max(0, r2(total - pecas));
  return { total, pecas, sugerido: !os.aprovado && visita > 0 ? visita : servicos };
}

export function descricaoSugerida(os: Os, itens: Item[]): string {
  const servicos = itens.filter((i) => i.tipo !== "peca").map((i) => i.descricao.trim()).filter(Boolean);
  const soVisita = !os.aprovado && Number(os.valor_visita) > 0;
  // O campo "Serviço executado" da OS manda; sem ele, valem os serviços do orçamento.
  const feito = os.servico_executado?.trim() || servicos.join("; ");
  const texto = (!soVisita && feito) || "Visita técnica e avaliação de eletrodoméstico";
  return `${texto.slice(0, 1980)} (OS ${String(os.numero).padStart(5, "0")})`;
}
