import Link from "next/link";
import { CobrancaWhatsAppLote } from "@/components/cobranca-whatsapp-lote";
import { ExportCsv } from "@/components/export-csv";
import { Cabecalho, CARTAO, Linha } from "@/components/financeiro/partes";
import { PendenciasLista, type PendenciaItem } from "@/components/pendencias-lista";
import { requirePermissao } from "@/lib/auth-guard";
import { normalizarBusca } from "@/lib/busca-os";
import { getConfig } from "@/lib/config";
import { carregarMovimentos, carregarTitulosAbertos, type Titulo } from "@/lib/financeiro-dados";
import { efeitoNoCaixa, extratoMes } from "@/lib/fluxo-caixa";
import { formatCurrency, formatDate, formatNumeroOS, hojeYmdLocal, STATUS_OS_LABEL } from "@/lib/format";
import { deslocarMes, mesDoEndereco, nomeMesAno } from "@/lib/periodo";
import { limitesMes } from "@/lib/resultado";
import { paginar } from "@/lib/resultado-dados";
import { createClient } from "@/lib/supabase/server";
import { LinhaMovimento } from "../linha-movimento";

export const dynamic = "force-dynamic";

const FILTROS = [
  ["tudo", "Tudo"],
  ["entrou", "Entrou"],
  ["saiu", "Saiu"],
  ["aberto", "Em aberto"],
] as const;
type Ver = (typeof FILTROS)[number][0] | "cancelado";

