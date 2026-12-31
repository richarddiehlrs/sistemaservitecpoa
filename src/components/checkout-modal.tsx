"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Loader2, X } from "lucide-react";
import { obterPosicaoGps } from "@/lib/geo";
import { amanhaYmdLocal, formatCurrency, hojeYmdLocal, parseNumForm } from "@/lib/format";
import { calcValorSinal } from "@/lib/os-pagamentos";
import { FORMAS_PAGAMENTO } from "@/lib/formas-pagamento";
import { useToast } from "@/components/toast";
import { saldoNoCheckout, visitaPendenteDePagamento, type OsResumoCheckout } from "@/lib/os-valores";
import { previaCheckout } from "@/lib/previa-checkout";
import { STATUS_OS_LABEL } from "@/lib/format";
import type { ActionResult } from "@/lib/action-result";

type Resultado = "visita" | "servico_concluido" | "aguardando_peca" | "coletado_oficina";

export function CheckoutModal({
  open,
  onClose,
  onConfirm,
  pending,
  permitirRetorno = false,
  osResumo = null,
  percentualSinalPadrao = 50,
}: {
  open: boolean;
  onClose: () => void;
  onConfirm: (fd: FormData) => Promise<ActionResult>;
  pending: boolean;
  permitirRetorno?: boolean;
  osResumo?: OsResumoCheckout | null;
  percentualSinalPadrao?: number;
}) {
  const [resultado, setResultado] = useState<Resultado | null>(null);
  const [visitaCobrada, setVisitaCobrada] = useState<boolean | null>(null);
  const [clienteAprovou, setClienteAprovou] = useState<boolean | null>(null);
  // null = automático: serviço concluído já vem com a baixa do que falta pagar
  const [pagouEscolha, setPagouEscolha] = useState<boolean | null>(null);
  const [valorDigitado, setValorDigitado] = useState<string | null>(null);
  const [formaPagamento, setFormaPagamento] = useState("PIX");
  const [agendarRetorno, setAgendarRetorno] = useState(false);
  const [retornoData, setRetornoData] = useState(amanhaYmdLocal);
  const [retornoTurno, setRetornoTurno] = useState<"manha" | "tarde" | "dia">("manha");
  const [obsColeta, setObsColeta] = useState("");
  const [enviando, setEnviando] = useState(false);
  const perguntas = useRef<HTMLDivElement>(null);
  const toast = useToast();

  useEffect(() => {
    if (!open) return;
    setResultado(null);
    setVisitaCobrada(null);
    setClienteAprovou(null);
    setPagouEscolha(null);
    setValorDigitado(null);
    setObsColeta("");
    setFormaPagamento("PIX");
    setAgendarRetorno(false);
    setRetornoData(amanhaYmdLocal);
    setRetornoTurno("manha");
  }, [open, osResumo]);

  // As perguntas ficam abaixo das opções: mostra que elas apareceram
  useEffect(() => {
    if (resultado) perguntas.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [resultado]);

  if (!open) return null;

  const mostraRetorno =
    permitirRetorno && (resultado === "visita" || resultado === "aguardando_peca");

  const retorno = Boolean(osResumo?.retornoGarantia);
  const temOrcamento = Boolean(osResumo && osResumo.valores.valor_itens > 0);
  const jaAprovado = Boolean(osResumo?.aprovado);
  const aprovado = jaAprovado || (temOrcamento && clienteAprovou === true);
  const perguntaVisita = Boolean(
    osResumo && !retorno && visitaPendenteDePagamento(osResumo.valorVisita, osResumo.valorPago)
  );
  const conta = osResumo
    ? saldoNoCheckout(osResumo.valores, {
        aprovado: jaAprovado,
        valorPago: osResumo.valorPago,
        visitaPagaAgora: visitaCobrada === true,
      })
    : null;
  const saldoExibicao = conta?.saldo ?? 0;
  const baixaAutomatica = resultado === "servico_concluido" && !retorno;
  const clientePagou = pagouEscolha ?? baixaAutomatica;
  const valorRecebido = valorDigitado ?? (baixaAutomatica ? String(saldoExibicao) : "");
  const podeReceber =
    resultado !== null &&
    resultado !== "coletado_oficina" &&
    (retorno || (aprovado && saldoExibicao > 0));

  const perguntaAprovacao =
    resultado !== null && resultado !== "coletado_oficina" && temOrcamento && !jaAprovado;
  const previa =
    resultado && osResumo
      ? previaCheckout({
          resultado,
          tipoAtendimento: osResumo.tipoAtendimento,
          aprovado: resultado === "coletado_oficina" ? jaAprovado : aprovado,
          temOrcamento,
          valorVisita: osResumo.valorVisita,
          visitaPendente: perguntaVisita,
          visitaPagaAgora: visitaCobrada === true,
          retornoAgendado: mostraRetorno && agendarRetorno && Boolean(retornoData),
          saldo: saldoExibicao,
          recebidoAgora: podeReceber && clientePagou ? parseNumForm(valorRecebido || null) : 0,
          retornoGarantia: retorno,
        })
      : null;

  function aplicarValor(v: number) {
    setValorDigitado(String(Math.round(v * 100) / 100));
    setPagouEscolha(true);
  }

  function escolherResultado(r: Resultado) {
    if (r !== resultado) {
      // Um "não pagou" já marcado continua valendo
      if (pagouEscolha) setPagouEscolha(null);
      setValorDigitado(null);
    }
    setResultado(r);
  }

  async function confirmar() {
    if (!resultado) {
      toast.push("Escolha como a visita terminou.", "error");
      return;
    }
    if (perguntaVisita && visitaCobrada === null) {
      toast.push("Responda se o cliente pagou a visita.", "error");
      return;
    }
    if (perguntaAprovacao && clienteAprovou === null) {
      toast.push("Responda se o cliente aprovou o orçamento.", "error");
      return;
    }
    const fd = new FormData();
    fd.set("resultado", resultado);
    if (resultado === "coletado_oficina" && obsColeta.trim()) fd.set("obs_coleta", obsColeta.trim());
    if (perguntaVisita && visitaCobrada) fd.set("visita_cobrada", "on");
    if (!jaAprovado && aprovado && resultado !== "coletado_oficina") fd.set("cliente_aprovou", "on");
    if (podeReceber && clientePagou) {
      const valor = parseNumForm(valorRecebido || null);
      if (valor <= 0) {
        toast.push("Informe o valor que o cliente pagou.", "error");
        return;
      }
      if (!retorno && valor > saldoExibicao + 0.004) {
        toast.push(`O valor passa do que falta pagar (${formatCurrency(saldoExibicao)}).`, "error");
        return;
      }
      fd.set("cliente_pagou_agora", "on");
      fd.set("forma_pagamento", formaPagamento);
      fd.set("valor_recebido", String(valor));
    }
    if (mostraRetorno && agendarRetorno && retornoData) {
      fd.set("agendar_retorno", "on");
      fd.set("retorno_data", retornoData);
      fd.set("retorno_turno", retornoTurno);
    }
    setEnviando(true);
    try {
      const pos = await obterPosicaoGps();
      fd.set("lat", String(pos.lat));
      fd.set("lng", String(pos.lng));
      fd.set("precisao", String(pos.precisao));
    } catch {
      // segue sem GPS
    }
    let res: ActionResult;
    try {
      res = await onConfirm(fd);
    } finally {
      setEnviando(false);
    }
    if (!res.ok) {
      toast.push(res.error || "Erro ao finalizar visita.", "error");
      return;
    }
    onClose();
  }

  const hoje = hojeYmdLocal();
  const percentuais = [...new Set([100, percentualSinalPadrao, 50, 30])].filter((p) => p > 0);
  const opcoes: { valor: Resultado; titulo: string; texto: string }[] = [
    {
      valor: "servico_concluido",
      titulo: "Serviço concluído",
      texto: aprovado || !temOrcamento
        ? "A OS é finalizada e entra no financeiro"
        : "Sem a aprovação do cliente, a OS fica aguardando aprovação",
    },
    {
      valor: "visita",
      titulo: "Só avaliação",
      texto: aprovado
        ? "O orçamento está aprovado: a OS fica aprovada, esperando o serviço"
        : temOrcamento
          ? "A OS fica aguardando a aprovação do orçamento"
          : agendarRetorno
            ? "A OS fica em roteiro, com o retorno marcado"
            : "A OS fica em análise, até você montar o orçamento",
    },
    {
      valor: "aguardando_peca",
      titulo: "Precisa de peça",
      texto: aprovado || !temOrcamento
        ? "A OS fica aguardando peça"
        : "Sem a aprovação do cliente, a OS fica aguardando aprovação",
    },
    {
      valor: "coletado_oficina",
      titulo: "Levei o aparelho para a oficina",
      texto: "A OS entra no painel da oficina",
    },
  ];

  if (typeof document === "undefined") return null;
  return createPortal(
    <div className="fixed inset-0 z-[90] flex items-stretch justify-center bg-black/40 sm:items-center sm:p-4">
      <div className="flex h-[100dvh] w-full max-w-md flex-col bg-white shadow-xl sm:h-auto sm:max-h-[90dvh] sm:rounded-2xl">
        <div className="flex shrink-0 items-center justify-between border-b border-slate-200 px-4 pb-3 pt-[max(0.75rem,env(safe-area-inset-top))]">
          <h3 className="text-[22px] font-extrabold leading-tight text-slate-900">Como terminou a visita?</h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar"
            className="-mr-2 p-2 text-slate-400 hover:text-slate-600"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto overscroll-contain px-4 py-3">
        {osResumo && (
          <div className="mb-4 rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm text-slate-600">
            {osResumo.retornoGarantia ? (
              <p>
                <strong className="text-orange-800">Retorno em garantia</strong> — informe o que o cliente pagou.
              </p>
            ) : (
              <>
                <p>
                  Total cliente:{" "}
                  <strong className="text-slate-900">{formatCurrency(conta?.totalCliente ?? osResumo.saldoCliente)}</strong>
                  {osResumo.valorVisita > 0 && (
                    <span className="text-slate-500">
                      {" "}
                      (visita {formatCurrency(osResumo.valorVisita)}
                      {conta?.abaterVisita ? " — abatida" : ""})
                    </span>
                  )}
                </p>
                <p className="mt-1">
                  {osResumo.valorPago > 0 && <>Já recebido: {formatCurrency(osResumo.valorPago)} • </>}
                  Falta pagar: <strong className="text-slate-900">{formatCurrency(saldoExibicao)}</strong>
                </p>
              </>
            )}
          </div>
        )}

        <div className="space-y-2.5">
          {opcoes.map((o) => (
            <Escolha key={o.valor} marcada={resultado === o.valor} onClick={() => escolherResultado(o.valor)}>
              <span className="block text-[17px] font-bold">{o.titulo}</span>
              <span className="block text-[15px] text-slate-600">{o.texto}</span>
            </Escolha>
          ))}
        </div>

        <div ref={perguntas}>
        {resultado === "coletado_oficina" && (
          <input
            value={obsColeta}
            onChange={(e) => setObsColeta(e.target.value)}
            className="input mt-3 text-sm"
            placeholder="O que foi levado? (ex.: placa e gaveta; sem acessórios)"
          />
        )}

        {osResumo && perguntaVisita && (
          <Pergunta titulo={`O cliente pagou a visita de ${formatCurrency(osResumo.valorVisita)}?`}>
            {[
              { v: true, t: "Sim, pagou" },
              { v: false, t: "Ainda não" },
            ].map(({ v, t }) => (
              <Escolha
                key={t}
                curta
                marcada={visitaCobrada === v}
                onClick={() => {
                  setVisitaCobrada(v);
                  // O que falta pagar mudou: volta ao valor cheio
                  setValorDigitado(null);
                }}
              >
                {t}
              </Escolha>
            ))}
          </Pergunta>
        )}

        {perguntaAprovacao && conta && (
          <Pergunta titulo={`O cliente aprovou o orçamento de ${formatCurrency(conta.totalCliente)} aqui no local?`}>
            {[
              { v: true, t: "Sim, aprovou" },
              { v: false, t: "Ainda não" },
            ].map(({ v, t }) => (
              <Escolha
                key={t}
                curta
                marcada={clienteAprovou === v}
                onClick={() => {
                  setClienteAprovou(v);
                }}
              >
                {t}
              </Escolha>
            ))}
          </Pergunta>
        )}

        {podeReceber && (
          <div className="mt-4 rounded-lg border border-slate-200 p-3">
            <label className="flex min-h-[44px] cursor-pointer items-center gap-3 font-semibold text-slate-900">
              <input
                type="checkbox"
                className="h-5 w-5 shrink-0"
                checked={clientePagou}
                onChange={(e) => {
                  setPagouEscolha(e.target.checked);
                  setValorDigitado(null);
                }}
              />
              <span>
                {retorno
                  ? "O cliente pagou algo neste retorno"
                  : resultado === "servico_concluido"
                    ? "O cliente pagou o serviço (tudo ou uma parte)"
                    : "O cliente deu uma entrada agora"}
              </span>
            </label>
            {clientePagou && (
              <PagamentoRapido
                valor={valorRecebido}
                onValor={setValorDigitado}
                forma={formaPagamento}
                onForma={setFormaPagamento}
                botoes={
                  retorno
                    ? []
                    : percentuais.map((p) => ({
                        label: p === 100 ? "Tudo" : `${p}%`,
                        v: calcValorSinal(saldoExibicao, p),
                      }))
                }
                onAplicar={aplicarValor}
              />
            )}
          </div>
        )}

        {mostraRetorno && (
          <div className="mt-4 rounded-lg border border-brand-100 bg-brand-50/50 p-3">
            <label className="flex cursor-pointer items-center gap-2 text-sm font-medium text-slate-800">
              <input
                type="checkbox"
                checked={agendarRetorno}
                onChange={(e) => setAgendarRetorno(e.target.checked)}
              />
              Agendar retorno agora
            </label>
            {agendarRetorno && (
              <div className="mt-3 grid grid-cols-2 gap-2">
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-slate-600">Data</label>
                  <input
                    type="date"
                    value={retornoData}
                    min={hoje}
                    onChange={(e) => setRetornoData(e.target.value)}
                    className="input py-1.5 text-sm"
                    required
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-slate-600">Turno</label>
                  <select
                    value={retornoTurno}
                    onChange={(e) => setRetornoTurno(e.target.value as typeof retornoTurno)}
                    className="input py-1.5 text-sm"
                  >
                    <option value="manha">Manhã</option>
                    <option value="tarde">Tarde</option>
                    <option value="dia">Dia inteiro</option>
                  </select>
                </div>
              </div>
            )}
          </div>
        )}
        </div>

        </div>
        <div className="shrink-0 border-t border-slate-200 bg-white px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          {previa && (
            <div
              role="status"
              className={`mb-3 rounded-xl px-3.5 py-2.5 text-[15px] ${
                previa.falta ? "bg-amber-50 text-amber-900" : "bg-[#e8effd] text-brand-900"
              }`}
            >
              {previa.falta ? (
                previa.falta
              ) : (
                <>
                  {previa.status && (
                    <span className="block font-bold">
                      A ordem vai para: {STATUS_OS_LABEL[previa.status] ?? previa.status}
                      {resultado === "coletado_oficina" ? ", na oficina" : ""}
                    </span>
                  )}
                  {previa.dinheiro}
                </>
              )}
            </div>
          )}
          <button
            type="button"
            onClick={confirmar}
            className="btn-toque bg-brand-700 text-white"
            disabled={pending || enviando}
          >
            {pending || enviando ? <Loader2 className="h-5 w-5 animate-spin" /> : "Encerrar visita"}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}

