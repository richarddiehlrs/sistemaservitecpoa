// Conversa com a Sefin Nacional (emissor nacional da NFS-e) usando o certificado A1.
import { request } from "node:https";
import { gunzipSync, gzipSync } from "node:zlib";
import type { CertificadoA1 } from "./certificado";

type Ambiente = "homologacao" | "producao";
type Versao = "1.01" | "1.02";

export function enderecoSefin(ambiente: Ambiente, versao: Versao): string {
  if (ambiente === "homologacao") return "https://sefin.producaorestrita.nfse.gov.br/SefinNacional";
  return versao === "1.02" ? "https://sefin.nfse.gov.br/v2" : "https://sefin.nfse.gov.br/SefinNacional";
}

export function linkConsultaPublica(ambiente: Ambiente, chave: string): string {
  const host = ambiente === "producao" ? "www.nfse.gov.br" : "www.producaorestrita.nfse.gov.br";
  return `https://${host}/ConsultaPublica/?tpc=1&chave=${chave}`;
}

/** `incerto`: não sabemos se a Receita recebeu. Nunca emitir outra nota nesse caso; conferir esta. */
export type Resposta<T> =
  | { tipo: "ok"; valor: T }
  | { tipo: "recusado"; codigos: string[]; motivo: string }
  | { tipo: "incerto"; motivo: string };

type Http = { status: number; corpo: string };

const compactar = (xml: string) => gzipSync(Buffer.from(xml, "utf8")).toString("base64");
const descompactar = (b64: string) => gunzipSync(Buffer.from(b64, "base64")).toString("utf8");

function lerJson(corpo: string): Record<string, unknown> | null {
  try {
    const j = JSON.parse(corpo);
    return j && typeof j === "object" && !Array.isArray(j) ? j : null;
  } catch {
    return null;
  }
}

/** A Receita responde ora `codigo`, ora `Codigo`; ora lista, ora um erro só. */
function lerErros(json: Record<string, unknown> | null): { codigo: string; texto: string }[] {
  if (!json) return [];
  const bruto = json.erros ?? json.Erros ?? json.erro ?? json.Erro;
  return (Array.isArray(bruto) ? bruto : bruto ? [bruto] : []).flatMap((e) => {
    if (!e || typeof e !== "object") return [];
    const o = e as Record<string, unknown>;
    const codigo = String(o.codigo ?? o.Codigo ?? "").trim();
    const texto = [o.descricao ?? o.Descricao, o.complemento ?? o.Complemento].filter(Boolean).join(" ");
    return codigo ? [{ codigo, texto }] : [];
  });
}

export class ClienteSefin {
  constructor(
    private readonly cert: CertificadoA1,
    private readonly base: string,
    /** Só para teste: autoridade do servidor de mentira. */
    private readonly caTeste?: string,
    private readonly limiteMs = 25_000
  ) {}

  private http(metodo: "GET" | "POST", caminho: string, corpo?: unknown): Promise<Http> {
    const dados = corpo === undefined ? undefined : JSON.stringify(corpo);
    return new Promise((ok, falha) => {
      const req = request(
        `${this.base}${caminho}`,
        {
          method: metodo,
          key: this.cert.chavePem,
          cert: this.cert.cadeiaPem,
          ca: this.caTeste,
          agent: false,
          signal: AbortSignal.timeout(this.limiteMs),
          headers: {
            Accept: "application/json",
            ...(dados ? { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(dados) } : {}),
          },
        },
        (res) => {
          const partes: Buffer[] = [];
          res.on("data", (p: Buffer) => partes.push(p));
          res.on("error", falha);
          res.on("end", () => ok({ status: res.statusCode ?? 0, corpo: Buffer.concat(partes).toString("utf8") }));
        }
      );
      req.on("error", falha);
      req.end(dados);
    });
  }

  private falha(r: Http): Resposta<never> {
    const erros = lerErros(lerJson(r.corpo));
    if (r.status >= 400 && r.status < 500 && erros.length > 0) {
      return {
        tipo: "recusado",
        codigos: erros.map((e) => e.codigo),
        motivo: erros.map((e) => `${e.codigo}: ${e.texto}`).join(" | ").slice(0, 1000),
      };
    }
    if (r.status === 401 || r.status === 403 || (r.status >= 495 && r.status <= 496)) {
      return { tipo: "recusado", codigos: [], motivo: `A Receita não aceitou o certificado (HTTP ${r.status}).` };
    }
    return { tipo: "incerto", motivo: `A Receita respondeu de forma inesperada (HTTP ${r.status}).` };
  }

  private async tentar<T>(fn: () => Promise<Resposta<T>>): Promise<Resposta<T>> {
    try {
      return await fn();
    } catch (e) {
      const cod = (e as { code?: string })?.code;
      return { tipo: "incerto", motivo: `Sem resposta da Receita${cod ? ` (${cod})` : ""}.` };
    }
  }

  emitir(dpsAssinada: string): Promise<Resposta<{ chave: string; xml: string }>> {
    return this.tentar(async () => {
      const r = await this.http("POST", "/nfse", { dpsXmlGZipB64: compactar(dpsAssinada) });
      const j = lerJson(r.corpo);
      if ((r.status === 200 || r.status === 201) && j?.chaveAcesso && j.nfseXmlGZipB64)
        return { tipo: "ok", valor: { chave: String(j.chaveAcesso), xml: descompactar(String(j.nfseXmlGZipB64)) } };
      return this.falha(r);
    });
  }

  /** Procura a nota gerada por uma DPS. `null` = a Receita não tem nota para ela. */
  procurarPorDps(id: string): Promise<Resposta<{ chave: string; xml: string } | null>> {
    return this.tentar(async () => {
      const d = await this.http("GET", `/dps/${id}`);
      const chave = lerJson(d.corpo)?.chaveAcesso;
      if (d.status === 404) return { tipo: "ok", valor: null };
      if (d.status !== 200 || !chave) return this.falha(d);
      const n = await this.http("GET", `/nfse/${chave}`);
      const xml = lerJson(n.corpo)?.nfseXmlGZipB64;
      if (n.status !== 200 || !xml) return { tipo: "incerto", motivo: "A nota existe, mas a Receita não devolveu o arquivo." };
      return { tipo: "ok", valor: { chave: String(chave), xml: descompactar(String(xml)) } };
    });
  }

  cancelar(chave: string, pedidoAssinado: string): Promise<Resposta<{ xml: string | null }>> {
    return this.tentar(async () => {
      const r = await this.http("POST", `/nfse/${chave}/eventos`, {
        pedidoRegistroEventoXmlGZipB64: compactar(pedidoAssinado),
      });
      if (r.status === 200 || r.status === 201) {
        const xml = lerJson(r.corpo)?.eventoXmlGZipB64;
        return { tipo: "ok", valor: { xml: xml ? descompactar(String(xml)) : null } };
      }
      return this.falha(r);
    });
  }

  /** Já existe cancelamento registrado para esta nota? */
  cancelada(chave: string): Promise<Resposta<boolean>> {
    return this.tentar(async () => {
      const r = await this.http("GET", `/nfse/${chave}/eventos/101101/1`);
      if (r.status === 404) return { tipo: "ok", valor: false };
      if (r.status === 200 && lerJson(r.corpo)) return { tipo: "ok", valor: true };
      return this.falha(r);
    });
  }
}
