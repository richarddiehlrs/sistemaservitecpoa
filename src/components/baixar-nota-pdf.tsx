"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";
import { useToast } from "@/components/toast";

/**
 * No celular abre a folha de compartilhar (salvar, imprimir ou mandar o arquivo); no computador, baixa.
 * Um link comum prenderia quem usa o app instalado no iPhone, que não tem botão de voltar no PDF.
 */
export function BaixarNotaPdf({ id, numero, teste }: { id: string; numero: string | null; teste: boolean }) {
  const [baixando, setBaixando] = useState(false);
  const toast = useToast();

  async function baixar() {
    setBaixando(true);
    try {
      const r = await fetch(`/api/nota-fiscal/${id}/pdf`);
      if (!r.ok || !r.headers.get("content-type")?.includes("pdf")) throw new Error();
      const nome = `nota-fiscal-${numero ?? "servico"}${teste ? "-teste" : ""}.pdf`;
      const arquivo = new File([await r.blob()], nome, { type: "application/pdf" });
      if (window.matchMedia("(pointer: coarse)").matches && navigator.canShare?.({ files: [arquivo] })) {
        try {
          await navigator.share({ files: [arquivo] });
          return;
        } catch (e) {
          // Fechou a folha sem escolher nada: não é erro.
          if ((e as Error)?.name === "AbortError") return;
        }
      }
      const url = URL.createObjectURL(arquivo);
      const a = document.createElement("a");
      a.href = url;
      a.download = nome;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch {
      toast.push("Não consegui montar o PDF. Tente de novo.", "error");
    } finally {
      setBaixando(false);
    }
  }

  return (
    <button type="button" className="btn-secondary" disabled={baixando} onClick={baixar}>
      {baixando && <Loader2 className="h-4 w-4 animate-spin" />} Baixar PDF
    </button>
  );
}
