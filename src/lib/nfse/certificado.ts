// Certificado A1: abrir, conferir, guardar criptografado e assinar. Só no servidor.
import { createCipheriv, createDecipheriv, createHash, randomBytes, hkdfSync } from "node:crypto";
import forge from "node-forge";
import { SignedXml } from "xml-crypto";

export type CertificadoA1 = {
  chavePem: string;
  certPem: string;
  /** Certificado do titular seguido dos intermediários do arquivo. */
  cadeiaPem: string;
  titular: string;
  cnpj: string | null;
  validoAte: Date;
};

/** Usa node-forge porque o Node recusa os .pfx antigos que as certificadoras ainda entregam. */
export function abrirCertificado(pfx: Buffer, senha: string): CertificadoA1 {
  let p12: forge.pkcs12.Pkcs12Pfx;
  try {
    p12 = forge.pkcs12.pkcs12FromAsn1(forge.asn1.fromDer(pfx.toString("binary")), false, senha);
  } catch (e) {
    const motivo = e instanceof Error ? e.message : "";
    if (/MAC could not be verified/.test(motivo))
      throw new Error("A senha do certificado está errada. Pode tentar de novo, ele não bloqueia.");
    if (/decrypt/i.test(motivo) && /[^\x20-\x7e]/.test(senha))
      throw new Error("Não consegui abrir um certificado com acento na senha. Exporte o arquivo de novo com uma senha sem acento.");
    throw new Error("Este arquivo não é um certificado A1. Escolha o que termina em .pfx ou .p12 (o .cer não serve).");
  }
  const { pkcs8ShroudedKeyBag, keyBag, certBag } = forge.pki.oids;
  const bolsas = (tipo: string) => p12.getBags({ bagType: tipo })[tipo] ?? [];
  const chave = [...bolsas(pkcs8ShroudedKeyBag), ...bolsas(keyBag)].find((b) => b.key)?.key as
    | forge.pki.rsa.PrivateKey
    | undefined;
  if (!chave) throw new Error("O arquivo não tem a chave do certificado. Exporte o A1 com a chave privada.");

  const certs = bolsas(certBag).flatMap((b) => (b.cert ? [b.cert] : []));
  const titular = certs.find((c) => (c.publicKey as forge.pki.rsa.PublicKey).n?.equals(chave.n));
  if (!titular) throw new Error("O arquivo não tem o certificado que corresponde à chave.");

  const cn = String(titular.subject.getField("CN")?.value ?? "");
  const pem = (c: forge.pki.Certificate) => forge.pki.certificateToPem(c);
  return {
    chavePem: forge.pki.privateKeyToPem(chave),
    certPem: pem(titular),
    cadeiaPem: [titular, ...certs.filter((c) => c !== titular)].map(pem).join(""),
    titular: cn.replace(/:\d+$/, ""),
    // e-CNPJ da ICP-Brasil: "RAZAO SOCIAL:CNPJ"
    cnpj: /:(\d{14})$/.exec(cn)?.[1] ?? null,
    validoAte: titular.validity.notAfter,
  };
}

/** Matriz e filial têm a mesma raiz (8 primeiros números). */
export function conferirCertificado(cert: CertificadoA1, cnpjEmpresa: string, agora = new Date()): void {
  if (cert.validoAte <= agora) throw new Error("Este certificado está vencido.");
  if (!cert.cnpj) throw new Error("Este certificado não é de empresa (e-CNPJ).");
  if (cert.cnpj.slice(0, 8) !== cnpjEmpresa.slice(0, 8))
    throw new Error("O CNPJ do certificado é diferente do CNPJ da empresa em Configurações.");
}

const AAD = Buffer.from("nfse-certificado-v1");

/**
 * Chave que cifra o certificado. NFSE_CHAVE tem preferência; sem ela, deriva da chave
 * privada do Web Push, que é aleatória e só existe na Vercel (quem lê o banco não a tem).
 * Não usar SUPABASE_SERVICE_ROLE_KEY aqui: ela dá acesso ao mesmo banco onde o certificado está.
 */
function chave(): Buffer | null {
  const propria = (process.env.NFSE_CHAVE ?? "").trim();
  if (propria.length >= 32) return createHash("sha256").update(propria).digest();
  const push = (process.env.VAPID_PRIVATE_KEY ?? "").trim();
  if (push.length >= 40) return Buffer.from(hkdfSync("sha256", push, "", "servitecpoa/nfse-certificado/v1", 32));
  return null;
}

function exigirChave(): Buffer {
  const k = chave();
  if (!k) throw new Error("Falta a chave NFSE_CHAVE na Vercel.");
  return k;
}

export function chaveCriptografiaOk(): boolean {
  return chave() !== null;
}

export function cifrarCertificado(pfx: Buffer, senha: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", exigirChave(), iv);
  c.setAAD(AAD);
  const texto = JSON.stringify({ pfx: pfx.toString("base64"), senha });
  const corpo = Buffer.concat([c.update(texto, "utf8"), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), corpo]).toString("base64");
}

export function decifrarCertificado(cifrado: string): { pfx: Buffer; senha: string } {
  const b = Buffer.from(cifrado, "base64");
  const d = createDecipheriv("aes-256-gcm", exigirChave(), b.subarray(0, 12), { authTagLength: 16 });
  d.setAAD(AAD);
  d.setAuthTag(b.subarray(12, 28));
  try {
    const { pfx, senha } = JSON.parse(Buffer.concat([d.update(b.subarray(28)), d.final()]).toString("utf8"));
    return { pfx: Buffer.from(pfx, "base64"), senha };
  } catch {
    throw new Error("Não consegui ler o certificado guardado. A chave de proteção mudou na Vercel. Envie o certificado de novo.");
  }
}

const C14N = "http://www.w3.org/2001/10/xml-exc-c14n#";

/** Assina `infDPS` ou `infPedReg` e põe a assinatura logo depois, sem prefixo (E1228). */
export function assinarXml(xml: string, elemento: "infDPS" | "infPedReg", cert: CertificadoA1): string {
  const xpath = `//*[local-name(.)='${elemento}']`;
  const s = new SignedXml({
    privateKey: cert.chavePem,
    publicCert: cert.certPem,
    signatureAlgorithm: "http://www.w3.org/2001/04/xmldsig-more#rsa-sha256",
    canonicalizationAlgorithm: C14N,
  });
  s.addReference({
    xpath,
    digestAlgorithm: "http://www.w3.org/2001/04/xmlenc#sha256",
    transforms: ["http://www.w3.org/2000/09/xmldsig#enveloped-signature", C14N],
  });
  s.computeSignature(xml, { location: { reference: xpath, action: "after" } });
  const assinado = s.getSignedXml();
  // Sem a declaração a Receita recusa (E1229).
  return assinado.startsWith("<?xml") ? assinado : `<?xml version="1.0" encoding="UTF-8"?>${assinado}`;
}
