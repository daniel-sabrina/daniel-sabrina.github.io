-- Temporada e episódio inicial de cada patrocínio (séries, animes, desenhos)
alter table public.patrocinios add column if not exists temporada int check (temporada between 0 and 300);
alter table public.patrocinios add column if not exists ep_inicio int check (ep_inicio between 1 and 10000);

create or replace view public.agenda_publica as
select
  p.id, p.data, p.periodo, p.titulo, p.capa_url, p.quantidade, p.opcao_rotulo,
  p.categoria_nome, c.imagem_url as categoria_imagem, p.status,
  case when p.status = 'pago' then coalesce(pf.nome, p.nome_livre) end as patrocinador_nome,
  case when p.status = 'pago' then coalesce(pf.foto_url, p.foto_livre) end as patrocinador_foto,
  p.temporada, p.ep_inicio
from public.patrocinios p
left join public.perfis pf on pf.id = p.user_id
left join public.categorias c on c.id = p.categoria_id
where p.data is not null
  and (p.status = 'pago'
       or (p.status = 'pendente'
           and p.criado_em > now() - make_interval(mins => (select minutos_reserva from public.site where id = 1))));
