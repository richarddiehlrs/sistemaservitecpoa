"use client";

import { useState, useTransition } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { Loader2, HandCoins, X } from "lucide-react";
import { formatCurrency, hojeYmdLocal } from "@/lib/format";
import { FORMAS_PAGAMENTO } from "@/lib/formas-pagamento";
import { useToast } from "./toast";
import type { FinanceiroActionResult } from "@/app/(app)/financeiro/actions";

function mensagemErro(err: unknown): string {
  const digest = (err as { digest?: string })?.digest;
  if (typeof digest === "string" && digest.startsWith("NEXT_REDIRECT")) {
    throw err;
  }
  if (err instanceof Error && err.message) return err.message;
  return "Erro ao registrar pagamento.";
}

export function RegistrarPagamento({
  lancamento,
  action,
  contas = [],
  rotulo,
  className = "rounded p-1.5 text-green-600 hover:bg-green-50",
}: {
  lancamento: {
    id: string;
    descricao: string;
    valor: number;
    valor_pago: number;
    juros: number;
    multa: number;
    forma_pagamento?: string | null;
  };
  action: (formData: FormData) => Promise<FinanceiroActionResult>;
  contas?: { id: string; nome: string }[];
  /** Texto do botão; sem ele, aparece só o ícone. */
  rotulo?: string;
  className?: string;
}) {
  const [aberto, setAberto] = useState(false);
  const [pending, startTransition] = useTransition();
  const toast = useToast();
  const router = useRouter();

  const devido = Number(lancamento.valor) + Number(lancamento.juros) + Number(lancamento.multa);
  const saldo = Math.max(0, Math.round((devido - Number(lancamento.valor_pago)) * 100) / 100);

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    startTransition(async () => {
      try {
        const res = await action(fd);
        if (!res.ok) {
          toast.push(res.error, "error");
          return;
        }
        toast.push("Pagamento registrado.", "success");
        setAberto(false);
        router.refresh();
      } catch (err) {
        toast.push(mensagemErro(err), "error");
      }
    });
  }

  return (
    <>
      <button
        onClick={() => setAberto(true)}
        type="button"
        className={className}
        title="Registrar pagamento"
      >
        {rotulo ?? <HandCoins className="h-4 w-4" />}
      </button>

      {aberto && createPortal(
        <div className="fixed inset-0 z-[80] flex items-start justify-center overflow-y-auto bg-black/40 p-4">
          <div className="card my-8 w-full max-w-md p-6">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-lg font-semibold">Registrar pagamento</h3>
              <button onClick={() => setAberto(false)} className="text-slate-400 hover:text-slate-600">
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mb-4 rounded-lg bg-slate-50 p-3 text-sm">
              <p className="font-medium text-slate-800">{lancamento.descricao}</p>
              <div className="mt-1 flex justify-between text-slate-500">
                <span>Valor: {formatCurrency(lancamento.valor)}</span>
                <span>Já pago: {formatCurrency(lancamento.valor_pago)}</span>
              </div>
              <p className="mt-1 font-semibold text-brand-700">Saldo devedor: {formatCurrency(saldo)}</p>
            </div>

            <form onSubmit={submit} className="space-y-3">
              <input type="hidden" name="lancamento_id" value={lancamento.id} />
              <div>
                <label className="label">Valor pago agora (R$)</label>
                <input name="valor" type="number" step="0.01" min="0" defaultValue={saldo.toFixed(2)} required className="input" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="label">Juros (R$)</label>
                  <input name="juros" type="number" step="0.01" min="0" defaultValue={0} className="input" />
                </div>
                <div>
                  <label className="label">Multa (R$)</label>
                  <input name="multa" type="number" step="0.01" min="0" defaultValue={0} className="input" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="label">Data do pagamento</label>
                  <input name="data_pagamento" type="date" className="input" max={hojeYmdLocal()} defaultValue={hojeYmdLocal()} />
                </div>
                <div>
                  <label className="label">Forma</label>
                  <select name="forma_pagamento" className="input" defaultValue={lancamento.forma_pagamento ?? ""}>
                    <option value="">-</option>
                    {FORMAS_PAGAMENTO.map((f) => (
                      <option key={f}>{f}</option>
                    ))}
                  </select>
                </div>
              </div>
              {contas.length > 0 && (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="label">Conta</label>
                    <select name="conta_id" className="input" defaultValue="">
                      <option value="">Automática (pela forma)</option>
                      {contas.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.nome}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="label">Taxa retida (R$)</label>
                    <input name="taxa" type="number" step="0.01" min="0" defaultValue={0} className="input" />
                  </div>
                </div>
              )}
              <input name="observacao" className="input" placeholder="Observação (opcional)" />
              <div className="flex justify-end gap-2 pt-1">
                <button type="button" onClick={() => setAberto(false)} className="btn-secondary">Cancelar</button>
                <button type="submit" className="btn-primary" disabled={pending}>
                  {pending && <Loader2 className="h-4 w-4 animate-spin" />}
                  Confirmar
                </button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}
    </>
  );
}
