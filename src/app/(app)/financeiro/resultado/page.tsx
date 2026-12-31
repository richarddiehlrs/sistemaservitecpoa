import Link from "next/link";
import { ExportCsv } from "@/components/export-csv";
import { Cabecalho, CARTAO, Conta, Linha } from "@/components/financeiro/partes";
import { LancamentoForm } from "@/components/lancamento-form";
import { requirePermissao } from "@/lib/auth-guard";
import { getConfig } from "@/lib/config";
import { formatCurrency, formatNumeroOS, hojeYmdLocal } from "@/lib/format";
import { deslocarMes, mesDoEndereco, nomeMes, nomeMesAno } from "@/lib/periodo";
import { PAPEIS_ATENDEM_CAMPO } from "@/lib/permissoes";
import { agruparLucroPorTecnico, contarVisitasAgenda } from "@/lib/produtividade-tecnico";
import { calcularDre, gastosLancados, limitesMes, type Dre, type GrupoDre } from "@/lib/resultado";
import { carregarBaseResultado, paginar } from "@/lib/resultado-dados";
import { createClient } from "@/lib/supabase/server";
import { mapTecnicos } from "@/lib/tecnicos";
import { criarLancamento } from "../actions";

export const dynamic = "force-dynamic";

const VISOES = {
  mes: ["Mês a mês", "O ano inteiro, um mês por linha"],
  gasto: ["Tipo de gasto", "Peças, combustível, contas"],
  servico: ["Serviço", "Quanto rendeu cada OS"],
  cliente: ["Cliente", "Quem mais trouxe serviço"],
  tecnico: ["Técnico", "Visitas e serviços de cada um"],
} as const;
type Visao = keyof typeof VISOES;

const GASTOS: GrupoDre[] = [
  "custo_pecas",
  "custo_servico",
  "custo_garantia",
  "impostos",
  "despesa_operacional",
  "despesa_administrativa",
  "despesa_financeira",
];

type OsDetalhe = {
  id: string;
  tecnico: string | null;
  tecnico_id: string | null;
  cliente_id: string | null;
  clientes: { nome: string } | null;
};

