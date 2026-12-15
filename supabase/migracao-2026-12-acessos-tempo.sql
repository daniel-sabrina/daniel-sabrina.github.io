-- Acessos: tempo no site, "última vez visto", parte do site em que a pessoa está agora, por onde andou
-- e, para quem entrou com o Google, a ligação com o perfil (nome e foto aparecem só no painel do dono).
-- registrar_acesso passa a devolver o id da visita; o site avisa o tempo com duracao_acesso.

alter table public.acessos add column if not exists ultimo_em timestamptz;
alter table public.acessos add column if not exists duracao_seg integer not null default 0;
alter table public.acessos add column if not exists secao_atual text;
alter table public.acessos add column if not exists user_id uuid references auth.users on delete set null;
create index if not exists acessos_user_id on public.acessos (user_id);
create index if not exists acessos_ultimo_em on public.acessos (ultimo_em desc);

drop function if exists public.registrar_acesso(text, text, text, text);
create function public.registrar_acesso(p_origem text, p_dominio text, p_dispositivo text, p_visitante text)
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

-- o site manda de tempos em tempos quantos segundos a pessoa está com a página aberta na tela
-- e em que parte do site ela está agora
drop function if exists public.duracao_acesso(bigint, text, integer);
create or replace function public.duracao_acesso(p_id bigint, p_visitante text, p_seg integer, p_secao text default null)
returns void
language sql
security definer
set search_path = public
as $$
  update public.acessos
     set duracao_seg = greatest(duracao_seg, least(greatest(coalesce(p_seg, 0), 0), 21600)),
         secao_atual = coalesce(nullif(left(btrim(regexp_replace(coalesce(p_secao, ''), '[[:cntrl:]<>]', '', 'g')), 60), ''), secao_atual),
         user_id = coalesce(user_id, auth.uid()),
         ultimo_em = now()
   where id = p_id
     and visitante = left(regexp_replace(coalesce(p_visitante, ''), '[^a-zA-Z0-9]', '', 'g'), 24)
     and visitante <> ''
     and criado_em > now() - interval '12 hours';
$$;
revoke all on function public.duracao_acesso(bigint, text, integer, text) from public;
grant execute on function public.duracao_acesso(bigint, text, integer, text) to anon, authenticated;

-- ===== Por onde a pessoa andou no site (seções vistas e ações), ligado à visita =====
create table if not exists public.acessos_eventos (
  id bigint generated always as identity primary key,
  acesso_id bigint not null references public.acessos (id) on delete cascade,
  criado_em timestamptz not null default now(),
  tipo text not null,            -- "viu_agenda", "abriu_opcao", "escolheu_dia", "iniciou_pagamento"…
  detalhe text                   -- ex.: "Filmes", "sex 18/12 · noite" (nunca dados pessoais)
);
create index if not exists acessos_eventos_acesso on public.acessos_eventos (acesso_id);
create index if not exists acessos_eventos_criado_em on public.acessos_eventos (criado_em desc);

alter table public.acessos_eventos enable row level security;
drop policy if exists "acessos_eventos: dono lê" on public.acessos_eventos;
create policy "acessos_eventos: dono lê" on public.acessos_eventos for select using (public.sou_dono());
drop policy if exists "acessos_eventos: dono apaga" on public.acessos_eventos;
create policy "acessos_eventos: dono apaga" on public.acessos_eventos for delete using (public.sou_dono());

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
  if (select count(*) from public.acessos_eventos where acesso_id = p_id) >= 300 then return; end if;
  insert into public.acessos_eventos (acesso_id, tipo, detalhe) values (p_id, v_tipo, nullif(v_detalhe, ''));
  update public.acessos set ultimo_em = now(), user_id = coalesce(user_id, auth.uid()) where id = p_id;
end;
$$;
revoke all on function public.registrar_evento(bigint, text, text, text) from public;
grant execute on function public.registrar_evento(bigint, text, text, text) to anon, authenticated;
