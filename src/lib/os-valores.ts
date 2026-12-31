/**
 * Total a pagar pelo cliente.
 * - abater_visita = true: visita já foi paga → desconta do serviço
 * - abater_visita = false: visita cobrada junto → soma ao serviço
 */
export function calcValorTotalCliente(
  valorItens: number,
  valorVisita: number,
  abaterVisita: boolean,
  desconto: number,
  acrescimo: number
): number {
  const base = Number(valorItens) + Number(acrescimo) - Number(desconto);
  const total = abaterVisita
    ? base - Number(valorVisita)
    : base + Number(valorVisita);
  return Math.max(0, Math.round(total * 100) / 100);
}

/** Subtotal de serviços/peças antes da visita. */
export function calcSubtotalServicosOs(
  valorItens: number,
  desconto: number,
  acrescimo: number
): number {
  return Math.max(
    0,
    Math.round((Number(valorItens) + Number(acrescimo) - Number(desconto)) * 100) / 100
  );
}

/**
 * Valor nominal da receita (competência / faturamento).
 * Com visita abatida: faturamento = subtotal dos serviços (visita entra como pagamento, não reduz receita).
 */
export function calcReceitaFaturamentoOs(
  valorItens: number,
  valorVisita: number,
  abaterVisita: boolean,
  desconto: number,
  acrescimo: number
): number {
  if (abaterVisita) {
    return calcSubtotalServicosOs(valorItens, desconto, acrescimo);
  }
  return calcValorTotalCliente(valorItens, valorVisita, false, desconto, acrescimo);
}

/**
 * Quanto o cliente ainda deve: o menor entre o total do cliente e
 * (faturamento − tudo o que já foi pago), nunca abaixo de zero.
 * A visita abatida já saiu do total; por isso o que foi pago é descontado
 * do faturamento, senão a visita seria descontada duas vezes.
 */
export function calcSaldoAReceber(opts: {
  totalCliente: number;
  faturamento: number;
  valorPago: number;
}): number {
  const emAberto = Number(opts.faturamento) - (Number(opts.valorPago) || 0);
  const saldo = Math.min(Number(opts.totalCliente), emAberto);
  return Math.max(0, Math.round(saldo * 100) / 100);
}

/** Total que combina com "recebido" e "saldo": com pagamento registrado, a visita paga aparece no recebido. */
export function totalParaExibicao(totalCliente: number, faturamento: number, valorPago: number): number {
  return valorPago > 0 ? faturamento : totalCliente;
}

export function linhaVisitaValor(
  valorVisita: number,
  abaterVisita: boolean
): { prefixo: string; valor: number; label: string } {
  const v = Number(valorVisita) || 0;
  if (v <= 0) return { prefixo: "", valor: 0, label: "" };
  if (abaterVisita) {
    return {
      prefixo: "- ",
      valor: v,
      label: "Visita técnica (já paga — abatida do reparo)",
    };
  }
  return {
    prefixo: "+ ",
    valor: v,
    label: "Visita técnica",
  };
}

/** Resumo financeiro para check-out do técnico. */
export type OsResumoCheckout = {
  valorVisita: number;
  abaterVisita: boolean;
  saldoCliente: number;
  faturamento: number;
  valorPago: number;
  saldoRestante: number;
  visitaPaga: boolean;
  aprovado: boolean;
  retornoGarantia?: boolean;
  /** "domicilio" ou "oficina": o check-out só muda a situação de OS de domicílio. */
  tipoAtendimento?: string | null;
  /** Valores da OS, para recalcular o saldo conforme as respostas do check-out. */
  valores: ValoresOs;
};

export type ValoresOs = {
  valor_itens: number;
  valor_visita: number;
  abater_visita: boolean;
  desconto: number;
  acrescimo: number;
};

/** A visita ainda não consta como recebida: é preciso perguntar no check-out. */
export function visitaPendenteDePagamento(valorVisita: number, valorPago: number): boolean {
  return Number(valorVisita) > 0 && Number(valorPago) + 0.001 < Number(valorVisita);
}

/**
 * Efeito da resposta "o cliente pagou a visita?" no check-out.
 * - Orçamento já aprovado: o valor combinado não muda; a visita paga só reduz o saldo.
 * - Ainda não aprovado: paga → abate do reparo; não paga → soma ao total.
 */
