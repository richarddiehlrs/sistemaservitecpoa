"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { LogIn, LogOut, Loader2 } from "lucide-react";
import { obterPosicaoGps } from "@/lib/geo";
import { useToast } from "@/components/toast";
import { CheckoutModal } from "@/components/checkout-modal";
import type { OsResumoCheckout } from "@/lib/os-valores";
import type { ActionResult } from "@/lib/action-result";

export function CheckinButtons({
  agendamento,
  checkinAction,
  checkoutAction,
  permitirRetorno = false,
  osResumo = null,
  percentualSinalPadrao = 50,
  grande = false,
}: {
  agendamento: { status: string; checkin_at: string | null; checkout_at: string | null };
  checkinAction: (formData: FormData) => Promise<ActionResult>;
  checkoutAction: (formData: FormData) => Promise<ActionResult>;
  permitirRetorno?: boolean;
  osResumo?: OsResumoCheckout | null;
  percentualSinalPadrao?: number;
  /** Botão grande do celular, com "Iniciar visita" e "Encerrar visita". */
  grande?: boolean;
}) {
  const [pending, start] = useTransition();
  const [modalCheckout, setModalCheckout] = useState(false);
  const router = useRouter();
  const toast = useToast();

  if (["cancelado", "realizado", "reagendado"].includes(agendamento.status)) return null;

  const icone = grande ? "h-5 w-5" : "h-3.5 w-3.5";
  const podeCheckin = !agendamento.checkin_at;
  const podeCheckout = !!agendamento.checkin_at && !agendamento.checkout_at;
  if (!podeCheckin && !podeCheckout) return null;

  async function comGps(fn: (formData: FormData) => Promise<ActionResult>) {
    const fd = new FormData();
    try {
      const pos = await obterPosicaoGps();
      fd.set("lat", String(pos.lat));
      fd.set("lng", String(pos.lng));
      fd.set("precisao", String(pos.precisao));
    } catch {
      // check-in/out segue sem GPS se o usuário negar permissão
    }
    const res = await fn(fd);
    if (!res.ok) {
      toast.push(res.error || "Erro ao registrar check-in/out.", "error");
      return;
    }
    router.refresh();
  }

  function executar(fn: (formData: FormData) => Promise<ActionResult>) {
    start(async () => {
      await comGps(fn);
    });
  }

  return (
    <>
      <div className={grande ? "flex flex-1" : "flex shrink-0 gap-1"}>
        {podeCheckin && (
          <button
            type="button"
            disabled={pending}
            onClick={() => executar(checkinAction)}
            className={grande ? "btn-toque bg-brand-700 text-white" : "btn-primary px-2 py-1.5 text-xs"}
            title="Check-in com localização GPS"
          >
            {pending ? <Loader2 className={`${icone} animate-spin`} /> : !grande && <LogIn className={icone} />}
            {grande ? "Iniciar visita" : "Check-in"}
          </button>
        )}
        {podeCheckout && (
          <button
            type="button"
            disabled={pending}
            onClick={() => setModalCheckout(true)}
            className={grande ? "btn-toque bg-brand-700 text-white" : "btn-secondary px-2 py-1.5 text-xs"}
            title="Check-out — informar resultado da visita"
          >
            {pending ? <Loader2 className={`${icone} animate-spin`} /> : !grande && <LogOut className={icone} />}
            {grande ? "Encerrar visita" : "Check-out"}
          </button>
        )}
      </div>

      <CheckoutModal
        open={modalCheckout}
        onClose={() => setModalCheckout(false)}
        onConfirm={async (fd) => {
          const res = await checkoutAction(fd);
          if (res.ok) router.refresh();
          return res;
        }}
        pending={pending}
        permitirRetorno={permitirRetorno}
        osResumo={osResumo}
        percentualSinalPadrao={percentualSinalPadrao}
      />
    </>
  );
}
