/** Valor total devido (principal + juros + multa). */
export function valorDevido(l: { valor: number; juros?: number; multa?: number }): number {
  return Number(l.valor) + Number(l.juros || 0) + Number(l.multa || 0);
}

/** Saldo ainda em aberto de um lançamento. */
export function saldoEmAberto(l: {
  valor: number;
  valor_pago?: number;
  juros?: number;
  multa?: number;
}): number {
  return Math.max(0, Math.round((valorDevido(l) - Number(l.valor_pago || 0)) * 100) / 100);
}