/** A conta do mês ou do ano: serviços concluídos menos peças, gastos e impostos. */
export default async function QuantoSobrouPage({
  searchParams,
}: {
  searchParams: Promise<{ mes?: string; ano?: string; por?: string }>;
}) {
  const sp = await searchParams;
  await requirePermissao("dre");
  const hoje = hojeYmdLocal();
  const ano = /^20\d{2}$/.test(sp.ano ?? "") ? sp.ano! : null;
  const mes = mesDoEndereco(sp.mes, hoje);
  const por = sp.por && Object.hasOwn(VISOES, sp.por) ? (sp.por as Visao) : null;

  const periodo = ano ? { inicio: `${ano}-01-01`, fim: `${ano}-12-31` } : limitesMes(mes);
  const anoVisto = ano ?? mes.slice(0, 4);
  // "Mês a mês" sempre mostra o ano inteiro
  const leitura = por === "mes" ? { inicio: `${anoVisto}-01-01`, fim: `${anoVisto}-12-31` } : periodo;

  const supabase = await createClient();
  const [base, resFixas, resCategorias] = await Promise.all([
    carregarBaseResultado(supabase, leitura.inicio, leitura.fim),
    supabase.from("despesas_recorrentes").select("id", { count: "exact", head: true }).eq("ativo", true),
    supabase.from("categorias_financeiras").select("*").order("nome"),
  ]);
  const erro = resFixas.error || resCategorias.error;
  if (erro) throw new Error(erro.message);
  const dreDe = (p: { inicio: string; fim: string }) => calcularDre(base.lancamentos, base.os, base.taxas, p.inicio, p.fim);
  const dre = dreDe(periodo);

  const endereco = (muda: { mes?: string; ano?: string; por?: Visao | null }) => {
    const p = new URLSearchParams(muda.ano ? { ano: muda.ano } : muda.mes ? { mes: muda.mes } : ano ? { ano } : { mes });
    const visao = muda.por === undefined ? por : muda.por;
    if (visao) p.set("por", visao);
    return `/financeiro/resultado?${p}`;
  };
  const noAno = ano !== null || por === "mes";
  const anoVizinho = (n: number) => endereco({ ano: String(Number(anoVisto) + n) });

  return (
    <div className="mx-auto max-w-[800px]">
      <Cabecalho
        titulo={por ? VISOES[por][0] : "Quanto sobrou"}
        periodo={noAno ? `Ano de ${anoVisto}` : nomeMesAno(mes)}
        unidade={noAno ? "Ano" : "Mês"}
        anterior={noAno ? anoVizinho(-1) : endereco({ mes: deslocarMes(mes, -1) })}
        proximo={noAno ? anoVizinho(1) : endereco({ mes: deslocarMes(mes, 1) })}
        voltar={
          por
            ? { href: endereco({ por: null }), rotulo: "Quanto sobrou" }
            : { href: ano ? "/financeiro" : `/financeiro?mes=${mes}`, rotulo: "Financeiro" }
        }
      />
      <div className="-mt-12 flex flex-col gap-4 lg:px-4">
        {por === "mes" ? (
          <PorMes />
        ) : por === "gasto" ? (
          <PorGasto />
        ) : por === "servico" ? (
          <PorServico />
        ) : por === "cliente" ? (
          <PorCliente />
        ) : por === "tecnico" ? (
          <PorTecnico />
        ) : (
          <Resumo />
        )}
      </div>
    </div>
  );

  function Resumo() {
    const temGastos = gastosLancados(dre) > 0;
    const noPeriodo = ano ? `em ${ano}` : `em ${nomeMes(mes).toLowerCase()}`;
    return (
      <>
        <section className={CARTAO}>
          <dl>
            <Conta rotulo="Serviços concluídos" valor={formatCurrency(dre.servicos)} forte />
            {dre.outrasReceitas > 0 && <Conta rotulo="Outros recebimentos" valor={formatCurrency(dre.outrasReceitas)} />}
            <Conta rotulo="Peças e terceiros" valor={menos(dre.custoPecas + dre.custoServico)} />
            {dre.custoGarantia > 0 && <Conta rotulo="Retornos em garantia" valor={menos(dre.custoGarantia)} />}
            <Conta rotulo="Gastos e contas" valor={menos(dre.despesas - dre.taxasCartao)} />
            <Conta rotulo="Impostos e taxas" valor={menos(dre.impostos + dre.taxasCartao)} />
          </dl>
          <div className="mt-2 border-t border-slate-200 pt-3">
            {temGastos ? (
              <>
                <dl>
                  <Conta rotulo="Sobrou" valor={formatCurrency(dre.lucroLiquido)} forte cor={dre.lucroLiquido < 0 ? "text-red-700" : ""} />
                </dl>
                <p className="mt-1 text-[15px] leading-snug text-slate-600">
                  Conta feita com os gastos que foram lançados {noPeriodo}.
                  {(resFixas.count ?? 0) === 0 && " As contas de todo mês ainda não estão cadastradas."}
                </p>
              </>
            ) : (
              <p className="text-base leading-snug">
                Nenhum gasto foi lançado {noPeriodo}. Sem os gastos, não dá para dizer quanto sobrou.
              </p>
            )}
            {(!temGastos || (resFixas.count ?? 0) === 0) && (
              <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                <LancamentoForm
                  categorias={resCategorias.data || []}
                  action={criarLancamento}
                  rotulo="Lançar um gasto"
                  className="btn-toque bg-brand-700 text-white"
                />
                <Link href="/financeiro/recorrentes" className="btn-toque border border-slate-300 bg-white text-slate-900">
                  Cadastrar contas de todo mês
                </Link>
              </div>
            )}
          </div>
        </section>

        <section className={`${CARTAO} pb-1 pt-3.5`}>
          <h2 className="text-lg font-bold">Ver por</h2>
          {(Object.keys(VISOES) as Visao[]).map((v) => (
            <Linha key={v} titulo={VISOES[v][0]} detalhe={VISOES[v][1]} href={endereco({ por: v })} />
          ))}
          {ano ? (
            <Linha titulo="Só um mês" detalhe="Voltar para a conta do mês" href="/financeiro/resultado" />
          ) : (
            <Linha titulo={`Ano de ${anoVisto}`} detalhe="A mesma conta, somando o ano" href={endereco({ ano: anoVisto })} />
          )}
        </section>

        <ExportCsv
          rotulo="Baixar planilha para o contador"
          className="btn-toque border border-slate-300 bg-white text-slate-900"
          filename={`resultado-${ano ?? mes}.csv`}
          headers={["Conta", "Valor (R$)"]}
          rows={planilha(dre)}
        />

        <details className={`${CARTAO} py-0`}>
          <summary className="flex min-h-[56px] cursor-pointer items-center text-base font-medium text-slate-700">Telas antigas</summary>
          <p className="text-sm text-slate-500">Ficam aqui até você conferir que as novas têm tudo.</p>
          <Linha titulo="DRE" href="/dre" />
          <Linha titulo="Resultados e metas" href="/resultados" />
          <Linha titulo="Relatórios" href="/relatorios" />
          <Linha titulo="Fluxo de caixa" href="/financeiro/fluxo" />
          <Linha titulo="Despesas de campo" href="/financeiro/despesas-campo" />
        </details>
      </>
    );
  }

  function PorMes() {
    const meses = Array.from({ length: 12 }, (_, i) => `${anoVisto}-${String(i + 1).padStart(2, "0")}`).filter(
      (m) => m <= hoje.slice(0, 7)
    );
    const linhas = meses.map((m) => ({ m, d: dreDe(limitesMes(m)) }));
    // Meses antes do primeiro movimento do ano não dizem nada
    while (linhas.length > 1 && !linhas[0].d.receitaBruta && !linhas[0].d.custos && !gastosLancados(linhas[0].d)) linhas.shift();
    linhas.reverse();
    if (!linhas.length) return <Vazio texto="Este ano ainda não começou." />;
    return (
      <section className={`${CARTAO} py-1`}>
        {linhas.map(({ m, d }) => (
          <Linha
            key={m}
            titulo={nomeMes(m)}
            detalhe={
              gastosLancados(d) > 0
                ? `Custos e gastos ${formatCurrency(d.custos + d.despesas + d.impostos)}, sobrou ${formatCurrency(d.lucroLiquido)}`
                : "Sem gastos lançados"
            }
            valor={formatCurrency(d.servicos)}
            href={`/financeiro/resultado?mes=${m}`}
          />
        ))}
      </section>
    );
  }

  function PorGasto() {
    const itens = dre.porCategoria.filter((c) => GASTOS.includes(c.grupo) && c.valor > 0);
    if (!itens.length) return <Vazio texto="Nenhum gasto lançado neste período." />;
    return (
      <section className={`${CARTAO} py-1`}>
        {itens.map((c) => (
          <Linha key={`${c.grupo}${c.categoria}`} titulo={c.categoria} valor={formatCurrency(c.valor)} />
        ))}
      </section>
    );
  }

  function PorServico() {
    if (!dre.porOs.length) return <Vazio texto="Nenhum serviço concluído neste período." />;
    return (
      <section className={`${CARTAO} py-1`}>
        {dre.porOs.map((o) => (
          <Linha
            key={o.osId}
            titulo={formatNumeroOS(o.numero)}
            detalhe={`Cobrado ${formatCurrency(o.receita)}, peças ${formatCurrency(o.custo)}`}
            valor={formatCurrency(o.receita - o.custo)}
            cor={o.receita < o.custo ? "text-red-700" : undefined}
            href={`/ordens/${o.osId}`}
          />
        ))}
      </section>
    );
  }

  async function detalhesOs(): Promise<Map<string, OsDetalhe>> {
    const ids = dre.porOs.map((o) => o.osId);
    const mapa = new Map<string, OsDetalhe>();
    for (let i = 0; i < ids.length; i += 150) {
      const { data, error } = await supabase
        .from("ordens_servico")
        .select("id, tecnico, tecnico_id, cliente_id, clientes(nome)")
        .in("id", ids.slice(i, i + 150));
      if (error) throw new Error(error.message);
      for (const o of (data || []) as unknown as OsDetalhe[]) mapa.set(o.id, o);
    }
    return mapa;
  }

  async function PorCliente() {
    const detalhes = await detalhesOs();
    const clientes = new Map<string, { id: string | null; nome: string; receita: number; custo: number; qtd: number }>();
    for (const o of dre.porOs) {
      const d = detalhes.get(o.osId);
      const chave = d?.cliente_id ?? "sem";
      const c = clientes.get(chave) ?? { id: d?.cliente_id ?? null, nome: d?.clientes?.nome ?? "Sem cliente", receita: 0, custo: 0, qtd: 0 };
      c.receita += o.receita;
      c.custo += o.custo;
      c.qtd += 1;
      clientes.set(chave, c);
    }
    if (!clientes.size) return <Vazio texto="Nenhum serviço concluído neste período." />;
    return (
      <section className={`${CARTAO} py-1`}>
        {[...clientes.values()]
          .sort((a, b) => b.receita - a.receita)
          .map((c) => (
            <Linha
              key={c.id ?? "sem"}
              titulo={c.nome}
              detalhe={`${c.qtd} ${c.qtd === 1 ? "serviço" : "serviços"}, ${formatCurrency(c.receita - c.custo)} depois das peças`}
              valor={formatCurrency(c.receita)}
              href={c.id ? `/clientes/${c.id}` : undefined}
            />
          ))}
      </section>
    );
  }

  async function PorTecnico() {
    const [detalhes, resPerfis, config, visitas] = await Promise.all([
      detalhesOs(),
      supabase.from("profiles").select("id, nome, email, papel, ativo").in("papel", PAPEIS_ATENDEM_CAMPO).eq("ativo", true).order("nome"),
      getConfig(),
      paginar<{ tecnico_id: string | null; status: string }>((de, ate) =>
        supabase
          .from("agendamentos")
          .select("tecnico_id, status")
          .gte("data", periodo.inicio)
          .lte("data", periodo.fim)
          .neq("status", "cancelado")
          .order("id")
          .range(de, ate)
      ),
    ]);
    if (resPerfis.error) throw new Error(resPerfis.error.message);
    const nomes = new Map(mapTecnicos(resPerfis.data || []).map((t) => [t.id, t.nome]));
    const porOs = agruparLucroPorTecnico(
      dre.porOs.map((o) => ({
        id: o.osId,
        tecnico: detalhes.get(o.osId)?.tecnico ?? null,
        tecnico_id: detalhes.get(o.osId)?.tecnico_id ?? null,
        valor_total: o.receita,
        custo_total: o.custo,
      })),
      config.comissao_percent
    );
    const linhas = contarVisitasAgenda(porOs, visitas);
    if (!linhas.length) return <Vazio texto="Nenhuma visita nem serviço neste período." />;
    return (
      <section className={`${CARTAO} py-1`}>
        {linhas.map((t) => (
          <Linha
            key={t.tecnicoId ?? t.nome}
            titulo={(t.tecnicoId && nomes.get(t.tecnicoId)) || (t.nome === t.tecnicoId ? "Técnico inativo" : t.nome)}
            detalhe={[
              `${t.osConcluidas} ${t.osConcluidas === 1 ? "serviço" : "serviços"}`,
              `${t.visitasRealizadas} ${t.visitasRealizadas === 1 ? "visita feita" : "visitas feitas"}`,
              t.visitasPendentes ? `${t.visitasPendentes} a fazer` : null,
              t.comissao > 0 ? `comissão ${formatCurrency(t.comissao)}` : null,
            ]
              .filter(Boolean)
              .join(", ")}
            valor={formatCurrency(t.receita)}
          />
        ))}
      </section>
    );
  }
}

