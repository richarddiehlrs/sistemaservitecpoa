-- 0045: correções de segurança da auditoria de 31/12/2026
-- Rode no SQL Editor do Supabase. Pode rodar mais de uma vez.
-- Não apaga nem altera dados. Só muda quem pode acessar o quê.
begin;

-- 1. Usuário desativado perde o acesso também no banco (antes só a tela bloqueava)
create or replace function public.meu_papel()
returns text language sql stable security definer set search_path = public as $$
  select coalesce((select p.papel from public.profiles p
                   where p.id = auth.uid() and p.ativo), '');
$$;

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select public.meu_papel() = 'admin';
$$;

create or replace function public.os_do_tecnico(p_os_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.meu_papel() <> '' and exists (
    select 1 from public.ordens_servico o
    where o.id = p_os_id and o.tecnico_id = auth.uid()
  );
$$;

-- 2. Totais do financeiro: fora do alcance de quem não fez login
alter view public.vw_dre set (security_invoker = true);
alter view public.vw_fluxo_caixa set (security_invoker = true);
revoke all on public.vw_dre, public.vw_fluxo_caixa from anon;

-- 3. Regra antiga que liberava as fotos das OS para qualquer login
drop policy if exists anexos_all on public.os_anexos;

-- 4. Fotos: o link de cada foto continua abrindo, mas ninguém de fora lista todas
drop policy if exists "servitec public read" on storage.objects;
drop policy if exists "servitec ler logado" on storage.objects;
create policy "servitec ler logado" on storage.objects
  for select to authenticated
  using (bucket_id in ('os-fotos', 'empresa') and public.meu_papel() <> '');

-- 5. Tabelas que aceitavam qualquer login: exige usuário ativo
alter policy cli_select on public.clientes using (public.meu_papel() <> '');
alter policy cli_insert on public.clientes with check (public.meu_papel() <> '');
alter policy equip_select on public.equipamentos using (public.meu_papel() <> '');
alter policy cat_select on public.categorias_financeiras using (public.meu_papel() <> '');
alter policy cat_select on public.servicos_catalogo using (public.meu_papel() <> '');
alter policy cfg_select on public.configuracoes using (public.meu_papel() <> '');
alter policy contas_fin_select on public.contas_financeiras using (public.meu_papel() <> '');
alter policy os_nps_autenticado on public.os_nps using (public.meu_papel() <> '');

-- Estas regras olhavam só para "OS atribuída a mim", sem conferir se o usuário está ativo
alter policy os_select on public.ordens_servico
  using (public.pode_operacao_erp() or (public.meu_papel() <> '' and tecnico_id = auth.uid()));
alter policy os_update on public.ordens_servico
  using (public.pode_operacao_erp()
         or (public.meu_papel() = 'tecnico' and (tecnico_id = auth.uid() or tecnico_id is null)))
  with check (public.pode_operacao_erp() or (public.meu_papel() <> '' and tecnico_id = auth.uid()));
alter policy ag_select on public.agendamentos
  using (public.pode_operacao_erp()
         or (public.meu_papel() <> '' and (tecnico_id = auth.uid() or checkin_por = auth.uid()))
         or (public.meu_papel() = 'tecnico' and tecnico_id is null));
alter policy ag_update on public.agendamentos
  using (public.pode_operacao_erp() or (public.meu_papel() <> '' and public.ag_do_tecnico(id)))
  with check (public.pode_operacao_erp() or (public.meu_papel() <> '' and tecnico_id = auth.uid()));
alter policy lanc_select on public.lancamentos_financeiros
  using (public.pode_financeiro()
         or (public.meu_papel() <> '' and origem = 'campo' and criado_por = auth.uid()));

-- 6. Funções internas: sem login só ficam as quatro do portal do cliente.
--    os_aprovar (aprovação antiga) deixa de poder ser chamada por qualquer um.
do $$
declare f record;
begin
  for f in
    select p.oid::regprocedure as assinatura, p.proname,
           has_function_privilege('authenticated', p.oid, 'execute') as logado_ja_podia
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.prosecdef
      and p.proname not in ('os_publica', 'os_publica_etapas', 'portal_aprovar_orcamento',
                            'registrar_nps_portal', 'rls_auto_enable')
  loop
    execute format('revoke execute on function %s from public, anon', f.assinatura);
    if f.proname = 'os_aprovar' then
      execute format('revoke execute on function %s from authenticated', f.assinatura);
    elsif f.logado_ja_podia then
      -- só devolve a quem já podia: nfse_reservar continua exclusiva do servidor
      execute format('grant execute on function %s to authenticated, service_role', f.assinatura);
    end if;
  end loop;
end $$;

commit;
