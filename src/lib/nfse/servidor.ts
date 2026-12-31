// Emissão, conferência e cancelamento da nota. Só no servidor (usa a chave de serviço).
import { createClient as criarClienteSupabase, type SupabaseClient } from "@supabase/supabase-js";
import { onlyDigits } from "@/lib/format";
import { validarCpfCnpj } from "@/lib/validators";
import type { Cliente, Database, NfseConfig, NotaFiscal, UpdateDe } from "@/types/database";
import {
  abrirCertificado,
  assinarXml,
  conferirCertificado,
  decifrarCertificado,
  type CertificadoA1,
} from "./certificado";
import { ClienteSefin, enderecoSefin } from "./cliente";
import { montarCancelamento, montarDps, pendenciasFiscais, valorXml, VERSAO_ATUAL, type Tomador } from "./dps";

type Banco = SupabaseClient<Database>;

export function bancoServidor(): Banco | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  return url && key ? criarClienteSupabase<Database>(url, key, { auth: { persistSession: false } }) : null;
}

export function exigirBanco(): Banco {
  const db = bancoServidor();
  if (!db) throw new Error("Falta a chave SUPABASE_SERVICE_ROLE_KEY na Vercel.");
  return db;
}

/** 401: a chave de serviço na Vercel está errada. O resto (tabela não existe): falta a migration. */
export function motivoSemConfig(status: number): string {
  return status === 401
    ? "A chave SUPABASE_SERVICE_ROLE_KEY na Vercel está errada. Copie a chave secreta do Supabase, troque na Vercel e publique de novo."
    : "A nota fiscal ainda não foi preparada no banco (migration 0050).";
}

export async function carregarConfigNfse(db: Banco): Promise<NfseConfig> {
  const { data, error, status } = await db.from("nfse_config").select("*").eq("id", 1).maybeSingle();
  if (error || !data) throw new Error(motivoSemConfig(status));
  return data;
}

async function carregarCertificado(db: Banco, cnpj: string): Promise<CertificadoA1> {
  const { data } = await db.from("nfse_certificado").select("conteudo_cifrado").eq("id", 1).maybeSingle();
  if (!data) throw new Error("Falta enviar o certificado A1 em Configurações, Nota fiscal.");
  const { pfx, senha } = decifrarCertificado(data.conteudo_cifrado);
  const cert = abrirCertificado(pfx, senha);
  conferirCertificado(cert, cnpj);
  return cert;
}

/** Cliente sem CPF/CNPJ válido: a nota sai sem identificar quem contratou, o que é permitido. */
export async function montarTomador(cliente: Cliente): Promise<Tomador | null> {
  const documento = onlyDigits(cliente.cpf_cnpj || "");
  if (!documento) return null;
  if (!validarCpfCnpj(documento)) throw new Error("O CPF ou CNPJ do cliente está errado. Corrija o cadastro.");

  const cep = onlyDigits(cliente.cep || "");
  let codigoMunicipio = "";
  if (cep.length === 8) {
    try {
      const r = await fetch(`https://viacep.com.br/ws/${cep}/json/`, {
        cache: "no-store",
        signal: AbortSignal.timeout(6000),
      });
      const j = r.ok ? await r.json() : null;
      if (/^\d{7}$/.test(j?.ibge ?? "")) codigoMunicipio = j.ibge;
    } catch {
      // Sem o código da cidade o endereço fica de fora; só é obrigatório para empresa.
    }
  }
  const completo = codigoMunicipio && cliente.logradouro?.trim() && cliente.bairro?.trim();
  if (documento.length === 14 && !completo)
    throw new Error("Para nota a empresa, o cadastro do cliente precisa de CEP, rua e bairro válidos.");

  return {
    documento,
    nome: cliente.nome,
    fone: cliente.telefone,
    email: cliente.email,
    endereco: completo
      ? {
          codigoMunicipio,
          cep,
          logradouro: cliente.logradouro!,
          numero: cliente.numero || "S/N",
          complemento: cliente.complemento,
          bairro: cliente.bairro!,
        }
      : null,
  };
}

