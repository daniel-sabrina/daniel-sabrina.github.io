-- Acessos ao site: de onde as pessoas vêm (Cinefy, Instagram, WhatsApp, Google…)
-- O site só grava pela função registrar_acesso (com limpeza dos dados); só o dono lê.

create table if not exists public.acessos (
  id bigint generated always as identity primary key,
  criado_em timestamptz not null default now(),
  origem text not null,          -- nome da origem: "cinefy", "instagram", "direto"…
  dominio text,                  -- domínio de onde veio (para mostrar o ícone)
  dispositivo text,              -- "celular" ou "pc"
  visitante text                 -- código aleatório do navegador (conta pessoas únicas)
);
create index if not exists acessos_criado_em on public.acessos (criado_em desc);

alter table public.acessos enable row level security;
drop policy if exists "acessos: dono lê" on public.acessos;
create policy "acessos: dono lê" on public.acessos for select using (public.sou_dono());
drop policy if exists "acessos: dono apaga" on public.acessos;
create policy "acessos: dono apaga" on public.acessos for delete using (public.sou_dono());

create or replace function public.registrar_acesso(p_origem text, p_dominio text, p_dispositivo text, p_visitante text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_origem text := lower(left(regexp_replace(coalesce(p_origem, ''), '[^a-zA-Z0-9._-]', '', 'g'), 40));
  v_dominio text := lower(left(regexp_replace(coalesce(p_dominio, ''), '[^a-zA-Z0-9.-]', '', 'g'), 80));
  v_visitante text := left(regexp_replace(coalesce(p_visitante, ''), '[^a-zA-Z0-9]', '', 'g'), 24);
begin
  if v_origem = '' then v_origem := 'direto'; end if;
  -- o mesmo navegador conta no máximo uma vez a cada 30 minutos
  if v_visitante <> '' and exists (
    select 1 from public.acessos
    where visitante = v_visitante and criado_em > now() - interval '30 minutes'
  ) then
    return;
  end if;
  insert into public.acessos (origem, dominio, dispositivo, visitante)
  values (v_origem, nullif(v_dominio, ''),
          case when p_dispositivo in ('celular', 'pc') then p_dispositivo end,
          nullif(v_visitante, ''));
end;
$$;

revoke all on function public.registrar_acesso(text, text, text, text) from public;
grant execute on function public.registrar_acesso(text, text, text, text) to anon, authenticated;
