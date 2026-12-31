"use client";

import { useState } from "react";
import { formatCurrency, hojeYmdLocal } from "@/lib/format";
import { FORMAS_PAGAMENTO } from "@/lib/formas-pagamento";

const OPCOES = [
  ["tudo", "Sim, tudo"],
  ["parte", "Uma parte"],
  ["nao", "Ainda não"],
] as const;

/**
 * Pagamento ao concluir ou entregar. Já vem em "Sim, tudo": a baixa é automática
 * e só muda quem precisar. Os campos vão no formulário que a contém.
 */
export function ClientePagou({
  saldo,
  forma,
  inicial = "tudo",
}: {
  saldo: number;
  /** Forma de pagamento combinada na OS. */
  forma?: string | null;
  inicial?: "tudo" | "nao";
}) {
  const [resposta, setResposta] = useState<(typeof OPCOES)[number][0]>(inicial);
  const formaInicial = (FORMAS_PAGAMENTO as readonly string[]).includes(forma ?? "") ? forma! : "PIX";

  return (
    <fieldset className="space-y-2 rounded-lg border border-emerald-200 bg-emerald-50/60 p-3">
      <legend className="sr-only">O cliente pagou?</legend>
      <p className="text-sm font-medium text-emerald-900">
        O cliente pagou? <span className="font-normal">{formatCurrency(saldo)}</span>
      </p>
      <input type="hidden" name="cliente_pagou" value={resposta} />
      <div className="grid grid-cols-3 gap-2">
        {OPCOES.map(([valor, rotulo]) => (
          <button
            key={valor}
            type="button"
            aria-pressed={resposta === valor}
            onClick={() => setResposta(valor)}
            className={`min-h-[44px] rounded-lg px-2 text-sm font-medium ${
              resposta === valor ? "bg-emerald-600 text-white" : "bg-white text-slate-700 ring-1 ring-slate-200"
            }`}
          >
            {rotulo}
          </button>
        ))}
      </div>

      {resposta === "nao" ? (
        <p className="text-xs text-emerald-800">O valor fica a receber no financeiro.</p>
      ) : (
        <div className="grid grid-cols-2 gap-2">
          <p className="col-span-2 text-xs text-emerald-800">O sistema dá baixa sozinho no financeiro ao confirmar.</p>
          {resposta === "parte" && (
            <label className="col-span-2 text-xs text-slate-600">
              Valor recebido (R$)
              <input name="valor_recebido" type="number" min="0.01" step="0.01" max={saldo} required className="input py-1.5 text-sm" />
            </label>
          )}
          <label className="text-xs text-slate-600">
            Forma
            <select name="forma_pagamento" defaultValue={formaInicial} className="input py-1.5 text-sm">
              {FORMAS_PAGAMENTO.map((f) => (
                <option key={f} value={f}>
                  {f}
                </option>
              ))}
            </select>
          </label>
          <label className="text-xs text-slate-600">
            Recebido em
            <input name="data_pagamento" type="date" max={hojeYmdLocal()} defaultValue={hojeYmdLocal()} required className="input py-1.5 text-sm" />
          </label>
        </div>
      )}
    </fieldset>
  );
}
