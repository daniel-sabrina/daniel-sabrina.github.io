-- =====================================================================
-- Classificação indicativa e filtro de conteúdo (nudez e terror muito pesado).
-- Rode uma vez no SQL Editor do Supabase. Pode rodar de novo sem problema.
-- Depois de rodar, o filtro já liga com o padrão: só 18 proibido, nudez e terror muito pesado
-- bloqueados, título sem classificação permitido
-- e pedido fora do catálogo (título digitado) bloqueado. Mude no painel → Classificação.
-- Não altera nem cancela nenhum patrocínio já feito.
-- =====================================================================
alter table public.site add column if not exists filtro_conteudo jsonb not null
  default '{"proibidas": [18], "nudez": true, "terror": true, "sem_classificacao": "permitir", "fora_catalogo": "proibir", "excecoes": []}'::jsonb;

-- de que título do catálogo é cada patrocínio (os antigos ficam vazios)
alter table public.patrocinios add column if not exists catalogo_id int;
alter table public.patrocinios add column if not exists catalogo_midia text check (catalogo_midia in ('tv', 'movie'));
alter table public.patrocinios add column if not exists classificacao smallint;

-- a agenda passa a mostrar a classificação
create or replace view public.agenda_publica as
select
  p.id, p.data, p.periodo, p.titulo, p.capa_url, p.quantidade, p.opcao_rotulo,
  p.categoria_nome, c.imagem_url as categoria_imagem, p.status,
  case when p.status = 'pago' then coalesce(pf.nome, p.nome_livre) end as patrocinador_nome,
  case when p.status = 'pago' then coalesce(pf.foto_url, p.foto_livre) end as patrocinador_foto,
  p.temporada, p.ep_inicio, p.minutos, p.classificacao
from public.patrocinios p
left join public.perfis pf on pf.id = p.user_id
left join public.categorias c on c.id = p.categoria_id
where p.data is not null
  and (p.status = 'pago'
       or (p.status = 'pendente'
           and p.criado_em > now() - make_interval(mins => (select minutos_reserva from public.site where id = 1))));