/** Opção grande, fácil de tocar. */
function Escolha({
  marcada,
  onClick,
  curta,
  children,
}: {
  marcada: boolean;
  onClick: () => void;
  curta?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={marcada}
      onClick={onClick}
      className={`w-full rounded-xl border-2 text-slate-900 ${
        curta ? "min-h-[50px] px-2 text-[15px] font-semibold" : "px-4 py-3 text-left"
      } ${marcada ? "border-brand-700 bg-[#e8effd]" : "border-slate-300 bg-white"}`}
    >
      {children}
    </button>
  );
}

function Pergunta({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return (
    <fieldset className="mt-5">
      <legend className="mb-2 font-bold text-slate-900">{titulo}</legend>
      <div className="grid grid-cols-2 gap-2">{children}</div>
    </fieldset>
  );
}

function PagamentoRapido({
  valor,
  onValor,
  forma,
  onForma,
  botoes,
  onAplicar,
}: {
  valor: string;
  onValor: (v: string) => void;
  forma: string;
  onForma: (v: string) => void;
  botoes: { label: string; v: number }[];
  onAplicar: (v: number) => void;
}) {
  return (
    <div className="mt-2 space-y-2">
      <div className="flex flex-wrap gap-2">
        {botoes.map((b) =>
          b.v > 0 ? (
            <button
              key={b.label}
              type="button"
              className="min-h-[40px] rounded-xl bg-white px-3 text-sm font-medium text-slate-800 ring-1 ring-slate-300"
              onClick={() => onAplicar(b.v)}
            >
              {b.label} ({formatCurrency(b.v)})
            </button>
          ) : null
        )}
      </div>
      <div className="grid grid-cols-2 gap-2">
        <input
          type="number"
          min="0.01"
          step="0.01"
          value={valor}
          onChange={(e) => onValor(e.target.value)}
          className="input py-1.5 text-sm"
          placeholder="0,00"
        />
        <select
          value={forma}
          onChange={(e) => onForma(e.target.value)}
          className="input py-1.5 text-sm"
        >
          {FORMAS_PAGAMENTO.map((f) => (
            <option key={f} value={f}>
              {f}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
}
