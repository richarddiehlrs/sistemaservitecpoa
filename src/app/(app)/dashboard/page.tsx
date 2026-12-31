import Link from "next/link";
import { ChevronRight, TrendingDown, TrendingUp } from "lucide-react";
import { Cabecalho, CARTAO, Linha, NumeroPrincipal } from "@/components/financeiro/partes";
import { DIAS_AVISO_GARANTIA } from "@/lib/alertas";
import { requirePermissao } from "@/lib/auth-guard";
import { getConfig } from "@/lib/config";
import { formatCurrency, formatNumeroOS, hojeYmdLocal, STATUS_OS_LABEL } from "@/lib/format";
import { diasRestantesGarantia, garantiaExpirandoEmBreve } from "@/lib/os-garantia";
import { STATUS_OS_ABERTAS } from "@/lib/os-status";
import { deslocarMes, mesCurto, mesDoEndereco, nomeMes, nomeMesAno } from "@/lib/periodo";
import { calcularDre, limitesMes, mesesAte, receitaARealizar } from "@/lib/resultado";
import { carregarBaseResultado } from "@/lib/resultado-dados";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

/** Como vai o trabalho: serviços concluídos e o que está em andamento. O dinheiro fica no Financeiro. */
export default async function DashboardPage({ searchParams }: { searchParams: Promise<{ mes?: string }> }) {
  await requirePermissao("dashboard");
  const hoje = hojeYmdLocal();
  const mes = mesDoEndereco((await searchParams).mes, hoje);
  const ehMesAtual = mes === hoje.slice(0, 7);
  const meses = mesesAte(mes, 6);
  const supabase = await createClient();

  const [base, config, resGarantias, resRetornos] = await Promise.all([
    carregarBaseResultado(supabase, limitesMes(meses[0]).inicio, limitesMes(mes).fim),
    getConfig(),
    supabase
      .from("ordens_servico")
      .select("id, numero, data_conclusao, garantia_dias, clientes(nome)")
      .in("status", ["concluida", "entregue"])
      .eq("motivo_atendimento", "normal")
      .not("data_conclusao", "is", null)
      .order("data_conclusao", { ascending: false })
      .limit(200),
    supabase
      .from("ordens_servico")
      .select("id", { count: "exact", head: true })
      .eq("motivo_atendimento", "retorno_garantia")
      .gte("data_abertura", `${limitesMes(mes).inicio}T00:00:00-03:00`)
      .lte("data_abertura", `${limitesMes(mes).fim}T23:59:59-03:00`),
  ]);
  const erro = resGarantias.error || resRetornos.error;
  if (erro) throw new Error(erro.message);

  const dreDe = (inicio: string, fim: string) => calcularDre(base.lancamentos, base.os, base.taxas, inicio, fim);
  const serie = meses.map((m) => {
    const { inicio, fim } = limitesMes(m);
    return { mes: m, valor: dreDe(inicio, fim).servicos };
  });
  const atual = dreDe(limitesMes(mes).inicio, limitesMes(mes).fim);

  // Mês em andamento é comparado com os mesmos dias do mês anterior
  const mesAnterior = deslocarMes(mes, -1);
  const limAnterior = limitesMes(mesAnterior);
  const mesmoDia = `${mesAnterior}-${hoje.slice(8)}`;
  const parcial = ehMesAtual && hoje < limitesMes(mes).fim && mesmoDia < limAnterior.fim;
  const anterior = dreDe(limAnterior.inicio, parcial ? mesmoDia : limAnterior.fim).servicos;
  const diferenca = atual.servicos - anterior;

  const mesCorte = config.financeiro_inicio?.slice(0, 7) ?? null;
  const incompleto = mesCorte && meses[0] < mesCorte ? nomeMes(deslocarMes(mesCorte, -1)).toLowerCase() : null;
  const comparavel = anterior > 0 && !(mesCorte && mesAnterior < mesCorte);

  const andamento = STATUS_OS_ABERTAS.map((s) => ({ s, qtd: base.os.filter((o) => o.status === s).length })).filter((x) => x.qtd);
  const aConcluir = receitaARealizar(base.lancamentos, base.os).valor;
  const garantias = ((resGarantias.data || []) as unknown as {
    id: string;
    numero: number;
    data_conclusao: string | null;
    garantia_dias: number;
    clientes: { nome: string } | null;
  }[]).filter((o) => garantiaExpirandoEmBreve(o, DIAS_AVISO_GARANTIA));

  return (
    <div className="mx-auto max-w-[1100px]">
      <Cabecalho
        titulo="Dashboard"
        periodo={nomeMesAno(mes)}
        anterior={`/dashboard?mes=${mesAnterior}`}
        proximo={`/dashboard?mes=${deslocarMes(mes, 1)}`}
      >
        <NumeroPrincipal
          rotulo="Serviços concluídos"
          valor={formatCurrency(atual.servicos)}
          detalhe={
            atual.osConcluidas
              ? `${atual.osConcluidas} ${atual.osConcluidas === 1 ? "serviço" : "serviços"}, média de ${formatCurrency(atual.ticketMedio)}`
              : "Nenhum serviço concluído neste mês"
          }
        />
      </Cabecalho>

      <div className="-mt-12 flex flex-col gap-4 lg:grid lg:grid-cols-2 lg:items-start lg:px-4">
        <div className="flex flex-col gap-4">
          {comparavel && (
            <section className={`${CARTAO} flex items-center gap-3.5`}>
              <span
                className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${diferenca >= 0 ? "bg-green-100 text-green-700" : "bg-amber-100 text-amber-800"}`}
              >
                {diferenca >= 0 ? <TrendingUp className="h-[22px] w-[22px]" aria-hidden /> : <TrendingDown className="h-[22px] w-[22px]" aria-hidden />}
              </span>
              <p className="text-base leading-snug">
                <strong>
                  {formatCurrency(Math.abs(diferenca))} a {diferenca >= 0 ? "mais" : "menos"}
                </strong>{" "}
                que em {nomeMes(mesAnterior).toLowerCase()}, que {parcial ? `tinha ${formatCurrency(anterior)} até o dia ${Number(hoje.slice(8))}` : `fechou em ${formatCurrency(anterior)}`}.
              </p>
            </section>
          )}

          <section className={CARTAO}>
            <h2 className="text-lg font-bold">Últimos 6 meses</h2>
            <p className="mt-1 text-sm text-slate-500">Serviços concluídos, em mil reais</p>
            <Barras serie={serie} mes={mes} />
            {incompleto && <p className="mt-3.5 text-sm text-slate-500">Até {incompleto} o histórico está incompleto.</p>}
          </section>
        </div>

        <div className="flex flex-col gap-4">
          <section className={CARTAO}>
            <h2 className="mb-1 text-lg font-bold">Trabalho em andamento</h2>
            {andamento.length === 0 && <p className="py-3 text-base text-slate-600">Nenhuma ordem em aberto.</p>}
            {andamento.map(({ s, qtd }) => (
              <Linha key={s} titulo={STATUS_OS_LABEL[s]} valor={String(qtd)} href={`/ordens?status=${s}`} />
            ))}
            {aConcluir > 0 && (
              <p className="mt-3 text-[15px] text-slate-700">
                <strong>{formatCurrency(aConcluir)}</strong> aprovados ainda para concluir.
              </p>
            )}
          </section>

          {(garantias.length > 0 || (resRetornos.count ?? 0) > 0) && (
            <section className={CARTAO}>
              <h2 className="mb-1 text-lg font-bold">Garantia</h2>
              {(resRetornos.count ?? 0) > 0 && (
                <Linha titulo="Retornos abertos no mês" valor={String(resRetornos.count)} href="/ordens?motivo=retorno_garantia" />
              )}
              {garantias.length > 0 && (
                <details>
                  <summary className="flex min-h-[56px] cursor-pointer items-center text-base font-medium">
                    {garantias.length === 1 ? "1 garantia termina" : `${garantias.length} garantias terminam`} em até {DIAS_AVISO_GARANTIA} dias
                  </summary>
                  {garantias.map((o) => {
                    const dias = diasRestantesGarantia(o) ?? 0;
                    return (
                      <Linha
                        key={o.id}
                        titulo={o.clientes?.nome || formatNumeroOS(o.numero)}
                        detalhe={`${formatNumeroOS(o.numero)}, ${dias === 0 ? "termina hoje" : dias === 1 ? "falta 1 dia" : `faltam ${dias} dias`}`}
                        href={`/ordens/${o.id}`}
                      />
                    );
                  })}
                </details>
              )}
            </section>
          )}

          <Link
            href={`/financeiro?mes=${mes}`}
            className={`${CARTAO} flex min-h-[56px] items-center justify-between py-0 text-base font-semibold text-brand-700`}
          >
            Ver o dinheiro do mês <ChevronRight className="h-5 w-5" aria-hidden />
          </Link>
        </div>
      </div>
    </div>
  );
}

/** Uma barra por mês; tocar abre aquele mês. */
function Barras({ serie, mes }: { serie: { mes: string; valor: number }[]; mes: string }) {
  const max = Math.max(1, ...serie.map((s) => s.valor));
  return (
    <div className="mt-3.5 flex gap-2.5">
      {serie.map((s) => (
        <Link
          key={s.mes}
          href={`/dashboard?mes=${s.mes}`}
          aria-label={`${nomeMesAno(s.mes)}: ${formatCurrency(s.valor)}`}
          className="flex h-[170px] flex-1 flex-col items-center justify-end gap-1.5"
        >
          <span className="text-[13px] font-semibold text-slate-700">{(s.valor / 1000).toFixed(1).replace(".", ",")}</span>
          <span
            className={`w-full max-w-[56px] rounded-t-md ${s.mes === mes ? "bg-brand-700" : "bg-brand-300"}`}
            style={{ height: Math.max(3, Math.round((s.valor / max) * 118)) }}
          />
          <span className={`text-sm text-slate-600 ${s.mes === mes ? "font-bold" : "font-medium"}`}>{mesCurto(s.mes)}</span>
        </Link>
      ))}
    </div>
  );
}