async function gravar(db: Banco, id: string, dados: UpdateDe<"notas_fiscais">): Promise<void> {
  const { error } = await db.from("notas_fiscais").update(dados).eq("id", id);
  if (error) throw new Error(`Não consegui gravar o resultado da nota: ${error.message}. Toque em Conferir.`);
}

const autorizada = (n: { chave: string; xml: string }): UpdateDe<"notas_fiscais"> => ({
  status: "autorizada",
  chave_acesso: n.chave,
  numero_nfse: valorXml(n.xml, "nNFSe"),
  xml_nfse: n.xml,
  emitida_em: new Date().toISOString(),
  motivo: null,
});

export type ResultadoNota = { status: NotaFiscal["status"]; mensagem: string };

function clienteSefin(cert: CertificadoA1, nota: Pick<NotaFiscal, "ambiente">, versao: "1.01" | "1.02") {
  return new ClienteSefin(cert, enderecoSefin(nota.ambiente, versao));
}

/** O reenvio usa a versão com que a DPS foi montada, não a configurada hoje. */
const versaoDe = (xml: string | null): "1.01" | "1.02" => (xml && /versao="1\.02"/.test(xml) ? "1.02" : "1.01");

async function enviar(db: Banco, cert: CertificadoA1, nota: NotaFiscal, xml: string): Promise<ResultadoNota> {
  const sefin = clienteSefin(cert, nota, versaoDe(xml));
  let r = await sefin.emitir(xml);
  // E0014: esta mesma DPS já virou nota (a resposta anterior se perdeu). Busca a nota.
  if (r.tipo === "recusado" && r.codigos.includes("E0014")) {
    const achada = await sefin.procurarPorDps(nota.id_dps!);
    r =
      achada.tipo === "ok" && achada.valor
        ? { tipo: "ok", valor: achada.valor }
        : { tipo: "incerto", motivo: "A Receita diz que a nota já existe, mas não a devolveu." };
  }
  if (r.tipo === "ok") {
    await gravar(db, nota.id, autorizada(r.valor));
    return { status: "autorizada", mensagem: "Nota emitida." };
  }
  if (r.tipo === "recusado") {
    await gravar(db, nota.id, { status: "rejeitada", motivo: r.motivo });
    return { status: "rejeitada", mensagem: `A Receita recusou a nota. ${r.motivo}` };
  }
  await gravar(db, nota.id, { motivo: r.motivo });
  return { status: "processando", mensagem: `${r.motivo} Espere um minuto e toque em Conferir.` };
}

export async function emitirNota(p: {
  osId: string;
  cliente: Cliente;
  cnpj: string;
  identificar: boolean;
  valor: number;
  limite: number;
  descricao: string;
  competencia: string;
  usuarioId: string;
}): Promise<ResultadoNota> {
  const db = exigirBanco();
  // O ambiente de teste só aceita a 1.02 (E1235 na 1.01). Produção usa a mesma, para valer o que foi testado.
  const config: NfseConfig = { ...(await carregarConfigNfse(db)), versao_leiaute: VERSAO_ATUAL };
  const falta = pendenciasFiscais(config, p.cnpj, p.competencia);
  if (falta.length) throw new Error(`Falta preencher em Configurações, Nota fiscal: ${falta.join("; ")}.`);
  // Tudo o que pode falhar por cadastro vem antes de gastar um número de nota.
  const cert = await carregarCertificado(db, p.cnpj);
  const tomador = p.identificar ? await montarTomador(p.cliente) : null;

  const { data, error } = await db.rpc("nfse_reservar", {
    p_os_id: p.osId,
    p_valor: p.valor,
    p_limite: p.limite,
    p_descricao: p.descricao,
    p_competencia: p.competencia,
    p_tomador_nome: tomador?.nome ?? null,
    p_tomador_documento: tomador?.documento ?? null,
    p_criado_por: p.usuarioId,
  });
  if (error || !data) throw new Error(error?.message || "Não consegui reservar o número da nota.");
  const nota = data as NotaFiscal;

  let xml: string;
  try {
    const dps = montarDps({
      config,
      ambiente: nota.ambiente,
      cnpj: p.cnpj,
      serie: nota.serie,
      numero: Number(nota.numero_dps),
      competencia: p.competencia,
      // Um minuto atrás: a Receita recusa horário adiantado em relação ao relógio dela (E0008).
      emissao: new Date(Date.now() - 60_000),
      valor: p.valor,
      descricao: p.descricao,
      tomador,
    });
    xml = assinarXml(dps.xml, "infDPS", cert);
    nota.id_dps = dps.id;
    // Gravada antes do envio: se a resposta se perder, dá para conferir sem emitir duas vezes.
    await gravar(db, nota.id, { id_dps: dps.id, xml_dps: xml });
  } catch (e) {
    await gravar(db, nota.id, { status: "rejeitada", motivo: "Não foi enviada: falhou ao montar a nota." });
    throw e;
  }
  return enviar(db, cert, nota, xml);
}

