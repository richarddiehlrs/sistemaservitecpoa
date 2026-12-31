import Link from "next/link";
import { redirect } from "next/navigation";
import { ChevronRight } from "lucide-react";
import { CobrancaWhatsApp } from "@/components/cobranca-whatsapp";
import { Cabecalho, CARTAO, Linha, NumeroPrincipal } from "@/components/financeiro/partes";
import { LancamentoForm } from "@/components/lancamento-form";
import { MetaCard } from "@/components/meta-card";
import { RegistrarPagamento } from "@/components/registrar-pagamento";
import { requirePermissao } from "@/lib/auth-guard";
import { getConfig } from "@/lib/config";
import { carregarMovimentos, carregarTitulosAbertos, somarSaldo, type Titulo } from "@/lib/financeiro-dados";
import { extratoMes } from "@/lib/fluxo-caixa";
import { formatCurrency, formatDate, hojeYmdLocal } from "@/lib/format";
import { deslocarMes, mesDoEndereco, nomeMes, nomeMesAno } from "@/lib/periodo";
import { calcularDre, gastosLancados, limitesMes } from "@/lib/resultado";
import { carregarBaseResultado } from "@/lib/resultado-dados";
import { createClient } from "@/lib/supabase/server";
import { LinhaMovimento } from "./linha-movimento";
import { criarLancamento, registrarPagamento, salvarMeta } from "./actions";

export const dynamic = "force-dynamic";

const MAX_VENCIDOS = 3;

/** O dinheiro da empresa: o que entrou, o que saiu, o que falta receber e pagar. */
export default async function FinanceiroPage({
  searchParams,
}: {
  searchParams: Promise<{ mes?: string; tipo?: string; status?: string; vencidos?: string; origem?: string }>;
}) {
  const sp = await searchParams;
  await requirePermissao("financeiro");
  // Endereços antigos com filtro (avisos já enviados, favoritos)
  if (sp.origem === "campo") redirect("/financeiro/lancamentos?origem=campo");
  if (sp.vencidos || sp.status || sp.tipo) redirect("/financeiro/lancamentos?ver=aberto");

  const hoje = hojeYmdLocal();
  const mes = mesDoEndereco(sp.mes, hoje);
  const { inicio, fim } = limitesMes(mes);
  const [ano, numeroMes] = mes.split("-").map(Number);
  const supabase = await createClient();
  const config = await getConfig();

  const [movimentos, titulos, base, resMeta, resCategorias, resContas, resFixas] = await Promise.all([
    carregarMovimentos(supabase, inicio, fim),
    carregarTitulosAbertos(supabase, hoje, config.financeiro_inicio),
    carregarBaseResultado(supabase, inicio, fim),
    supabase.from("metas_faturamento").select("valor").eq("ano", ano).eq("mes", numeroMes).maybeSingle(),
    supabase.from("categorias_financeiras").select("*").order("nome"),
    supabase.from("contas_financeiras").select("id, nome").eq("ativo", true).order("nome"),
    supabase.from("despesas_recorrentes").select("valor").eq("ativo", true),
  ]);
  const erro = resMeta.error || resCategorias.error || resContas.error || resFixas.error;
  if (erro) throw new Error(erro.message);

  const extrato = extratoMes(movimentos, null);
  const ultimos = extrato.dias.flatMap((d) => d.movimentos).slice(0, 5);
  const dre = calcularDre(base.lancamentos, base.os, base.taxas, inicio, fim);
  const meta = Number(resMeta.data?.valor || 0);
  const fixas = resFixas.data || [];

  const receber = titulos.filter((t) => t.tipo === "receita");
  const pagar = titulos.filter((t) => t.tipo === "despesa");
  const vencidos = titulos.filter((t) => t.vencido);
  const proximas = pagar.filter((t) => !t.vencido).slice(0, 3);
  const contas = resContas.data || [];

  return (
    <div className="mx-auto max-w-[1100px]">
      <Cabecalho
        titulo="Financeiro"
        periodo={nomeMesAno(mes)}
        anterior={`/financeiro?mes=${deslocarMes(mes, -1)}`}
        proximo={`/financeiro?mes=${deslocarMes(mes, 1)}`}
      >
        <div className="flex items-end justify-between gap-2">
          <NumeroPrincipal rotulo="Entrou" valor={formatCurrency(extrato.entradas)} detalhe={`Saiu ${formatCurrency(extrato.saidas)}`} />
          <LancamentoForm
            categorias={resCategorias.data || []}
            action={criarLancamento}
            rotulo="Lançar"
            className="inline-flex min-h-[48px] shrink-0 items-center gap-1.5 rounded-xl bg-white px-4 text-base font-semibold text-brand-700"
          />
        </div>
      </Cabecalho>

      <div className="-mt-12 flex flex-col gap-4 lg:grid lg:grid-cols-[3fr_2fr] lg:items-start lg:px-4">
        <div className="flex flex-col gap-4">
          <section className={`${CARTAO} flex flex-col gap-3.5`}>
            <div className="flex">
              <Link href="/financeiro/lancamentos?ver=aberto" className="min-w-0 flex-1">
                <span className="block text-[15px] text-slate-600">A receber</span>
                <span className="mt-1 block text-[22px] font-extrabold tabular-nums">{formatCurrency(somarSaldo(receber))}</span>
              </Link>
              <Link href="/financeiro/lancamentos?ver=aberto" className="min-w-0 flex-1 border-l border-slate-200 pl-[18px]">
                <span className="block text-[15px] text-slate-600">A pagar</span>
                <span className={`mt-1 block text-[22px] font-extrabold tabular-nums ${pagar.some((t) => t.vencido) ? "text-red-700" : ""}`}>
                  {formatCurrency(somarSaldo(pagar))}
                </span>
              </Link>
            </div>
            {vencidos.slice(0, MAX_VENCIDOS).map((t) => (
              <Vencido key={t.id} titulo={t} contas={contas} empresa={config.nome} empresaTelefone={config.telefone} />
            ))}
            {vencidos.length > MAX_VENCIDOS && (
              <Link href="/financeiro/lancamentos?ver=aberto" className="flex min-h-[44px] items-center justify-center text-base font-semibold text-brand-700">
                Ver os {vencidos.length} vencidos
              </Link>
            )}
          </section>

          <section className={`${CARTAO} pb-1`}>
            <h2 className="mb-1 text-lg font-bold">Entrou e saiu</h2>
            {ultimos.length === 0 && <p className="py-3 text-base text-slate-600">Nada entrou nem saiu em {nomeMes(mes).toLowerCase()}.</p>}
            {ultimos.map((m) => (
              <LinhaMovimento key={m.id} m={m} />
            ))}
            <Link
              href={`/financeiro/lancamentos?mes=${mes}`}
              className="flex min-h-[52px] items-center justify-center text-base font-semibold text-brand-700"
            >
              Ver tudo e buscar
            </Link>
          </section>
        </div>

        <div className="flex flex-col gap-4">
          {proximas.length > 0 && (
            <section className={`${CARTAO} pb-1`}>
              <h2 className="mb-1 text-lg font-bold">Próximas contas</h2>
              {proximas.map((t) => (
                <Linha
                  key={t.id}
                  titulo={t.descricao}
                  detalhe={t.data_vencimento ? `Vence em ${formatDate(t.data_vencimento)}` : "Sem vencimento"}
                  valor={formatCurrency(t.saldo)}
                  href={`/financeiro/lancamentos/${t.id}`}
                />
              ))}
            </section>
          )}

          <Link href={`/financeiro/resultado?mes=${mes}`} className={`${CARTAO} flex items-center gap-2.5`}>
            <span className="min-w-0 flex-1">
              <span className="block text-lg font-bold">Quanto sobrou</span>
              {gastosLancados(dre) > 0 ? (
                <>
                  <span className={`mt-1 block text-2xl font-extrabold tabular-nums ${dre.lucroLiquido < 0 ? "text-red-700" : ""}`}>
                    {formatCurrency(dre.lucroLiquido)}
                  </span>
                  <span className="mt-1 block text-[15px] text-slate-600">Pelo que foi lançado no mês.</span>
                </>
              ) : (
                <span className="mt-1 block text-[15px] leading-snug text-slate-600">Lance seus gastos para saber quanto sobrou no mês.</span>
              )}
            </span>
            <ChevronRight className="h-5 w-5 shrink-0 text-slate-500" aria-hidden />
          </Link>

          <MetaCard key={mes} ano={ano} mes={numeroMes} meta={meta} realizado={dre.servicos} action={salvarMeta} />

          <section className={`${CARTAO} py-1`}>
            <Linha
              titulo="Contas de todo mês"
              detalhe={
                fixas.length
                  ? `${fixas.length} cadastradas, ${formatCurrency(fixas.reduce((s, f) => s + Number(f.valor), 0))} por mês`
                  : "Aluguel, telefone, contador"
              }
              href="/financeiro/recorrentes"
            />
            <Linha titulo="Conferir com o banco" detalhe="Extrato e saldo das contas" href="/financeiro/conciliacao" />
          </section>
        </div>
      </div>
    </div>
  );
}

