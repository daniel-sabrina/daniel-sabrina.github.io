-- Tempo disponível por período: vários patrocínios no mesmo período enquanto houver tempo.
-- Rode uma vez no Supabase → SQL Editor. Pode rodar de novo sem problema.
--
-- O que muda:
--  * cada patrocínio guarda quantos minutos usa (patrocinios.minutos);
--  * o tempo do período (disponibilidade.max_horas, ou o padrão site.max_horas_dia) passa a ser
--    dividido entre os patrocínios; sem tempo definido, continua um patrocínio por período;
--  * o banco confere o tempo em toda reserva e pagamento (gatilho abaixo), com trava, para dois
--    pedidos ao mesmo tempo nunca passarem do limite;
--  * sai a regra antiga "um patrocínio pago por período" (índice único).

alter table public.patrocinios add column if not exists minutos int check (minutos >= 0);

-- horas com minutos quebrados (ex.: 3h20 = 3,3333 h)
alter table public.disponibilidade alter column max_horas type numeric(7,4);
alter table public.site alter column max_horas_dia type numeric(7,4);

-- minutos dos patrocínios que já existem: duração da faixa de preço × quantidade (ou 60 min)
update public.patrocinios p set minutos = greatest(1, coalesce(p.quantidade, 1)) * coalesce((
    select nullif(o->>'minutos', '')::int
    from public.categorias c cross join lateral jsonb_array_elements(c.opcoes) o
    where c.id = p.categoria_id and o->>'rotulo' = p.opcao_rotulo
    limit 1), 60)
where p.minutos is null and p.data is not null;

drop index if exists public.patrocinios_horario_pago;
create index if not exists patrocinios_horario on public.patrocinios (data, periodo);

create or replace function public.conferir_tempo_horario() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_disp public.disponibilidade%rowtype;
  v_cap int;
  v_usado int;
  v_n int;
  v_reserva int;
begin
  if new.data is null or new.periodo is null or new.status not in ('pendente', 'pago') then
    return new;
  end if;
  -- mudança que não pede mais tempo (ex.: o dono corrigindo o título): segue
  if tg_op = 'UPDATE' and old.status in ('pendente', 'pago') and old.data = new.data and old.periodo = new.periodo
     and coalesce(new.minutos, 0) <= coalesce(old.minutos, 0)
     and (old.status = new.status or (old.status = 'pendente' and new.status = 'pago'
          and old.criado_em > now() - make_interval(mins => coalesce((select minutos_reserva from public.site where id = 1), 30)))) then
    return new;
  end if;
  -- o dono lançando à mão no painel pode passar do limite
  if public.sou_dono() then
    return new;
  end if;

  -- trava o período: dois pedidos ao mesmo tempo esperam um pelo outro
  perform pg_advisory_xact_lock(hashtext('horario:' || new.data::text || ':' || new.periodo));

  select * into v_disp from public.disponibilidade where data = new.data and periodo = new.periodo;
  select minutos_reserva into v_reserva from public.site where id = 1;
  select coalesce(sum(coalesce(minutos, 0)), 0), count(*) into v_usado, v_n
  from public.patrocinios
  where data = new.data and periodo = new.periodo and id <> new.id
    and (status = 'pago' or (status = 'pendente' and criado_em > now() - make_interval(mins => coalesce(v_reserva, 30))));

  v_cap := round(coalesce(v_disp.max_horas, (select max_horas_dia from public.site where id = 1)) * 60);
  if v_cap is null then
    if v_n > 0 then
      raise exception 'HORARIO_OCUPADO' using errcode = 'P0001';
    end if;
  elsif v_usado + coalesce(new.minutos, 0) > v_cap then
    raise exception 'TEMPO_ESGOTADO:%', greatest(v_cap - v_usado, 0) using errcode = 'P0001';
  end if;
  return new;
end $$;

drop trigger if exists patrocinios_conferir_tempo on public.patrocinios;
create trigger patrocinios_conferir_tempo before insert or update on public.patrocinios
  for each row execute function public.conferir_tempo_horario();

-- agenda pública passa a dizer quantos minutos cada patrocínio usa
create or replace view public.agenda_publica as
select
  p.id, p.data, p.periodo, p.titulo, p.capa_url, p.quantidade, p.opcao_rotulo,
  p.categoria_nome, c.imagem_url as categoria_imagem, p.status,
  case when p.status = 'pago' then coalesce(pf.nome, p.nome_livre) end as patrocinador_nome,
  case when p.status = 'pago' then coalesce(pf.foto_url, p.foto_livre) end as patrocinador_foto,
  p.temporada, p.ep_inicio, p.minutos
from public.patrocinios p
left join public.perfis pf on pf.id = p.user_id
left join public.categorias c on c.id = p.categoria_id
where p.data is not null
  and (p.status = 'pago'
       or (p.status = 'pendente'
           and p.criado_em > now() - make_interval(mins => (select minutos_reserva from public.site where id = 1))));
grant select on public.agenda_publica to anon, authenticated;
