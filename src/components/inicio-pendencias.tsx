"use client";

import { useState } from "react";
import Link from "next/link";
import { ReagendarVisita } from "@/components/reagendar-visita";
import { WhatsAppEnviar } from "@/components/whatsapp-enviar";
import { mensagemWhatsAppCliente } from "@/lib/mensagens-cliente";
import { mensagemCobranca } from "@/lib/whatsapp";
import type { ActionResult } from "@/lib/action-result";

export type AcaoPendencia =
  | { tipo: "reagendar_visita"; agendamentoId: string; osNumero: number | null; tecnico: string | null }
  | { tipo: "reagendar_os"; osId: string; osNumero: number; tecnico: string | null }
  | { tipo: "lembrar"; osNumero: number; valor: number; portalUrl: string; equipamento: string | null }
  | { tipo: "cobrar"; descricao: string; valor: number; vencimento: string | null }
  | { tipo: "abrir"; rotulo: string; href: string };

export type ItemPendencia = {
  id: string;
  nome: string;
  detalhe: string;
  href: string | null;
  telefone: string | null;
  acao: AcaoPendencia;
};

export type GrupoPendencia = {
  chave: string;
  titulo: string;
  detalhe: string;
  rotulo: string;
  itens: ItemPendencia[];
  /** Tela com a lista inteira, quando nem tudo cabe aqui. */
  verTodas?: string;
};

type Acoes = {
  reagendarVisita: (id: string, fd: FormData) => Promise<ActionResult>;
  reagendarOs: (osId: string, fd: FormData) => Promise<ActionResult>;
  empresa: string;
  empresaTelefone: string | null;
};

const PILULA =
  "inline-flex min-h-[44px] shrink-0 items-center justify-center rounded-xl bg-[#e8effd] px-3.5 text-[15px] font-semibold text-brand-800";

/** O que está parado esperando alguém. Cada linha abre e resolve ali mesmo. */
export function InicioPendencias({ grupos, ...acoes }: { grupos: GrupoPendencia[] } & Acoes) {
  const [aberto, setAberto] = useState<string | null>(null);

  if (grupos.length === 0) return <p className="text-slate-600">Nada parado. Está tudo em dia.</p>;

  return (
    <ul className="divide-y divide-slate-200 border-t border-slate-200">
      {grupos.map((g) => {
        const abertoAqui = aberto === g.chave;
        return (
          <li key={g.chave}>
            <button
              type="button"
              aria-expanded={abertoAqui}
              onClick={() => setAberto(abertoAqui ? null : g.chave)}
              className="flex w-full items-center gap-3 py-3 text-left"
            >
              <span className="min-w-0 flex-1">
                <span className="block font-semibold text-slate-900">{g.titulo}</span>
                <span className="block text-sm text-slate-600">{g.detalhe}</span>
              </span>
              <span className={PILULA}>{abertoAqui ? "Fechar" : g.rotulo}</span>
            </button>
            {abertoAqui && (
              <ul className="mb-3 divide-y divide-slate-200 rounded-xl bg-slate-100 px-3">
                {g.itens.map((i) => (
                  <li key={i.id} className="flex items-center gap-3 py-2.5">
                    <Nome item={i} />
                    <BotaoAcao item={i} {...acoes} />
                  </li>
                ))}
                {g.verTodas && (
                  <li className="py-3">
                    <Link href={g.verTodas} className="font-semibold text-brand-700">
                      Ver todas
                    </Link>
                  </li>
                )}
              </ul>
            )}
          </li>
        );
      })}
    </ul>
  );
}

function Nome({ item }: { item: ItemPendencia }) {
  const texto = (
    <>
      <span className="block font-semibold text-slate-900">{item.nome}</span>
      <span className="block text-sm text-slate-600">{item.detalhe}</span>
    </>
  );
  return item.href ? (
    <Link href={item.href} className="min-w-0 flex-1">
      {texto}
    </Link>
  ) : (
    <div className="min-w-0 flex-1">{texto}</div>
  );
}

function BotaoAcao({
  item,
  reagendarVisita,
  reagendarOs,
  empresa,
  empresaTelefone,
}: { item: ItemPendencia } & Acoes) {
  const a = item.acao;
  const botao = "inline-flex min-h-[44px] shrink-0 items-center rounded-xl bg-brand-700 px-3.5 text-[15px] font-semibold text-white";

  switch (a.tipo) {
    case "reagendar_visita":
    case "reagendar_os":
      return (
        <ReagendarVisita
          className={botao}
          action={
            a.tipo === "reagendar_visita"
              ? reagendarVisita.bind(null, a.agendamentoId)
              : reagendarOs.bind(null, a.osId)
          }
          telefone={item.telefone}
          clienteNome={item.nome}
          osNumero={a.osNumero}
          tecnicoNome={a.tecnico}
          empresa={empresa}
          empresaTelefone={empresaTelefone}
        />
      );
    case "lembrar":
      return (
        <WhatsAppEnviar
          telefone={item.telefone}
          destinatario={item.nome}
          titulo="Lembrar do orçamento"
          className={botao}
          mensagem={mensagemWhatsAppCliente("orcamento_pronto", {
            empresa,
            empresaTelefone,
            cliente: item.nome,
            numero: a.osNumero,
            valorTotal: a.valor,
            portalUrl: a.portalUrl,
            equipamento: a.equipamento,
          })}
        >
          Lembrar
        </WhatsAppEnviar>
      );
    case "cobrar":
      return (
        <WhatsAppEnviar
          telefone={item.telefone}
          destinatario={item.nome}
          titulo="Cobrança pelo WhatsApp"
          className={botao}
          mensagem={mensagemCobranca({
            cliente: item.nome,
            descricao: a.descricao,
            valor: a.valor,
            vencimento: a.vencimento,
            empresa,
            empresaTelefone,
          })}
        >
          Cobrar
        </WhatsAppEnviar>
      );
    case "abrir":
      return (
        <Link href={a.href} className={botao}>
          {a.rotulo}
        </Link>
      );
  }
}
