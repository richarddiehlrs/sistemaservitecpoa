"use client";

import { useState } from "react";
import { createPortal } from "react-dom";
import { Loader2, Plus, X } from "lucide-react";
import type { CategoriaFinanceira } from "@/types/database";
import type { ActionResult } from "@/lib/action-result";
import { FORMAS_PAGAMENTO } from "@/lib/formas-pagamento";
import { hojeYmdLocal } from "@/lib/format";
import { useAction } from "./use-action";

const CAMPO = "input min-h-[48px] text-base";

/** Lançar um gasto ou um recebimento avulso. O que é raro fica em "Mais opções". */
export function LancamentoForm({
  categorias,
  action,
  rotulo = "Novo lançamento",
  className = "btn-primary",
}: {
  categorias: CategoriaFinanceira[];
  action: (formData: FormData) => Promise<ActionResult>;
  rotulo?: string;
  className?: string;
}) {
  const [aberto, setAberto] = useState(false);
  const [tipo, setTipo] = useState<"receita" | "despesa">("despesa");
  const [pago, setPago] = useState(true);
  const { run, pending } = useAction();
  const hoje = hojeYmdLocal();
  const gasto = tipo === "despesa";

  function enviar(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const data = String(fd.get("data") || hoje);
    fd.set("data_vencimento", data);
    if (pago) fd.set("data_pagamento", data);
    // Gasto já pago vale no mês em que foi pago, a menos que a pessoa diga outro
    if (!fd.get("data_competencia")) fd.set("data_competencia", pago ? data : hoje);
    run(() => action(fd), { successMsg: "Lançamento salvo.", onSuccess: () => setAberto(false) });
  }

  return (
    <>
      <button type="button" onClick={() => setAberto(true)} className={className}>
        <Plus className="h-5 w-5" aria-hidden /> {rotulo}
      </button>

      {/* No body: dentro da página, o quadro ficaria atrás das barras de cima e de baixo */}
      {aberto && createPortal(
        <div className="fixed inset-0 z-[80] flex items-start justify-center overflow-y-auto bg-black/40 p-4 text-slate-900">
          <div role="dialog" aria-modal="true" aria-labelledby="titulo-lancar" className="card my-4 w-full max-w-lg p-5">
            <div className="mb-3 flex items-center justify-between">
              <h2 id="titulo-lancar" className="text-lg font-bold">Lançar</h2>
              <button type="button" onClick={() => setAberto(false)} aria-label="Fechar" className="-mr-2 flex h-11 w-11 items-center justify-center text-slate-500">
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={enviar} className="space-y-4">
              <input type="hidden" name="tipo" value={tipo} />
              <input type="hidden" name="status" value={pago ? "pago" : "pendente"} />

              <Escolha
                opcoes={[["Gasto", gasto], ["Recebimento", !gasto]]}
                aoEscolher={(i) => setTipo(i === 0 ? "despesa" : "receita")}
              />
              <label className="block">
                <span className="label">Valor (R$)</span>
                <input name="valor" type="number" inputMode="decimal" step="0.01" min="0.01" required className={CAMPO} />
              </label>
              <label className="block">
                <span className="label">{gasto ? "O que foi" : "De quem ou do quê"}</span>
                <input name="descricao" required className={CAMPO} />
              </label>
              <label className="block">
                <span className="label">Tipo de {gasto ? "gasto" : "recebimento"}</span>
                <select key={tipo} name="categoria_id" className={CAMPO}>
                  <option value="">Sem tipo</option>
                  {categorias
                    .filter((c) => c.tipo === tipo)
                    .map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.nome}
                      </option>
                    ))}
                </select>
              </label>
              <Escolha
                opcoes={[[gasto ? "Já paguei" : "Já recebi", pago], [gasto ? "Vou pagar" : "Vou receber", !pago]]}
                aoEscolher={(i) => setPago(i === 0)}
              />
              <div className="grid grid-cols-2 gap-3">
                <label className="block min-w-0">
                  <span className="label">{pago ? (gasto ? "Pago em" : "Recebido em") : "Vence em"}</span>
                  <input key={String(pago)} name="data" type="date" required max={pago ? hoje : undefined} defaultValue={hoje} className={CAMPO} />
                </label>
                <label className="block min-w-0">
                  <span className="label">Forma</span>
                  <select name="forma_pagamento" required={pago} className={CAMPO} defaultValue="">
                    <option value="">Escolha</option>
                    {FORMAS_PAGAMENTO.map((f) => (
                      <option key={f}>{f}</option>
                    ))}
                  </select>
                </label>
              </div>

              <details>
                <summary className="flex min-h-[44px] cursor-pointer items-center font-semibold text-brand-700">Mais opções</summary>
                <div className="space-y-4 pt-1">
                  <div className="grid grid-cols-2 gap-3">
                    <label className="block min-w-0">
                      <span className="label">Parcelas (uma por mês)</span>
                      <input name="parcelas" type="number" inputMode="numeric" min="1" max="36" defaultValue={1} className={CAMPO} />
                    </label>
                    <label className="block min-w-0">
                      <span className="label">Taxa do cartão (R$)</span>
                      <input name="taxa_cartao" type="number" inputMode="decimal" step="0.01" min="0" defaultValue={0} className={CAMPO} />
                    </label>
                  </div>
                  <label className="block">
                    <span className="label">Contar no mês de (se for outro)</span>
                    <input name="data_competencia" type="date" className={CAMPO} />
                  </label>
                  {!gasto && (
                    <label className="block">
                      <span className="label">Técnico</span>
                      <input name="tecnico" className={CAMPO} />
                    </label>
                  )}
                  <label className="block">
                    <span className="label">Observações</span>
                    <textarea name="observacoes" rows={2} className={CAMPO} />
                  </label>
                </div>
              </details>

              <button type="submit" className="btn-toque bg-brand-700 text-white" disabled={pending}>
                {pending && <Loader2 className="h-5 w-5 animate-spin" aria-hidden />}
                Salvar
              </button>
            </form>
          </div>
        </div>,
        document.body
      )}
    </>
  );
}

function Escolha({ opcoes, aoEscolher }: { opcoes: [string, boolean][]; aoEscolher: (indice: number) => void }) {
  return (
    <div className="flex rounded-xl bg-slate-100 p-1">
      {opcoes.map(([texto, ativa], i) => (
        <button
          key={texto}
          type="button"
          aria-pressed={ativa}
          onClick={() => aoEscolher(i)}
          className={`min-h-[44px] flex-1 rounded-lg text-base ${ativa ? "bg-white font-bold text-brand-700 shadow-sm" : "font-medium text-slate-600"}`}
        >
          {texto}
        </button>
      ))}
    </div>
  );
}
