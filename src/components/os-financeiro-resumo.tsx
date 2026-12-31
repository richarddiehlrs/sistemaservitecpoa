import { formatCurrency } from "@/lib/format";

export function OsFinanceiroResumo({
  totalCliente,
  valorPago,
  saldoRestante,
  visitaPaga,
  valorVisita,
  statusReceita,
}: {
  totalCliente: number;
  valorPago: number;
  saldoRestante: number;
  visitaPaga: boolean;
  valorVisita: number;
  statusReceita: string | null;
}) {
  const statusLabel =
    statusReceita === "pago"
      ? "Quitado"
      : statusReceita === "parcial"
        ? "Parcial"
        : statusReceita === "pendente"
          ? "Pendente"
          : "Sem lançamento";

  const statusClass =
    statusReceita === "pago"
      ? "bg-green-100 text-green-800"
      : statusReceita === "parcial"
        ? "bg-amber-100 text-amber-800"
        : "bg-slate-100 text-slate-600";

  return (
    <div className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
      <div className="rounded-lg bg-slate-50 p-2.5">
        <p className="text-[10px] font-medium uppercase text-slate-400">Total cliente</p>
        <p className="text-sm font-bold text-slate-900">{formatCurrency(totalCliente)}</p>
      </div>
      <div className="rounded-lg bg-green-50 p-2.5">
        <p className="text-[10px] font-medium uppercase text-green-600">Recebido</p>
        <p className="text-sm font-bold text-green-800">{formatCurrency(valorPago)}</p>
      </div>
      <div className="rounded-lg bg-amber-50 p-2.5">
        <p className="text-[10px] font-medium uppercase text-amber-600">Saldo</p>
        <p className="text-sm font-bold text-amber-900">{formatCurrency(saldoRestante)}</p>
      </div>
      <div className="rounded-lg bg-slate-50 p-2.5">
        <p className="text-[10px] font-medium uppercase text-slate-400">Status</p>
        <span className={`mt-0.5 inline-block rounded-full px-2 py-0.5 text-xs font-medium ${statusClass}`}>
          {statusLabel}
        </span>
        {visitaPaga && valorVisita > 0 && (
          <p className="mt-1 text-[10px] text-slate-500">Visita abatida ({formatCurrency(valorVisita)})</p>
        )}
      </div>
    </div>
  );
}
