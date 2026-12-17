-- Troca de título e saldo.
-- * Quem patrocinou pode trocar o título por outro do MESMO tipo, até o fim do dia anterior à live
--   (o dono pode antecipar o prazo em horas e ligar/desligar as trocas na aba Site).
-- * Se o título novo for mais barato, a diferença vira SALDO da pessoa, descontado no próximo patrocínio.
-- * A troca é feita só pela função do servidor "trocar-patrocinio" (confere dono do patrocínio, prazo,
--   tipo, preço e máximo de episódios do período); o navegador não grava nada direto.
-- Rode uma vez no Supabase → SQL Editor. Pode rodar de novo sem problema.

alter table public.site add column if not exists troca_ativa boolean not null default true;
alter table public.site add column if not exists troca_horas_antes int not null default 0;
alter table public.site drop constraint if exists site_troca_horas_antes_check;
alter table public.site add constraint site_troca_horas_antes_check check (troca_horas_antes between 0 and 168);

-- quanto do saldo foi usado em cada patrocínio (o Mercado Pago cobra valor - saldo_usado)
alter table public.patrocinios add column if not exists saldo_usado numeric(10,2) not null default 0;
alter table public.patrocinios drop constraint if exists patrocinios_saldo_usado_check;
alter table public.patrocinios add constraint patrocinios_saldo_usado_check check (saldo_usado >= 0 and saldo_usado <= valor);

-- créditos de saldo (sobra de uma troca por um título mais barato)
create table if not exists public.saldo_creditos (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users on delete cascade,
  valor numeric(10,2) not null check (valor > 0),
  patrocinio_id uuid references public.patrocinios on delete set null,
  motivo text,
  criado_em timestamptz not null default now()
);
create index if not exists saldo_creditos_user on public.saldo_creditos (user_id);

-- histórico de trocas
create table if not exists public.trocas_patrocinio (
  id bigint generated always as identity primary key,
  patrocinio_id uuid references public.patrocinios on delete cascade,
  user_id uuid references auth.users on delete set null,
  criado_em timestamptz not null default now(),
  de_titulo text, de_capa text, de_valor numeric(10,2), de_minutos int, de_quantidade int, de_opcao text,
  para_titulo text, para_capa text, para_valor numeric(10,2), para_minutos int, para_quantidade int, para_opcao text,
  credito numeric(10,2) not null default 0
);
create index if not exists trocas_patrocinio_p on public.trocas_patrocinio (patrocinio_id);
create index if not exists trocas_patrocinio_criado on public.trocas_patrocinio (criado_em desc);

alter table public.saldo_creditos enable row level security;
drop policy if exists "saldo_creditos: dono e a pessoa leem" on public.saldo_creditos;
create policy "saldo_creditos: dono e a pessoa leem" on public.saldo_creditos for select using (user_id = auth.uid() or public.sou_dono());
alter table public.trocas_patrocinio enable row level security;
drop policy if exists "trocas: dono e a pessoa leem" on public.trocas_patrocinio;
create policy "trocas: dono e a pessoa leem" on public.trocas_patrocinio for select using (user_id = auth.uid() or public.sou_dono());

-- saldo de uma pessoa: créditos menos o que já foi usado em patrocínios pagos ou reservas em andamento
create or replace function public.saldo_de(p_user uuid, p_excluir uuid default null)
returns numeric
language sql stable security definer set search_path = public as $$
  select greatest(0,
    coalesce((select sum(valor) from public.saldo_creditos where user_id = p_user), 0)
    - coalesce((select sum(saldo_usado) from public.patrocinios
                 where user_id = p_user and saldo_usado > 0 and (p_excluir is null or id <> p_excluir)
                   and (status in ('pago', 'conflito')
                        or (status = 'pendente' and criado_em > now() - make_interval(mins => coalesce((select minutos_reserva from public.site where id = 1), 30))))), 0));
$$;
revoke all on function public.saldo_de(uuid, uuid) from public, anon, authenticated;

create or replace function public.meu_saldo()
returns numeric
language sql stable security definer set search_path = public as $$
  select case when auth.uid() is null then 0 else public.saldo_de(auth.uid()) end;
$$;
revoke all on function public.meu_saldo() from public;
grant execute on function public.meu_saldo() to authenticated;

-- só o dono: saldo de cada pessoa que tem algum crédito
create or replace function public.saldos_contas()
returns table (user_id uuid, saldo numeric, creditos numeric)
language sql stable security definer set search_path = public as $$
  select c.user_id, public.saldo_de(c.user_id), sum(c.valor)
  from public.saldo_creditos c
  where public.sou_dono()
  group by c.user_id;
$$;
revoke all on function public.saldos_contas() from public;
grant execute on function public.saldos_contas() to authenticated;

-- o banco confere o saldo usado, com trava por pessoa (dois pedidos ao mesmo tempo não gastam o mesmo saldo)
create or replace function public.conferir_saldo_usado() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if coalesce(new.saldo_usado, 0) <= 0 then return new; end if;
  if tg_op = 'UPDATE' and coalesce(new.saldo_usado, 0) <= coalesce(old.saldo_usado, 0) then return new; end if;
  if new.user_id is null then raise exception 'SALDO_INSUFICIENTE' using errcode = 'P0001'; end if;
  perform pg_advisory_xact_lock(hashtext('saldo:' || new.user_id::text));
  if new.saldo_usado > public.saldo_de(new.user_id, new.id) + 0.001 then
    raise exception 'SALDO_INSUFICIENTE' using errcode = 'P0001';
  end if;
  return new;
end $$;
drop trigger if exists patrocinios_conferir_saldo on public.patrocinios;
create trigger patrocinios_conferir_saldo before insert or update of saldo_usado on public.patrocinios
  for each row execute function public.conferir_saldo_usado();