/** Dedução: "− R$ 10,00", e nunca "− R$ 0,00". */
function menos(v: number): string {
  return v > 0.004 ? `− ${formatCurrency(v)}` : formatCurrency(0);
}

function planilha(dre: Dre): string[][] {
  const linhas: [string, number][] = [
    ["Receita bruta", dre.receitaBruta],
    ["Impostos", -dre.impostos],
    ["Receita líquida", dre.receitaLiquida],
    ["Custo de peças", -dre.custoPecas],
    ["Custo de serviços terceirizados", -dre.custoServico],
    ["Custo de retornos em garantia", -dre.custoGarantia],
    ["Lucro bruto", dre.lucroBruto],
    ["Despesas operacionais", -dre.despesaOperacional],
    ["Despesas administrativas", -dre.despesaAdministrativa],
    ["Despesas financeiras", -dre.despesaFinanceira],
    ["Resultado líquido", dre.lucroLiquido],
    ...dre.porCategoria.map((c): [string, number] => [`  ${c.categoria}`, c.valor]),
  ];
  return linhas.map(([conta, v]) => [conta, (v || 0).toFixed(2).replace(".", ",")]);
}

function Vazio({ texto }: { texto: string }) {
  return <p className={`${CARTAO} text-base text-slate-600`}>{texto}</p>;
}
