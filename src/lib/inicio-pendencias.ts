import type { GrupoPendencia, ItemPendencia } from "@/components/inicio-pendencias";
import { formatCurrency, formatDate, formatNumeroOS } from "@/lib/format";
import { saldoEmAberto } from "@/lib/financeiro";
import { STATUS_OS_ABERTAS } from "@/lib/os-status";
import { calcValorTotalCliente, type ValoresOs } from "@/lib/os-valores";
import { textoServico } from "@/lib/visitas-dia";

type Cliente = { nome: string | null; telefone: string | null } | null;
type Equip = { tipo: string | null; marca: string | null } | null;

export type VisitaPassada = {
  id: string;
  titulo: string;
  status: string;
  data: string;
  os_id: string | null;
  tecnico: string | null;
  clientes: Cliente;
  ordens_servico: { numero: number; status: string } | null;
};

export type OsParada = ValoresOs & {
  id: string;
  numero: number;
  status: string;
  aprovacao_token: string | null;
  tecnico: string | null;
  clientes: Cliente;
  equipamentos: Equip;
};

export type ReceitaAberta = {
  id: string;
  descricao: string;
  valor: number;
  valor_pago: number;
  juros: number;
  multa: number;
  data_vencimento: string | null;
  os_id: string | null;
  clientes: Cliente;
  ordens_servico: { numero: number; status: string } | null;
};

const MAX_ITENS = 8;
const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;
const osHref = (id: string | null) => (id ? `/ordens/${id}` : null);
const naOs = (texto: string, numero?: number | null) => (numero ? `${formatNumeroOS(numero)}, ${texto}` : texto);

