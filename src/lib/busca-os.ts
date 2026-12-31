import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, StatusOS } from "@/types/database";
import { extrairReferenciaOs } from "@/lib/os-scan";

/**
 * Busca de OS por número, cliente, telefone, endereço, produto ou defeito.
 *
 * A comparação é feita aqui, e não no banco, para ignorar acentos e a formatação do
 * telefone, e para combinar campos diferentes ("geladeira maria").
 */

type EquipBusca = {
  tipo?: string | null;
  marca?: string | null;
  modelo?: string | null;
  numero_serie?: string | null;
};

export type OsBusca = {
  numero: number;
  defeito_relatado?: string | null;
  clientes?: {
    nome?: string | null;
    telefone?: string | null;
    telefone2?: string | null;
    cpf_cnpj?: string | null;
    logradouro?: string | null;
    numero?: string | null;
    complemento?: string | null;
    bairro?: string | null;
    cidade?: string | null;
  } | null;
  equipamentos?: EquipBusca | null;
  os_equipamentos?: { equipamentos?: EquipBusca | null }[] | null;
};

/** Sem acentos, minúsculo e com pontuação trocada por espaço. */
export function normalizarBusca(v: string): string {
  return v
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

const digitos = (v?: string | null) => (v || "").replace(/\D/g, "");

/** Mínimo de dígitos para procurar dentro de telefone e CPF/CNPJ. */
const MIN_DIGITOS_FONE = 4;

export function osCorresponde(os: OsBusca, consulta: string): boolean {
  const q = consulta.trim();
  if (!q) return true;

  const c = os.clientes;
  const documentos = [digitos(c?.telefone), digitos(c?.telefone2), digitos(c?.cpf_cnpj)];
  const contemDigitos = (d: string) =>
    d.length >= MIN_DIGITOS_FONE && documentos.some((doc) => doc.includes(d));

  // "OS 123" ou "OS-00123"
  if (/^os[-\s#]*\d+$/i.test(q)) {
    return os.numero === parseInt(digitos(q), 10);
  }

  // Só números e pontuação: número da OS, telefone ou CPF/CNPJ
  if (/^[\d\s()+.\-/]+$/.test(q)) {
    const d = digitos(q);
    if (!d) return false;
    // +55 colado do WhatsApp; o cadastro costuma não ter o código do país
    const semPais = d.length >= 12 && d.startsWith("55") ? d.slice(2) : d;
    return os.numero === parseInt(d, 10) || contemDigitos(d) || contemDigitos(semPais);
  }

  const equips = [os.equipamentos, ...(os.os_equipamentos || []).map((v) => v.equipamentos)];
  const texto = normalizarBusca(
    [
      c?.nome,
      c?.logradouro,
      c?.numero,
      c?.complemento,
      c?.bairro,
      c?.cidade,
      os.defeito_relatado,
      ...equips.flatMap((e) => [e?.tipo, e?.marca, e?.modelo, e?.numero_serie]),
    ]
      .filter(Boolean)
      .join(" ")
  );
  const palavras = texto.split(" ");
  const termos = normalizarBusca(q).split(" ").filter(Boolean);
  if (termos.length === 0) return false;

  return termos.every((t) =>
    /^\d+$/.test(t)
      ? palavras.some((p) => p.startsWith(t)) || os.numero === parseInt(t, 10) || contemDigitos(t)
      : texto.includes(t)
  );
}

const COLUNAS =
  "id, numero, status, valor_total, data_abertura, defeito_relatado, tecnico, motivo_atendimento, " +
  "clientes(nome, telefone, telefone2, cpf_cnpj, logradouro, numero, complemento, bairro, cidade), " +
  "equipamentos!ordens_servico_equipamento_id_fkey(tipo, marca, modelo, numero_serie), " +
  "os_equipamentos(equipamentos(tipo, marca, modelo, numero_serie))";

export type OsEncontrada = OsBusca & {
  id: string;
  status: StatusOS;
  valor_total: number;
  data_abertura: string;
  defeito_relatado: string | null;
  tecnico: string | null;
  motivo_atendimento: string | null;
};

const LOTE = 1000;

/** Carrega as OS (mais recentes primeiro) com os campos usados na busca. */
export async function carregarOsParaBusca(
  supabase: SupabaseClient<Database>,
  filtros: { status?: string; motivo?: string; filtroTecnico?: string | null } = {}
): Promise<OsEncontrada[]> {
  const todas: OsEncontrada[] = [];
  for (let de = 0; ; de += LOTE) {
    let query = supabase
      .from("ordens_servico")
      .select(COLUNAS)
      .order("data_abertura", { ascending: false })
      .order("id")
      .range(de, de + LOTE - 1);
    if (filtros.status) query = query.eq("status", filtros.status as StatusOS);
    if (filtros.motivo) query = query.eq("motivo_atendimento", filtros.motivo as "retorno_garantia");
    if (filtros.filtroTecnico) query = query.or(filtros.filtroTecnico);

    const { data, error } = await query;
    if (error) throw new Error(error.message);
    const lote = (data || []) as unknown as OsEncontrada[];
    todas.push(...lote);
    if (lote.length < LOTE) return todas;
  }
}

/** Ordens que correspondem à busca; o número exato vem primeiro. */
export function filtrarOs<T extends OsBusca>(lista: T[], consulta: string): T[] {
  const achadas = lista.filter((os) => osCorresponde(os, consulta));
  const ref = extrairReferenciaOs(consulta);
  if (ref?.tipo !== "numero") return achadas;
  return [
    ...achadas.filter((o) => o.numero === ref.valor),
    ...achadas.filter((o) => o.numero !== ref.valor),
  ];
}
