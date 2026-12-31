// Monta os documentos da NFS-e nacional (DPS e pedido de cancelamento).
// A ordem dos campos é a do XSD oficial: mudar a ordem faz a nota ser recusada.
import type { NfseConfig } from "@/types/database";

export const MUNICIPIO_PORTO_ALEGRE = "4314902";
/** Versão das notas novas. A 1.01 fica só para conferir ou reenviar o que já saiu nela. */
export const VERSAO_ATUAL = "1.02";
const NS = "http://www.sped.fazenda.gov.br/nfse";
const VER_APLIC = "ServitecPoa 1.0";
/** A partir desta competência o Simples (ME/EPP) informa IBS/CBS (Ato Conjunto RFB/CGIBS 27/2026). */
export const INICIO_IBS_CBS_SIMPLES = "2027-03-01";

export type EnderecoTomador = {
  codigoMunicipio: string;
  cep: string;
  logradouro: string;
  numero: string;
  complemento?: string | null;
  bairro: string;
};

export type Tomador = {
  documento: string;
  nome: string;
  endereco?: EnderecoTomador | null;
  fone?: string | null;
  email?: string | null;
};

export type DadosDps = {
  config: NfseConfig;
  ambiente: "homologacao" | "producao";
  cnpj: string;
  serie: number;
  numero: number;
  competencia: string;
  emissao: Date;
  valor: number;
  descricao: string;
  tomador?: Tomador | null;
};

