"use client";

import { useState } from "react";
import { CopyLink } from "@/components/copy-link";

/** Cria a chave no aparelho; ela não passa pelo servidor. */
export function GerarChave() {
  const [chave, setChave] = useState("");
  if (chave) return <CopyLink url={chave} />;
  return (
    <button
      type="button"
      className="btn-secondary"
      onClick={() => {
        const b = crypto.getRandomValues(new Uint8Array(32));
        setChave(Array.from(b, (x) => x.toString(16).padStart(2, "0")).join(""));
      }}
    >
      Criar chave
    </button>
  );
}
