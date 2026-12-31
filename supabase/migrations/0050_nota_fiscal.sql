-- =====================================================================
-- 0050 — Nota fiscal de serviço (NFS-e, padrão nacional)
--  * nfse_config: dados fiscais informados pelo contador (começa em TESTE)
--  * nfse_certificado: certificado A1 criptografado; só o servidor lê
--  * notas_fiscais: notas emitidas a partir da OS; não são apagadas com a OS
--  * Não altera nenhuma tabela que já existe. Pode rodar mais de uma vez.
-- Rode no SQL Editor do Supabase.
-- (0045 a 0049 ficam livres para outras mudanças em andamento.)
-- =====================================================================

create table if not exists public.nfse_config (
  id int primary key default 1 check (id = 1),
  ambiente text not null default 'homologacao' check (ambiente in ('homologacao', 'producao')),
  versao_leiaute text not null default '1.01' check (versao_leiaute in ('1.01', '1.02')),
  serie int not null default 1 check (serie between 1 and 49999),
  inscricao_municipal text,
  op_simp_nac text check (op_simp_nac in ('2', '3')),
  reg_ap_trib_sn text check (reg_ap_trib_sn in ('1', '2', '3')),
  reg_esp_trib text not null default '0' check (reg_esp_trib in ('0', '1', '2', '3', '4', '5', '6', '9')),
  c_trib_nac text check (c_trib_nac ~ '^[0-9]{6}$'),
  c_trib_mun text check (c_trib_mun ~ '^[0-9]{3}$'),
  c_nbs text check (c_nbs ~ '^[0-9]{9}$'),
  p_tot_trib_sn numeric(5,2) check (p_tot_trib_sn >= 0 and p_tot_trib_sn < 100),
  ibs_cst text check (ibs_cst ~ '^[0-9]{3}$'),
  ibs_c_class_trib text check (ibs_c_class_trib ~ '^[0-9]{6}$'),
  ibs_c_ind_op text check (ibs_c_ind_op ~ '^[0-9]{6}$'),
  updated_at timestamptz not null default now()
);
insert into public.nfse_config (id) values (1) on conflict (id) do nothing;

create table if not exists public.nfse_certificado (
  id int primary key default 1 check (id = 1),
  conteudo_cifrado text not null,
  titular text not null,
  cnpj text,
  valido_ate timestamptz not null,
  updated_at timestamptz not null default now()
);

create table if not exists public.nfse_numeracao (
  ambiente text not null,
  serie int not null,
  ultimo bigint not null default 0,
  primary key (ambiente, serie)
);

create table if not exists public.notas_fiscais (
  id uuid primary key default gen_random_uuid(),
  -- A nota é documento fiscal: continua guardada mesmo se a OS for excluída.
  os_id uuid references public.ordens_servico(id) on delete set null,
  os_numero int not null,
  ambiente text not null check (ambiente in ('homologacao', 'producao')),
  serie int not null,
  numero_dps bigint not null,
  id_dps text,
  status text not null default 'processando'
    check (status in ('processando', 'autorizada', 'rejeitada', 'cancelada')),
  valor numeric(12,2) not null check (valor > 0),
  descricao text not null,
  competencia date not null,
  tomador_nome text,
  tomador_documento text,
  chave_acesso text unique,
  numero_nfse text,
  motivo text,
  xml_dps text,
  xml_nfse text,
  xml_evento text,
  criado_por uuid references public.profiles(id) on delete set null,
  emitida_em timestamptz,
  cancelada_em timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (ambiente, serie, numero_dps)
);
create index if not exists notas_fiscais_os_idx on public.notas_fiscais (os_id);
-- Uma nota por vez em cada OS: o segundo toque no botão não gera outra nota.
create unique index if not exists notas_fiscais_uma_em_andamento
  on public.notas_fiscais (os_id, ambiente) where status = 'processando';

create or replace trigger trg_nfse_config_updated before update on public.nfse_config
  for each row execute function public.set_updated_at();
