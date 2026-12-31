"use client";

import { createContext, useContext, useState } from "react";
import Link from "next/link";
import { ChevronLeft, MapPin, MessageCircle, Phone } from "lucide-react";
import { CheckinButtons } from "@/components/checkin-buttons";
import { ReagendarVisita } from "@/components/reagendar-visita";
import { WhatsAppEnviar } from "@/components/whatsapp-enviar";
import type { ActionResult } from "@/lib/action-result";
import { EVENTO_ESCOLHER_ETAPA } from "@/lib/etapas-os";
import { formatNumeroOS } from "@/lib/format";
import { linkMapaEndereco } from "@/lib/geo";
import {
  mensagemWhatsAppCliente,
  type ContextoMensagemCliente,
  type EventoWhatsAppCliente,
} from "@/lib/mensagens-cliente";
import type { OsResumoCheckout } from "@/lib/os-valores";
import type { SituacaoOs } from "@/lib/situacao-os";
import { cn } from "@/lib/utils";
import { telefoneComDDI } from "@/lib/whatsapp";

export type AbaOs = "orcamento" | "fotos" | "pagamento" | "historico";

const ABAS: { id: AbaOs; rotulo: string }[] = [
  { id: "orcamento", rotulo: "Orçamento" },
  { id: "fotos", rotulo: "Fotos" },
  { id: "pagamento", rotulo: "Pagamento" },
  { id: "historico", rotulo: "Histórico" },
];

const Abas = createContext<{ aba: AbaOs; abrir: (a: AbaOs, rolar?: boolean) => void } | null>(null);

function useAbas() {
  const c = useContext(Abas);
  if (!c) throw new Error("Use dentro de <OsAbas>");
  return c;
}

/**
 * No celular mostra uma aba da OS por vez; no computador mostra tudo, como antes.
 * Cada quadro diz a sua aba com `data-aba` e a regra que esconde está em globals.css.
 */
export function OsAbas({ children }: { children: React.ReactNode }) {
  const [aba, setAba] = useState<AbaOs>("orcamento");

  function abrir(a: AbaOs, rolar = true) {
    setAba(a);
    requestAnimationFrame(() => {
      const inicio = document.getElementById("os-abas");
      // Tocando na barra já presa no topo, volta para o começo da nova aba
      if (inicio && (rolar || inicio.getBoundingClientRect().top < 0)) inicio.scrollIntoView({ block: "start" });
    });
  }

  return (
    <Abas.Provider value={{ aba, abrir }}>
      <div className="os-abas" data-ativa={aba}>
        {children}
      </div>
    </Abas.Provider>
  );
}

export function OsAbasBarra() {
  const { aba, abrir } = useAbas();
  return (
    <>
    <div id="os-abas" className="mt-4 lg:hidden" />
    <div
      role="group"
      aria-label="Partes da ordem"
      className="sticky top-0 z-20 -mx-4 mb-4 flex border-b border-slate-200 bg-[#f6f8fb] px-2 sm:-mx-6 lg:hidden"
    >
      {ABAS.map((a) => (
        <button
          key={a.id}
          type="button"
          aria-pressed={aba === a.id}
          onClick={() => abrir(a.id, false)}
          className={cn(
            "min-h-[48px] flex-auto border-b-[3px] px-1.5 text-[15px] font-semibold",
            aba === a.id ? "border-brand-700 text-brand-700" : "border-transparent text-slate-600"
          )}
        >
          {a.rotulo}
        </button>
      ))}
    </div>
    </>
  );
}

export function OsCabecalhoCelular({
  numero,
  clienteNome,
  servico,
  telefone,
  endereco,
}: {
  numero: number;
  clienteNome: string | null;
  servico: string | null;
  telefone: string | null;
  endereco: string | null;
}) {
  const ddi = telefoneComDDI(telefone);
  const botao = "btn-toque flex-1 border border-slate-300 bg-white !px-1.5 !text-[15px] text-slate-900";
  return (
    <div className="lg:hidden">
      <header className="-mx-4 -mt-4 bg-brand-700 px-5 pb-5 pt-[max(0.5rem,env(safe-area-inset-top))] text-white sm:-mx-6 sm:-mt-6">
        <div className="flex items-center justify-between">
          <Link href="/ordens" className="-ml-1.5 flex min-h-[44px] items-center gap-1 pr-3 font-semibold">
            <ChevronLeft className="h-[22px] w-[22px]" /> Ordens
          </Link>
          <span className="font-semibold">{formatNumeroOS(numero)}</span>
        </div>
        <h1 className="mt-1.5 text-[26px] font-extrabold leading-tight">{clienteNome || "Cliente não informado"}</h1>
        {servico && <p className="mt-1 line-clamp-2">{servico}</p>}
      </header>
      {(ddi || endereco) && (
        <div className="mt-3.5 flex gap-2">
          {ddi && (
            <>
              <a href={`tel:+${ddi}`} className={botao}>
                <Phone className="h-5 w-5" /> Ligar
              </a>
              <a href={`https://wa.me/${ddi}`} target="_blank" rel="noopener noreferrer" className={botao}>
                <MessageCircle className="h-5 w-5" /> Mensagem
              </a>
            </>
          )}
          {endereco && (
            <a href={linkMapaEndereco(endereco)} target="_blank" rel="noopener noreferrer" className={botao}>
              <MapPin className="h-5 w-5" /> Rota
            </a>
          )}
        </div>
      )}
    </div>
  );
}