function Vencido({
  titulo: t,
  contas,
  empresa,
  empresaTelefone,
}: {
  titulo: Titulo;
  contas: { id: string; nome: string }[];
  empresa: string;
  empresaTelefone?: string | null;
}) {
  const receber = t.tipo === "receita";
  return (
    <div className="flex flex-col gap-3 rounded-xl bg-red-50 p-3.5">
      <Link href={`/financeiro/lancamentos/${t.id}`} className="flex items-start justify-between gap-3">
        <span className="min-w-0">
          <span className="block break-words text-base font-semibold">{t.clientes?.nome || t.descricao}</span>
          <span className="mt-0.5 block text-sm text-red-700">
            {receber ? "Era para receber em" : "Venceu em"} {formatDate(t.data_vencimento)}
          </span>
        </span>
        <span className="shrink-0 text-base font-bold tabular-nums">{formatCurrency(t.saldo)}</span>
      </Link>
      <div className="flex gap-2">
        <RegistrarPagamento
          lancamento={t}
          action={registrarPagamento}
          contas={contas}
          rotulo={receber ? "Já recebi" : "Já paguei"}
          className="btn-toque flex-1 bg-brand-700 text-white"
        />
        {receber && (
          <CobrancaWhatsApp
            telefone={t.clientes?.telefone}
            cliente={t.clientes?.nome}
            descricao={t.descricao}
            valor={t.saldo}
            vencimento={t.data_vencimento}
            empresa={empresa}
            empresaTelefone={empresaTelefone}
            rotulo="Cobrar"
            className="btn-toque flex-1 border border-slate-300 bg-white text-slate-900"
          />
        )}
      </div>
    </div>
  );
}
