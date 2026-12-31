import Link from "next/link";
import { Plus, ChevronLeft, ChevronRight } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { requireProfile } from "@/lib/auth-guard";
import { nomeTecnico, temPermissao } from "@/lib/permissoes";
import { PageHeader, EmptyState, StatusBadge } from "@/components/ui";
import { ExportCsv } from "@/components/export-csv";
import { ExcluirOrdemButton } from "@/components/excluir-ordem-button";
import { MotivoOsBadge } from "@/components/motivo-os-badge";
import { STATUS_OS_LABEL, formatCurrency, formatDate, formatNumeroOS } from "@/lib/format";
import { carregarOsParaBusca, filtrarOs } from "@/lib/busca-os";
import { excluirOrdem } from "./actions";
import type { StatusOS } from "@/types/database";

export const dynamic = "force-dynamic";

const PAGE_SIZE = 20;

export default async function OrdensPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; q?: string; page?: string; motivo?: string }>;
}) {
  const { status, q, page, motivo } = await searchParams;
  const pagina = Math.max(1, parseInt(page || "1", 10) || 1);
  const profile = await requireProfile();
  const podeExcluirOs = temPermissao(profile.papel, "ordens_excluir");
  const supabase = await createClient();

  const from = (pagina - 1) * PAGE_SIZE;
  const busca = q?.trim();
  const filtroTecnico =
    profile.papel === "tecnico"
      ? `tecnico_id.eq.${profile.id},tecnico.ilike.%${nomeTecnico(profile)}%`
      : null;

  async function buscarPagina() {
    if (busca) {
      const todas = await carregarOsParaBusca(supabase, {
        status,
        motivo: motivo === "retorno_garantia" ? motivo : undefined,
        filtroTecnico,
      });
      const achadas = filtrarOs(todas, busca);
      return { lista: achadas.slice(from, from + PAGE_SIZE), total: achadas.length };
    }

    let query = supabase
      .from("ordens_servico")
      .select("id, numero, status, valor_total, data_abertura, defeito_relatado, tecnico, motivo_atendimento, clientes(nome)", { count: "exact" })
      .order("data_abertura", { ascending: false });
    if (status) query = query.eq("status", status as StatusOS);
    if (motivo === "retorno_garantia") query = query.eq("motivo_atendimento", "retorno_garantia");
    if (filtroTecnico) query = query.or(filtroTecnico);
    const { data, count } = await query.range(from, from + PAGE_SIZE - 1);
    return { lista: data || [], total: count || 0 };
  }

  const { lista, total } = await buscarPagina();
  const totalPaginas = Math.max(1, Math.ceil(total / PAGE_SIZE));

  const csvRows = lista.map((os) => [
    formatNumeroOS(os.numero),
    os.clientes?.nome ?? "",
    os.defeito_relatado ?? "",
    formatDate(os.data_abertura),
    STATUS_OS_LABEL[os.status] || os.status,
    Number(os.valor_total).toFixed(2).replace(".", ","),
  ]);

  function buildHref(p: number) {
    const sp = new URLSearchParams();
    if (status) sp.set("status", status);
    if (motivo) sp.set("motivo", motivo);
    if (q) sp.set("q", q);
    sp.set("page", String(p));
    return `/ordens?${sp.toString()}`;
  }

  return (
    <div>
      <PageHeader
        title="Ordens de Serviço"
        subtitle={busca ? `${total} ordem(ns) para “${busca}”` : `${total} ordem(ns) no total`}
        action={
          <>
            <ExportCsv
              filename="ordens-servico.csv"
              headers={["OS", "Cliente", "Defeito", "Abertura", "Status", "Total"]}
              rows={csvRows}
            />
            <Link href="/ordens/nova" className="btn-primary">
              <Plus className="h-4 w-4" /> Nova OS
            </Link>
          </>
        }
      />

      {/* Busca */}
      <form className="mb-3" action="/ordens" method="get">
        {status && <input type="hidden" name="status" value={status} />}
        {motivo && <input type="hidden" name="motivo" value={motivo} />}
        <input
          name="q"
          defaultValue={q || ""}
          placeholder="Cliente, telefone, endereço, produto ou nº da OS"
          aria-label="Buscar ordem de serviço"
          className="input max-w-md"
        />
      </form>

      {/* Filtros de status */}
      <div className="mb-4 flex flex-wrap gap-2">
        <Link
          href="/ordens"
          className={`badge ${!status ? "bg-brand-600 text-white" : "bg-white text-slate-600 ring-1 ring-slate-200"}`}
        >
          Todas
        </Link>
        <Link
          href="/ordens?motivo=retorno_garantia"
          className={`badge ${motivo === "retorno_garantia" ? "bg-orange-600 text-white" : "bg-orange-50 text-orange-800 ring-1 ring-orange-200"}`}
        >
          Retornos garantia
        </Link>
        {Object.entries(STATUS_OS_LABEL).map(([key, label]) => (
          <Link
            key={key}
            href={`/ordens?status=${key}`}
            className={`badge ${status === key ? "bg-brand-600 text-white" : "bg-white text-slate-600 ring-1 ring-slate-200"}`}
          >
            {label}
          </Link>
        ))}
      </div>

      {lista.length === 0 ? (
        <EmptyState
          title={busca ? `Nada encontrado para “${busca}”` : "Nenhuma ordem de serviço"}
          description={
            busca
              ? "Tente só uma parte do nome, do telefone, da rua ou do produto."
              : "Abra a primeira OS para iniciar um atendimento."
          }
          action={
            <Link href="/ordens/nova" className="btn-primary">
              <Plus className="h-4 w-4" /> Nova OS
            </Link>
          }
        />
      ) : (
        <>
          <div className="card overflow-x-auto">
            <table className="table-base">
              <thead>
                <tr>
                  <th>OS</th>
                  <th>Cliente</th>
                  <th>Defeito</th>
                  {profile.papel !== "tecnico" && <th>Técnico</th>}
                  <th>Abertura</th>
                  <th>Status</th>
                  <th className="text-right">Total</th>
                  {podeExcluirOs && <th className="w-10" />}
                </tr>
              </thead>
              <tbody>
                {lista.map((os) => (
                  <tr key={os.id}>
                    <td className="font-medium">
                      <Link href={`/ordens/${os.id}`} className="text-brand-600 hover:underline">
                        {formatNumeroOS(os.numero)}
                      </Link>
                      <MotivoOsBadge motivo={os.motivo_atendimento} />
                    </td>
                    <td>{os.clientes?.nome ?? "-"}</td>
                    <td className="max-w-xs truncate">{os.defeito_relatado || "-"}</td>
                    {profile.papel !== "tecnico" && (
                      <td className="text-sm text-slate-600">{os.tecnico || "—"}</td>
                    )}
                    <td>{formatDate(os.data_abertura)}</td>
                    <td><StatusBadge status={os.status} /></td>
                    <td className="text-right font-medium">{formatCurrency(os.valor_total)}</td>
                    {podeExcluirOs && (
                      <td className="text-right">
                        <ExcluirOrdemButton action={excluirOrdem.bind(null, os.id)} />
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Paginação */}
          {totalPaginas > 1 && (
            <div className="mt-4 flex items-center justify-between">
              <p className="text-sm text-slate-500">
                Página {pagina} de {totalPaginas}
              </p>
              <div className="flex gap-2">
                <Link
                  href={buildHref(Math.max(1, pagina - 1))}
                  className={`btn-secondary ${pagina <= 1 ? "pointer-events-none opacity-50" : ""}`}
                >
                  <ChevronLeft className="h-4 w-4" /> Anterior
                </Link>
                <Link
                  href={buildHref(Math.min(totalPaginas, pagina + 1))}
                  className={`btn-secondary ${pagina >= totalPaginas ? "pointer-events-none opacity-50" : ""}`}
                >
                  Próxima <ChevronRight className="h-4 w-4" />
                </Link>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