/** Lista completa do dinheiro. "Em aberto" e a busca olham todos os meses. */
export default async function LancamentosPage({
  searchParams,
}: {
  searchParams: Promise<{ mes?: string; ver?: string; q?: string; origem?: string }>;
}) {
  const sp = await searchParams;
  await requirePermissao("financeiro");
  const hoje = hojeYmdLocal();
  const mes = mesDoEndereco(sp.mes, hoje);
  const ver: Ver = sp.ver === "cancelado" ? "cancelado" : FILTROS.find(([v]) => v === sp.ver)?.[0] ?? "tudo";
  const busca = (sp.q ?? "").trim();
  const campo = sp.origem === "campo";
  const supabase = await createClient();

  const endereco = (muda: { mes?: string; ver?: string; origem?: string }) => {
    const p = new URLSearchParams({ mes, ver, ...(campo ? { origem: "campo" } : {}), ...(busca ? { q: busca } : {}), ...muda });
    if (p.get("ver") === "tudo") p.delete("ver");
    if (!p.get("origem")) p.delete("origem");
    return `/financeiro/lancamentos?${p}`;
  };
  const termo = normalizarBusca(busca);
  const combina = (...campos: (string | number | null | undefined)[]) =>
    !termo || normalizarBusca(campos.filter((c) => c != null).join(" ")).includes(termo);

  return (
    <div className="mx-auto max-w-[800px]">
      <Cabecalho
        titulo="Entrou e saiu"
        periodo={nomeMesAno(mes)}
        anterior={endereco({ mes: deslocarMes(mes, -1) })}
        proximo={endereco({ mes: deslocarMes(mes, 1) })}
        voltar={{ href: `/financeiro?mes=${mes}`, rotulo: "Financeiro" }}
      >
        <form action="/financeiro/lancamentos" method="get" role="search">
          <input type="hidden" name="mes" value={mes} />
          {ver !== "tudo" && <input type="hidden" name="ver" value={ver} />}
          {campo && <input type="hidden" name="origem" value="campo" />}
          <label htmlFor="busca-lancamentos" className="text-[15px]">
            Buscar em todos os meses
          </label>
          <input
            id="busca-lancamentos"
            name="q"
            type="search"
            enterKeyHint="search"
            defaultValue={busca}
            placeholder="Cliente, descrição, OS ou valor"
            className="mt-2 min-h-[50px] w-full rounded-xl border-0 bg-white px-3.5 text-base font-medium text-slate-900 outline-none placeholder:text-slate-500 focus-visible:ring-2 focus-visible:ring-brand-300"
          />
        </form>
      </Cabecalho>

      <div className="-mt-12 flex flex-col gap-4 lg:px-4">
        <nav aria-label="Filtros" className="flex gap-1 rounded-2xl border border-slate-200 bg-white p-1.5">
          {FILTROS.map(([v, texto]) => (
            <Link
              key={v}
              href={endereco({ ver: v })}
              aria-current={ver === v ? "page" : undefined}
              className={`flex min-h-[44px] flex-1 items-center justify-center whitespace-nowrap rounded-xl px-1.5 text-[15px] ${ver === v ? "bg-brand-700 font-bold text-white" : "font-medium text-slate-700"}`}
            >
              {texto}
            </Link>
          ))}
        </nav>
        {campo && (
          <p className="px-1 text-[15px] text-slate-700">
            Só gastos lançados em campo.{" "}
            <Link href={endereco({ origem: "" })} className="font-semibold text-brand-700">
              Ver todos
            </Link>
          </p>
        )}

        {ver === "aberto" ? <EmAberto /> : ver === "cancelado" ? <Cancelados /> : <Movimentos />}
        <Link
          href={endereco({ ver: ver === "cancelado" ? "tudo" : "cancelado" })}
          className="flex min-h-[44px] items-center justify-center text-[15px] font-medium text-slate-600"
        >
          {ver === "cancelado" ? "Voltar para os lançamentos" : "Ver cancelados"}
        </Link>
      </div>
    </div>
  );

  async function Movimentos() {
    const { inicio, fim } = limitesMes(mes);
    const todos = busca ? await carregarMovimentos(supabase, "2000-01-01", hoje) : await carregarMovimentos(supabase, inicio, fim);
    const lista = todos.filter(
      (m) =>
        (ver === "tudo" || (ver === "entrou") === (m.tipo === "receita")) &&
        (!campo || m.origem === "campo") &&
        combina(m.cliente, m.descricao, m.categoria, m.forma, m.conta, m.osNumero && formatNumeroOS(m.osNumero), m.valor.toFixed(2).replace(".", ","))
    );
    const { dias, entradas, saidas } = extratoMes(lista, null);
    if (!dias.length) return <Vazio texto={busca ? `Nada encontrado para “${busca}”.` : "Nada neste mês com esse filtro."} />;
    return (
      <>
        <section className={`${CARTAO} flex flex-wrap items-center justify-between gap-3`}>
          <p className="text-base">
            Entrou <strong className="tabular-nums">{formatCurrency(entradas)}</strong>
            <br />
            Saiu <strong className="tabular-nums">{formatCurrency(saidas)}</strong>
          </p>
          <ExportCsv
            filename={`lancamentos-${busca ? "busca" : mes}.csv`}
            headers={["Data", "Descrição", "Cliente", "OS", "Tipo", "Forma", "Conta", "Taxa", "Valor"]}
            rows={dias.flatMap((d) => d.movimentos).map((m) => [
              formatDate(m.data),
              m.descricao,
              m.cliente,
              m.osNumero ? formatNumeroOS(m.osNumero) : "",
              m.categoria,
              m.forma,
              m.conta,
              m.taxa.toFixed(2).replace(".", ","),
              efeitoNoCaixa(m).toFixed(2).replace(".", ","),
            ])}
          />
        </section>
        <section className={`${CARTAO} py-1`}>
          {dias.flatMap((d) => d.movimentos).map((m) => (
            <LinhaMovimento key={m.id} m={m} comAno={Boolean(busca)} />
          ))}
        </section>
      </>
    );
  }

  async function EmAberto() {
    const config = await getConfig();
    const titulos = (await carregarTitulosAbertos(supabase, hoje, config.financeiro_inicio)).filter(
      (t) =>
        (!campo || t.origem === "campo") &&
        combina(t.clientes?.nome, t.descricao, t.ordens_servico && formatNumeroOS(t.ordens_servico.numero), t.saldo.toFixed(2).replace(".", ","))
    );
    if (!titulos.length) return <Vazio texto="Nada em aberto: tudo recebido e tudo pago." />;
    const receber = titulos.filter((t) => t.tipo === "receita");
    const cobraveis = receber.filter((t) => t.vencido);
    return (
      <>
        <p className="px-1 text-[15px] text-slate-700">Aqui aparece o que está em aberto em todos os meses.</p>
        {cobraveis.length > 1 && (
          <CobrancaWhatsAppLote
            empresa={config.nome}
            empresaTelefone={config.telefone}
            items={cobraveis.map((t) => ({
              id: t.id,
              telefone: t.clientes?.telefone,
              cliente: t.clientes?.nome,
              descricao: t.descricao,
              valor: t.saldo,
              vencimento: t.data_vencimento,
            }))}
          />
        )}
        <PendenciasLista titulo="A receber" tipo="receita" itens={receber.map((t) => paraItem(t, hoje))} />
        <PendenciasLista titulo="A pagar" tipo="despesa" itens={titulos.filter((t) => t.tipo === "despesa").map((t) => paraItem(t, hoje))} />
      </>
    );
  }

  async function Cancelados() {
    const { inicio, fim } = limitesMes(mes);
    type Row = { id: string; tipo: string; descricao: string; valor: number; data_competencia: string; origem: string | null; clientes: { nome: string } | null };
    const linhas = await paginar<Row>((de, ate) => {
      const q = supabase
        .from("lancamentos_financeiros")
        .select("id, tipo, descricao, valor, data_competencia, origem, clientes(nome)")
        .eq("status", "cancelado");
      return (busca ? q : q.gte("data_competencia", inicio).lte("data_competencia", fim))
        .order("data_competencia", { ascending: false })
        .order("id")
        .range(de, ate);
    });
    const lista = linhas.filter((l) => (!campo || l.origem === "campo") && combina(l.clientes?.nome, l.descricao, Number(l.valor).toFixed(2).replace(".", ",")));
    if (!lista.length) return <Vazio texto="Nenhum lançamento cancelado." />;
    return (
      <section className={`${CARTAO} py-1`}>
        {lista.map((l) => (
          <Linha
            key={l.id}
            titulo={l.clientes?.nome || l.descricao}
            detalhe={`${formatDate(l.data_competencia)}, ${l.descricao}`}
            valor={formatCurrency(Number(l.valor))}
            cor="text-slate-500"
            href={`/financeiro/lancamentos/${l.id}`}
          />
        ))}
      </section>
    );
  }
}

function paraItem(t: Titulo, hoje: string): PendenciaItem {
  return {
    id: t.id,
    descricao: t.descricao,
    cliente: t.clientes?.nome ?? null,
    saldo: t.saldo,
    pago: Number(t.valor_pago) || 0,
    vencimento: t.data_vencimento,
    osId: t.os_id,
    osNumero: t.ordens_servico ? formatNumeroOS(t.ordens_servico.numero) : null,
    osStatus: t.ordens_servico ? STATUS_OS_LABEL[t.ordens_servico.status] ?? t.ordens_servico.status : null,
    osConclusao: t.ordens_servico?.data_conclusao ?? null,
    diasAtraso: t.data_vencimento ? Math.round((Date.parse(hoje) - Date.parse(t.data_vencimento)) / 86_400_000) : 0,
  };
}

function Vazio({ texto }: { texto: string }) {
  return <p className={`${CARTAO} text-base text-slate-600`}>{texto}</p>;
}
