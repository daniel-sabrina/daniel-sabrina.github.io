-- Pódio completo: a função passa a devolver TODOS que patrocinaram no mês (até 100),
-- em ordem. O site mostra o 1º, 2º e 3º no pódio e o resto (4º, 5º...) na lista embaixo.
-- Rode no Supabase: SQL Editor → New query → cole tudo → Run. Pode rodar mais de uma vez.
create or replace function public.podio(p_mes date default null)
returns table (posicao int, nome text, foto_url text, total numeric)
language sql stable security definer set search_path = public as $$
  with base as (
    select
      coalesce(p.user_id::text, 'livre:' || lower(trim(p.nome_livre))) as chave,
      coalesce(pf.nome, p.nome_livre) as nome,
      coalesce(pf.foto_url, p.foto_livre) as foto_url,
      p.valor
    from public.patrocinios p
    left join public.perfis pf on pf.id = p.user_id
    where p.status = 'pago'
      and date_trunc('month', (coalesce(p.pago_em, p.criado_em) at time zone 'America/Sao_Paulo'))::date
        = date_trunc('month', coalesce(p_mes, (now() at time zone 'America/Sao_Paulo')::date)::timestamp)::date
  )
  select
    (row_number() over (order by sum(valor) desc, max(nome)))::int,
    max(nome),
    max(foto_url),
    case when (select mostrar_valores_podio from public.site where id = 1) then sum(valor) end
  from base
  group by chave
  order by sum(valor) desc, max(nome)
  limit 100;
$$;

grant execute on function public.podio(date) to anon, authenticated;
