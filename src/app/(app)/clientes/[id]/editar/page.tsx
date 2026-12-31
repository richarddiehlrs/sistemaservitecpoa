import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/ui";
import { ClienteForm } from "@/components/cliente-form";
import { createClient } from "@/lib/supabase/server";
import { requirePermissao } from "@/lib/auth-guard";
import { destinoAposEditarCliente } from "@/lib/cliente-edicao";
import { atualizarCliente } from "../../actions";

export const dynamic = "force-dynamic";

export default async function EditarClientePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ voltar?: string }>;
}) {
  const { id } = await params;
  const { voltar } = await searchParams;
  const profile = await requirePermissao("clientes_criar");
  const supabase = await createClient();
  const { data: cliente } = await supabase
    .from("clientes")
    .select("*")
    .eq("id", id)
    .single();

  if (!cliente) notFound();

  if (profile.papel === "tecnico") {
    const { count } = await supabase
      .from("ordens_servico")
      .select("id", { count: "exact", head: true })
      .eq("cliente_id", id)
      .eq("tecnico_id", profile.id);

    if (!count) {
      return (
        <div>
          <PageHeader title="Editar cliente" subtitle={cliente.nome} />
          <div className="card space-y-4 p-5">
            <p className="text-sm text-slate-700">
              Você só pode editar clientes das ordens de serviço atribuídas a você.
            </p>
            <Link href={destinoAposEditarCliente(id, voltar)} className="btn-secondary">
              Voltar
            </Link>
          </div>
        </div>
      );
    }
  }

  const action = atualizarCliente.bind(null, id, voltar ?? null);

  return (
    <div>
      <PageHeader title="Editar cliente" subtitle={cliente.nome} />
      <ClienteForm cliente={cliente} action={action} />
    </div>
  );
}
