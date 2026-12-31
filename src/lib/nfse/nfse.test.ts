import { createServer, type Server } from "node:https";
import type { AddressInfo } from "node:net";
import type { TLSSocket } from "node:tls";
import { gunzipSync, gzipSync } from "node:zlib";
import forge from "node-forge";
import { SignedXml } from "xml-crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { NfseConfig } from "@/types/database";
import { abrirCertificado, chaveCriptografiaOk, assinarXml, cifrarCertificado, conferirCertificado, decifrarCertificado, type CertificadoA1 } from "./certificado";
import { ClienteSefin, enderecoSefin } from "./cliente";
import { extractText, getDocumentProxy } from "unpdf";
import { gerarDanfse } from "./danfse";
import { idDps, montarCancelamento, montarDps, pendenciasFiscais, type Tomador } from "./dps";
import { motivoSemConfig } from "./servidor";
import { descricaoSugerida, valorServicosOs } from "./valor";

const CNPJ = "11222333000181";
const CHAVE = "4".repeat(50);

const config: NfseConfig = {
  id: 1, ambiente: "homologacao", versao_leiaute: "1.01", serie: 1, inscricao_municipal: null,
  op_simp_nac: "3", reg_ap_trib_sn: "1", reg_esp_trib: "0", c_trib_nac: "140101", c_trib_mun: null,
  c_nbs: null, p_tot_trib_sn: 6, ibs_cst: null, ibs_c_class_trib: null, ibs_c_ind_op: null, updated_at: "",
};
const base = {
  config, ambiente: "homologacao" as const, cnpj: CNPJ, serie: 1, numero: 7, competencia: "2026-12-30",
  emissao: new Date("2026-12-31T02:30:00Z"), valor: 350, descricao: "Conserto de lavadora <Brastemp> & teste",
};

function novoCertificado(cn: string, algoritmo: "3des" | "aes256" = "3des") {
  const k = forge.pki.rsa.generateKeyPair(2048);
  const c = forge.pki.createCertificate();
  c.publicKey = k.publicKey;
  c.serialNumber = "01";
  c.validity.notBefore = new Date(Date.now() - 86_400_000);
  c.validity.notAfter = new Date(Date.now() + 86_400_000);
  const nome = [{ name: "commonName", value: cn }];
  c.setSubject(nome);
  c.setIssuer(nome);
  c.setExtensions([{ name: "basicConstraints", cA: true }, { name: "subjectAltName", altNames: [{ type: 2, value: "localhost" }] }]);
  c.sign(k.privateKey, forge.md.sha256.create());
  const p12 = forge.pkcs12.toPkcs12Asn1(k.privateKey, [c], "segredo", { algorithm: algoritmo });
  return {
    pfx: Buffer.from(forge.asn1.toDer(p12).getBytes(), "binary"),
    pem: forge.pki.certificateToPem(c),
    chave: forge.pki.privateKeyToPem(k.privateKey),
  };
}

let arquivo: ReturnType<typeof novoCertificado>;
let cert: CertificadoA1;
beforeAll(() => {
  arquivo = novoCertificado(`EMPRESA TESTE:${CNPJ}`);
  cert = abrirCertificado(arquivo.pfx, "segredo");
});

