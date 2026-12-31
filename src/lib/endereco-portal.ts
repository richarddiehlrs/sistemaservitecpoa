export type EnderecoCliente = {
  logradouro?: string | null;
  numero?: string | null;
  complemento?: string | null;
  bairro?: string | null;
  cidade?: string | null;
  uf?: string | null;
  cep?: string | null;
};

/**
 * O portal abre sem login: o endereço completo só aparece em atendimento a domicílio
 * ainda em andamento. Depois de concluída a OS, fica só bairro e cidade.
 */
export function mostraEnderecoCompleto(os: { tipo_atendimento: string | null; status: string }): boolean {
  return (
    os.tipo_atendimento === "domicilio" && !["concluida", "entregue", "cancelada"].includes(os.status)
  );
}

/** Endereço em uma linha, ignorando o que não foi preenchido. Vazio = "". */
export function linhaEndereco(e: EnderecoCliente | null | undefined): string {
  if (!e) return "";
  const cidade = [e.cidade, e.uf].map((v) => v?.trim()).filter(Boolean).join("/");
  return [e.logradouro, e.numero, e.complemento, e.bairro, cidade]
    .map((v) => v?.trim())
    .filter(Boolean)
    .join(", ");
}
