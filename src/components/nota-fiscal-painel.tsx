"use client";

import Link from "next/link";
import { useState } from "react";
import { FileText, Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useToast } from "@/components/toast";
import { useAction } from "@/components/use-action";
import { formatCurrency, formatDate } from "@/lib/format";
import type { ActionResult } from "@/lib/action-result";
import type { NotaFiscal } from "@/types/database";
import { cancelarNotaOs, conferirNotaOs, emitirNotaOs } from "@/app/(app)/ordens/nota-fiscal-actions";

type Nota = Pick<
  NotaFiscal,
  "id" | "ambiente" | "status" | "valor" | "numero_nfse" | "chave_acesso" | "motivo" | "competencia"
> & { link: string | null; whatsapp: string | null };

type Resultado = ActionResult<{ status: NotaFiscal["status"]; mensagem: string }>;

const ROTULO: Record<NotaFiscal["status"], { texto: string; cor: string }> = {
  processando: { texto: "Sem resposta ainda", cor: "bg-amber-100 text-amber-800" },
  autorizada: { texto: "Emitida", cor: "bg-green-100 text-green-800" },
  rejeitada: { texto: "Recusada", cor: "bg-red-100 text-red-800" },
  cancelada: { texto: "Cancelada", cor: "bg-slate-200 text-slate-700" },
};

