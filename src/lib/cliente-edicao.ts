const ROTA_OS = /^\/ordens\/[0-9a-f-]{36}(\/editar)?$/i;

/** Destino após editar o cliente: volta à OS de origem ou vai para a ficha do cliente. */
export function destinoAposEditarCliente(clienteId: string, voltar?: string | null): string {
  return voltar && ROTA_OS.test(voltar) ? voltar : `/clientes/${clienteId}`;
}

export function hrefEditarCliente(clienteId: string, voltar?: string): string {
  const base = `/clientes/${clienteId}/editar`;
  return voltar ? `${base}?voltar=${encodeURIComponent(voltar)}` : base;
}
