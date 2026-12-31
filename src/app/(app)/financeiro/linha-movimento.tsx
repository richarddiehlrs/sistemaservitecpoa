import { Linha } from "@/components/financeiro/partes";
import type { Movimento } from "@/lib/financeiro-dados";
import { efeitoNoCaixa } from "@/lib/fluxo-caixa";
import { formatCurrency, formatDate, formatNumeroOS } from "@/lib/format";

/** Um pagamento: quem, quando, como e quanto. */
export function LinhaMovimento({ m, comAno = false }: { m: Movimento; comAno?: boolean }) {
  const valor = efeitoNoCaixa(m);
  return (
    <Linha
      titulo={m.cliente || m.descricao}
      detalhe={[
        comAno ? formatDate(m.data) : formatDate(m.data).slice(0, 5),
        m.osNumero ? formatNumeroOS(m.osNumero) : m.cliente ? m.descricao : m.categoria,
        m.forma ?? "sem forma de pagamento",
        m.taxa > 0 ? `taxa de ${formatCurrency(m.taxa)}` : null,
      ]
        .filter(Boolean)
        .join(", ")}
      valor={`${valor >= 0 ? "+" : "−"} ${formatCurrency(Math.abs(valor))}`}
      cor={valor >= 0 ? "text-green-700" : "text-slate-900"}
      href={m.lancamentoId ? `/financeiro/lancamentos/${m.lancamentoId}` : undefined}
    />
  );
}