export function NotaFiscalPainel(p: {
  osId: string;
  teste: boolean;
  pecas: number;
  total: number;
  sugerido: number;
  descricao: string;
  competencia: string;
  hoje: string;
  clienteNome: string;
  clienteTemDocumento: boolean;
  cancelada: boolean;
  ehAdmin: boolean;
  notas: Nota[];
}) {
  const { run, pending } = useAction();
  const toast = useToast();
  const router = useRouter();
  const [aberto, setAberto] = useState(false);
  const [cancelando, setCancelando] = useState<string | null>(null);
  const emAndamento = p.notas.some((n) => n.status === "processando");

  // "Recusada" e "sem resposta" também chegam como ok:true; o aviso precisa dizer qual foi.
  function executar(acao: () => Promise<Resultado>, depois?: () => void) {
    run(async () => {
      const r = await acao();
      if (r.ok && r.data) {
        toast.push(r.data.mensagem, r.data.status === "rejeitada" ? "error" : "success");
        if (r.data.status !== "rejeitada") depois?.();
        router.refresh();
      }
      return r;
    }, { refresh: false });
  }

  return (
    <div className="card p-5">
      <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold text-slate-700">
        <FileText className="h-4 w-4" /> Nota fiscal de serviço
        {p.teste && <span className="rounded bg-amber-100 px-2 py-0.5 text-xs text-amber-800">Modo teste</span>}
      </h3>

      {p.notas.length > 0 && (
        <ul className="mb-3 space-y-2">
          {p.notas.map((n) => (
            <li key={n.id} className="rounded-lg border border-slate-200 p-3 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-medium">
                  {n.numero_nfse ? `Nota ${n.numero_nfse}` : "Nota"} · {formatCurrency(n.valor)}
                </span>
                <span className={`rounded px-2 py-0.5 text-xs font-medium ${ROTULO[n.status].cor}`}>
                  {ROTULO[n.status].texto}
                  {n.ambiente === "homologacao" ? " (teste)" : ""}
                </span>
              </div>
              <p className="text-xs text-slate-500">Serviço de {formatDate(n.competencia)}</p>
              {n.motivo && <p className="mt-1 break-words text-xs text-slate-600">{n.motivo}</p>}
              <div className="mt-2 flex flex-wrap gap-2">
                {n.status === "processando" && (
                  <button
                    type="button"
                    className="btn-secondary"
                    disabled={pending}
                    onClick={() => executar(() => conferirNotaOs(n.id))}
                  >
                    Conferir
                  </button>
                )}
                {n.link && (
                  <a className="btn-secondary" href={n.link} target="_blank" rel="noopener noreferrer">
                    Ver nota
                  </a>
                )}
                {n.whatsapp && (
                  <a className="btn-secondary" href={n.whatsapp} target="_blank" rel="noopener noreferrer">
                    Enviar por WhatsApp
                  </a>
                )}
                {n.chave_acesso && (
                  <a className="btn-secondary" href={`/api/nota-fiscal/${n.id}`}>
                    Baixar XML
                  </a>
                )}
                {n.status === "autorizada" && cancelando !== n.id && (
                  <button type="button" className="btn-secondary" onClick={() => setCancelando(n.id)}>
                    Cancelar nota
                  </button>
                )}
              </div>
              {cancelando === n.id && n.status === "autorizada" && (
                <form
                  className="mt-3 space-y-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    const fd = new FormData(e.currentTarget);
                    executar(() => cancelarNotaOs(n.id, fd), () => setCancelando(null));
                  }}
                >
                  <select name="motivo" className="input" defaultValue="1" aria-label="Motivo do cancelamento">
                    <option value="1">Erro na emissão</option>
                    <option value="2">Serviço não prestado</option>
                    <option value="9">Outro motivo</option>
                  </select>
                  <textarea
                    name="justificativa"
                    className="input"
                    rows={2}
                    required
                    minLength={15}
                    maxLength={255}
                    placeholder="Explique o motivo (mínimo de 15 letras)"
                  />
                  <div className="flex gap-2">
                    <button type="submit" className="btn-danger" disabled={pending}>
                      {pending && <Loader2 className="h-4 w-4 animate-spin" />} Confirmar cancelamento
                    </button>
                    <button type="button" className="btn-secondary" onClick={() => setCancelando(null)}>
                      Voltar
                    </button>
                  </div>
                </form>
              )}
            </li>
          ))}
        </ul>
      )}

      {!p.cancelada && !emAndamento && !aberto && p.sugerido > 0 && (
        <button type="button" className="btn-primary w-full" onClick={() => setAberto(true)}>
          {p.teste ? "Emitir nota de teste" : "Emitir nota fiscal"}
        </button>
      )}
      {p.sugerido <= 0 && p.notas.length === 0 && (
        <p className="text-sm text-slate-500">Esta OS não tem valor de serviço para nota.</p>
      )}

      {aberto && !emAndamento && (
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            const fd = new FormData(e.currentTarget);
            executar(() => emitirNotaOs(p.osId, fd), () => setAberto(false));
          }}
        >
          <div>
            <label className="label" htmlFor="nf-valor">Valor do serviço (R$)</label>
            <input
              id="nf-valor"
              name="valor"
              inputMode="decimal"
              className="input"
              required
              defaultValue={p.sugerido.toFixed(2).replace(".", ",")}
            />
            {p.pecas > 0 && (
              <p className="mt-1 text-xs text-amber-700">
                Total da OS: {formatCurrency(p.total)}. As peças ({formatCurrency(p.pecas)}) ficaram de fora, porque
                peça paga ICMS e não vai na nota de serviço. Confirme com o contador.
              </p>
            )}
          </div>
          <div>
            <label className="label" htmlFor="nf-desc">Descrição do serviço</label>
            <textarea
              id="nf-desc"
              name="descricao"
              rows={3}
              maxLength={2000}
              required
              className="input"
              defaultValue={p.descricao}
            />
          </div>
          <div>
            <label className="label" htmlFor="nf-data">Data do serviço</label>
            <input
              id="nf-data"
              name="competencia"
              type="date"
              max={p.hoje}
              required
              className="input"
              defaultValue={p.competencia}
            />
          </div>
          {p.clienteTemDocumento ? (
            <label className="flex items-start gap-2 text-sm">
              <input type="checkbox" name="identificar" defaultChecked className="mt-1" />
              <span>Colocar os dados de {p.clienteNome} na nota</span>
            </label>
          ) : (
            <p className="rounded bg-amber-50 p-2 text-xs text-amber-800">
              O cliente está sem CPF ou CNPJ no cadastro. A nota vai sair sem o nome dele. Para identificar, edite o
              cliente antes.
            </p>
          )}
          {!p.teste && (
            <label className="flex items-start gap-2 text-sm font-medium text-red-700">
              <input type="checkbox" required className="mt-1" />
              <span>Confirmo: esta nota é de verdade e gera imposto.</span>
            </label>
          )}
          <div className="flex gap-2">
            <button type="submit" className="btn-primary" disabled={pending}>
              {pending && <Loader2 className="h-4 w-4 animate-spin" />}
              {p.teste ? "Emitir teste" : "Emitir nota"}
            </button>
            <button type="button" className="btn-secondary" disabled={pending} onClick={() => setAberto(false)}>
              Voltar
            </button>
          </div>
        </form>
      )}

      {p.ehAdmin && (
        <Link href="/configuracoes/nota-fiscal" className="mt-3 inline-block text-xs text-brand-600 hover:underline">
          Configurar nota fiscal
        </Link>
      )}
    </div>
  );
}
