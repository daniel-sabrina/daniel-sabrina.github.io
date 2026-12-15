-- Quem apoiou cada meta (nome e foto, como já aparece na agenda e no pódio).
-- O valor de cada pessoa só aparece se o dono ligou "Mostrar valores no pódio".
create or replace function public.apoiadores_metas()
returns table (meta_id uuid, nome text, foto_url text, total numeric, ordem int)
language sql stable security definer set search_path = public as $$
  with base as (
    select p.meta_id,
      coalesce(p.user_id::text, 'livre:' || lower(trim(p.nome_livre))) as chave,
      coalesce(pf.nome, p.nome_livre) as nome,
      coalesce(pf.foto_url, p.foto_livre) as foto_url,
      p.valor
    from public.patrocinios p
    left join public.perfis pf on pf.id = p.user_id
    where p.status = 'pago' and p.meta_id is not null
  ), soma as (
    select meta_id, chave, max(nome) as nome, max(foto_url) as foto_url, sum(valor) as total
    from base group by meta_id, chave
  )
  select meta_id, nome, foto_url,
    case when (select mostrar_valores_podio from public.site where id = 1) then total end,
    (row_number() over (partition by meta_id order by total desc, nome))::int
  from soma
  order by meta_id, total desc, nome;
$$;
grant execute on function public.apoiadores_metas() to anon, authenticated;
