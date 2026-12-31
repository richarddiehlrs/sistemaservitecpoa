"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { ActionResult } from "@/lib/action-result";

/** Envio do A1. O resultado fica escrito embaixo do botão, porque o aviso do canto some em 4 segundos. */
export function CertificadoForm({
  action,
  rotulo,
}: {
  action: (fd: FormData) => Promise<ActionResult>;
  rotulo: string;
}) {
  const form = useRef<HTMLFormElement>(null);
  const [enviando, iniciar] = useTransition();
  const [aviso, setAviso] = useState<{ ok: boolean; texto: string } | null>(null);
  const router = useRouter();

  return (
    <form
      ref={form}
      className="grid gap-3 sm:grid-cols-2"
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        setAviso(null);
        iniciar(async () => {
          try {
            const r = await action(fd);
            if (!r.ok) return setAviso({ ok: false, texto: r.error });
            form.current?.reset();
            setAviso({ ok: true, texto: "Certificado guardado." });
            router.refresh();
          } catch {
            setAviso({ ok: false, texto: "Não consegui enviar. Confira a internet, recarregue a página e tente de novo." });
          }
        });
      }}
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
        <button className="btn-primary" disabled={enviando}>{enviando ? "Enviando..." : rotulo}</button>
        {aviso && (
          <p
            role={aviso.ok ? "status" : "alert"}
            className={`mt-2 rounded-lg p-3 text-sm font-medium ${aviso.ok ? "bg-green-50 text-green-800" : "bg-red-50 text-red-800"}`}
          >
            {aviso.texto}
          </p>
        )}
        <p className="mt-2 text-xs text-slate-500">
          O arquivo e a senha ficam criptografados e nunca aparecem na tela de novo.
        </p>
      </div>
    </form>
  );
}