describe("DPS", () => {
  it("monta o identificador de 45 posições", () => {
    expect(idDps(CNPJ, 1, 7)).toBe("DPS431490221122233300018100001000000000000007");
    expect(idDps(CNPJ, 1, 7)).toHaveLength(45);
  });
  it("escapa texto, usa hora de Brasília e não manda alíquota nem nome do prestador", () => {
    const { xml } = montarDps(base);
    expect(xml).toContain("&lt;Brastemp&gt; &amp; teste");
    expect(xml).toContain("<dhEmi>2026-12-30T23:30:00-03:00</dhEmi>");
    expect(xml).toContain("<tpAmb>2</tpAmb>");
    expect(xml).toContain("<pTotTribSN>6.00</pTotTribSN>");
    expect(xml).not.toMatch(/pAliq|<xNome>|IBSCBS|<toma>/);
  });
  it("só cobra e envia IBS/CBS do Simples a partir de março de 2027", () => {
    expect(pendenciasFiscais(config, CNPJ, "2027-02-28")).toEqual([]);
    expect(pendenciasFiscais(config, CNPJ, "2027-03-01")).toHaveLength(1);
    const c = { ...config, c_nbs: "120018100", ibs_cst: "000", ibs_c_class_trib: "000001", ibs_c_ind_op: "100301" };
    expect(montarDps({ ...base, config: c, competencia: "2027-03-01" }).xml).toContain("<IBSCBS>");
    expect(montarDps({ ...base, config: c, competencia: "2027-02-28" }).xml).not.toContain("<IBSCBS>");
  });
  it("sem dados do contador, aponta tudo o que falta", () => {
    const vazio = { ...config, op_simp_nac: null, c_trib_nac: null };
    expect(pendenciasFiscais(vazio, "", "2027-01-05")).toHaveLength(3);
  });
});

describe("ordem dos campos do leiaute oficial", () => {
  const completo = {
    ...base,
    competencia: "2027-03-01",
    tomador: {
      documento: "52998224725", nome: "Maria", fone: "(51) 99999-0000", email: "m@x.com",
      endereco: { codigoMunicipio: "4314902", cep: "90010000", logradouro: "Rua A", numero: "10", bairro: "Centro" },
    },
  };
  const c = { ...config, c_trib_mun: "001", c_nbs: "120018100", ibs_cst: "000", ibs_c_class_trib: "000001", ibs_c_ind_op: "100301" };
  const campos = (xml: string) => [...xml.matchAll(/<([A-Za-z]\w*)/g)].map((m) => m[1]).join(" ");
  const fim = "valores vServPrest vServ trib tribMun tribISSQN tpRetISSQN totTrib pTotTribSN IBSCBS";
  const toma = "toma CPF xNome end endNac cMun CEP xLgr nro xBairro fone email";
  const prest = "prest CNPJ regTrib opSimpNac regApTribSN regEspTrib";

  it("inscrição municipal vai sem pontuação, e vazia não vai", () => {
    const im = (v: string | null) => montarDps({ ...completo, config: { ...c, inscricao_municipal: v } }).xml;
    expect(im("123.456.7-8")).toContain("<IM>12345678</IM>");
    expect(im(null)).not.toContain("<IM>");
  });
  it("1.01", () => {
    expect(campos(montarDps({ ...completo, config: c }).xml)).toBe(
      `DPS infDPS tpAmb dhEmi verAplic serie nDPS dCompet tpEmit cLocEmi ${prest} ${toma} serv locPrest cLocPrestacao ` +
        `cServ cTribNac cTribMun xDescServ cNBS ${fim} finNFSe cIndOp indDest valores trib gIBSCBS CST cClassTrib`
    );
  });
  it("1.02 (NT 009)", () => {
    expect(campos(montarDps({ ...completo, config: { ...c, versao_leiaute: "1.02" } }).xml)).toBe(
      `DPS infDPS tpAmb dhEmi verAplic serie nDPS dCompet tpEmit finNFSe cLocEmi ${prest} ${toma} indDest serv locPrest ` +
        `cLocPrestacao cServ cTribNac cTribMun cNBS xDescServ ${fim} cIndOp valores trib CST cClassTrib`
    );
  });
});

