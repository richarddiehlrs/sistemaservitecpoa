"use client";

import { MessageCircle } from "lucide-react";
import { mensagemCobranca } from "@/lib/whatsapp";
import { WhatsAppEnviar } from "./whatsapp-enviar";

export function CobrancaWhatsApp({
  telefone,
  cliente,
  descricao,
  valor,
  vencimento,
  empresa,
  empresaTelefone,
  rotulo,
  className = "rounded p-1.5 text-green-600 hover:bg-green-50",
}: {
  telefone?: string | null;
  cliente?: string | null;
  descricao: string;
  valor: number;
  vencimento?: string | null;
  empresa: string;
  empresaTelefone?: string | null;
  rotulo?: string;
  className?: string;
}) {
  if (!telefone?.trim()) return null;
  return (
    <WhatsAppEnviar
      telefone={telefone}
      destinatario={cliente}
      titulo="Cobrança pelo WhatsApp"
      mensagem={mensagemCobranca({ cliente, descricao, valor, vencimento, empresa, empresaTelefone })}
      className={className}
    >
      <MessageCircle className="h-4 w-4" /> {rotulo}
    </WhatsAppEnviar>
  );
}
