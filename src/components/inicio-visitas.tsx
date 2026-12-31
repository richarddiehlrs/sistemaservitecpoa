"use client";

import Link from "next/link";
import { ChevronRight, MapPin, WifiOff } from "lucide-react";
import { CheckinButtons } from "@/components/checkin-buttons";
import { useAgendaOffline } from "@/components/use-agenda-offline";
import { formatDate, TIPO_AGENDAMENTO_LABEL } from "@/lib/format";
import { linkRotaEndereco } from "@/lib/geo";
import { TURNO_LABEL } from "@/lib/turnos";
import type { VisitaCampoDia } from "@/lib/visitas-dia";
import type { ActionResult } from "@/lib/action-result";

type Acao = (id: string, formData?: FormData) => Promise<ActionResult>;

/** O turno é o combinado com o cliente; a hora só aparece quando não há turno. */
function quando(v: VisitaCampoDia): string {
  if (v.turno && TURNO_LABEL[v.turno]) return v.turno === "dia" ? "Dia todo" : TURNO_LABEL[v.turno];
  return v.hora_inicio ? v.hora_inicio.slice(0, 5) : "";
}

const nomeVisita = (v: VisitaCampoDia) => v.clienteNome || v.titulo;

function descricao(v: VisitaCampoDia): string {
  const texto = v.servico || v.titulo;
  return v.tipo === "visita" ? texto : `${TIPO_AGENDAMENTO_LABEL[v.tipo] || v.tipo}: ${texto}`;
}

/** Próxima visita em destaque e as outras do dia. */
export function InicioVisitas({
  visitas,
  proximoDia,
  hoje,
  userId,
  percentualSinalPadrao,
  checkin,
  checkout,
}: {
  /** Visitas de hoje ainda não encerradas, na ordem do dia. */
  visitas: VisitaCampoDia[];
  /** Primeira visita dos próximos dias, para quando hoje não tem nada. */
  proximoDia: VisitaCampoDia | null;
  hoje: string;
  userId: string;
  percentualSinalPadrao: number;
  checkin: Acao;
  checkout: Acao;
}) {
  const { online, salvoEm, exibir } = useAgendaOffline(visitas, hoje, userId);
  const lista = [...exibir].sort(
    (a, b) => Number(b.status === "em_atendimento") - Number(a.status === "em_atendimento")
  );
  const deHoje = lista.length > 0;
  const v = lista[0] ?? proximoDia;
  const depois = lista.slice(1);

  return (
    <>
      <section className="rounded-2xl border border-slate-200 bg-white p-[18px] shadow-[0_10px_24px_rgba(15,23,42,0.12)]">
        {!online && (
          <p className="mb-3 flex items-center gap-2 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
            <WifiOff className="h-4 w-4 shrink-0" />
            Sem internet. Esta é a agenda salva
            {salvoEm
              ? ` às ${new Date(salvoEm).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}`
              : ""}
            .
          </p>
        )}
        {!v ? (
          <div className="py-2">
            <p className="text-lg font-bold text-slate-900">Nenhuma visita marcada</p>
            <p className="mt-1 text-slate-600">As visitas aparecem aqui quando a ordem tem data e técnico.</p>
          </div>
        ) : (
          <>
            <div className="flex justify-between gap-3 text-[15px] font-semibold text-brand-700">
              <span>{v.status === "em_atendimento" ? "Visita em andamento" : "Próxima visita"}</span>
              <span>{deHoje ? quando(v) : `${formatDate(v.data).slice(0, 5)}, ${quando(v).toLowerCase()}`}</span>
            </div>
            <Conteudo v={v} />
            {v.endereco && (
              <p className="mt-2 flex gap-2 text-[15px] text-slate-600">
                <MapPin className="mt-0.5 h-5 w-5 shrink-0" />
                <span>{v.endereco}</span>
              </p>
            )}
            <div className="mt-4 flex gap-2.5">
              {v.endereco && (
                <a
                  href={linkRotaEndereco(v.enderecoRota ?? v.endereco)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn-toque flex-1 border border-slate-300 bg-white text-slate-900"
                >
                  Abrir rota
                </a>
              )}
              {deHoje && online ? (
                <CheckinButtons
                  grande
                  agendamento={v}
                  checkinAction={checkin.bind(null, v.id)}
                  checkoutAction={checkout.bind(null, v.id)}
                  permitirRetorno={Boolean(v.os_id)}
                  osResumo={v.osResumo}
                  percentualSinalPadrao={percentualSinalPadrao}
                />
              ) : (
                v.os_id && (
                  <Link href={`/ordens/${v.os_id}`} className="btn-toque flex-1 bg-brand-700 text-white">
                    Abrir ordem
                  </Link>
                )
              )}
            </div>
          </>
        )}
      </section>

      {depois.length > 0 && (
        <section className="mt-6">
          <h2 className="mb-1 text-lg font-bold text-slate-900">Depois</h2>
          <ul className="divide-y divide-slate-200 border-t border-slate-200">
            {depois.map((d) => (
              <li key={d.id}>
                <Link href={d.os_id ? `/ordens/${d.os_id}` : "/agenda"} className="flex items-center gap-3 py-3">
                  <span className="w-16 shrink-0 text-[15px] font-bold text-brand-700">{quando(d)}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold text-slate-900">{nomeVisita(d)}</span>
                    <span className="line-clamp-2 text-sm text-slate-600">{descricao(d)}</span>
                  </span>
                  <ChevronRight className="h-5 w-5 shrink-0 text-slate-500" />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

function Conteudo({ v }: { v: VisitaCampoDia }) {
  const texto = (
    <>
      <span className="mt-1.5 block text-[22px] font-bold leading-tight text-slate-900">{nomeVisita(v)}</span>
      <span className="mt-1 line-clamp-3 text-slate-900">{descricao(v)}</span>
    </>
  );
  return v.os_id ? (
    <Link href={`/ordens/${v.os_id}`} className="block">
      {texto}
    </Link>
  ) : (
    <div>{texto}</div>
  );
}
