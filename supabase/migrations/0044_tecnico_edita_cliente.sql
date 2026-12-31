-- =====================================================================
-- 0044 — Técnico edita os dados do cliente das OS dele (idempotente)
--  * admin/atendente continuam editando qualquer cliente
--  * técnico edita apenas clientes que têm OS atribuída a ele
--  * exclusão de cliente não muda
-- Rode no SQL Editor do Supabase.
-- =====================================================================

drop policy if exists cli_update on public.clientes;

create policy cli_update on public.clientes
  for update to authenticated
  using (
    public.pode_operacao_erp()
    or (
      public.meu_papel() = 'tecnico'
      and exists (
        select 1 from public.ordens_servico o
        where o.cliente_id = clientes.id and o.tecnico_id = auth.uid()
      )
    )
  )
  with check (
    public.pode_operacao_erp()
    or (
      public.meu_papel() = 'tecnico'
      and exists (
        select 1 from public.ordens_servico o
        where o.cliente_id = clientes.id and o.tecnico_id = auth.uid()
      )
    )
  );
