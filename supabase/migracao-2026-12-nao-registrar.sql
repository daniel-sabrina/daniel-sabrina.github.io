-- Acessos: o dono nunca entra na contagem e ele escolhe quem mais não deve ser registrado.
-- 1) Lista "não registrar": pessoas com conta (user_id) ou visitantes anônimos (código do navegador).
-- 2) registrar_acesso, duracao_acesso e registrar_evento deixam de gravar visitas do dono,
--    de quem está na lista e de navegadores que já entraram com a conta de um deles.
-- 3) O dono pode ler quem são os donos (para o painel esconder dados antigos deles).
-- Nada é apagado: os dados antigos só somem das contas do painel.

create table if not exists public.acessos_excluidos (
  id bigint generated always as identity primary key,
  criado_em timestamptz not null default now(),
  user_id uuid references auth.users on delete cascade,
  visitante text,
  nome text,
  constraint acessos_excluidos_um check ((user_id is not null) <> (visitante is not null)),
  constraint acessos_excluidos_visitante check (visitante is null or visitante ~ '^[a-zA-Z0-9]{5,24}$')
);
create unique index if not exists acessos_excluidos_user on public.acessos_excluidos (user_id) where user_id is not null;
create unique index if not exists acessos_excluidos_vis on public.acessos_excluidos (visitante) where visitante is not null;
create index if not exists acessos_visitante on public.acessos (visitante);

alter table public.acessos_excluidos enable row level security;
drop policy if exists "acessos_excluidos: dono lê" on public.acessos_excluidos;
create policy "acessos_excluidos: dono lê" on public.acessos_excluidos for select using (public.sou_dono());
drop policy if exists "acessos_excluidos: dono põe" on public.acessos_excluidos;
create policy "acessos_excluidos: dono põe" on public.acessos_excluidos for insert with check (public.sou_dono());
drop policy if exists "acessos_excluidos: dono tira" on public.acessos_excluidos;
create policy "acessos_excluidos: dono tira" on public.acessos_excluidos for delete using (public.sou_dono());

drop policy if exists "admins: dono lê" on public.admins;
create policy "admins: dono lê" on public.admins for select using (public.sou_dono());

-- true quando a visita não deve ser gravada
create or replace function public.acesso_ignorado(p_visitante text)
returns boolean
language sql stable security definer set search_path = public as $$
  with fora as (
    select user_id from public.admins
    union
    select user_id from public.acessos_excluidos where user_id is not null
  )
  select (auth.uid() is not null and auth.uid() in (select user_id from fora))
      or (coalesce(p_visitante, '') <> '' and (
            exists (select 1 from public.acessos_excluidos e where e.visitante is not null and starts_with(p_visitante, e.visitante))
         or exists (select 1 from public.acessos a where a.visitante = p_visitante and a.user_id in (select user_id from fora))
      ));
$$;
revoke all on function public.acesso_ignorado(text) from public, anon, authenticated;

create or replace function public.registrar_acesso(p_origem text, p_dominio text, p_dispositivo text, p_visitante text)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  v_origem text := lower(left(regexp_replace(coalesce(p_origem, ''), '[^a-zA-Z0-9._-]', '', 'g'), 40));
  v_dominio text := lower(left(regexp_replace(coalesce(p_dominio, ''), '[^a-zA-Z0-9.-]', '', 'g'), 80));
  v_visitante text := left(regexp_replace(coalesce(p_visitante, ''), '[^a-zA-Z0-9]', '', 'g'), 24);
  v_id bigint;
  v_base integer := 0;
begin
  if public.acesso_ignorado(v_visitante) then return null; end if;
  if v_origem = '' then v_origem := 'direto'; end if;
  -- o mesmo navegador conta como uma visita só enquanto não ficar 30 minutos sem aparecer
  if v_visitante <> '' then
    select id, duracao_seg into v_id, v_base from public.acessos
    where visitante = v_visitante and coalesce(ultimo_em, criado_em) > now() - interval '30 minutes'
    order by criado_em desc limit 1;
    if v_id is not null then
      update public.acessos set ultimo_em = now(), user_id = coalesce(user_id, auth.uid()) where id = v_id;
      return json_build_object('id', v_id, 'base', v_base);
    end if;
  end if;
  insert into public.acessos (origem, dominio, dispositivo, visitante, ultimo_em, user_id)
  values (v_origem, nullif(v_dominio, ''),
          case when p_dispositivo in ('celular', 'pc') then p_dispositivo end,
          nullif(v_visitante, ''), now(), auth.uid())
  returning id into v_id;
  return json_build_object('id', v_id, 'base', 0);
end;
$$;
revoke all on function public.registrar_acesso(text, text, text, text) from public;
grant execute on function public.registrar_acesso(text, text, text, text) to anon, authenticated;

-- se a pessoa entrou com a conta do dono (ou de alguém da lista) no meio da visita,
-- só liga a visita à conta (o painel esconde) e não grava mais nada
create or replace function public.duracao_acesso(p_id bigint, p_visitante text, p_seg integer, p_secao text default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_visitante text := left(regexp_replace(coalesce(p_visitante, ''), '[^a-zA-Z0-9]', '', 'g'), 24);
begin
  if v_visitante = '' then return; end if;
  if public.acesso_ignorado(v_visitante) then
    update public.acessos set user_id = coalesce(user_id, auth.uid())
     where id = p_id and visitante = v_visitante and criado_em > now() - interval '12 hours';
    return;
  end if;
  update public.acessos
     set duracao_seg = greatest(duracao_seg, least(greatest(coalesce(p_seg, 0), 0), 21600)),
         secao_atual = coalesce(nullif(left(btrim(regexp_replace(coalesce(p_secao, ''), '[[:cntrl:]<>]', '', 'g')), 60), ''), secao_atual),
         user_id = coalesce(user_id, auth.uid()),
         ultimo_em = now()
   where id = p_id
     and visitante = v_visitante
     and criado_em > now() - interval '12 hours';
end;
$$;
revoke all on function public.duracao_acesso(bigint, text, integer, text) from public;
grant execute on function public.duracao_acesso(bigint, text, integer, text) to anon, authenticated;

create or replace function public.registrar_evento(p_id bigint, p_visitante text, p_tipo text, p_detalhe text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_tipo text := lower(left(regexp_replace(coalesce(p_tipo, ''), '[^a-zA-Z_]', '', 'g'), 30));
  v_detalhe text := left(btrim(regexp_replace(coalesce(p_detalhe, ''), '[[:cntrl:]<>]', '', 'g')), 60);
  v_visitante text := left(regexp_replace(coalesce(p_visitante, ''), '[^a-zA-Z0-9]', '', 'g'), 24);
begin
  if v_tipo = '' or v_visitante = '' then return; end if;
  if not exists (select 1 from public.acessos where id = p_id and visitante = v_visitante and criado_em > now() - interval '12 hours') then
    return;
  end if;
  if public.acesso_ignorado(v_visitante) then
    update public.acessos set user_id = coalesce(user_id, auth.uid()) where id = p_id;
    return;
  end if;
  if (select count(*) from public.acessos_eventos where acesso_id = p_id) >= 300 then return; end if;
  insert into public.acessos_eventos (acesso_id, tipo, detalhe) values (p_id, v_tipo, nullif(v_detalhe, ''));
  update public.acessos set ultimo_em = now(), user_id = coalesce(user_id, auth.uid()) where id = p_id;
end;
$$;
revoke all on function public.registrar_evento(bigint, text, text, text) from public;
grant execute on function public.registrar_evento(bigint, text, text, text) to anon, authenticated;
