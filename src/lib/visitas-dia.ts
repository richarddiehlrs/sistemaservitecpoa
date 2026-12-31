import type { SupabaseClient } from "@supabase/supabase-js";
import { enderecoParaRota } from "@/lib/geo";
import { valorPagoPorOs } from "@/lib/os-pagamentos";
import { resumoFinanceiroOs, type OsResumoCheckout } from "@/lib/os-valores";
import type { Agendamento, Database } from "@/types/database";

/** Visita como o celular usa: dados prontos para a tela e para o check-out. */
export type VisitaCampoDia = {
  id: string;
  status: string;
  tipo: string;
  titulo: string;
  data: string;
  hora_inicio: string | null;
  hora_fim: string | null;
  turno: string | null;
  endereco: string | null;
  /** Endereço sem complemento, para abrir a rota. Falta em agendas salvas antes desta versão. */
  enderecoRota?: string | null;
  os_id: string | null;
  checkin_lat: number | null;
  checkin_lng: number | null;
  checkin_at: string | null;
  checkout_at: string | null;
  clienteNome: string | null;
  clienteTelefone: string | null;
  osNumero: number | null;
  /** "Geladeira Brastemp, não gela" */
  servico: string | null;
  osResumo: OsResumoCheckout | null;
};

/** Colunas que `serializarVisitas` espera. */
export const COLUNAS_VISITA_DIA =
  "*, clientes(nome, telefone, complemento), ordens_servico(numero, valor_itens, valor_visita, abater_visita, desconto, acrescimo, motivo_atendimento, aprovado, tipo_atendimento, defeito_relatado, equipamentos!ordens_servico_equipamento_id_fkey(tipo, marca))";

export type LinhaVisita = Agendamento & {
  clientes: { nome: string | null; telefone: string | null; complemento?: string | null } | null;
  ordens_servico: {
    numero: number;
    valor_itens: number;
    valor_visita: number;
    abater_visita: boolean;
    desconto: number;
    acrescimo: number;
    motivo_atendimento: string | null;
    aprovado: boolean | null;
    tipo_atendimento?: string | null;
    defeito_relatado?: string | null;
    equipamentos?: { tipo: string | null; marca: string | null } | null;
  } | null;
};

/** "Geladeira Brastemp, não gela" */
export function textoServico(
  equipamento?: { tipo?: string | null; marca?: string | null } | null,
  defeito?: string | null
): string | null {
  const aparelho = [equipamento?.tipo, equipamento?.marca].filter(Boolean).join(" ");
  return [aparelho, defeito?.trim()].filter(Boolean).join(", ") || null;
}

export async function serializarVisitas(
  supabase: SupabaseClient<Database>,
  linhas: LinhaVisita[]
): Promise<VisitaCampoDia[]> {
  const osIds = linhas.map((a) => a.os_id).filter((id): id is string => Boolean(id));
  const pago = await valorPagoPorOs(supabase, osIds);

  return linhas.map((a) => {
    const os = a.ordens_servico;
    return {
      id: a.id,
      status: a.status,
      tipo: a.tipo,
      titulo: a.titulo,
      data: a.data,
      hora_inicio: a.hora_inicio,
      hora_fim: a.hora_fim,
      turno: a.turno,
      endereco: a.endereco,
      enderecoRota: enderecoParaRota(a.endereco, a.clientes?.complemento),
      os_id: a.os_id,
      checkin_lat: a.checkin_lat,
      checkin_lng: a.checkin_lng,
      checkin_at: a.checkin_at,
      checkout_at: a.checkout_at,
      clienteNome: a.clientes?.nome ?? null,
      clienteTelefone: a.clientes?.telefone ?? null,
      osNumero: os?.numero ?? null,
      servico: textoServico(os?.equipamentos, os?.defeito_relatado),
      osResumo: os
        ? resumoFinanceiroOs(
            {
              valor_itens: Number(os.valor_itens) || 0,
              valor_visita: Number(os.valor_visita) || 0,
              abater_visita: Boolean(os.abater_visita),
              desconto: Number(os.desconto) || 0,
              acrescimo: Number(os.acrescimo) || 0,
              motivo_atendimento: os.motivo_atendimento,
              aprovado: Boolean(os.aprovado),
              tipo_atendimento: os.tipo_atendimento,
            },
            { valorPago: a.os_id ? pago.get(a.os_id) ?? 0 : 0 }
          )
        : null,
    };
  });
}
