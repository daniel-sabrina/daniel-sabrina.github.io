-- Pódio por HORAS de conteúdo: sobe quem patrocinou mais tempo de filme/episódios no mês.
-- Empate: quem pagou mais; depois, quem chegou primeiro a esse total.
-- Patrocínio sem minutos guardados (ex.: lançado à mão antes) usa a duração padrão do tipo:
-- filme 2h, série/dorama 45 min por episódio, anime/desenho 25 min por episódio.
-- Apoio a meta coletiva não tem horas (conta 0 h, mas a pessoa aparece na lista).
-- Rode no Supabase: SQL Editor → New query → cole tudo → Run. Pode rodar mais de uma vez.

drop function if exists public.podio(date);

create function public.podio(p_mes date default null)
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
      and date_trunc('month', (coalesce(p.pago_em, p.criado_em) at time zone 'America/Sao_Paulo'))::date
        = date_trunc('month', coalesce(p_mes, (now() at time zone 'America/Sao_Paulo')::date)::timestamp)::date
  ), soma as (
    select chave, max(nome) as nome, max(foto_url) as foto_url,
      sum(valor) as valor, sum(min)::int as min, max(quando) as quando
    from base group by chave
  )
  select
    (row_number() over (order by min desc, valor desc, quando asc, nome))::int,
    nome,
    foto_url,
    case when (select mostrar_valores_podio from public.site where id = 1) then valor end,
    min
  from soma
  order by min desc, valor desc, quando asc, nome
  limit 100;
$$;

grant execute on function public.podio(date) to anon, authenticated;
