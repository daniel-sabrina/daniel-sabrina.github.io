-- Acessos: tempo que a pessoa ficou no site e "última vez visto" (para a linha do tempo do painel).
-- registrar_acesso passa a devolver o id da visita; o site avisa o tempo com duracao_acesso.

alter table public.acessos add column if not exists ultimo_em timestamptz;
alter table public.acessos add column if not exists duracao_seg integer not null default 0;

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
      update public.acessos set ultimo_em = now() where id = v_id;
      return json_build_object('id', v_id, 'base', v_base);
    end if;
  end if;
  insert into public.acessos (origem, dominio, dispositivo, visitante, ultimo_em)
  values (v_origem, nullif(v_dominio, ''),
          case when p_dispositivo in ('celular', 'pc') then p_dispositivo end,
          nullif(v_visitante, ''), now())
  returning id into v_id;
  return json_build_object('id', v_id, 'base', 0);
end;
$$;
revoke all on function public.registrar_acesso(text, text, text, text) from public;
grant execute on function public.registrar_acesso(text, text, text, text) to anon, authenticated;

-- o site manda de tempos em tempos quantos segundos a pessoa está com a página aberta na tela
create or replace function public.duracao_acesso(p_id bigint, p_visitante text, p_seg integer)
returns void
language sql
security definer
set search_path = public
as $$
  update public.acessos
     set duracao_seg = greatest(duracao_seg, least(greatest(coalesce(p_seg, 0), 0), 21600)),
         ultimo_em = now()
   where id = p_id
     and visitante = left(regexp_replace(coalesce(p_visitante, ''), '[^a-zA-Z0-9]', '', 'g'), 24)
     and visitante <> ''
     and criado_em > now() - interval '12 hours';
$$;
revoke all on function public.duracao_acesso(bigint, text, integer) from public;
grant execute on function public.duracao_acesso(bigint, text, integer) to anon, authenticated;
