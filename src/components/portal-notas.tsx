import { FileText } from "lucide-react";
import { formatCurrency } from "@/lib/format";
import type { NotaPortal } from "@/lib/portal-notas";

export function PortalNotas({ token, notas }: { token: string; notas: NotaPortal[] }) {
  if (notas.length === 0) return null;
  return (
    <div className="card no-print mb-4 space-y-3 p-5">
      <h2 className="font-semibold text-slate-900">Nota fiscal</h2>
      {notas.map((n) => (
        <div key={n.id} className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-slate-600">
            {n.numero_nfse ? `Nota ${n.numero_nfse}` : "Nota de serviço"} · {formatCurrency(n.valor)}
          </p>
          <a href={`/os/${token}/nota/${n.id}`} target="_blank" rel="noopener noreferrer" className="btn-primary">
            <FileText className="h-4 w-4" /> Baixar nota fiscal
          </a>
        </div>
      ))}
    </div>
  );
}