describe("certificado", () => {
  it("abre o arquivo e lê o CNPJ; senha errada dá aviso claro", () => {
    expect(cert.cnpj).toBe(CNPJ);
    expect(() => abrirCertificado(arquivo.pfx, "errada")).toThrow(/senha do certificado está errada/);
    expect(() => abrirCertificado(Buffer.from("-----BEGIN CERTIFICATE-----"), "x")).toThrow(/não é um certificado A1/);
    expect(() => conferirCertificado(cert, CNPJ)).not.toThrow();
    expect(() => conferirCertificado(cert, "99888777000100")).toThrow(/diferente/);
    expect(() => conferirCertificado(cert, CNPJ, new Date("2099-01-01"))).toThrow(/vencido/);
  });
  it("guarda criptografado e só abre com a mesma chave", () => {
    process.env.NFSE_CHAVE = "a".repeat(64);
    const cifrado = cifrarCertificado(arquivo.pfx, "segredo");
    expect(Buffer.from(cifrado, "base64").toString("latin1")).not.toContain("segredo");
    expect(decifrarCertificado(cifrado).pfx.equals(arquivo.pfx)).toBe(true);
    process.env.NFSE_CHAVE = "b".repeat(64);
    expect(() => decifrarCertificado(cifrado)).toThrow(/Envie o certificado de novo/);
    delete process.env.NFSE_CHAVE;
    expect(() => cifrarCertificado(arquivo.pfx, "x")).toThrow(/NFSE_CHAVE/);
  });
  it("sem NFSE_CHAVE, usa a chave do Web Push; NFSE_CHAVE tem preferência", () => {
    delete process.env.NFSE_CHAVE;
    process.env.VAPID_PRIVATE_KEY = "curta";
    expect(chaveCriptografiaOk()).toBe(false);
    process.env.VAPID_PRIVATE_KEY = "v".repeat(43);
    expect(chaveCriptografiaOk()).toBe(true);
    const cifrado = cifrarCertificado(arquivo.pfx, "segredo");
    expect(decifrarCertificado(cifrado).senha).toBe("segredo");
    process.env.VAPID_PRIVATE_KEY = "w".repeat(43);
    expect(() => decifrarCertificado(cifrado)).toThrow(/Envie o certificado de novo/);
    process.env.VAPID_PRIVATE_KEY = "v".repeat(43);
    process.env.NFSE_CHAVE = "a".repeat(64);
    expect(() => decifrarCertificado(cifrado)).toThrow(/Envie o certificado de novo/);
    delete process.env.NFSE_CHAVE;
    delete process.env.VAPID_PRIVATE_KEY;
  });
  it("assina de um jeito que confere, e a assinatura quebra se o valor mudar", () => {
    const xml = assinarXml(montarDps(base).xml, "infDPS", cert);
    expect(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?><DPS ')).toBe(true);
    expect(xml).toMatch(/<\/infDPS><Signature xmlns="http:\/\/www.w3.org\/2000\/09\/xmldsig#">/);
    const confere = (x: string) => {
      const s = new SignedXml({ publicCert: cert.certPem });
      s.loadSignature(/<Signature[\s\S]*<\/Signature>/.exec(x)![0]);
      try { return s.checkSignature(x); } catch { return false; }
    };
    expect(confere(xml)).toBe(true);
    expect(confere(xml.replace("350.00", "3.50"))).toBe(false);
  });
});

describe("conversa com a Receita (servidor de mentira com certificado dos dois lados)", () => {
  let servidor: Server;
  let sefin: ClienteSefin;
  let responder: (rota: string, corpo: string) => { status: number; corpo: unknown } | null;

  beforeAll(async () => {
    const s = novoCertificado("localhost");
    servidor = createServer({ key: s.chave, cert: s.pem, ca: [arquivo.pem], requestCert: true, rejectUnauthorized: true }, (req, res) => {
      expect((req.socket as TLSSocket).authorized).toBe(true);
      let corpo = "";
      req.on("data", (d) => (corpo += d));
      req.on("end", () => {
        const r = responder(`${req.method} ${req.url}`, corpo);
        if (!r) return req.socket.destroy();
        res.statusCode = r.status;
        res.end(typeof r.corpo === "string" ? r.corpo : JSON.stringify(r.corpo));
      });
    });
    await new Promise<void>((ok) => servidor.listen(0, ok));
    sefin = new ClienteSefin(cert, `https://localhost:${(servidor.address() as AddressInfo).port}`, s.pem, 3000);
  });
  afterAll(() => servidor.close());

  const zip = (x: string) => gzipSync(x).toString("base64");

  it("emite", async () => {
    responder = (rota, corpo) => {
      expect(rota).toBe("POST /nfse");
      expect(gunzipSync(Buffer.from(JSON.parse(corpo).dpsXmlGZipB64, "base64")).toString()).toBe("<dps>ção</dps>");
      return { status: 201, corpo: { chaveAcesso: CHAVE, nfseXmlGZipB64: zip("<NFSe/>") } };
    };
    expect(await sefin.emitir("<dps>ção</dps>")).toEqual({ tipo: "ok", valor: { chave: CHAVE, xml: "<NFSe/>" } });
  });
  it("recusa traz o motivo da Receita, nas duas grafias", async () => {
    responder = () => ({ status: 400, corpo: { erros: [{ Codigo: "E0312", Descricao: "Código inválido" }] } });
    expect(await sefin.emitir("x")).toEqual({ tipo: "recusado", codigos: ["E0312"], motivo: "E0312: Código inválido" });
    responder = () => ({ status: 400, corpo: { erro: { codigo: "E0014", descricao: "Já existe" } } });
    expect(await sefin.emitir("x")).toMatchObject({ tipo: "recusado", codigos: ["E0014"] });
  });
  it("queda, erro 500 e 429 ficam incertos, nunca recusados", async () => {
    responder = () => null;
    expect((await sefin.emitir("x")).tipo).toBe("incerto");
    responder = () => ({ status: 500, corpo: "<html>" });
    expect((await sefin.emitir("x")).tipo).toBe("incerto");
    responder = () => ({ status: 429, corpo: "" });
    expect((await sefin.emitir("x")).tipo).toBe("incerto");
  });
  it("procura a nota pela DPS", async () => {
    responder = (rota) =>
      rota.startsWith("GET /dps/")
        ? { status: 200, corpo: { chaveAcesso: CHAVE } }
        : { status: 200, corpo: { nfseXmlGZipB64: zip("<NFSe/>") } };
    expect(await sefin.procurarPorDps("DPS1")).toEqual({ tipo: "ok", valor: { chave: CHAVE, xml: "<NFSe/>" } });
    responder = () => ({ status: 404, corpo: "" });
    expect(await sefin.procurarPorDps("DPS1")).toEqual({ tipo: "ok", valor: null });
  });
  it("cancela", async () => {
    const xml = montarCancelamento({ versao: "1.01", ambiente: "homologacao", cnpj: CNPJ, chave: CHAVE, motivo: "1", justificativa: "Valor digitado errado", quando: new Date() });
    responder = (rota) => {
      expect(rota).toBe(`POST /nfse/${CHAVE}/eventos`);
      return { status: 201, corpo: { eventoXmlGZipB64: zip("<evento/>") } };
    };
    expect(await sefin.cancelar(CHAVE, assinarXml(xml, "infPedReg", cert))).toEqual({ tipo: "ok", valor: { xml: "<evento/>" } });
  });
  it("teste nunca aponta para o endereço de produção", () => {
    expect(enderecoSefin("homologacao", "1.01")).toContain("producaorestrita");
    expect(enderecoSefin("homologacao", "1.02")).toContain("producaorestrita");
  });
});

describe("PDF da nota", () => {
  const nfse = (tomador: Tomador | null, descricao = base.descricao) => {
    const dps = montarDps({
      ...base,
      descricao,
      tomador,
      config: { ...config, versao_leiaute: "1.02", c_nbs: "120018100" },
    }).xml.replace(/^<\?xml[^>]*>/, "");
    return `<?xml version="1.0" encoding="utf-8"?><NFSe versao="1.02"><infNFSe Id="NFS${CHAVE}"><xLocEmi>Porto Alegre</xLocEmi><xLocPrestacao>Porto Alegre</xLocPrestacao><nNFSe>29</nNFSe><cLocIncid>4314902</cLocIncid><xLocIncid>Porto Alegre</xLocIncid><xTribNac>Conserto</xTribNac><ambGer>2</ambGer><cStat>100</cStat><dhProc>2026-12-31T23:30:00-03:00</dhProc><emit><CNPJ>${CNPJ}</CNPJ><xNome>EMPRESA LTDA</xNome><enderNac><xLgr>RUA B</xLgr><nro>1</nro><xBairro>CENTRO</xBairro><cMun>4314902</cMun><UF>RS</UF><CEP>90010000</CEP></enderNac></emit><valores><vLiq>350.00</vLiq></valores>${dps}</infNFSe></NFSe>`;
  };
  const maria: Tomador = {
    documento: "52998224725", nome: "Maria & José", fone: "51999990000", email: "m@x.com",
    endereco: { codigoMunicipio: "4304606", cep: "92010000", logradouro: "Rua A", numero: "10", bairro: "Centro" },
  };
  const ler = async (pdf: Uint8Array) => {
    const r = await extractText(await getDocumentProxy(new Uint8Array(pdf)), { mergePages: true });
    return { paginas: r.totalPages, texto: r.text.replace(/\s+/g, " ") };
  };

  it("mostra os dados da nota e do cliente", async () => {
    const { paginas, texto } = await ler(await gerarDanfse({ xml: nfse(maria), cidadeTomador: "Canoas / RS" }));
    expect(paginas).toBe(1);
    for (const t of [
      CHAVE, "31/12/2026 23:30:00", "Maria & José", "529.982.247-25", "Canoas / RS", "R$ 350,00", "14.01.01",
      "1.2001.81.00", "<Brastemp> & teste", "Simples Nacional: 6,00%", "SEM VALIDADE JURÍDICA",
    ])
      expect(texto).toContain(t);
    expect(texto).not.toContain("CANCELADA");
  });
  it("marca a cancelada e aceita nota sem cliente", async () => {
    const { texto } = await ler(await gerarDanfse({ xml: nfse(null), cancelada: true }));
    expect(texto).toContain("CANCELADA");
    expect(texto).toContain("TOMADOR/ADQUIRENTE DA OPERAÇÃO NÃO IDENTIFICADO");
  });
  it("descrição enorme e com emoji cabe em uma página", async () => {
    const { paginas, texto } = await ler(
      await gerarDanfse({ xml: nfse(maria, `Troca ✅ da placa\n${"palavra ".repeat(240)}`) })
    );
    expect(paginas).toBe(1);
    expect(texto).toContain("INFORMAÇÕES COMPLEMENTARES");
  });
});

describe("valor da nota", () => {
  const os = { numero: 37, valor_itens: 500, valor_visita: 100, abater_visita: true, desconto: 0, acrescimo: 0, aprovado: true };
  const itens = [
    { tipo: "servico", descricao: "Troca de bomba", subtotal: 300 },
    { tipo: "peca", descricao: "Bomba", subtotal: 200 },
  ];
  it("deixa a peça de fora", () => {
    expect(valorServicosOs(os, itens)).toEqual({ total: 500, pecas: 200, sugerido: 300 });
    expect(descricaoSugerida(os, itens)).toBe("Troca de bomba (OS 00037)");
  });
  it("sem peça, a nota é o valor cheio do serviço", () => {
    expect(valorServicosOs(os, [{ tipo: "servico", descricao: "Conserto", subtotal: 500 }]).sugerido).toBe(500);
  });
  it("descreve primeiro o serviço executado escrito na OS", () => {
    expect(descricaoSugerida({ ...os, servico_executado: " Troca da bomba e limpeza " }, itens)).toBe(
      "Troca da bomba e limpeza (OS 00037)"
    );
    expect(descricaoSugerida({ ...os, servico_executado: "x".repeat(3000) }, itens)).toMatch(/^x{1980} \(OS 00037\)$/);
  });
  it("só avaliação: sugere a visita, mesmo com orçamento lançado e não aprovado", () => {
    expect(valorServicosOs({ ...os, aprovado: false }, itens).sugerido).toBe(100);
    expect(valorServicosOs({ ...os, aprovado: false, valor_itens: 0 }, [])).toEqual({ total: 100, pecas: 0, sugerido: 100 });
    expect(descricaoSugerida({ ...os, aprovado: false }, itens)).toMatch(/^Visita técnica/);
  });
});

describe("aviso quando a configuração não abre", () => {
  it("chave errada na Vercel não vira aviso de banco", () => {
    expect(motivoSemConfig(401)).toMatch(/SUPABASE_SERVICE_ROLE_KEY/);
    expect(motivoSemConfig(404)).toMatch(/migration 0050/);
  });
});
