import Link from "next/link";
import { Plus, QrCode, Receipt } from "lucide-react";
import { InicioPendencias } from "@/components/inicio-pendencias";
import { InicioVisitas } from "@/components/inicio-visitas";
import { InstalarIphone } from "@/components/instalar-iphone";
import { STATUS_AGENDA_PENDENTE } from "@/lib/alertas";
import { requireProfile } from "@/lib/auth-guard";
import { getConfig } from "@/lib/config";
import { hojeYmdLocal } from "@/lib/format";
import {
  montarPendencias,
  type OsParada,
  type ReceitaAberta,
  type VisitaPassada,
} from "@/lib/inicio-pendencias";
import { nomeTecnico, temPermissao } from "@/lib/permissoes";
import { createClient } from "@/lib/supabase/server";
import { COLUNAS_VISITA_DIA, serializarVisitas, type LinhaVisita } from "@/lib/visitas-dia";
import { checkinAgendamento, checkoutAgendamento, reagendarVisita, reagendarVisitaOs } from "../agenda/actions";

export const dynamic = "force-dynamic";

/** Tela inicial: o que fazer hoje. O técnico vê só o que é dele. */
export default async function InicioPage() {
  const profile = await requireProfile();
  const supabase = await createClient();
  const hoje = hojeYmdLocal();
  const meu =
    profile.papel === "tecnico" ? `tecnico_id.eq.${profile.id},tecnico.ilike.%${nomeTecnico(profile)}%` : null;
  const veFinanceiro = temPermissao(profile.papel, "financeiro");

  let proximas = supabase
    .from("agendamentos")
    .select(COLUNAS_VISITA_DIA)
    .gte("data", hoje)
    .in("status", [...STATUS_AGENDA_PENDENTE])
    .order("data")
    .order("hora_inicio")
    .limit(200);
  let passadas = supabase
    .from("agendamentos")
    .select("id, titulo, status, data, os_id, tecnico, clientes(nome, telefone), ordens_servico(numero, status)")
    .lt("data", hoje)
    .in("status", [...STATUS_AGENDA_PENDENTE])
    .order("data");
  let paradas = supabase
    .from("ordens_servico")
    .select(
      "id, numero, status, aprovacao_token, tecnico, valor_itens, valor_visita, abater_visita, desconto, acrescimo, clientes(nome, telefone), equipamentos!ordens_servico_equipamento_id_fkey(tipo, marca)"
    )
    .in("status", ["aguardando_aprovacao", "cliente_ausente"])
    .order("data_abertura");
  if (meu) {
    proximas = proximas.or(meu);
    passadas = passadas.or(meu);
    paradas = paradas.or(meu);
  }

  const [resProximas, resPassadas, resParadas, resReceitas, config] = await Promise.all([
    proximas,
    passadas,
    paradas,
    veFinanceiro
      ? supabase
          .from("lancamentos_financeiros")
          .select(
            "id, descricao, valor, valor_pago, juros, multa, data_vencimento, os_id, clientes(nome, telefone), ordens_servico(numero, status)"
          )
          .eq("tipo", "receita")
          .in("status", ["pendente", "parcial"])
          .order("data_vencimento")
      : Promise.resolve({ data: [], error: null }),
    getConfig(),
  ]);
  const erro = resProximas.error || resPassadas.error || resParadas.error || resReceitas.error;
  if (erro) throw new Error(erro.message);

  const futuras = (resProximas.data || []) as unknown as LinhaVisita[];
  const linhasHoje = futuras.filter((v) => v.data === hoje);
  const outroDia = linhasHoje.length ? null : futuras[0] ?? null;
  const [visitasHoje, [proximoDia = null]] = await Promise.all([
    serializarVisitas(supabase, linhasHoje),
    serializarVisitas(supabase, outroDia ? [outroDia] : []),
  ]);

  const grupos = montarPendencias({
    hoje,
    siteUrl: (process.env.NEXT_PUBLIC_SITE_URL || "").replace(/\/$/, ""),
    visitasPassadas: (resPassadas.data || []) as unknown as VisitaPassada[],
    osParadas: (resParadas.data || []) as unknown as OsParada[],
    osComVisitaFutura: new Set(futuras.map((v) => v.os_id).filter((id): id is string => Boolean(id))),
    receitas: (resReceitas.data || []) as unknown as ReceitaAberta[],
    corteFinanceiro: config.financeiro_inicio,
  });

  const n = visitasHoje.length;
  const dataHoje = new Date(`${hoje}T12:00:00`).toLocaleDateString("pt-BR", {
    weekday: "long",
    day: "numeric",
    month: "long",
  });

  return (
    <div className="mx-auto max-w-2xl">
      <header className="-mx-4 -mt-4 bg-brand-700 px-5 pb-24 pt-3 text-white sm:-mx-6 sm:-mt-6 lg:mx-0 lg:mt-0 lg:rounded-2xl lg:pt-6">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[15px] first-letter:uppercase">{dataHoje}</p>
            <h1 className="mt-0.5 text-[28px] font-extrabold leading-tight">
              {n === 0 ? "Sem visitas hoje" : n === 1 ? "1 visita hoje" : `${n} visitas hoje`}
            </h1>
          </div>
          <Link
            href="/ordens/nova"
            className="inline-flex min-h-[46px] shrink-0 items-center gap-1.5 rounded-xl bg-white px-3.5 font-semibold text-brand-700"
          >
            <Plus className="h-5 w-5" /> Nova OS
          </Link>
        </div>
      </header>

      <div className="-mt-[76px] lg:px-4">
        <InicioVisitas
          visitas={visitasHoje}
          proximoDia={proximoDia}
          hoje={hoje}
          userId={profile.id}
          percentualSinalPadrao={config.percentual_sinal_padrao}
          checkin={checkinAgendamento}
          checkout={checkoutAgendamento}
        />
      </div>

      <section className="mt-6">
        <h2 className="mb-1 text-lg font-bold text-slate-900">Precisa de você</h2>
        <InicioPendencias
          grupos={grupos}
          reagendarVisita={reagendarVisita}
          reagendarOs={reagendarVisitaOs}
          empresa={config.nome}
          empresaTelefone={config.telefone}
        />
      </section>

      <div className="mt-6 flex gap-2.5">
        {temPermissao(profile.papel, "despesas_campo") && (
          <Link href="/campo?nova-despesa=1" className="btn-toque flex-1 border border-slate-300 bg-white text-slate-900">
            <Receipt className="h-5 w-5" /> Despesa
          </Link>
        )}
        <Link href="/escanear" className="btn-toque flex-1 border border-slate-300 bg-white text-slate-900">
          <QrCode className="h-5 w-5" /> Ler etiqueta
        </Link>
      </div>

      <div className="mt-6">
        <InstalarIphone />
      </div>
    </div>
  );
}
