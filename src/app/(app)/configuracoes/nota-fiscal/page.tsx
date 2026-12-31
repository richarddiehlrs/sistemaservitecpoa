import { PageHeader } from "@/components/ui";
import { ActionForm } from "@/components/use-action";
import { ConfirmButton } from "@/components/confirm-button";
import { GerarChave } from "@/components/gerar-chave";
import { requirePermissao } from "@/lib/auth-guard";
import { getConfig } from "@/lib/config";
import { formatDate, onlyDigits } from "@/lib/format";
import { chaveCriptografiaOk } from "@/lib/nfse/certificado";
import { hojeBrasilia, pendenciasFiscais } from "@/lib/nfse/dps";
import { bancoServidor } from "@/lib/nfse/servidor";
import { enviarCertificado, mudarAmbiente, removerCertificado, salvarDadosFiscais } from "./actions";

export const dynamic = "force-dynamic";

export default async function NotaFiscalConfigPage() {
  await requirePermissao("configuracoes");
  const db = bancoServidor();
  const [{ data: c }, { data: cert }, empresa] = await Promise.all([
    db ? db.from("nfse_config").select("*").eq("id", 1).maybeSingle() : { data: null },
    db ? db.from("nfse_certificado").select("titular, valido_ate").eq("id", 1).maybeSingle() : { data: null },
    getConfig(),
  ]);

  if (!c) {
    return (
      <div>
        <PageHeader title="Nota fiscal" />
        <div className="card p-5 text-sm text-slate-600">
          {db
            ? "Falta preparar o banco de dados: rode a migration 0050 no SQL Editor do Supabase."
            : "Falta a chave SUPABASE_SERVICE_ROLE_KEY na Vercel."}
        </div>
      </div>
    );
  }

  const falta = pendenciasFiscais(c, onlyDigits(empresa.cnpj), hojeBrasilia());
  const temChave = chaveCriptografiaOk();
  const producao = c.ambiente === "producao";
  const vencido = cert ? new Date(cert.valido_ate) <= new Date() : false;

  return (
    <div className="space-y-6">
      <PageHeader title="Nota fiscal" subtitle="Nota de serviço (NFS-e) no emissor nacional, com o certificado A1" />

      <div className={`card p-5 text-sm ${producao ? "border-green-300" : "border-amber-300"}`}>
        <p className="font-semibold">{producao ? "Notas de verdade" : "Modo teste: as notas não têm valor"}</p>
        {falta.length > 0 && <p className="mt-1 text-amber-800">Falta preencher: {falta.join("; ")}.</p>}
        {!cert && <p className="mt-1 text-amber-800">Falta enviar o certificado A1.</p>}
        {vencido && <p className="mt-1 text-red-700">O certificado está vencido.</p>}
      </div>

      <div className="card p-5">
        <h3 className="mb-3 font-semibold text-slate-800">1. Certificado A1</h3>
        {!temChave ? (
          <div className="space-y-2 text-sm text-slate-600">
            <p>
              Antes de enviar o certificado, crie a chave que protege ele. Copie a chave abaixo e salve na Vercel com o
              nome <strong>NFSE_CHAVE</strong>. Não mande essa chave para ninguém.
            </p>
            <GerarChave />
            <p>Depois de salvar, publique o sistema de novo na Vercel e volte aqui.</p>
          </div>
        ) : (
          <>
            {cert && (
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-sm">
                <span>
                  {cert.titular}, válido até {formatDate(new Date(cert.valido_ate))}
                </span>
                <ConfirmButton
                  action={removerCertificado}
                  className="btn-secondary"
                  title="Remover certificado"
                  message="Sem o certificado não dá para emitir nem cancelar notas."
                  confirmLabel="Remover"
                  successMsg="Certificado removido."
                >
                  Remover
                </ConfirmButton>
              </div>
            )}
            <ActionForm
              action={enviarCertificado}
              successMsg="Certificado guardado."
              resetOnSuccess
              className="grid gap-3 sm:grid-cols-2"
            >
              <div>
                <label className="label" htmlFor="certificado">Arquivo (.pfx ou .p12)</label>
                <input id="certificado" name="certificado" type="file" required className="input" />
              </div>
              <div>
                <label className="label" htmlFor="senha">Senha do certificado</label>
                <input id="senha" name="senha" type="password" autoComplete="off" required className="input" />
              </div>
              <div className="sm:col-span-2">
                <button className="btn-primary">{cert ? "Trocar certificado" : "Enviar certificado"}</button>
                <p className="mt-2 text-xs text-slate-500">
                  O arquivo e a senha ficam criptografados e nunca aparecem na tela de novo.
                </p>
              </div>
            </ActionForm>
          </>
        )}
      </div>

      <div className="card p-5">
        <h3 className="mb-1 font-semibold text-slate-800">2. Dados fiscais</h3>
        <p className="mb-3 text-sm text-slate-500">Peça estes dados ao contador. CNPJ usado: {empresa.cnpj || "não informado"}.</p>
        <ActionForm action={salvarDadosFiscais} successMsg="Dados fiscais salvos." className="grid gap-4 sm:grid-cols-2">
          <Selecao nome="op_simp_nac" rotulo="Regime" valor={c.op_simp_nac}
            opcoes={[["", "Escolha"], ["3", "Simples Nacional (ME ou EPP)"], ["2", "MEI"]]} />
          <Selecao nome="reg_ap_trib_sn" rotulo="Apuração no Simples (ME/EPP)" valor={c.reg_ap_trib_sn}
            opcoes={[["", "Escolha"], ["1", "Tudo pelo Simples"], ["2", "ISS fora do Simples"], ["3", "Tudo fora do Simples"]]} />
          <Campo nome="c_trib_nac" rotulo="Código de tributação nacional (6 números)" valor={c.c_trib_nac} />
          <Campo nome="p_tot_trib_sn" rotulo="Percentual aproximado de tributos (ME/EPP)" valor={c.p_tot_trib_sn} />
          <Campo nome="inscricao_municipal" rotulo="Inscrição municipal (se o contador pedir)" valor={c.inscricao_municipal} />
          <Campo nome="c_trib_mun" rotulo="Código municipal (3 números, se houver)" valor={c.c_trib_mun} />
          <Campo nome="c_nbs" rotulo="Código NBS (9 números)" valor={c.c_nbs} />
          <Campo nome="serie" rotulo="Série" valor={c.serie} />
          <Campo nome="ibs_cst" rotulo="IBS/CBS: CST (desde 01/03/2027)" valor={c.ibs_cst} />
          <Campo nome="ibs_c_class_trib" rotulo="IBS/CBS: classificação (desde 01/03/2027)" valor={c.ibs_c_class_trib} />
          <Campo nome="ibs_c_ind_op" rotulo="IBS/CBS: indicador da operação (desde 01/03/2027)" valor={c.ibs_c_ind_op} />
          <Selecao nome="versao_leiaute" rotulo="Modelo do arquivo" valor={c.versao_leiaute}
            opcoes={[["1.01", "1.01"], ["1.02", "1.02 (novo)"]]} />
          <div className="sm:col-span-2">
            <button className="btn-primary">Salvar dados fiscais</button>
          </div>
        </ActionForm>
      </div>

      <div className="card p-5">
        <h3 className="mb-3 font-semibold text-slate-800">3. Teste ou de verdade</h3>
        <ActionForm action={mudarAmbiente} successMsg="Modo alterado." className="space-y-3 text-sm">
          <input type="hidden" name="ambiente" value={producao ? "homologacao" : "producao"} />
          {producao ? (
            <p>As notas emitidas agora são de verdade.</p>
          ) : (
            <label className="flex items-start gap-2">
              <input type="checkbox" name="confirmo" className="mt-1" />
              <span>Já testei e o contador conferiu. Quero emitir notas de verdade, que geram imposto.</span>
            </label>
          )}
          <button className="btn-secondary">{producao ? "Voltar para o modo teste" : "Usar notas de verdade"}</button>
        </ActionForm>
      </div>
    </div>
  );
}

function Campo({ nome, rotulo, valor }: { nome: string; rotulo: string; valor: string | number | null }) {
  return (
    <div>
      <label className="label" htmlFor={nome}>{rotulo}</label>
      <input id={nome} name={nome} defaultValue={valor ?? ""} className="input" />
    </div>
  );
}

function Selecao({ nome, rotulo, valor, opcoes }: { nome: string; rotulo: string; valor: string | null; opcoes: [string, string][] }) {
  return (
    <div>
      <label className="label" htmlFor={nome}>{rotulo}</label>
      <select id={nome} name={nome} defaultValue={valor ?? ""} className="input">
        {opcoes.map(([v, t]) => (
          <option key={v} value={v}>{t}</option>
        ))}
      </select>
    </div>
  );
}
