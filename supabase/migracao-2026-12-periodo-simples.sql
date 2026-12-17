-- Períodos simples: Manhã, Tarde e Noite, UM patrocínio por período, sem "tempo por período".
-- E o preço do desenho curto (episódio com menos de 15 min = metade do preço do anime).
-- Rode uma vez no Supabase → SQL Editor. Pode rodar de novo sem problema.
--
-- O que muda:
--  * a trava do banco (gatilho conferir_tempo_horario) deixa de olhar o tempo: cada período liberado
--    recebe um patrocínio; o segundo pedido no mesmo período é recusado (HORARIO_OCUPADO), com trava,
--    para dois pedidos ao mesmo tempo nunca passarem. Trocar o título no mesmo período continua liberado.
--  * os patrocínios que já existem não mudam (se um período já tinha mais de um, eles continuam).
--  * o tempo antigo (disponibilidade.max_horas e site.max_horas_dia) não é mais usado; os valores
--    ficam guardados, sem efeito. O máximo de episódios do período (max_eps) continua.
--  * categorias.regra_curto: no tipo Desenhos, { "ate_min": 15, "pct": 50 } = episódio com menos de
--    15 min custa 50% do preço por episódio do Anime. Editável no painel (Tipos e preços).

create or replace function public.conferir_tempo_horario() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_n int;
  v_reserva int;
begin
  if new.data is null or new.periodo is null or new.status not in ('pendente', 'pago') then
    return new;
  end if;
  -- mesmo período de antes (ex.: trocar o título, o dono corrigindo, reserva sendo paga a tempo): segue
  if tg_op = 'UPDATE' and old.status in ('pendente', 'pago') and old.data = new.data and old.periodo = new.periodo
     and (old.status = new.status or (old.status = 'pendente' and new.status = 'pago'
          and old.criado_em > now() - make_interval(mins => coalesce((select minutos_reserva from public.site where id = 1), 30)))) then
    return new;
  end if;
  -- o dono lançando à mão no painel pode pôr mais de um
  if public.sou_dono() then
    return new;
  end if;

  -- trava o período: dois pedidos ao mesmo tempo esperam um pelo outro
  perform pg_advisory_xact_lock(hashtext('horario:' || new.data::text || ':' || new.periodo));

  select minutos_reserva into v_reserva from public.site where id = 1;
  select count(*) into v_n
  from public.patrocinios
  where data = new.data and periodo = new.periodo and id <> new.id
    and (status = 'pago' or (status = 'pendente' and criado_em > now() - make_interval(mins => coalesce(v_reserva, 30))));
  if v_n > 0 then
    raise exception 'HORARIO_OCUPADO' using errcode = 'P0001';
  end if;
  return new;
end $$;

drop trigger if exists patrocinios_conferir_tempo on public.patrocinios;
create trigger patrocinios_conferir_tempo before insert or update on public.patrocinios
  for each row execute function public.conferir_tempo_horario();

-- Desenho curto
alter table public.categorias add column if not exists regra_curto jsonb;
update public.categorias set regra_curto = '{"ate_min": 15, "pct": 50}'::jsonb
where regra_curto is null
  and translate(lower(nome), 'áàâãéêíóôõúç', 'aaaaeeiooouc') like '%desenho%';