const PRINCIPAL = "btn-toque bg-brand-700 text-white";

/** "Situação agora": em que pé está a ordem e o próximo passo em um botão. */
export function OsSituacao({
  osId,
  situacao,
  visita,
  osResumo,
  percentualSinalPadrao,
  podeEditar,
  checkin,
  checkout,
  reagendar,
  telefone,
  ctxMensagem,
  children,
}: {
  osId: string;
  situacao: SituacaoOs;
  visita: { status: string; checkin_at: string | null; checkout_at: string | null } | null;
  osResumo: OsResumoCheckout;
  percentualSinalPadrao: number;
  podeEditar: boolean;
  checkin?: (fd: FormData) => Promise<ActionResult>;
  checkout?: (fd: FormData) => Promise<ActionResult>;
  reagendar: (fd: FormData) => Promise<ActionResult>;
  telefone: string | null;
  ctxMensagem: ContextoMensagemCliente;
  /** Troca manual da situação. */
  children: React.ReactNode;
}) {
  const { abrir } = useAbas();
  const [mudando, setMudando] = useState(false);
  const { acao, passos } = situacao;
  const atual = passos.findIndex((p) => !p.feito);

  const botaoReagendar = (rotulo: string, className: string) => (
    <ReagendarVisita
      action={reagendar}
      className={className}
      rotulo={rotulo}
      telefone={telefone}
      clienteNome={ctxMensagem.cliente}
      osNumero={ctxMensagem.numero}
      tecnicoNome={ctxMensagem.tecnico}
      empresa={ctxMensagem.empresa}
      empresaTelefone={ctxMensagem.empresaTelefone}
    />
  );
  const mensagem = (evento: EventoWhatsAppCliente, titulo: string, rotulo: string) => (
    <WhatsAppEnviar
      telefone={telefone}
      destinatario={ctxMensagem.cliente}
      titulo={titulo}
      mensagem={mensagemWhatsAppCliente(evento, ctxMensagem)}
      className={PRINCIPAL}
    >
      {rotulo}
    </WhatsAppEnviar>
  );

  function botaoPrincipal() {
    switch (acao?.tipo) {
      case "iniciar_visita":
      case "encerrar_visita":
        return (
          visita &&
          checkin &&
          checkout && (
            <CheckinButtons
              grande
              agendamento={visita}
              checkinAction={checkin}
              checkoutAction={checkout}
              permitirRetorno
              osResumo={osResumo}
              percentualSinalPadrao={percentualSinalPadrao}
            />
          )
        );
      case "reagendar":
        return botaoReagendar("Reagendar visita", PRINCIPAL);
      case "marcar_visita":
        return botaoReagendar("Marcar visita", PRINCIPAL);
      case "montar_orcamento":
        return (
          podeEditar && (
            <Link href={`/ordens/${osId}/editar`} className={PRINCIPAL}>
              Montar orçamento
            </Link>
          )
        );
      case "enviar_orcamento":
        return mensagem("orcamento_pronto", "Enviar orçamento", "Enviar orçamento ao cliente");
      case "lembrar_orcamento":
        return mensagem("orcamento_pronto", "Lembrar do orçamento", "Lembrar o cliente");
      case "pedir_avaliacao":
        return mensagem("pedir_avaliacao", "Pedir avaliação no Google", "Pedir avaliação no Google");
      case "receber":
        return (
          <button type="button" className={PRINCIPAL} onClick={() => abrir("pagamento")}>
            Registrar pagamento
          </button>
        );
      case "etapa":
        return (
          <button
            type="button"
            className={PRINCIPAL}
            onClick={() => {
              abrir("historico");
              window.dispatchEvent(new CustomEvent(EVENTO_ESCOLHER_ETAPA, { detail: acao.etapa }));
            }}
          >
            {acao.rotulo}
          </button>
        );
      default:
        return null;
    }
  }

  return (
    <section className="mt-4 rounded-2xl bg-[#e8effd] p-4 lg:hidden">
      <p className="text-[15px] text-brand-900">Situação agora</p>
      <h2 className="text-[21px] font-bold leading-tight text-slate-900">{situacao.titulo}</h2>
      <ol className="my-3.5 grid grid-cols-4 gap-1.5 text-[13px] font-semibold">
        {passos.map((p, i) => (
          <li key={p.nome} className={p.feito || i === atual ? "text-brand-900" : "text-slate-600"}>
            <span
              className={cn(
                "mb-1.5 block h-1.5 rounded-full",
                p.feito ? "bg-brand-700" : i === atual ? "bg-brand-400" : "bg-[#b9c9ec]"
              )}
            />
            {p.nome}
            <span className="sr-only">{p.feito ? " (feito)" : i === atual ? " (agora)" : " (falta)"}</span>
          </li>
        ))}
      </ol>
      <div className="flex flex-col gap-2.5">
        {botaoPrincipal()}
        {situacao.podeReagendar &&
          botaoReagendar("Reagendar visita", "btn-toque border border-slate-300 bg-white text-slate-900")}
        <button
          type="button"
          aria-expanded={mudando}
          onClick={() => setMudando((m) => !m)}
          className="min-h-[44px] font-semibold text-brand-800"
        >
          {mudando ? "Fechar" : "Mudar situação"}
        </button>
      </div>
      {mudando && <div className="mt-1 rounded-xl bg-white p-3">{children}</div>}
    </section>
  );
}