export function saldoNoCheckout(
  os: ValoresOs,
  opts: { aprovado: boolean; valorPago: number; visitaPagaAgora: boolean }
): { abaterVisita: boolean; totalCliente: number; saldo: number } {
  const pendente = visitaPendenteDePagamento(os.valor_visita, opts.valorPago);
  let abaterVisita = Boolean(os.abater_visita);
  if (!opts.aprovado && pendente) {
    if (opts.visitaPagaAgora) abaterVisita = true;
    else if (Number(os.valor_itens) > 0) abaterVisita = false;
  }
  const args = [
    Number(os.valor_itens),
    Number(os.valor_visita),
    abaterVisita,
    Number(os.desconto),
    Number(os.acrescimo),
  ] as const;
  const totalCliente = calcValorTotalCliente(...args);
  const valorPago = pendente && opts.visitaPagaAgora ? Number(os.valor_visita) : Number(opts.valorPago);
  return {
    abaterVisita,
    totalCliente,
    saldo: calcSaldoAReceber({ totalCliente, faturamento: calcReceitaFaturamentoOs(...args), valorPago }),
  };
}

export function resumoFinanceiroOs(
  os: {
    valor_itens: number;
    valor_visita: number;
    abater_visita: boolean;
    desconto: number;
    acrescimo: number;
    motivo_atendimento?: string | null;
    aprovado?: boolean;
    tipo_atendimento?: string | null;
  },
  extras?: { valorPago?: number }
): OsResumoCheckout {
  const valorItens = Number(os.valor_itens) || 0;
  const valorVisita = Number(os.valor_visita) || 0;
  const desconto = Number(os.desconto) || 0;
  const acrescimo = Number(os.acrescimo) || 0;
  const abaterVisita = Boolean(os.abater_visita);
  const saldoCliente = calcValorTotalCliente(valorItens, valorVisita, abaterVisita, desconto, acrescimo);
  const valorPago = Number(extras?.valorPago) || 0;
  const visitaPaga = abaterVisita && valorVisita > 0 && valorPago + 0.001 >= valorVisita;
  const faturamento = calcReceitaFaturamentoOs(valorItens, valorVisita, abaterVisita, desconto, acrescimo);
  return {
    tipoAtendimento: os.tipo_atendimento,
    valorVisita,
    abaterVisita,
    saldoCliente,
    faturamento,
    valorPago,
    saldoRestante: calcSaldoAReceber({ totalCliente: saldoCliente, faturamento, valorPago }),
    visitaPaga,
    aprovado: Boolean(os.aprovado),
    retornoGarantia: os.motivo_atendimento === "retorno_garantia",
    valores: {
      valor_itens: valorItens,
      valor_visita: valorVisita,
      abater_visita: abaterVisita,
      desconto,
      acrescimo,
    },
  };
}

export function resumoOrcamentoCliente(opts: {
  valor_itens: number;
  valor_visita: number;
  abater_visita: boolean;
  desconto?: number;
  acrescimo?: number;
}) {
  const valorItens = Number(opts.valor_itens) || 0;
  const valorVisita = Number(opts.valor_visita) || 0;
  const desconto = Number(opts.desconto) || 0;
  const acrescimo = Number(opts.acrescimo) || 0;
  const abaterVisita = Boolean(opts.abater_visita);

  const subtotalServicos = Math.round((valorItens + acrescimo - desconto) * 100) / 100;
  const total = calcValorTotalCliente(valorItens, valorVisita, abaterVisita, desconto, acrescimo);
  const visitaLinha = linhaVisitaValor(valorVisita, abaterVisita);

  return {
    valorItens,
    valorVisita,
    abaterVisita,
    desconto,
    acrescimo,
    subtotalServicos,
    total,
    visitaLinha,
    mostraAbatimentoVisita: abaterVisita && valorVisita > 0,
    labelTotal: abaterVisita && valorVisita > 0 ? "Total do reparo (resta pagar)" : "Total",
    textoVisitaPaga:
      abaterVisita && valorVisita > 0
        ? `A visita técnica de ${valorVisita.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })} já foi paga na primeira ida e foi abatida do valor do reparo.`
        : null,
  };
}
