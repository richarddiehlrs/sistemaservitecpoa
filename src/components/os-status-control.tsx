"use client";

import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { STATUS_OS_LABEL, formatCurrency, parseNumForm } from "@/lib/format";
import { calcValorSinal } from "@/lib/os-pagamentos";
import { FORMAS_PAGAMENTO } from "@/lib/formas-pagamento";
import type { ActionResult } from "@/lib/action-result";
import { ClientePagou } from "./cliente-pagou";
import { useAction } from "./use-action";
import { efeitosMudancaStatus, transicoesSugeridas } from "@/lib/transicao-status";
import type { StatusOS } from "@/types/database";

export function OsStatusControl({
  statusAtual,
  action,
  transicoesPermitidas = [],
  saldoRestante = 0,
  percentualSinalPadrao = 50,
  aprovado = false,
  saldoFechamento = 0,
  formaPagamentoOs = null,
}: {
  statusAtual: string;
  action: (formData: FormData) => Promise<ActionResult>;
  transicoesPermitidas?: string[];
  saldoRestante?: number;
  percentualSinalPadrao?: number;
  aprovado?: boolean;
  /** Baixa automática ao concluir ou entregar (dá para mudar na hora). */
  saldoFechamento?: number;
  formaPagamentoOs?: string | null;
}) {
  const opcoes = transicoesPermitidas.length > 0 ? transicoesPermitidas : [statusAtual];
  const fluxo = transicoesSugeridas(statusAtual as StatusOS);
  const sugeridas = opcoes.filter((k) => k !== statusAtual && fluxo.includes(k as StatusOS));
  const outras = opcoes.filter((k) => k !== statusAtual && !fluxo.includes(k as StatusOS));
  const [status, setStatus] = useState(statusAtual);
  const [obs, setObs] = useState("");
  const [clientePagou, setClientePagou] = useState(false);
  const [valorRecebido, setValorRecebido] = useState("");
  const [formaPagamento, setFormaPagamento] = useState("PIX");
  const { run, pending } = useAction();
  const fechando = status !== statusAtual && (status === "concluida" || status === "entregue");
  const podePagamentoFechamento = fechando && saldoFechamento > 0;

  const indoParaPeca = status === "aguardando_peca" && status !== statusAtual;
  const efeitos = status !== statusAtual ? efeitosMudancaStatus(statusAtual as StatusOS, status as StatusOS, aprovado) : [];
  const podePagamentoPeca = indoParaPeca && aprovado && saldoRestante > 0;
  const valorSinal = calcValorSinal(saldoRestante, percentualSinalPadrao);
  const valor30 = calcValorSinal(saldoRestante, 30);
  const valor50 = calcValorSinal(saldoRestante, 50);

  useEffect(() => {
    setStatus(statusAtual);
  }, [statusAtual]);

  useEffect(() => {
    if (!indoParaPeca) {
      setClientePagou(false);
      setValorRecebido("");
    }
  }, [indoParaPeca]);

  function handle(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = podePagamentoFechamento ? new FormData(e.currentTarget) : new FormData();
    fd.set("status", status);
    fd.set("observacao", obs);
    if (podePagamentoPeca && clientePagou) {
      const valor = parseNumForm(valorRecebido || null);
      if (valor > 0) {
        fd.set("registrar_pagamento_peca", "on");
        fd.set("valor_recebido", valorRecebido);
        fd.set("forma_pagamento", formaPagamento);
      }
    }
    run(() => action(fd), {
      successMsg: "Status atualizado.",
      onSuccess: () => {
        setObs("");
        setClientePagou(false);
        setValorRecebido("");
      },
    });
  }

  if (transicoesPermitidas.length === 0) {
    return (
      <p className="text-sm text-slate-500">
        Nenhuma alteração de status disponível para seu perfil nesta etapa.
      </p>
    );
  }

  return (
    <form onSubmit={handle} className="space-y-2">
      <select className="input" value={status} onChange={(e) => setStatus(e.target.value)}>
        <option value={statusAtual}>{STATUS_OS_LABEL[statusAtual] ?? statusAtual} (atual)</option>
        {sugeridas.length > 0 && (
          <optgroup label="Próximo passo">
            {sugeridas.map((k) => (
              <option key={k} value={k}>
                {STATUS_OS_LABEL[k] ?? k}
              </option>
            ))}
          </optgroup>
        )}
        {outras.length > 0 && (
          <optgroup label="Corrigir para">
            {outras.map((k) => (
              <option key={k} value={k}>
                {STATUS_OS_LABEL[k] ?? k}
              </option>
            ))}
          </optgroup>
        )}
      </select>

      {efeitos.length > 0 && (
        <ul className="space-y-1 rounded-lg border border-brand-100 bg-brand-50/60 px-3 py-2 text-xs text-brand-900">
          {efeitos.map((e) => (
            <li key={e}>• {e}</li>
          ))}
        </ul>
      )}
      <input
        className="input"
        placeholder="Observação (opcional)"
        value={obs}
        onChange={(e) => setObs(e.target.value)}
      />

      {podePagamentoPeca && (
        <div className="rounded-lg border border-orange-200 bg-orange-50/60 p-3 space-y-2">
          <label className="flex items-start gap-2 text-xs text-slate-700">
            <input
              type="checkbox"
              className="mt-0.5"
              checked={clientePagou}
              onChange={(e) => setClientePagou(e.target.checked)}
            />
            <span>Cliente pagou agora (entrada / sinal da peça) — opcional</span>
          </label>
          {clientePagou && (
            <>
              <div className="flex flex-wrap gap-1">
                {percentualSinalPadrao > 0 && valorSinal > 0 && (
                  <button
                    type="button"
                    className="rounded-full bg-white px-2 py-0.5 text-[10px] font-medium text-slate-700 ring-1 ring-slate-200"
                    onClick={() => setValorRecebido(String(valorSinal))}
                  >
                    {percentualSinalPadrao}% ({formatCurrency(valorSinal)})
                  </button>
                )}
                {valor30 > 0 && (
                  <button
                    type="button"
                    className="rounded-full bg-white px-2 py-0.5 text-[10px] font-medium text-slate-700 ring-1 ring-slate-200"
                    onClick={() => setValorRecebido(String(valor30))}
                  >
                    30% ({formatCurrency(valor30)})
                  </button>
                )}
                {valor50 > 0 && (
                  <button
                    type="button"
                    className="rounded-full bg-white px-2 py-0.5 text-[10px] font-medium text-slate-700 ring-1 ring-slate-200"
                    onClick={() => setValorRecebido(String(valor50))}
                  >
                    50% ({formatCurrency(valor50)})
                  </button>
                )}
                <button
                  type="button"
                  className="rounded-full bg-white px-2 py-0.5 text-[10px] font-medium text-slate-700 ring-1 ring-slate-200"
                  onClick={() => setValorRecebido(String(saldoRestante))}
                >
                  Saldo ({formatCurrency(saldoRestante)})
                </button>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="number"
                  min="0.01"
                  step="0.01"
                  max={saldoRestante}
                  value={valorRecebido}
                  onChange={(e) => setValorRecebido(e.target.value)}
                  className="input py-1.5 text-sm"
                  placeholder="Valor (R$)"
                />
                <select
                  value={formaPagamento}
                  onChange={(e) => setFormaPagamento(e.target.value)}
                  className="input py-1.5 text-sm"
                >
                  {FORMAS_PAGAMENTO.map((f) => (
                    <option key={f} value={f}>
                      {f}
                    </option>
                  ))}
                </select>
              </div>
            </>
          )}
        </div>
      )}

      {podePagamentoFechamento && <ClientePagou key={status} saldo={saldoFechamento} forma={formaPagamentoOs} />}

      <button
        type="submit"
        disabled={pending || status === statusAtual}
        className="btn-primary w-full"
      >
        {pending && <Loader2 className="h-4 w-4 animate-spin" />}
        Atualizar status
      </button>
    </form>
  );
}
