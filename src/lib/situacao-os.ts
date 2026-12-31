import type { EtapaOs } from "@/lib/etapas-os";
import { statusPermiteCheckinOs } from "@/lib/checkin-os";
import { formatDate, FUSO_EMPRESA, STATUS_OS_LABEL } from "@/lib/format";
import { TURNO_LABEL } from "@/lib/turnos";
import type { StatusOS } from "@/types/database";

/** O que o botão principal da OS faz agora (tela do celular). */
export type AcaoOs =
  | { tipo: "iniciar_visita" | "encerrar_visita" | "reagendar" | "marcar_visita" }
  | { tipo: "montar_orcamento" | "enviar_orcamento" | "lembrar_orcamento" }
  | { tipo: "etapa"; etapa: EtapaOs; rotulo: string }
  | { tipo: "receber" | "pedir_avaliacao" };

export type PassoOs = { nome: string; feito: boolean };

export type SituacaoOs = {
  titulo: string;
  acao: AcaoOs | null;
  /** Visita vencida ou marcada: também dá para reagendar. */
  podeReagendar: boolean;
  passos: PassoOs[];
};

export type EntradaSituacao = {
  status: StatusOS;
  aprovado: boolean;
  tipoAtendimento: string;
  localEquipamento: string;
  /** Total do cliente; 0 = orçamento ainda sem valor. */
  valorTotal: number;
  valorPago: number;
  saldo: number;
  /** Visita que ainda vale (agendada, confirmada ou em atendimento). */
  visita: { status: string; tipo: string; data: string; turno: string | null; checkin_at: string | null } | null;
  visitasRealizadas: number;
  /** YYYY-MM-DD no fuso da empresa. */
  hoje: string;
};

const FECHADA: StatusOS[] = ["concluida", "entregue"];

function hora(iso: string | null): string {
  if (!iso) return "";
  return new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: FUSO_EMPRESA });
}

/** Situação da OS em uma frase, o próximo passo e os quatro marcos. */
export function situacaoOs(e: EntradaSituacao): SituacaoOs {
  const fechada = FECHADA.includes(e.status);
  const domicilio = e.tipoAtendimento === "domicilio";
  const passos: PassoOs[] = [
    { nome: domicilio ? "Visita" : "Entrada", feito: !domicilio || e.visitasRealizadas > 0 || fechada },
    { nome: "Orçamento", feito: e.aprovado || fechada },
    { nome: "Serviço", feito: fechada },
    { nome: "Pago", feito: e.saldo <= 0 && (e.valorPago > 0 || fechada) },
  ];
  const r = (titulo: string, acao: AcaoOs | null, podeReagendar = false): SituacaoOs => ({
    titulo,
    acao,
    podeReagendar,
    passos,
  });

  if (e.status === "cancelada") return r("Ordem cancelada", null);
  if (e.status === "garantia") return r("Em garantia, com ordem de retorno", null);

  if (fechada) {
    if (e.status === "concluida" && ["oficina", "transito"].includes(e.localEquipamento)) {
      return r(
        e.localEquipamento === "oficina" ? "Pronto, esperando a entrega" : "Saiu para entrega",
        { tipo: "etapa", etapa: "entregue", rotulo: "Registrar entrega" }
      );
    }
    const nome = e.status === "entregue" ? "Entregue ao cliente" : "Serviço concluído";
    return e.saldo > 0
      ? r(`${nome}, falta receber`, { tipo: "receber" })
      : r(nome, { tipo: "pedir_avaliacao" });
  }

  const v = e.visita;
  if (v?.status === "em_atendimento") {
    const deHoje = v.data === e.hoje;
    const desde = hora(v.checkin_at);
    return r(
      deHoje
        ? `Visita em andamento${desde ? `, desde ${desde}` : ""}`
        : `Visita de ${formatDate(v.data)} sem encerrar`,
      { tipo: "encerrar_visita" }
    );
  }

  if (e.status === "cliente_ausente" && !v) return r("Cliente não estava em casa", { tipo: "reagendar" });

  if (v && v.tipo !== "entrega") {
    const turno = v.turno && TURNO_LABEL[v.turno] ? `, ${TURNO_LABEL[v.turno].toLowerCase()}` : "";
    const podeIniciar = statusPermiteCheckinOs(e.status, e.visitasRealizadas);
    if (v.data < e.hoje) return r(`Visita vencida, era ${formatDate(v.data)}`, { tipo: "reagendar" });
    if (podeIniciar) {
      return r(
        v.data === e.hoje ? `Visita hoje${turno}` : `Visita marcada para ${formatDate(v.data)}${turno}`,
        { tipo: "iniciar_visita" },
        true
      );
    }
  }

  const semValor = e.valorTotal <= 0;
  switch (e.status) {
    case "aguardando_aprovacao":
      return semValor
        ? r("Orçamento sem valor", { tipo: "montar_orcamento" })
        : r("Esperando o cliente aprovar", { tipo: "lembrar_orcamento" });
    case "aguardando_peca":
      return r("Esperando a peça", { tipo: "etapa", etapa: "peca_recebida", rotulo: "A peça chegou" });
    case "aprovada":
      if (domicilio && e.localEquipamento === "cliente") {
        return r("Aprovada, falta marcar a visita", { tipo: "marcar_visita" });
      }
      return r("Aprovada, pronta para o reparo", { tipo: "etapa", etapa: "reparo_iniciado", rotulo: "Iniciar o reparo" });
    case "em_execucao":
      if (e.aprovado) return r("Em execução", { tipo: "etapa", etapa: "pronto", rotulo: "O serviço ficou pronto" });
      return semValor
        ? r("Em execução, sem orçamento", { tipo: "montar_orcamento" })
        : r("Em execução, sem aprovação", { tipo: "enviar_orcamento" });
    case "em_roteiro":
      return r("Em roteiro, sem visita marcada", { tipo: "marcar_visita" });
    default:
      if (e.aprovado) return r(STATUS_OS_LABEL[e.status] ?? e.status, null);
      if (domicilio && e.status === "aberta" && e.visitasRealizadas === 0) {
        return r("Aberta, falta marcar a visita", { tipo: "marcar_visita" });
      }
      return semValor
        ? r("Falta montar o orçamento", { tipo: "montar_orcamento" })
        : r("Orçamento pronto para enviar", { tipo: "enviar_orcamento" });
  }
}