function escapar(v: string): string {
  return v
    // Caracteres de controle não são permitidos em XML.
    .replace(/[\u0000-\u0008\u000B\u000C\u000D\u000E-\u001F\uFFFE\uFFFF]/g, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function tag(nome: string, valor: string | number | null | undefined): string {
  return valor == null || valor === "" ? "" : `<${nome}>${escapar(String(valor))}</${nome}>`;
}

function grupo(nome: string, ...filhos: string[]): string {
  return `<${nome}>${filhos.join("")}</${nome}>`;
}

const umaLinha = (v: string | null | undefined, max: number) =>
  (v ?? "").replace(/\s+/g, " ").trim().slice(0, max).trim();

/** Data e hora de Brasília no formato da nota (AAAA-MM-DDThh:mm:ss-03:00). */
export function dataHoraBrasilia(d: Date): string {
  return `${new Date(d.getTime() - 3 * 3_600_000).toISOString().slice(0, 19)}-03:00`;
}

export const hojeBrasilia = (agora = new Date()) => dataHoraBrasilia(agora).slice(0, 10);

/** Identificador da DPS: município, tipo de inscrição (2 = CNPJ), CNPJ, série e número. */
export function idDps(cnpj: string, serie: number, numero: number): string {
  return `DPS${MUNICIPIO_PORTO_ALEGRE}2${cnpj}${String(serie).padStart(5, "0")}${String(numero).padStart(15, "0")}`;
}

/** O que falta preencher antes de emitir. Vazio = pronto. */
export function pendenciasFiscais(config: NfseConfig, cnpj: string, competencia: string): string[] {
  const falta: string[] = [];
  if (!/^\d{14}$/.test(cnpj)) falta.push("CNPJ da empresa (em Configurações)");
  if (!config.op_simp_nac) falta.push("Regime no Simples Nacional");
  if (!config.c_trib_nac) falta.push("Código de tributação nacional");
  if (config.op_simp_nac === "3") {
    if (!config.reg_ap_trib_sn) falta.push("Forma de apuração no Simples");
    if (config.p_tot_trib_sn == null) falta.push("Percentual aproximado de tributos");
    if (competencia >= INICIO_IBS_CBS_SIMPLES) {
      if (!config.ibs_cst || !config.ibs_c_class_trib || !config.ibs_c_ind_op || !config.c_nbs)
        falta.push("Classificação do IBS/CBS e código NBS (obrigatórios desde 01/03/2027)");
    }
  }
  return falta;
}

function tomadorXml(t: Tomador | null | undefined): string {
  if (!t) return "";
  const e = t.endereco;
  const fone = (t.fone ?? "").replace(/\D/g, "");
  const email = (t.email ?? "").trim();
  return grupo(
    "toma",
    tag(t.documento.length === 14 ? "CNPJ" : "CPF", t.documento),
    tag("xNome", umaLinha(t.nome, 300)),
    e
      ? grupo(
          "end",
          grupo("endNac", tag("cMun", e.codigoMunicipio), tag("CEP", e.cep)),
          tag("xLgr", umaLinha(e.logradouro, 255)),
          tag("nro", umaLinha(e.numero, 60) || "S/N"),
          tag("xCpl", umaLinha(e.complemento, 156)),
          tag("xBairro", umaLinha(e.bairro, 60))
        )
      : "",
    fone.length >= 10 && fone.length <= 20 ? tag("fone", fone) : "",
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && email.length <= 80 ? tag("email", email) : ""
  );
}

/** DPS sem assinatura. No leiaute 1.02 (NT 009) alguns campos mudam de lugar. */
export function montarDps(d: DadosDps): { id: string; xml: string } {
  const c = d.config;
  const v102 = c.versao_leiaute === "1.02";
  const id = idDps(d.cnpj, d.serie, d.numero);
  const meEpp = c.op_simp_nac === "3";
  const xDescServ = tag("xDescServ", d.descricao.replace(/\r\n?/g, "\n").trim().slice(0, 2000));
  const cNBS = tag("cNBS", c.c_nbs);

  let ibs = "";
  if (meEpp && d.competencia >= INICIO_IBS_CBS_SIMPLES) {
    const classe = tag("CST", c.ibs_cst) + tag("cClassTrib", c.ibs_c_class_trib);
    ibs = v102
      ? grupo("IBSCBS", tag("cIndOp", c.ibs_c_ind_op), grupo("valores", grupo("trib", classe)))
      : grupo(
          "IBSCBS",
          tag("finNFSe", "0"),
          tag("cIndOp", c.ibs_c_ind_op),
          tag("indDest", "0"),
          grupo("valores", grupo("trib", grupo("gIBSCBS", classe)))
        );
  }

  const corpo = [
    tag("tpAmb", d.ambiente === "producao" ? "1" : "2"),
    tag("dhEmi", dataHoraBrasilia(d.emissao)),
    tag("verAplic", VER_APLIC),
    tag("serie", d.serie),
    tag("nDPS", d.numero),
    tag("dCompet", d.competencia),
    tag("tpEmit", "1"),
    v102 ? tag("finNFSe", "0") : "",
    tag("cLocEmi", MUNICIPIO_PORTO_ALEGRE),
    // Emitente é o próprio prestador: nome e endereço não podem ir (E0121 e E0128).
    grupo(
      "prest",
      tag("CNPJ", d.cnpj),
      // Só letras e números: ponto ou traço faz a inscrição não bater com o cadastro nacional (E0116).
      tag("IM", (c.inscricao_municipal ?? "").replace(/[^0-9A-Za-z]/g, "")),
      grupo(
        "regTrib",
        tag("opSimpNac", c.op_simp_nac),
        meEpp ? tag("regApTribSN", c.reg_ap_trib_sn) : "",
        tag("regEspTrib", meEpp ? c.reg_esp_trib : "0")
      )
    ),
    tomadorXml(d.tomador),
    v102 ? tag("indDest", "0") : "",
    grupo(
      "serv",
      grupo("locPrest", tag("cLocPrestacao", MUNICIPIO_PORTO_ALEGRE)),
      grupo(
        "cServ",
        tag("cTribNac", c.c_trib_nac),
        tag("cTribMun", c.c_trib_mun),
        v102 ? cNBS + xDescServ : xDescServ + cNBS
      )
    ),
    grupo(
      "valores",
      grupo("vServPrest", tag("vServ", d.valor.toFixed(2))),
      grupo(
        "trib",
        // 1 = operação tributável; 1 = ISS não retido pelo cliente.
        grupo("tribMun", tag("tribISSQN", "1"), tag("tpRetISSQN", "1")),
        grupo("totTrib", meEpp ? tag("pTotTribSN", Number(c.p_tot_trib_sn).toFixed(2)) : tag("indTotTrib", "0"))
      )
    ),
    ibs,
  ].join("");

  return {
    id,
    xml: `<?xml version="1.0" encoding="UTF-8"?><DPS xmlns="${NS}" versao="${c.versao_leiaute}"><infDPS Id="${id}">${corpo}</infDPS></DPS>`,
  };
}

export function montarCancelamento(d: {
  versao: "1.01" | "1.02";
  ambiente: "homologacao" | "producao";
  cnpj: string;
  chave: string;
  motivo: "1" | "2" | "9";
  justificativa: string;
  quando: Date;
}): string {
  const corpo = [
    tag("tpAmb", d.ambiente === "producao" ? "1" : "2"),
    tag("verAplic", VER_APLIC),
    tag("dhEvento", dataHoraBrasilia(d.quando)),
    tag("CNPJAutor", d.cnpj),
    tag("chNFSe", d.chave),
    grupo(
      "e101101",
      tag("xDesc", "Cancelamento de NFS-e"),
      tag("cMotivo", d.motivo),
      tag("xMotivo", umaLinha(d.justificativa, 255))
    ),
  ].join("");
  return `<?xml version="1.0" encoding="UTF-8"?><pedRegEvento xmlns="${NS}" versao="${d.versao}"><infPedReg Id="PRE${d.chave}101101">${corpo}</infPedReg></pedRegEvento>`;
}

/** Texto do primeiro elemento simples com este nome, no XML devolvido pela Receita. */
export function valorXml(xml: string, nome: string): string | null {
  const m = new RegExp(`<${nome}(?:\\s[^>]*)?>([^<]*)</${nome}>`).exec(xml);
  return m ? m[1].trim() : null;
}