/** Descobre o que aconteceu com uma nota sem resposta; se a Receita não a recebeu, reenvia a mesma. */
export async function conferirNota(nota: NotaFiscal, cnpj: string): Promise<ResultadoNota> {
  const db = exigirBanco();
  if (nota.status !== "processando") return { status: nota.status, mensagem: "Esta nota já tem resultado." };
  if (!nota.xml_dps || !nota.id_dps) {
    // Dá tempo de um envio em andamento terminar de montar a nota.
    if (Date.now() - new Date(nota.created_at).getTime() < 120_000)
      return { status: "processando", mensagem: "A nota ainda está sendo preparada. Tente de novo em dois minutos." };
    await gravar(db, nota.id, { status: "rejeitada", motivo: "Não chegou a ser enviada." });
    return { status: "rejeitada", mensagem: "Esta nota não chegou a ser enviada. Pode emitir de novo." };
  }
  const cert = await carregarCertificado(db, cnpj);
  const achada = await clienteSefin(cert, nota, versaoDe(nota.xml_dps)).procurarPorDps(nota.id_dps);
  if (achada.tipo !== "ok") return { status: "processando", mensagem: achada.motivo };
  if (achada.valor) {
    await gravar(db, nota.id, autorizada(achada.valor));
    return { status: "autorizada", mensagem: "A nota foi emitida." };
  }
  return enviar(db, cert, nota, nota.xml_dps);
}

export async function cancelarNota(
  nota: NotaFiscal,
  cnpj: string,
  motivo: "1" | "2" | "9",
  justificativa: string
): Promise<ResultadoNota> {
  const db = exigirBanco();
  if (nota.status !== "autorizada" || !nota.chave_acesso) throw new Error("Só dá para cancelar nota emitida.");
  const cert = await carregarCertificado(db, cnpj);
  const versao = versaoDe(nota.xml_dps);
  const sefin = clienteSefin(cert, nota, versao);
  const pedido = assinarXml(
    montarCancelamento({
      versao,
      ambiente: nota.ambiente,
      cnpj,
      chave: nota.chave_acesso,
      motivo,
      justificativa,
      quando: new Date(Date.now() - 60_000),
    }),
    "infPedReg",
    cert
  );
  const r = await sefin.cancelar(nota.chave_acesso, pedido);
  let ok = r.tipo === "ok";
  if (!ok) {
    // Pode ter sido cancelada numa tentativa anterior cuja resposta se perdeu.
    const c = await sefin.cancelada(nota.chave_acesso);
    ok = c.tipo === "ok" && c.valor;
  }
  if (ok) {
    await gravar(db, nota.id, {
      status: "cancelada",
      cancelada_em: new Date().toISOString(),
      motivo: justificativa,
      xml_evento: r.tipo === "ok" ? r.valor.xml : null,
    });
    return { status: "cancelada", mensagem: "Nota cancelada." };
  }
  throw new Error(r.tipo === "ok" ? "Não foi possível cancelar." : `A nota não foi cancelada. ${r.motivo}`);
}
