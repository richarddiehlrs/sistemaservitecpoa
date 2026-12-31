// PDF da nota (DANFSe v2.0, NT 008 v1.02), montado a partir do XML autorizado.
// A Receita desligou em 08/2026 o serviço que devolvia o PDF pronto.
import { cmyk, degrees, PDFDocument, StandardFonts, type PDFFont, type PDFPage } from "pdf-lib";
import QRCode from "qrcode";
import { formatCep, formatCpfCnpj, formatTelefone } from "@/lib/format";
import { linkConsultaPublica } from "./cliente";
import { valorXml } from "./dps";

const CM = 28.3465;
const ALTURA = 29.7;
const ESQ = 0.3;
const LARGURA = 20.4;
const COLUNAS = [0.3, 5.41, 10.51, 15.62];
const PRETO = cmyk(0, 0, 0, 1);
const CINZA = cmyk(0, 0, 0, 0.05);
const VERMELHO = cmyk(0, 1, 1, 0);

const DESCRICOES: Record<string, Record<string, string>> = {
  tpEmit: { "1": "Prestador", "2": "Tomador", "3": "Intermediário" },
  cStat: { "100": "NFS-e Gerada", "101": "NFS-e de Substituição Gerada", "102": "NFS-e de Decisão Judicial" },
  finNFSe: { "0": "NFS-e regular" },
  opSimpNac: {
    "1": "Não Optante",
    "2": "Optante - Microempreendedor Individual (MEI)",
    "3": "Optante - Microempresa ou Empresa de Pequeno Porte (ME/EPP)",
  },
  regApTribSN: {
    "1": "Tributos federais e municipal pelo Simples Nacional",
    "2": "Tributos federais pelo Simples Nacional e ISSQN pela legislação municipal",
    "3": "Tributos federais e municipal fora do Simples Nacional",
  },
  tribISSQN: { "1": "Operação Tributável", "2": "Imunidade", "3": "Exportação de Serviço", "4": "Não Incidência" },
  tpRetISSQN: { "1": "Não Retido", "2": "Retido pelo Tomador", "3": "Retido pelo Intermediário" },
  regEspTrib: {
    "0": "Nenhum",
    "1": "Ato Cooperado (Cooperativa)",
    "2": "Estimativa",
    "3": "Microempresa Municipal",
    "4": "Notário ou Registrador",
    "5": "Profissional Autônomo",
    "6": "Sociedade de Profissionais",
    "9": "Outros",
  },
};

const desescapar = (v: string) =>
  v
    .replace(/&#(x[0-9a-f]+|\d+);/gi, (_, n: string) => {
      const c = n[0].toLowerCase() === "x" ? parseInt(n.slice(1), 16) : Number(n);
      return c <= 0x10ffff ? String.fromCodePoint(c) : "";
    })
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&");

