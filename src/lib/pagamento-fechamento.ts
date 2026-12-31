import { hojeYmdLocal, parseNumForm } from "@/lib/format";
import { FORMAS_PAGAMENTO } from "@/lib/formas-pagamento";

/** Resposta de "O cliente pagou?" ao concluir ou entregar a OS. */
export type PagamentoFechamento = { valor: number; forma: string | null; data: string | null };

/**
 * Lê e confere a resposta antes de mudar o status, para não concluir a OS com
 * um pagamento que seria recusado depois. null = ainda não pagou.
 */
export function lerPagamentoFechamento(
  fd: FormData | undefined,
  saldo: number,
  hoje = hojeYmdLocal()
): PagamentoFechamento | null {
  const resposta = fd?.get("cliente_pagou");
  if (!fd || (resposta !== "tudo" && resposta !== "parte")) return null;

  const valor = resposta === "tudo" ? saldo : parseNumForm(fd.get("valor_recebido"));
  if (saldo <= 0) throw new Error("Esta OS não tem valor a receber. Atualize a página e confira os pagamentos.");
  if (!(valor > 0)) throw new Error("Informe quanto o cliente pagou.");
  if (valor > saldo + 0.005) throw new Error("O valor recebido é maior do que falta receber desta OS.");

  const forma = String(fd.get("forma_pagamento") || "");
  const data = String(fd.get("data_pagamento") || "");
  if (data && !/^\d{4}-\d{2}-\d{2}$/.test(data)) throw new Error("Data do recebimento inválida.");
  if (data > hoje) throw new Error("A data do pagamento não pode ser no futuro.");

  return {
    valor: Math.round(valor * 100) / 100,
    forma: (FORMAS_PAGAMENTO as readonly string[]).includes(forma) ? forma : null,
    data: data || null,
  };
}
