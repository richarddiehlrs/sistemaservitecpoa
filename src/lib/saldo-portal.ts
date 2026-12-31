import { calcReceitaFaturamentoOs, calcValorTotalCliente } from "@/lib/os-valores";

export type OsValoresPortal = {
  status: string;
  valor_itens: number;
  valor_visita: number;
  abater_visita: boolean;
  desconto: number;
  acrescimo: number;
};

export type ReceitaPortal = {
  valor: number;
  valor_pago: number | null;
  juros: number | null;
  multa: number | null;
};

export type PagamentoPortal =
  | { situacao: "a_pagar"; saldo: number; pago: number }
  | { situacao: "quitado"; pago: number }
  /** Sem valor confiável para cobrar: o PIX sai sem valor. */
  | { situacao: "desconhecido" };

const r2 = (v: number) => Math.round(v * 100) / 100;

/**
 * Saldo = o menor entre o total do cliente e (faturamento − tudo o que já foi pago).
 * Com visita abatida, o total já desconta a visita e o pagamento dela também está em
 * valor_pago; partir do faturamento evita descontar a visita duas vezes.
 */
export function calcularPagamentoPortal(os: OsValoresPortal, receita: ReceitaPortal | null): PagamentoPortal {
  const valores = [
    Number(os.valor_itens) || 0,
    Number(os.valor_visita) || 0,
    Boolean(os.abater_visita),
    Number(os.desconto) || 0,
    Number(os.acrescimo) || 0,
  ] as const;
  const total = calcValorTotalCliente(...valores);
  const fechada = os.status === "concluida" || os.status === "entregue";

  // OS fechada sem conta ativa: cobrança cancelada ou encerrada no corte do financeiro
  if (!receita && fechada) return { situacao: "desconhecido" };

  const pago = r2(Number(receita?.valor_pago) || 0);
  const encargos = (Number(receita?.juros) || 0) + (Number(receita?.multa) || 0);
  // Depois de concluída vale o valor da conta, que pode ter recebido abatimento
  const faturamento = fechada && receita ? Number(receita.valor) : calcReceitaFaturamentoOs(...valores);
  const saldo = Math.max(0, r2(Math.min(total, faturamento - pago) + encargos));

  if (saldo > 0) return { situacao: "a_pagar", saldo, pago };
  return pago > 0 ? { situacao: "quitado", pago } : { situacao: "desconhecido" };
}