/** Trecho dentro de `<nome>...</nome>`; vazio se não existir. */
function bloco(xml: string, nome: string): string {
  return new RegExp(`<${nome}(?:\\s[^>]*)?>([\\s\\S]*?)</${nome}>`).exec(xml)?.[1] ?? "";
}
function ler(xml: string, nome: string): string {
  return desescapar(valorXml(xml, nome) ?? "");
}
const traduzir = (xml: string, nome: string) => {
  const v = ler(xml, nome);
  return DESCRICOES[nome][v] ?? v;
};
const dinheiro = (v: string) =>
  v && Number.isFinite(Number(v))
    ? `R$ ${Number(v).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
    : "";
const porcento = (v: string) => (v && Number.isFinite(Number(v)) ? `${Number(v).toFixed(2).replace(".", ",")}%` : "");
/** A data do XML já vem no horário de Brasília: só muda a ordem, sem converter fuso. */
const data = (v: string) => v.slice(0, 10).split("-").reverse().join("/");
const dataHora = (v: string) => (v ? `${data(v)} ${v.slice(11, 19)}` : "");
const juntar = (partes: string[], sep: string) => partes.filter(Boolean).join(sep);

type Campo = { rotulo: string; valor: string; col: number; largura?: number; cinza?: boolean };

class Folha {
  y = 0;
  constructor(
    private readonly pagina: PDFPage,
    readonly normal: PDFFont,
    readonly negrito: PDFFont
  ) {}

  /** A fonte só tem letras latinas: emoji e símbolos derrubariam a geração do PDF. */
  limpar(v: string): string {
    return [...v.replace(/\t/g, " ")]
      .map((c) => {
        try {
          this.normal.encodeText(c);
          return c;
        } catch {
          return "";
        }
      })
      .join("");
  }
  caber(v: string, fonte: PDFFont, tam: number, larguraCm: number): string {
    const max = larguraCm * CM;
    if (fonte.widthOfTextAtSize(v, tam) <= max) return v;
    let t = v;
    while (t && fonte.widthOfTextAtSize(`${t}...`, tam) > max) t = t.slice(0, -1);
    return `${t.trimEnd()}...`;
  }
  quebrar(v: string, tam: number, larguraCm: number): string[] {
    const max = larguraCm * CM;
    const linhas: string[] = [];
    for (const paragrafo of v.split(/\r?\n/)) {
      let atual = "";
      for (const palavra of this.limpar(paragrafo).split(/ +/)) {
        let resto = palavra;
        const junto = atual ? `${atual} ${resto}` : resto;
        if (this.normal.widthOfTextAtSize(junto, tam) <= max) {
          atual = junto;
          continue;
        }
        if (atual) linhas.push(atual);
        while (this.normal.widthOfTextAtSize(resto, tam) > max) {
          let n = resto.length;
          while (n > 1 && this.normal.widthOfTextAtSize(resto.slice(0, n), tam) > max) n--;
          linhas.push(resto.slice(0, n));
          resto = resto.slice(n);
        }
        atual = resto;
      }
      linhas.push(atual);
    }
    return linhas;
  }
  /** x e y em cm a partir do canto de cima; y é a linha de base do texto. */
  texto(v: string, x: number, y: number, tam: number, op: { negrito?: boolean; largura?: number; centro?: boolean; cor?: typeof PRETO } = {}) {
    const fonte = op.negrito ? this.negrito : this.normal;
    let t = this.limpar(v.replace(/\s+/g, " "));
    if (op.largura) t = this.caber(t, fonte, tam, op.largura);
    const recuo = op.centro && op.largura ? (op.largura - fonte.widthOfTextAtSize(t, tam) / CM) / 2 : 0;
    this.pagina.drawText(t, { x: (x + recuo) * CM, y: (ALTURA - y) * CM, size: tam, font: fonte, color: op.cor ?? PRETO });
  }
  fundo(x: number, y: number, l: number, a: number) {
    this.pagina.drawRectangle({ x: x * CM, y: (ALTURA - y - a) * CM, width: l * CM, height: a * CM, color: CINZA });
  }
  linha(y = this.y) {
    const h = (ALTURA - y) * CM;
    this.pagina.drawLine({ start: { x: ESQ * CM, y: h }, end: { x: (ESQ + LARGURA) * CM, y: h }, thickness: 0.5, color: PRETO });
  }
  campos(lista: Campo[], altura = 0.65) {
    for (const c of lista) {
      const largura = (c.largura ?? 5.09) - 0.16;
      const x = COLUNAS[c.col] + 0.08;
      if (c.cinza) this.fundo(COLUNAS[c.col], this.y, c.largura ?? 5.08, altura);
      this.texto(c.rotulo, x, this.y + 0.25, 6, { negrito: true, largura });
      this.texto(c.valor.trim() || "-", x, this.y + 0.54, 7, { largura });
    }
    this.y += altura;
  }
  /** Título do bloco na primeira coluna; os campos da mesma linha vêm ao lado. */
  titulo(v: string, lista: Campo[] = []) {
    this.fundo(ESQ, this.y, lista.length ? 5.09 : LARGURA, lista.length ? 0.65 : 0.4);
    this.linha();
    this.texto(v, ESQ + 0.08, this.y + (lista.length ? 0.4 : 0.28), 7, { negrito: true, largura: lista.length ? 4.95 : LARGURA - 0.2 });
    if (lista.length) this.campos(lista);
    else this.y += 0.4;
  }
  aviso(v: string) {
    this.linha();
    this.texto(v, ESQ, this.y + 0.27, 7, { negrito: true, largura: LARGURA, centro: true });
    this.y += 0.4;
  }
}

export async function gerarDanfse(p: {
  xml: string;
  cancelada?: boolean;
  /** O XML traz só o código da cidade do cliente; o nome vem do cadastro. */
  cidadeTomador?: string | null;
}): Promise<Uint8Array> {
  const dps = bloco(p.xml, "DPS");
  const nota = p.xml.replace(/<DPS[\s>][\s\S]*<\/DPS>/, "");
  const chave = /<infNFSe[^>]*\sId="NFS([^"]+)"/.exec(p.xml)?.[1];
  if (!dps || !chave) throw new Error("O arquivo da nota está incompleto.");

  const emit = bloco(nota, "emit");
  const prest = bloco(dps, "prest");
  const toma = bloco(dps, "toma");
  const serv = bloco(dps, "serv");
  const valoresDps = bloco(dps, "valores");
  const ibsNota = bloco(nota, "IBSCBS");
  const ibsDps = bloco(dps, "IBSCBS");
  const valoresNota = bloco(nota.replace(/<IBSCBS[\s>][\s\S]*<\/IBSCBS>/, ""), "valores");
  const uf = ler(emit, "UF");
  const cidadeEmit = ler(nota, "xLocEmi");
  const teste = ler(dps, "tpAmb") !== "1";
  const competencia = ler(dps, "dCompet");

  const pdf = await PDFDocument.create();
  pdf.setTitle(`NFS-e ${ler(nota, "nNFSe")}`);
  pdf.setLanguage("pt-BR");
  const pagina = pdf.addPage([21 * CM, ALTURA * CM]);
  const f = new Folha(pagina, await pdf.embedFont(StandardFonts.Helvetica), await pdf.embedFont(StandardFonts.HelveticaBold));

  // ---- Cabeçalho ----
  f.fundo(ESQ, 0.3, LARGURA, 1.16);
  f.texto("NFS-e", 0.5, 0.95, 18, { negrito: true });
  f.texto("Nota Fiscal de Serviço eletrônica", 0.5, 1.28, 6);
  f.texto("DANFSe v2.0", 5.41, 0.68, 9, { negrito: true, largura: 10.19, centro: true });
  f.texto("Documento Auxiliar da NFS-e", 5.41, 1.02, 9, { negrito: true, largura: 10.19, centro: true });
  if (teste)
    f.texto("NFS-e SEM VALIDADE JURÍDICA", 5.41, 1.36, 9, { negrito: true, largura: 10.19, centro: true, cor: VERMELHO });
  f.texto(`Município: ${cidadeEmit} / ${uf}`, 15.7, 0.62, 7, { largura: 4.9 });
  f.texto(`Ambiente gerador: ${ler(nota, "ambGer") === "1" ? "Município" : "Sistema Nacional NFS-e"}`, 15.7, 1.0, 6, { largura: 4.9 });
  f.texto(`Tipo de ambiente: ${teste ? "Homologação" : "Produção"}`, 15.7, 1.3, 6, { largura: 4.9 });

  // ---- Dados da nota ----
  f.y = 1.48;
  f.linha();
  f.campos([{ rotulo: "CHAVE DE ACESSO DA NFS-e", valor: chave, col: 0, largura: 15.3 }], 0.77);
  f.campos([
    { rotulo: "NÚMERO DA NFS-e", valor: ler(nota, "nNFSe"), col: 0 },
    { rotulo: "COMPETÊNCIA DA NFS-e", valor: data(competencia), col: 1 },
    { rotulo: "DATA E HORA DA EMISSÃO DA NFS-e", valor: dataHora(ler(nota, "dhProc")), col: 2 },
  ], 0.69);
  f.campos([
    { rotulo: "NÚMERO DA DPS", valor: ler(dps, "nDPS"), col: 0 },
    { rotulo: "SÉRIE DA DPS", valor: ler(dps, "serie"), col: 1 },
    { rotulo: "DATA E HORA DA EMISSÃO DA DPS", valor: dataHora(ler(dps, "dhEmi")), col: 2 },
  ], 0.69);
  f.campos([
    { rotulo: "EMITENTE DA NFS-e", valor: traduzir(dps, "tpEmit"), col: 0, cinza: true },
    { rotulo: "SITUAÇÃO DA NFS-e", valor: p.cancelada ? "NFS-e Cancelada" : traduzir(nota, "cStat"), col: 1 },
    { rotulo: "FINALIDADE", valor: traduzir(dps, "finNFSe"), col: 2 },
  ], 0.69);
  const qr = await pdf.embedPng(
    await QRCode.toBuffer(linkConsultaPublica(teste ? "homologacao" : "producao", chave), { margin: 0, width: 360 })
  );
  pagina.drawImage(qr, { x: 17.4 * CM, y: (ALTURA - 1.62 - 1.62) * CM, width: 1.62 * CM, height: 1.62 * CM });
  ["A autenticidade desta NFS-e pode ser verificada", "pela leitura deste código QR ou pela consulta da", "chave de acesso no portal nacional da NFS-e"].forEach(
    (t, i) => f.texto(t, 15.7, 3.55 + i * 0.25, 6, { largura: 5, centro: true })
  );

  // ---- Prestador ----
  f.titulo("PRESTADOR / FORNECEDOR", [
    { rotulo: "CNPJ / CPF / NIF", valor: formatCpfCnpj(ler(prest, "CNPJ") || ler(prest, "CPF")), col: 1 },
    { rotulo: "INDICADOR MUNICIPAL (INSCRIÇÃO)", valor: ler(prest, "IM") || ler(emit, "IM"), col: 2 },
    { rotulo: "TELEFONE", valor: formatTelefone(ler(emit, "fone")), col: 3 },
  ]);
  f.campos([
    { rotulo: "NOME / NOME EMPRESARIAL", valor: ler(emit, "xNome"), col: 0, largura: 10.19 },
    { rotulo: "MUNICÍPIO / SIGLA UF", valor: juntar([cidadeEmit, uf], " / "), col: 2 },
    { rotulo: "CÓDIGO IBGE / CEP", valor: juntar([ler(emit, "cMun"), formatCep(ler(emit, "CEP"))], " / "), col: 3 },
  ]);
  const endereco = (x: string) => juntar([ler(x, "xLgr"), ler(x, "nro"), ler(x, "xCpl"), ler(x, "xBairro")], ", ");
  f.campos([
    { rotulo: "ENDEREÇO", valor: endereco(emit), col: 0, largura: 10.19 },
    { rotulo: "E-MAIL", valor: ler(emit, "email"), col: 2, largura: 10.19 },
  ]);
  f.campos([
    { rotulo: "SIMPLES NACIONAL NA DATA DE COMPETÊNCIA", valor: traduzir(prest, "opSimpNac"), col: 0, largura: 10.19 },
    { rotulo: "REGIME DE APURAÇÃO TRIBUTÁRIA PELO SN", valor: traduzir(prest, "regApTribSN"), col: 2, largura: 10.19 },
  ]);

  // ---- Tomador, destinatário e intermediário ----
  if (toma) {
    const cMun = ler(toma, "cMun");
    const cidade = cMun && cMun === ler(dps, "cLocEmi") ? juntar([cidadeEmit, uf], " / ") : cMun ? p.cidadeTomador || "" : "";
    f.titulo("TOMADOR / ADQUIRENTE", [
      { rotulo: "CNPJ / CPF / NIF", valor: formatCpfCnpj(ler(toma, "CNPJ") || ler(toma, "CPF")), col: 1 },
      { rotulo: "INDICADOR MUNICIPAL (INSCRIÇÃO)", valor: ler(toma, "IM"), col: 2 },
      { rotulo: "TELEFONE", valor: formatTelefone(ler(toma, "fone")), col: 3 },
    ]);
    f.campos([
      { rotulo: "NOME / NOME EMPRESARIAL", valor: ler(toma, "xNome"), col: 0, largura: 10.19 },
      { rotulo: "MUNICÍPIO / SIGLA UF", valor: cidade, col: 2 },
      { rotulo: "CÓDIGO IBGE / CEP", valor: juntar([cMun, formatCep(ler(toma, "CEP"))], " / "), col: 3 },
    ]);
    f.campos([
      { rotulo: "ENDEREÇO", valor: endereco(toma), col: 0, largura: 10.19 },
      { rotulo: "E-MAIL", valor: ler(toma, "email"), col: 2, largura: 10.19 },
    ]);
    f.aviso("O DESTINATÁRIO É O PRÓPRIO TOMADOR/ADQUIRENTE DA OPERAÇÃO");
  } else {
    f.aviso("TOMADOR/ADQUIRENTE DA OPERAÇÃO NÃO IDENTIFICADO NA NFS-e");
    f.aviso("DESTINATÁRIO DA OPERAÇÃO NÃO IDENTIFICADO NA NFS-e");
  }
  f.aviso("INTERMEDIÁRIO DA OPERAÇÃO NÃO IDENTIFICADO NA NFS-e");

  // ---- Serviço ----
  const local = juntar([ler(nota, "xLocPrestacao"), ler(serv, "cLocPrestacao") === ler(dps, "cLocEmi") ? uf : "", "BR"], " / ");
  f.titulo("SERVIÇO PRESTADO", [
    {
      rotulo: "CÓD. TRIBUTAÇÃO NACIONAL / MUNICIPAL",
      valor: juntar([ler(serv, "cTribNac").replace(/^(\d\d)(\d\d)(\d\d)$/, "$1.$2.$3"), ler(serv, "cTribMun")], " / "),
      col: 1,
    },
    { rotulo: "CÓDIGO DA NBS", valor: ler(serv, "cNBS").replace(/^(\d)(\d{4})(\d\d)(\d\d)$/, "$1.$2.$3.$4"), col: 2 },
    { rotulo: "LOCAL DA PRESTAÇÃO / SIGLA UF / PAÍS", valor: local, col: 3 },
  ]);
  f.texto(ler(nota, "xTribMun") || ler(nota, "xTribNac") || "-", ESQ + 0.08, f.y + 0.27, 7, { largura: LARGURA - 0.16 });
  f.y += 0.4;
  f.texto("DESCRIÇÃO DO SERVIÇO", ESQ + 0.08, f.y + 0.25, 6, { negrito: true });
  const passo = 0.29;
  // O resto da página depois daqui ocupa no máximo 11,5 cm.
  const maxLinhas = Math.max(3, Math.floor((ALTURA - 0.3 - 11.5 - f.y) / passo));
  let linhas = f.quebrar(ler(serv, "xDescServ") || "-", 7, LARGURA - 0.16);
  if (linhas.length > maxLinhas) {
    linhas = linhas.slice(0, maxLinhas);
    linhas[maxLinhas - 1] = f.caber(`${linhas[maxLinhas - 1]}...`, f.normal, 7, LARGURA - 0.16);
  }
  linhas.forEach((l, i) => f.texto(l, ESQ + 0.08, f.y + 0.54 + i * passo, 7));
  f.y += 0.65 + (linhas.length - 1) * passo;

  // ---- Tributos ----
  if (ler(valoresDps, "tribISSQN") === "4") {
    f.aviso("TRIBUTAÇÃO MUNICIPAL (ISSQN) - OPERAÇÃO NÃO SUJEITA AO ISSQN");
  } else {
    f.titulo("TRIBUTAÇÃO MUNICIPAL (ISSQN)");
    f.campos([
      { rotulo: "TIPO DE TRIBUTAÇÃO DO ISSQN", valor: traduzir(valoresDps, "tribISSQN"), col: 0 },
      {
        rotulo: "MUNICÍPIO / UF / PAÍS DA INCIDÊNCIA",
        valor: juntar([ler(nota, "xLocIncid"), ler(nota, "cLocIncid") === ler(dps, "cLocEmi") ? uf : "", "BR"], " / "),
        col: 1,
        largura: 5.09,
      },
      { rotulo: "REGIME ESPECIAL DE TRIBUTAÇÃO", valor: traduzir(prest, "regEspTrib"), col: 2 },
    ]);
    f.campos([
      { rotulo: "BC ISSQN", valor: dinheiro(ler(valoresNota, "vBC")), col: 0 },
      { rotulo: "ALÍQUOTA APLICADA", valor: porcento(ler(valoresNota, "pAliqAplic")), col: 1 },
      { rotulo: "RETENÇÃO DO ISSQN", valor: traduzir(valoresDps, "tpRetISSQN"), col: 2 },
      { rotulo: "ISSQN APURADO", valor: dinheiro(ler(valoresNota, "vISSQN")), col: 3 },
    ]);
  }
  f.titulo("TRIBUTAÇÃO FEDERAL (EXCETO CBS)", [
    { rotulo: "IRRF", valor: dinheiro(ler(valoresDps, "vRetIRRF")), col: 1 },
    { rotulo: "CONTRIBUIÇÃO PREVIDENCIÁRIA - RETIDA", valor: dinheiro(ler(valoresDps, "vRetCP")), col: 2 },
    { rotulo: "CONTRIBUIÇÕES SOCIAIS - RETIDAS", valor: dinheiro(ler(valoresDps, "vRetCSLL")), col: 3 },
  ]);
  if (competencia < "2027")
    f.campos([
      { rotulo: "PIS - DÉBITO APURAÇÃO PRÓPRIA", valor: dinheiro(ler(valoresDps, "vPis")), col: 0 },
      { rotulo: "COFINS - DÉBITO APURAÇÃO PRÓPRIA", valor: dinheiro(ler(valoresDps, "vCofins")), col: 1 },
      { rotulo: "DESCRIÇÃO CONTRIB. SOCIAIS - RETIDAS", valor: "", col: 2, largura: 10.19 },
    ]);
  const pct = (...nomes: string[]) => juntar(nomes.map((n) => porcento(ler(ibsNota, n))), " / ");
  f.titulo("TRIBUTAÇÃO IBS / CBS", [
    { rotulo: "CST / cClassTrib", valor: juntar([ler(ibsDps, "CST"), ler(ibsDps, "cClassTrib")], " / "), col: 1 },
    {
      rotulo: "INDICADOR DE OPERAÇÃO / CÓDIGO IBGE / MUNICÍPIO / UF",
      valor: juntar([ler(ibsDps, "cIndOp"), ler(ibsNota, "cLocalidadeIncid"), ler(ibsNota, "xLocalidadeIncid")], " / "),
      col: 2,
      largura: 10.19,
    },
  ]);
  f.campos([
    { rotulo: "EXCLUSÕES E REDUÇÕES DA BC", valor: dinheiro(ler(ibsNota, "vCalcReeRepRes")), col: 0 },
    { rotulo: "BC APÓS EXCLUSÕES E REDUÇÕES", valor: dinheiro(ler(ibsNota, "vBC")), col: 1 },
    { rotulo: "REDUÇÕES DA ALÍQUOTA IBS UF / MUN / CBS", valor: pct("pRedAliqUF", "pRedAliqMun", "pRedAliqCBS"), col: 2 },
    { rotulo: "ALÍQUOTA IBS UF / IBS MUNICIPAL", valor: pct("pIBSUF", "pIBSMun"), col: 3 },
  ]);
  f.campos([
    { rotulo: "ALÍQUOTA EFETIVA DO IBS MUNICIPAL", valor: pct("pAliqEfetMun"), col: 0 },
    { rotulo: "VALOR APURADO DO IBS MUNICIPAL", valor: dinheiro(ler(ibsNota, "vIBSMun")), col: 1 },
    { rotulo: "ALÍQUOTA EFETIVA DO IBS ESTADUAL", valor: pct("pAliqEfetUF"), col: 2 },
    { rotulo: "VALOR APURADO DO IBS ESTADUAL", valor: dinheiro(ler(ibsNota, "vIBSUF")), col: 3 },
  ]);
  f.campos([
    { rotulo: "VALOR TOTAL APURADO DO IBS", valor: dinheiro(ler(ibsNota, "vIBSTot")), col: 0 },
    { rotulo: "ALÍQUOTA DA CBS", valor: pct("pCBS"), col: 1 },
    { rotulo: "ALÍQUOTA EFETIVA DA CBS", valor: pct("pAliqEfetCBS"), col: 2 },
    { rotulo: "VALOR TOTAL APURADO DA CBS", valor: dinheiro(ler(ibsNota, "vCBS")), col: 3 },
  ]);

  // ---- Totais ----
  const ibs = ler(ibsNota, "vIBSTot");
  const cbs = ler(ibsNota, "vCBS");
  f.titulo("VALOR TOTAL DA NFS-e", [
    { rotulo: "VALOR DA OPERAÇÃO / SERVIÇO", valor: dinheiro(ler(valoresDps, "vServ")), col: 1 },
    { rotulo: "DESCONTO INCONDICIONADO", valor: dinheiro(ler(valoresDps, "vDescIncond")), col: 2 },
    { rotulo: "DESCONTO CONDICIONADO", valor: dinheiro(ler(valoresDps, "vDescCond")), col: 3 },
  ]);
  f.campos([
    { rotulo: "TOTAL DAS RETENÇÕES (ISSQN / FEDERAIS)", valor: dinheiro(ler(valoresNota, "vTotalRet")), col: 0 },
    { rotulo: "VALOR LÍQUIDO DA NFS-e", valor: dinheiro(ler(valoresNota, "vLiq")), col: 1 },
    { rotulo: "TOTAL DO IBS/CBS", valor: ibs || cbs ? dinheiro(String(Number(ibs) + Number(cbs))) : "", col: 2 },
    { rotulo: "VALOR LÍQUIDO DA NFS-e + IBS/CBS", valor: dinheiro(ler(ibsNota, "vTotNF")), col: 3, cinza: true },
  ]);

  // ---- Informações complementares ----
  f.titulo("INFORMAÇÕES COMPLEMENTARES");
  const sn = porcento(ler(valoresDps, "pTotTribSN"));
  const compl = juntar(
    [
      ler(serv, "xInfComp"),
      `Totais Aproximados dos Tributos cfe. Lei nº 12.741/2012: ${sn ? `Simples Nacional: ${sn}` : "Federais: - ; Estaduais: - ; Municipais: -"}`,
    ],
    " | "
  );
  f.quebrar(compl, 7, LARGURA - 0.16)
    .slice(0, 6)
    .forEach((l, i) => f.texto(l, ESQ + 0.08, f.y + 0.3 + i * passo, 7));

  pagina.drawRectangle({
    x: ESQ * CM,
    y: 0.3 * CM,
    width: LARGURA * CM,
    height: (ALTURA - 0.6) * CM,
    borderWidth: 1,
    borderColor: PRETO,
  });
  if (p.cancelada) {
    pagina.drawText("CANCELADA", {
      x: 4.2 * CM,
      y: 7.5 * CM,
      size: 90,
      font: f.normal,
      color: cmyk(0, 0, 0, 0.35),
      rotate: degrees(50),
      opacity: 0.55,
    });
  }
  return pdf.save();
}