create or replace trigger trg_notas_fiscais_updated before update on public.notas_fiscais
  for each row execute function public.set_updated_at();

-- ---- Acesso ----
alter table public.nfse_config enable row level security;
alter table public.nfse_certificado enable row level security;
alter table public.nfse_numeracao enable row level security;
alter table public.notas_fiscais enable row level security;

-- Certificado e numeração: sem nenhuma regra de acesso. Só o servidor chega neles.
revoke all on public.nfse_certificado, public.nfse_numeracao from anon, authenticated;
revoke all on public.nfse_config, public.notas_fiscais from anon, authenticated;
grant select on public.notas_fiscais to authenticated;
grant select, update on public.nfse_config to authenticated;
grant all on public.nfse_certificado, public.nfse_numeracao, public.nfse_config, public.notas_fiscais to service_role;

drop policy if exists nfse_config_select on public.nfse_config;
create policy nfse_config_select on public.nfse_config
  for select to authenticated using (public.pode_operacao_erp());
drop policy if exists nfse_config_update on public.nfse_config;
create policy nfse_config_update on public.nfse_config
  for update to authenticated using (public.is_admin()) with check (public.is_admin());

-- Leitura para admin e atendente; quem grava é só o servidor.
drop policy if exists notas_fiscais_select on public.notas_fiscais;
create policy notas_fiscais_select on public.notas_fiscais
  for select to authenticated using (public.pode_operacao_erp());

-- ---- Reserva o próximo número e impede nota acima do valor da OS ----
create or replace function public.nfse_reservar(
  p_os_id uuid,
  p_valor numeric,
  p_limite numeric,
  p_descricao text,
  p_competencia date,
  p_tomador_nome text,
  p_tomador_documento text,
  p_criado_por uuid
)
returns public.notas_fiscais
language plpgsql
security definer
set search_path = public
as $$
declare
  v_os_numero int;
  v_cfg public.nfse_config;
  v_ja numeric;
  v_numero bigint;
  v_nota public.notas_fiscais;
begin
  select numero into v_os_numero from public.ordens_servico where id = p_os_id for update;
  if not found then raise exception 'Ordem não encontrada.'; end if;

  select * into v_cfg from public.nfse_config where id = 1;

  if exists (select 1 from public.notas_fiscais
             where os_id = p_os_id and ambiente = v_cfg.ambiente and status = 'processando') then
    raise exception 'Já existe uma nota em andamento nesta OS. Toque em Conferir antes de emitir outra.';
  end if;

  select coalesce(sum(valor), 0) into v_ja from public.notas_fiscais
  where os_id = p_os_id and ambiente = v_cfg.ambiente and status = 'autorizada';
  if v_ja + p_valor > p_limite + 0.005 then
    raise exception 'O valor passa do total desta OS. Já emitido: R$ %. Total da OS: R$ %.',
      to_char(v_ja, 'FM999999990.00'), to_char(p_limite, 'FM999999990.00');
  end if;

  insert into public.nfse_numeracao (ambiente, serie, ultimo) values (v_cfg.ambiente, v_cfg.serie, 1)
  on conflict (ambiente, serie) do update set ultimo = public.nfse_numeracao.ultimo + 1
  returning ultimo into v_numero;

  insert into public.notas_fiscais (
    os_id, os_numero, ambiente, serie, numero_dps, valor, descricao, competencia,
    tomador_nome, tomador_documento, criado_por
  ) values (
    p_os_id, v_os_numero, v_cfg.ambiente, v_cfg.serie, v_numero, p_valor, p_descricao, p_competencia,
    p_tomador_nome, p_tomador_documento, p_criado_por
  ) returning * into v_nota;
  return v_nota;
end;
$$;
revoke all on function public.nfse_reservar(uuid, numeric, numeric, text, date, text, text, uuid)
  from public, anon, authenticated;
grant execute on function public.nfse_reservar(uuid, numeric, numeric, text, date, text, text, uuid) to service_role;