/** Monta o quadro "Precisa de você" da tela inicial, na ordem em que as coisas travam o dia. */
export function montarPendencias(e: {
  hoje: string;
  siteUrl: string;
  visitasPassadas: VisitaPassada[];
  /** OS com cliente ausente ou aguardando aprovação. */
  osParadas: OsParada[];
  /** OS que já têm uma nova visita marcada: não precisam de outra data. */
  osComVisitaFutura: Set<string>;
  /** Vazio para quem não vê o financeiro. */
  receitas: ReceitaAberta[];
  corteFinanceiro: string | null;
}): GrupoPendencia[] {
  const grupos: GrupoPendencia[] = [];
  const abertas = e.visitasPassadas
    .filter((v) => !v.ordens_servico || (STATUS_OS_ABERTAS as readonly string[]).includes(v.ordens_servico.status))
    .sort((a, b) => a.data.localeCompare(b.data));

  const semEncerrar = abertas.filter((v) => v.status === "em_atendimento");
  if (semEncerrar.length) {
    grupos.push({
      chave: "sem_encerrar",
      titulo: plural(semEncerrar.length, "visita sem encerrar", "visitas sem encerrar"),
      detalhe: `Iniciada em ${formatDate(semEncerrar[0].data).slice(0, 5)}`,
      rotulo: "Encerrar",
      itens: semEncerrar.map((v) => ({
        id: v.id,
        nome: v.clientes?.nome || v.titulo,
        detalhe: naOs(`visita de ${formatDate(v.data)}`, v.ordens_servico?.numero),
        href: osHref(v.os_id),
        telefone: v.clientes?.telefone ?? null,
        acao: { tipo: "abrir", rotulo: "Abrir", href: osHref(v.os_id) ?? `/agenda?inicio=${v.data}` },
      })),
    });
  }

  const vencidas = abertas.filter((v) => v.status !== "em_atendimento");
  const comVisita = new Set(abertas.map((v) => v.os_id));
  const ausentes = e.osParadas.filter(
    (o) => o.status === "cliente_ausente" && !comVisita.has(o.id) && !e.osComVisitaFutura.has(o.id)
  );
  if (vencidas.length + ausentes.length) {
    grupos.push({
      chave: "vencidas",
      titulo: vencidas.length
        ? plural(vencidas.length + ausentes.length, "visita para remarcar", "visitas para remarcar")
        : plural(ausentes.length, "cliente ausente", "clientes ausentes"),
      detalhe: vencidas.length ? `A mais antiga é de ${formatDate(vencidas[0].data)}` : "Falta marcar a nova visita",
      rotulo: "Reagendar",
      itens: [
        ...vencidas.map(
          (v): ItemPendencia => ({
            id: v.id,
            nome: v.clientes?.nome || v.titulo,
            detalhe: naOs(`era ${formatDate(v.data)}`, v.ordens_servico?.numero),
            href: osHref(v.os_id),
            telefone: v.clientes?.telefone ?? null,
            acao: {
              tipo: "reagendar_visita",
              agendamentoId: v.id,
              osNumero: v.ordens_servico?.numero ?? null,
              tecnico: v.tecnico,
            },
          })
        ),
        ...ausentes.map(
          (o): ItemPendencia => ({
            id: o.id,
            nome: o.clientes?.nome || formatNumeroOS(o.numero),
            detalhe: naOs("cliente ausente", o.numero),
            href: osHref(o.id),
            telefone: o.clientes?.telefone ?? null,
            acao: { tipo: "reagendar_os", osId: o.id, osNumero: o.numero, tecnico: o.tecnico },
          })
        ),
      ],
    });
  }

  const orcamentos = e.osParadas
    .filter((o) => o.status === "aguardando_aprovacao")
    .map((o) => ({
      o,
      total: calcValorTotalCliente(o.valor_itens, o.valor_visita, Boolean(o.abater_visita), o.desconto, o.acrescimo),
    }));
  const comValor = orcamentos.filter((x) => x.total > 0);
  if (comValor.length) {
    grupos.push({
      chave: "orcamentos",
      titulo: plural(comValor.length, "orçamento sem resposta", "orçamentos sem resposta"),
      detalhe: `${formatCurrency(comValor.reduce((s, x) => s + x.total, 0))} parados`,
      rotulo: "Lembrar",
      itens: comValor.slice(0, MAX_ITENS).map(({ o, total }) => ({
        id: o.id,
        nome: o.clientes?.nome || formatNumeroOS(o.numero),
        detalhe: naOs(formatCurrency(total), o.numero),
        href: osHref(o.id),
        telefone: o.clientes?.telefone ?? null,
        acao: {
          tipo: "lembrar",
          osNumero: o.numero,
          valor: total,
          portalUrl: e.siteUrl && o.aprovacao_token ? `${e.siteUrl}/os/${o.aprovacao_token}` : "",
          equipamento: textoServico(o.equipamentos),
        },
      })),
      verTodas: comValor.length > MAX_ITENS ? "/ordens?status=aguardando_aprovacao" : undefined,
    });
  }
  const semValor = orcamentos.filter((x) => x.total <= 0);
  if (semValor.length) {
    grupos.push({
      chave: "sem_valor",
      titulo: plural(semValor.length, "orçamento sem valor", "orçamentos sem valor"),
      detalhe: "O cliente não tem o que aprovar",
      rotulo: "Completar",
      itens: semValor.slice(0, MAX_ITENS).map(({ o }) => ({
        id: o.id,
        nome: o.clientes?.nome || formatNumeroOS(o.numero),
        detalhe: naOs(textoServico(o.equipamentos) ?? "sem serviço nem peça", o.numero),
        href: osHref(o.id),
        telefone: o.clientes?.telefone ?? null,
        acao: { tipo: "abrir", rotulo: "Completar", href: `/ordens/${o.id}/editar` },
      })),
      verTodas: semValor.length > MAX_ITENS ? "/ordens?status=aguardando_aprovacao" : undefined,
    });
  }

  // Só o que já dá para cobrar: serviço terminado ou vencimento passado
  const receber = e.receitas
    .map((r) => ({ r, saldo: saldoEmAberto(r) }))
    .filter(({ r, saldo }) => {
      if (saldo <= 0) return false;
      if (e.corteFinanceiro && r.data_vencimento && r.data_vencimento < e.corteFinanceiro) return false;
      const pronta = Boolean(r.ordens_servico && ["concluida", "entregue"].includes(r.ordens_servico.status));
      return pronta || Boolean(r.data_vencimento && r.data_vencimento < e.hoje);
    });
  if (receber.length) {
    const total = formatCurrency(receber.reduce((s, x) => s + x.saldo, 0));
    grupos.push({
      chave: "receber",
      titulo: `${total} para receber`,
      detalhe:
        receber.length === 1
          ? receber[0].r.clientes?.nome || receber[0].r.descricao
          : `De ${receber.length} cobranças`,
      rotulo: "Cobrar",
      itens: receber.slice(0, MAX_ITENS).map(({ r, saldo }) => ({
        id: r.id,
        nome: r.clientes?.nome || r.descricao,
        detalhe: naOs(formatCurrency(saldo), r.ordens_servico?.numero),
        href: osHref(r.os_id),
        telefone: r.clientes?.telefone ?? null,
        acao: { tipo: "cobrar", descricao: r.descricao, valor: saldo, vencimento: r.data_vencimento },
      })),
      verTodas: receber.length > MAX_ITENS ? "/financeiro?tipo=receita&status=pendente" : undefined,
    });
  }

  return grupos;
}
