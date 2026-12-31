import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database";
import { saldoEmAberto } from "@/lib/financeiro";
import type { MovimentoCaixa } from "@/lib/fluxo-caixa";
import { paginar } from "@/lib/resultado-dados";

type Sb = SupabaseClient<Database>;

export type Movimento = MovimentoCaixa & {
  forma: string | null;
  cliente: string | null;
  osNumero: number | null;
  origem: string | null;
};

type LinhaPagamento = {
  id: string;
  valor: number;
  taxa: number | null;
  data_pagamento: string;
  forma_pagamento: string | null;
  lancamento_id: string | null;
  contas_financeiras: { nome: string } | null;
  lancamentos_financeiros: {
    tipo: "receita" | "despesa";
    descricao: string;
    origem: string | null;
    categorias_financeiras: { nome: string } | null;
    clientes: { nome: string } | null;
    ordens_servico: { numero: number } | null;
  } | null;
};

/** Dinheiro que entrou e saiu em [inicio, fim]: um movimento por pagamento, na data dele. */
export async function carregarMovimentos(supabase: Sb, inicio: string, fim: string): Promise<Movimento[]> {
  const linhas = await paginar<LinhaPagamento>((de, ate) =>
    supabase
      .from("os_pagamentos")
      .select(
        "id, valor, taxa, data_pagamento, forma_pagamento, lancamento_id, contas_financeiras(nome), lancamentos_financeiros!inner(tipo, descricao, origem, categorias_financeiras(nome), clientes(nome), ordens_servico(numero))"
      )
      .gte("data_pagamento", inicio)
      .lte("data_pagamento", fim)
      .order("id")
      .range(de, ate)
  );
  return linhas.flatMap((r) => {
    const l = r.lancamentos_financeiros;
    if (!l) return [];
    return {
      id: r.id,
      data: r.data_pagamento,
      tipo: l.tipo,
      valor: Number(r.valor),
      taxa: Number(r.taxa || 0),
      descricao: l.descricao,
      categoria: l.categorias_financeiras?.nome ?? null,
      conta: r.contas_financeiras?.nome ?? null,
      lancamentoId: r.lancamento_id,
      forma: r.forma_pagamento,
      cliente: l.clientes?.nome ?? null,
      osNumero: l.ordens_servico?.numero ?? null,
      origem: l.origem,
    };
  });
}

export type LinhaTitulo = {
  id: string;
  tipo: "receita" | "despesa";
  descricao: string;
  valor: number;
  valor_pago: number;
  juros: number;
  multa: number;
  data_vencimento: string | null;
  forma_pagamento: string | null;
  origem: string | null;
  os_id: string | null;
  clientes: { nome: string; telefone: string | null } | null;
  ordens_servico: { numero: number; status: string; data_conclusao: string | null } | null;
};

export type Titulo = LinhaTitulo & { saldo: number; vencido: boolean };

/**
 * Títulos com saldo a receber ou a pagar, de qualquer mês. Vencidos antes do início do
 * controle financeiro (`corte`) são histórico e ficam de fora.
 */
export function classificarTitulos(linhas: LinhaTitulo[], hoje: string, corte: string | null): Titulo[] {
  return linhas
    .filter((l) => !corte || !l.data_vencimento || l.data_vencimento >= corte)
    .map((l) => ({ ...l, saldo: saldoEmAberto(l), vencido: Boolean(l.data_vencimento && l.data_vencimento < hoje) }))
    .filter((l) => l.saldo > 0)
    .sort((a, b) => (a.data_vencimento ?? "9999").localeCompare(b.data_vencimento ?? "9999"));
}

export async function carregarTitulosAbertos(supabase: Sb, hoje: string, corte: string | null): Promise<Titulo[]> {
  const linhas = await paginar<LinhaTitulo>((de, ate) =>
    supabase
      .from("lancamentos_financeiros")
      .select(
        "id, tipo, descricao, valor, valor_pago, juros, multa, data_vencimento, forma_pagamento, origem, os_id, clientes(nome, telefone), ordens_servico(numero, status, data_conclusao)"
      )
      .in("status", ["pendente", "parcial"])
      .order("id")
      .range(de, ate)
  );
  return classificarTitulos(linhas, hoje, corte);
}

export const somarSaldo = (titulos: Titulo[]) => Math.round(titulos.reduce((s, t) => s + t.saldo, 0) * 100) / 100;
