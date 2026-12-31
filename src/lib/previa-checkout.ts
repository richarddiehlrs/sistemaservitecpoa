import { formatCurrency } from "@/lib/format";
import { statusPosCheckout, type CheckoutResultado } from "@/lib/transicao-status";
import type { StatusOS } from "@/types/database";

/**
 * O que vai acontecer ao encerrar a visita, dito antes de confirmar.
 * Usa a mesma regra de situação do servidor (`statusPosCheckout`).
 */
export function previaCheckout(e: {
  resultado: CheckoutResultado;
  tipoAtendimento?: string | null;
  /** Já aprovado, ou aprovado agora no local. */
  aprovado: boolean;
  temOrcamento: boolean;
  valorVisita: number;
  visitaPendente: boolean;
  visitaPagaAgora: boolean;
  retornoAgendado: boolean;
  /** Falta pagar, já contando a visita paga agora. */
  saldo: number;
  recebidoAgora: number;
  retornoGarantia: boolean;
}): { status: StatusOS | null; dinheiro: string; falta: string | null } {
  const tipo = e.tipoAtendimento ?? "domicilio";
  const visitaPaga = e.valorVisita > 0 && (!e.visitaPendente || e.visitaPagaAgora);

  const falta =
    e.resultado === "servico_concluido" && tipo === "domicilio" && !e.aprovado && !e.temOrcamento && !visitaPaga
      ? 'A ordem ainda não tem serviço nem peça com valor. Coloque os valores antes de encerrar, ou escolha "Só avaliação".'
      : null;

  const status =
    e.resultado === "coletado_oficina"
      ? e.aprovado
        ? "aprovada"
        : "em_analise"
      : statusPosCheckout(
          {
            status: "em_execucao",
            aprovado: e.aprovado,
            tipo_atendimento: tipo,
            temOrcamento: e.temOrcamento,
            visitaPaga,
            retornoAgendado: e.retornoAgendado,
          },
          e.resultado
        );

  const entra = (e.visitaPendente && e.visitaPagaAgora ? e.valorVisita : 0) + e.recebidoAgora;
  const resta = e.aprovado && !e.retornoGarantia ? Math.max(0, e.saldo - e.recebidoAgora) : 0;
  const partes = [
    entra > 0 ? `${formatCurrency(entra)} entram no financeiro como recebidos.` : null,
    resta > 0.004 ? `${formatCurrency(resta)} ficam a receber.` : null,
  ].filter(Boolean);

  return { status, dinheiro: partes.join(" ") || "Nada entra no financeiro agora.", falta };
}
