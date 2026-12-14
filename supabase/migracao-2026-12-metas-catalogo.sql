-- Metas ligadas ao catálogo: série inteira ou uma temporada, com o total de episódios.
alter table public.metas add column if not exists tmdb_id int;
alter table public.metas add column if not exists midia text check (midia in ('tv', 'movie'));
alter table public.metas add column if not exists temporada int check (temporada between 0 and 300);
alter table public.metas add column if not exists episodios int check (episodios between 1 and 10000);

drop view if exists public.metas_publicas;
create view public.metas_publicas as
select
  m.*,
  coalesce((select sum(p.valor) from public.patrocinios p where p.meta_id = m.id and p.status = 'pago'), 0) as arrecadado,
  (select count(distinct coalesce(p.user_id::text, lower(p.nome_livre)))
     from public.patrocinios p where p.meta_id = m.id and p.status = 'pago') as apoiadores
from public.metas m;
grant select on public.metas_publicas to anon, authenticated;
