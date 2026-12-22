-- =====================================================================
-- Pódio pelo mês da LIVE: cada patrocínio conta no mês do dia marcado na agenda
-- (antes contava no mês do pagamento). Metas não têm dia de live: seguem no mês do pagamento.
-- Mudou de dia para outro mês: vai junto para o pódio do novo mês. Tirado da agenda (virou saldo):
-- fica cancelado e não conta; o saldo só conta quando for usado num patrocínio novo.
-- Só patrocínios pagos; valor e desempate iguais aos de antes. Ganhos e relatórios não mudam.
-- Rode uma vez no SQL Editor do Supabase. Pode rodar de novo sem problema.
-- =====================================================================
create or replace function public.podio(p_mes date default null)
returns table (posicao int, nome text, foto_url text, total numeric, minutos int)
language sql stable security definer set search_path = public as $$
  with base as (
    select
      coalesce(p.user_id::text, 'livre:' || lower(trim(p.nome_livre))) as chave,
      coalesce(pf.nome, p.nome_livre) as nome,
      coalesce(pf.foto_url, p.foto_livre) as foto_url,
      p.valor,
      coalesce(p.pago_em, p.criado_em) as quando,
      case
        when p.meta_id is not null then 0
        when p.minutos is not null then p.minutos
        else greatest(1, coalesce(p.quantidade, 1)) * case
          when p.categoria_nome ~* 'filme' then 120
          when p.categoria_nome ~* 'anime|desenho' then 25
          when p.categoria_nome ~* 's.rie|dorama' then 45
          else 30 end
      end as min
    from public.patrocinios p
    left join public.perfis pf on pf.id = p.user_id
    where p.status = 'pago'
      -- mês da LIVE (dia marcado); metas não têm dia: mês do pagamento
      and date_trunc('month', coalesce(p.data::timestamp, coalesce(p.pago_em, p.criado_em) at time zone 'America/Sao_Paulo'))::date
        = date_trunc('month', coalesce(p_mes, (now() at time zone 'America/Sao_Paulo')::date)::timestamp)::date
  ), soma as (
    select chave, max(nome) as nome, max(foto_url) as foto_url,
      sum(valor) as valor, sum(min)::int as min, max(quando) as quando
    from base group by chave
  )
  select
    (row_number() over (order by valor desc, quando asc, nome))::int,
    nome,
    foto_url,
    case when (select mostrar_valores_podio from public.site where id = 1) then valor end,
    min
  from soma
  order by valor desc, quando asc, nome
  limit 100;
$$;
grant execute on function public.podio(date) to anon, authenticated;
