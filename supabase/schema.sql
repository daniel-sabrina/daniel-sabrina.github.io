-- =====================================================================
--  Site de patrocínios — estrutura do banco (Supabase / Postgres)
--  Cole este arquivo inteiro em: Supabase → SQL Editor → New query → Run
--  Pode rodar de novo sem medo: ele só cria o que ainda não existe.
-- =====================================================================

-- ---------- Configurações gerais do site (uma linha só) ----------
create table if not exists public.site (
  id int primary key default 1 check (id = 1),
  nome text not null default 'Daniel e Sabrina',
  descricao text default 'Filmes, séries, animes e desenhos ao vivo, escolhidos por vocês.',
  avatar_url text,
  twitch_url text,
  mostrar_valores_podio boolean not null default false,
  minutos_reserva int not null default 30
);
insert into public.site (id) values (1) on conflict do nothing;

-- ---------- Donos do site (quem acessa o painel) ----------
create table if not exists public.admins (
  user_id uuid primary key references auth.users on delete cascade
);

create or replace function public.sou_dono() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.admins where user_id = auth.uid());
$$;

-- ---------- Perfis (nome e foto de quem patrocina) ----------
create table if not exists public.perfis (
  id uuid primary key references auth.users on delete cascade,
  nome text not null default '',
  foto_url text,
  confirmado boolean not null default false,
  criado_em timestamptz not null default now()
);

create or replace function public.criar_perfil() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.perfis (id, nome, foto_url)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'full_name', new.raw_user_meta_data->>'name', split_part(new.email, '@', 1)),
    coalesce(new.raw_user_meta_data->>'avatar_url', new.raw_user_meta_data->>'picture')
  )
  on conflict (id) do nothing;
  return new;
end $$;

drop trigger if exists ao_criar_usuario on auth.users;
create trigger ao_criar_usuario after insert on auth.users
  for each row execute function public.criar_perfil();

-- ---------- Tipos de patrocínio (Filme, Série, Anime...) ----------
-- opcoes: lista de preços, ex.: [{"rotulo":"Até 2h","valor":30},{"rotulo":"De 2h a 2h30","valor":35}]
create table if not exists public.categorias (
  id uuid primary key default gen_random_uuid(),
  nome text not null,
  descricao text,
  imagem_url text,
  opcoes jsonb not null default '[]',
  usa_quantidade boolean not null default false,
  rotulo_quantidade text not null default 'episódios',
  max_quantidade int not null default 10,
  pede_titulo boolean not null default true,
  dica_titulo text,
  ativo boolean not null default true,
  ordem int not null default 0
);

-- ---------- Metas coletivas (temporada ou série inteira) ----------
create table if not exists public.metas (
  id uuid primary key default gen_random_uuid(),
  titulo text not null,
  descricao text,
  imagem_url text,
  valor_meta numeric(10,2) not null check (valor_meta > 0),
  valor_minimo numeric(10,2) not null default 1,
  ativo boolean not null default true,
  ordem int not null default 0,
  criado_em timestamptz not null default now()
);

-- ---------- Dias e períodos liberados pelo dono ----------
create table if not exists public.disponibilidade (
  data date not null,
  periodo text not null check (periodo in ('manha', 'tarde', 'noite')),
  primary key (data, periodo)
);

-- ---------- Patrocínios ----------
create table if not exists public.patrocinios (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users on delete set null,
  nome_livre text,             -- para patrocínios lançados à mão no painel
  foto_livre text,
  categoria_id uuid references public.categorias on delete set null,
  meta_id uuid references public.metas on delete set null,
  categoria_nome text,
  opcao_rotulo text,
  quantidade int not null default 1,
  valor numeric(10,2) not null check (valor >= 0),
  titulo text,
  capa_url text,
  mensagem text,
  data date,
  periodo text check (periodo in ('manha', 'tarde', 'noite')),
  status text not null default 'pendente'
    check (status in ('pendente', 'pago', 'cancelado', 'conflito')),
  mp_preference_id text,
  mp_payment_id text,
  metodo text,
  criado_em timestamptz not null default now(),
  pago_em timestamptz
);

-- Um horário só pode ter um patrocínio pago
create unique index if not exists patrocinios_horario_pago
  on public.patrocinios (data, periodo) where status = 'pago' and data is not null;
create index if not exists patrocinios_data on public.patrocinios (data);
create index if not exists patrocinios_meta on public.patrocinios (meta_id);

-- ---------- Visões públicas (só o que pode aparecer no site) ----------
create or replace view public.agenda_publica as
select
  p.id, p.data, p.periodo, p.titulo, p.capa_url, p.quantidade, p.opcao_rotulo,
  p.categoria_nome, c.imagem_url as categoria_imagem, p.status,
  case when p.status = 'pago' then coalesce(pf.nome, p.nome_livre) end as patrocinador_nome,
  case when p.status = 'pago' then coalesce(pf.foto_url, p.foto_livre) end as patrocinador_foto
from public.patrocinios p
left join public.perfis pf on pf.id = p.user_id
left join public.categorias c on c.id = p.categoria_id
where p.data is not null
  and (p.status = 'pago'
       or (p.status = 'pendente'
           and p.criado_em > now() - make_interval(mins => (select minutos_reserva from public.site where id = 1))));

create or replace view public.metas_publicas as
select
  m.*,
  coalesce((select sum(p.valor) from public.patrocinios p where p.meta_id = m.id and p.status = 'pago'), 0) as arrecadado,
  (select count(distinct coalesce(p.user_id::text, lower(p.nome_livre)))
     from public.patrocinios p where p.meta_id = m.id and p.status = 'pago') as apoiadores
from public.metas m;

-- ---------- Pódio do mês ----------
-- pódio por preço, no mês da live (ver migracao-2026-12-podio-mes-live.sql)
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

-- ---------- Regras de acesso (RLS) ----------
alter table public.site enable row level security;
alter table public.admins enable row level security;
alter table public.perfis enable row level security;
alter table public.categorias enable row level security;
alter table public.metas enable row level security;
alter table public.disponibilidade enable row level security;
alter table public.patrocinios enable row level security;

drop policy if exists "site: todos leem" on public.site;
create policy "site: todos leem" on public.site for select using (true);
drop policy if exists "site: dono edita" on public.site;
create policy "site: dono edita" on public.site for update using (public.sou_dono());

drop policy if exists "perfis: todos leem" on public.perfis;
create policy "perfis: todos leem" on public.perfis for select using (true);
drop policy if exists "perfis: dono do perfil edita" on public.perfis;
create policy "perfis: dono do perfil edita" on public.perfis for update
  using (id = auth.uid()) with check (id = auth.uid());

drop policy if exists "categorias: todos leem" on public.categorias;
create policy "categorias: todos leem" on public.categorias for select using (true);
drop policy if exists "categorias: dono edita" on public.categorias;
create policy "categorias: dono edita" on public.categorias for all
  using (public.sou_dono()) with check (public.sou_dono());

drop policy if exists "metas: todos leem" on public.metas;
create policy "metas: todos leem" on public.metas for select using (true);
drop policy if exists "metas: dono edita" on public.metas;
create policy "metas: dono edita" on public.metas for all
  using (public.sou_dono()) with check (public.sou_dono());

drop policy if exists "disponibilidade: todos leem" on public.disponibilidade;
create policy "disponibilidade: todos leem" on public.disponibilidade for select using (true);
drop policy if exists "disponibilidade: dono edita" on public.disponibilidade;
create policy "disponibilidade: dono edita" on public.disponibilidade for all
  using (public.sou_dono()) with check (public.sou_dono());

-- Patrocínios: cada um vê os seus; o dono vê e edita todos.
-- Quem cria o patrocínio é a função "criar-pagamento", com a chave de servidor.
drop policy if exists "patrocinios: ver os meus" on public.patrocinios;
create policy "patrocinios: ver os meus" on public.patrocinios for select
  using (user_id = auth.uid() or public.sou_dono());
drop policy if exists "patrocinios: dono edita" on public.patrocinios;
create policy "patrocinios: dono edita" on public.patrocinios for all
  using (public.sou_dono()) with check (public.sou_dono());

grant select on public.agenda_publica, public.metas_publicas to anon, authenticated;
grant execute on function public.podio(date), public.sou_dono() to anon, authenticated;

-- ---------- Armazenamento de imagens ----------
insert into storage.buckets (id, name, public) values ('imagens', 'imagens', true)
  on conflict (id) do nothing;
insert into storage.buckets (id, name, public) values ('avatares', 'avatares', true)
  on conflict (id) do nothing;

drop policy if exists "imagens: dono envia" on storage.objects;
create policy "imagens: dono envia" on storage.objects for insert to authenticated
  with check (bucket_id = 'imagens' and public.sou_dono());
drop policy if exists "imagens: dono troca" on storage.objects;
create policy "imagens: dono troca" on storage.objects for update to authenticated
  using (bucket_id = 'imagens' and public.sou_dono());
drop policy if exists "imagens: dono apaga" on storage.objects;
create policy "imagens: dono apaga" on storage.objects for delete to authenticated
  using (bucket_id = 'imagens' and public.sou_dono());

drop policy if exists "avatares: envia a própria" on storage.objects;
create policy "avatares: envia a própria" on storage.objects for insert to authenticated
  with check (bucket_id = 'avatares' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "avatares: troca a própria" on storage.objects;
create policy "avatares: troca a própria" on storage.objects for update to authenticated
  using (bucket_id = 'avatares' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "avatares: apaga a própria" on storage.objects;
create policy "avatares: apaga a própria" on storage.objects for delete to authenticated
  using (bucket_id = 'avatares' and (storage.foldername(name))[1] = auth.uid()::text);

-- ---------- Dados iniciais (só entram se as tabelas estiverem vazias) ----------
insert into public.categorias (nome, descricao, imagem_url, opcoes, usa_quantidade, rotulo_quantidade, max_quantidade, dica_titulo, ordem)
select * from (values
  ('Filmes', 'O preço depende da duração do filme.', 'img/categorias/filme.svg',
   '[{"rotulo":"Até 2h","valor":30},{"rotulo":"De 2h a 2h30","valor":35},{"rotulo":"De 2h30 a 3h","valor":40},{"rotulo":"3h ou mais","valor":45}]'::jsonb,
   false, 'filmes', 1, 'Nome do filme', 1),
  ('Séries', 'Preço por episódio. Escolha quantos episódios quer patrocinar.', 'img/categorias/serie.svg',
   '[{"rotulo":"Episódio de até 45 min","valor":15},{"rotulo":"Episódio acima de 45 min","valor":20}]'::jsonb,
   true, 'episódios', 6, 'Nome da série e temporada', 2),
  ('Animes', 'R$ 5 por episódio de 25 min. Episódio duplo conta como 2, triplo como 3.', 'img/categorias/anime.svg',
   '[{"rotulo":"Episódio de até 25 min","valor":5}]'::jsonb,
   true, 'episódios', 12, 'Nome do anime e a partir de qual episódio', 3),
  ('Desenhos', 'Preço por episódio de desenho.', 'img/categorias/desenho.svg',
   '[{"rotulo":"Episódio de até 25 min","valor":5}]'::jsonb,
   true, 'episódios', 12, 'Nome do desenho', 4),
  ('Memes', 'Um bloco de vídeos e memes escolhidos por você.', 'img/categorias/memes.svg',
   '[{"rotulo":"Bloco de 30 min","valor":10}]'::jsonb,
   false, 'blocos', 1, 'Tema ou link da playlist', 5)
) v
where not exists (select 1 from public.categorias);

insert into public.metas (titulo, descricao, imagem_url, valor_meta, ordem)
select 'Dragon Ball (clássico)', 'Total: 153 episódios. Quando a meta fechar, a gente assiste tudo ao vivo!', 'img/meta.svg', 700, 1
where not exists (select 1 from public.metas);
-- Limites por sessão (episódios e horas), padrão para todos os dias e por dia/período,
-- e correção do envio de fotos (o Storage precisa de permissão de leitura para gravar).
alter table public.site add column if not exists max_eps_dia int check (max_eps_dia > 0);
alter table public.site add column if not exists max_horas_dia numeric(4,2) check (max_horas_dia > 0);
alter table public.disponibilidade add column if not exists max_eps int check (max_eps > 0);
alter table public.disponibilidade add column if not exists max_horas numeric(4,2) check (max_horas > 0);

drop policy if exists "imagens: dono vê" on storage.objects;
create policy "imagens: dono vê" on storage.objects for select to authenticated
  using (bucket_id = 'imagens' and public.sou_dono());
drop policy if exists "avatares: vê a própria" on storage.objects;
create policy "avatares: vê a própria" on storage.objects for select to authenticated
  using (bucket_id = 'avatares' and (storage.foldername(name))[1] = auth.uid()::text);

-- Duração (minutos) de cada faixa de preço, para o limite de horas
update public.categorias set opcoes = (
  select jsonb_agg(o || jsonb_build_object('minutos', case
    when o->>'rotulo' ilike 'Até 2h%' then 120
    when o->>'rotulo' ilike 'De 2h a 2h30%' then 150
    when o->>'rotulo' ilike 'De 2h30 a 3h%' then 180
    when o->>'rotulo' ilike '3h ou mais%' then 240
    when o->>'rotulo' ilike '%até 45 min%' then 45
    when o->>'rotulo' ilike '%acima de 45 min%' then 60
    when o->>'rotulo' ilike '%25 min%' then 25
    when o->>'rotulo' ilike '%30 min%' then 30
    else null end))
  from jsonb_array_elements(opcoes) o)
where not exists (select 1 from jsonb_array_elements(opcoes) o where o ? 'minutos');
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

-- ===== migracao-2026-12-acessos.sql =====
-- Acessos ao site: de onde as pessoas vêm (Cinefy, Instagram, WhatsApp, Google…)
-- O site só grava pela função registrar_acesso (com limpeza dos dados); só o dono lê.

create table if not exists public.acessos (
  id bigint generated always as identity primary key,
  criado_em timestamptz not null default now(),
  origem text not null,          -- nome da origem: "cinefy", "instagram", "direto"…
  dominio text,                  -- domínio de onde veio (para mostrar o ícone)
  dispositivo text,              -- "celular" ou "pc"
  visitante text                 -- código aleatório do navegador (conta pessoas únicas)
);
create index if not exists acessos_criado_em on public.acessos (criado_em desc);

alter table public.acessos enable row level security;
drop policy if exists "acessos: dono lê" on public.acessos;
create policy "acessos: dono lê" on public.acessos for select using (public.sou_dono());
drop policy if exists "acessos: dono apaga" on public.acessos;
create policy "acessos: dono apaga" on public.acessos for delete using (public.sou_dono());

create or replace function public.registrar_acesso(p_origem text, p_dominio text, p_dispositivo text, p_visitante text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_origem text := lower(left(regexp_replace(coalesce(p_origem, ''), '[^a-zA-Z0-9._-]', '', 'g'), 40));
  v_dominio text := lower(left(regexp_replace(coalesce(p_dominio, ''), '[^a-zA-Z0-9.-]', '', 'g'), 80));
  v_visitante text := left(regexp_replace(coalesce(p_visitante, ''), '[^a-zA-Z0-9]', '', 'g'), 24);
begin
  if v_origem = '' then v_origem := 'direto'; end if;
  -- o mesmo navegador conta no máximo uma vez a cada 30 minutos
  if v_visitante <> '' and exists (
    select 1 from public.acessos
    where visitante = v_visitante and criado_em > now() - interval '30 minutes'
  ) then
    return;
  end if;
  insert into public.acessos (origem, dominio, dispositivo, visitante)
  values (v_origem, nullif(v_dominio, ''),
          case when p_dispositivo in ('celular', 'pc') then p_dispositivo end,
          nullif(v_visitante, ''));
end;
$$;

revoke all on function public.registrar_acesso(text, text, text, text) from public;
grant execute on function public.registrar_acesso(text, text, text, text) to anon, authenticated;

-- ===== migracao-2026-12-acessos-tempo.sql =====
-- Acessos: tempo no site, "última vez visto", parte do site em que a pessoa está agora, por onde andou
-- e, para quem entrou com o Google, a ligação com o perfil (nome e foto aparecem só no painel do dono).
-- registrar_acesso passa a devolver o id da visita; o site avisa o tempo com duracao_acesso.

alter table public.acessos add column if not exists ultimo_em timestamptz;
alter table public.acessos add column if not exists duracao_seg integer not null default 0;
alter table public.acessos add column if not exists secao_atual text;
alter table public.acessos add column if not exists user_id uuid references auth.users on delete set null;
create index if not exists acessos_user_id on public.acessos (user_id);
create index if not exists acessos_ultimo_em on public.acessos (ultimo_em desc);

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
      update public.acessos set ultimo_em = now(), user_id = coalesce(user_id, auth.uid()) where id = v_id;
      return json_build_object('id', v_id, 'base', v_base);
    end if;
  end if;
  insert into public.acessos (origem, dominio, dispositivo, visitante, ultimo_em, user_id)
  values (v_origem, nullif(v_dominio, ''),
          case when p_dispositivo in ('celular', 'pc') then p_dispositivo end,
          nullif(v_visitante, ''), now(), auth.uid())
  returning id into v_id;
  return json_build_object('id', v_id, 'base', 0);
end;
$$;
revoke all on function public.registrar_acesso(text, text, text, text) from public;
grant execute on function public.registrar_acesso(text, text, text, text) to anon, authenticated;

-- o site manda de tempos em tempos quantos segundos a pessoa está com a página aberta na tela
-- e em que parte do site ela está agora
drop function if exists public.duracao_acesso(bigint, text, integer);
create or replace function public.duracao_acesso(p_id bigint, p_visitante text, p_seg integer, p_secao text default null)
returns void
language sql
security definer
set search_path = public
as $$
  update public.acessos
     set duracao_seg = greatest(duracao_seg, least(greatest(coalesce(p_seg, 0), 0), 21600)),
         secao_atual = coalesce(nullif(left(btrim(regexp_replace(coalesce(p_secao, ''), '[[:cntrl:]<>]', '', 'g')), 60), ''), secao_atual),
         user_id = coalesce(user_id, auth.uid()),
         ultimo_em = now()
   where id = p_id
     and visitante = left(regexp_replace(coalesce(p_visitante, ''), '[^a-zA-Z0-9]', '', 'g'), 24)
     and visitante <> ''
     and criado_em > now() - interval '12 hours';
$$;
revoke all on function public.duracao_acesso(bigint, text, integer, text) from public;
grant execute on function public.duracao_acesso(bigint, text, integer, text) to anon, authenticated;

-- ===== Por onde a pessoa andou no site (seções vistas e ações), ligado à visita =====
create table if not exists public.acessos_eventos (
  id bigint generated always as identity primary key,
  acesso_id bigint not null references public.acessos (id) on delete cascade,
  criado_em timestamptz not null default now(),
  tipo text not null,            -- "viu_agenda", "abriu_opcao", "escolheu_dia", "iniciou_pagamento"…
  detalhe text                   -- ex.: "Filmes", "sex 18/12 · noite" (nunca dados pessoais)
);
create index if not exists acessos_eventos_acesso on public.acessos_eventos (acesso_id);
create index if not exists acessos_eventos_criado_em on public.acessos_eventos (criado_em desc);

alter table public.acessos_eventos enable row level security;
drop policy if exists "acessos_eventos: dono lê" on public.acessos_eventos;
create policy "acessos_eventos: dono lê" on public.acessos_eventos for select using (public.sou_dono());
drop policy if exists "acessos_eventos: dono apaga" on public.acessos_eventos;
create policy "acessos_eventos: dono apaga" on public.acessos_eventos for delete using (public.sou_dono());

create or replace function public.registrar_evento(p_id bigint, p_visitante text, p_tipo text, p_detalhe text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_tipo text := lower(left(regexp_replace(coalesce(p_tipo, ''), '[^a-zA-Z_]', '', 'g'), 30));
  v_detalhe text := left(btrim(regexp_replace(coalesce(p_detalhe, ''), '[[:cntrl:]<>]', '', 'g')), 60);
  v_visitante text := left(regexp_replace(coalesce(p_visitante, ''), '[^a-zA-Z0-9]', '', 'g'), 24);
begin
  if v_tipo = '' or v_visitante = '' then return; end if;
  if not exists (select 1 from public.acessos where id = p_id and visitante = v_visitante and criado_em > now() - interval '12 hours') then
    return;
  end if;
  if (select count(*) from public.acessos_eventos where acesso_id = p_id) >= 300 then return; end if;
  insert into public.acessos_eventos (acesso_id, tipo, detalhe) values (p_id, v_tipo, nullif(v_detalhe, ''));
  update public.acessos set ultimo_em = now(), user_id = coalesce(user_id, auth.uid()) where id = p_id;
end;
$$;
revoke all on function public.registrar_evento(bigint, text, text, text) from public;
grant execute on function public.registrar_evento(bigint, text, text, text) to anon, authenticated;

-- ===== migracao-2026-12-metas-apoiadores.sql =====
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

-- ===== migracao-2026-12-nao-registrar.sql =====
-- Acessos: o dono nunca entra na contagem e ele escolhe quem mais não deve ser registrado.
-- 1) Lista "não registrar": pessoas com conta (user_id) ou visitantes anônimos (código do navegador).
-- 2) registrar_acesso, duracao_acesso e registrar_evento deixam de gravar visitas do dono,
--    de quem está na lista e de navegadores que já entraram com a conta de um deles.
-- 3) O dono pode ler quem são os donos (para o painel esconder dados antigos deles).
-- Nada é apagado: os dados antigos só somem das contas do painel.

create table if not exists public.acessos_excluidos (
  id bigint generated always as identity primary key,
  criado_em timestamptz not null default now(),
  user_id uuid references auth.users on delete cascade,
  visitante text,
  nome text,
  constraint acessos_excluidos_um check ((user_id is not null) <> (visitante is not null)),
  constraint acessos_excluidos_visitante check (visitante is null or visitante ~ '^[a-zA-Z0-9]{5,24}$')
);
create unique index if not exists acessos_excluidos_user on public.acessos_excluidos (user_id) where user_id is not null;
create unique index if not exists acessos_excluidos_vis on public.acessos_excluidos (visitante) where visitante is not null;
create index if not exists acessos_visitante on public.acessos (visitante);

alter table public.acessos_excluidos enable row level security;
drop policy if exists "acessos_excluidos: dono lê" on public.acessos_excluidos;
create policy "acessos_excluidos: dono lê" on public.acessos_excluidos for select using (public.sou_dono());
drop policy if exists "acessos_excluidos: dono põe" on public.acessos_excluidos;
create policy "acessos_excluidos: dono põe" on public.acessos_excluidos for insert with check (public.sou_dono());
drop policy if exists "acessos_excluidos: dono tira" on public.acessos_excluidos;
create policy "acessos_excluidos: dono tira" on public.acessos_excluidos for delete using (public.sou_dono());

drop policy if exists "admins: dono lê" on public.admins;
create policy "admins: dono lê" on public.admins for select using (public.sou_dono());

-- true quando a visita não deve ser gravada
create or replace function public.acesso_ignorado(p_visitante text)
returns boolean
language sql stable security definer set search_path = public as $$
  with fora as (
    select user_id from public.admins
    union
    select user_id from public.acessos_excluidos where user_id is not null
  )
  select (auth.uid() is not null and auth.uid() in (select user_id from fora))
      or (coalesce(p_visitante, '') <> '' and (
            exists (select 1 from public.acessos_excluidos e where e.visitante is not null and starts_with(p_visitante, e.visitante))
         or exists (select 1 from public.acessos a where a.visitante = p_visitante and a.user_id in (select user_id from fora))
      ));
$$;
revoke all on function public.acesso_ignorado(text) from public, anon, authenticated;

create or replace function public.registrar_acesso(p_origem text, p_dominio text, p_dispositivo text, p_visitante text)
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
  if public.acesso_ignorado(v_visitante) then return null; end if;
  if v_origem = '' then v_origem := 'direto'; end if;
  -- o mesmo navegador conta como uma visita só enquanto não ficar 30 minutos sem aparecer
  if v_visitante <> '' then
    select id, duracao_seg into v_id, v_base from public.acessos
    where visitante = v_visitante and coalesce(ultimo_em, criado_em) > now() - interval '30 minutes'
    order by criado_em desc limit 1;
    if v_id is not null then
      update public.acessos set ultimo_em = now(), user_id = coalesce(user_id, auth.uid()) where id = v_id;
      return json_build_object('id', v_id, 'base', v_base);
    end if;
  end if;
  insert into public.acessos (origem, dominio, dispositivo, visitante, ultimo_em, user_id)
  values (v_origem, nullif(v_dominio, ''),
          case when p_dispositivo in ('celular', 'pc') then p_dispositivo end,
          nullif(v_visitante, ''), now(), auth.uid())
  returning id into v_id;
  return json_build_object('id', v_id, 'base', 0);
end;
$$;
revoke all on function public.registrar_acesso(text, text, text, text) from public;
grant execute on function public.registrar_acesso(text, text, text, text) to anon, authenticated;

-- se a pessoa entrou com a conta do dono (ou de alguém da lista) no meio da visita,
-- só liga a visita à conta (o painel esconde) e não grava mais nada
create or replace function public.duracao_acesso(p_id bigint, p_visitante text, p_seg integer, p_secao text default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_visitante text := left(regexp_replace(coalesce(p_visitante, ''), '[^a-zA-Z0-9]', '', 'g'), 24);
begin
  if v_visitante = '' then return; end if;
  if public.acesso_ignorado(v_visitante) then
    update public.acessos set user_id = coalesce(user_id, auth.uid())
     where id = p_id and visitante = v_visitante and criado_em > now() - interval '12 hours';
    return;
  end if;
  update public.acessos
     set duracao_seg = greatest(duracao_seg, least(greatest(coalesce(p_seg, 0), 0), 21600)),
         secao_atual = coalesce(nullif(left(btrim(regexp_replace(coalesce(p_secao, ''), '[[:cntrl:]<>]', '', 'g')), 60), ''), secao_atual),
         user_id = coalesce(user_id, auth.uid()),
         ultimo_em = now()
   where id = p_id
     and visitante = v_visitante
     and criado_em > now() - interval '12 hours';
end;
$$;
revoke all on function public.duracao_acesso(bigint, text, integer, text) from public;
grant execute on function public.duracao_acesso(bigint, text, integer, text) to anon, authenticated;

create or replace function public.registrar_evento(p_id bigint, p_visitante text, p_tipo text, p_detalhe text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_tipo text := lower(left(regexp_replace(coalesce(p_tipo, ''), '[^a-zA-Z_]', '', 'g'), 30));
  v_detalhe text := left(btrim(regexp_replace(coalesce(p_detalhe, ''), '[[:cntrl:]<>]', '', 'g')), 60);
  v_visitante text := left(regexp_replace(coalesce(p_visitante, ''), '[^a-zA-Z0-9]', '', 'g'), 24);
begin
  if v_tipo = '' or v_visitante = '' then return; end if;
  if not exists (select 1 from public.acessos where id = p_id and visitante = v_visitante and criado_em > now() - interval '12 hours') then
    return;
  end if;
  if public.acesso_ignorado(v_visitante) then
    update public.acessos set user_id = coalesce(user_id, auth.uid()) where id = p_id;
    return;
  end if;
  if (select count(*) from public.acessos_eventos where acesso_id = p_id) >= 300 then return; end if;
  insert into public.acessos_eventos (acesso_id, tipo, detalhe) values (p_id, v_tipo, nullif(v_detalhe, ''));
  update public.acessos set ultimo_em = now(), user_id = coalesce(user_id, auth.uid()) where id = p_id;
end;
$$;
revoke all on function public.registrar_evento(bigint, text, text, text) from public;
grant execute on function public.registrar_evento(bigint, text, text, text) to anon, authenticated;

-- ===== migracao-2026-12-trocas-saldo.sql =====
-- Troca de título e saldo.
-- * Quem patrocinou pode trocar o título por outro do MESMO tipo, até o fim do dia anterior à live
--   (o dono pode antecipar o prazo em horas e ligar/desligar as trocas na aba Site).
-- * Se o título novo for mais barato, a diferença vira SALDO da pessoa, descontado no próximo patrocínio.
-- * A troca é feita só pela função do servidor "trocar-patrocinio" (confere dono do patrocínio, prazo,
--   tipo, preço e tempo); o navegador não grava nada direto.
-- Rode uma vez no Supabase → SQL Editor. Pode rodar de novo sem problema.

alter table public.site add column if not exists troca_ativa boolean not null default true;
alter table public.site add column if not exists troca_horas_antes int not null default 0;
alter table public.site drop constraint if exists site_troca_horas_antes_check;
alter table public.site add constraint site_troca_horas_antes_check check (troca_horas_antes between 0 and 168);

-- quanto do saldo foi usado em cada patrocínio (o Mercado Pago cobra valor - saldo_usado)
alter table public.patrocinios add column if not exists saldo_usado numeric(10,2) not null default 0;
alter table public.patrocinios drop constraint if exists patrocinios_saldo_usado_check;
alter table public.patrocinios add constraint patrocinios_saldo_usado_check check (saldo_usado >= 0 and saldo_usado <= valor);

-- créditos de saldo (sobra de uma troca por um título mais barato)
create table if not exists public.saldo_creditos (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users on delete cascade,
  valor numeric(10,2) not null check (valor > 0),
  patrocinio_id uuid references public.patrocinios on delete set null,
  motivo text,
  criado_em timestamptz not null default now()
);
create index if not exists saldo_creditos_user on public.saldo_creditos (user_id);

-- histórico de trocas
create table if not exists public.trocas_patrocinio (
  id bigint generated always as identity primary key,
  patrocinio_id uuid references public.patrocinios on delete cascade,
  user_id uuid references auth.users on delete set null,
  criado_em timestamptz not null default now(),
  de_titulo text, de_capa text, de_valor numeric(10,2), de_minutos int, de_quantidade int, de_opcao text,
  para_titulo text, para_capa text, para_valor numeric(10,2), para_minutos int, para_quantidade int, para_opcao text,
  credito numeric(10,2) not null default 0
);
create index if not exists trocas_patrocinio_p on public.trocas_patrocinio (patrocinio_id);
create index if not exists trocas_patrocinio_criado on public.trocas_patrocinio (criado_em desc);

alter table public.saldo_creditos enable row level security;
drop policy if exists "saldo_creditos: dono e a pessoa leem" on public.saldo_creditos;
create policy "saldo_creditos: dono e a pessoa leem" on public.saldo_creditos for select using (user_id = auth.uid() or public.sou_dono());
alter table public.trocas_patrocinio enable row level security;
drop policy if exists "trocas: dono e a pessoa leem" on public.trocas_patrocinio;
create policy "trocas: dono e a pessoa leem" on public.trocas_patrocinio for select using (user_id = auth.uid() or public.sou_dono());

-- saldo de uma pessoa: créditos menos o que já foi usado em patrocínios pagos ou reservas em andamento
create or replace function public.saldo_de(p_user uuid, p_excluir uuid default null)
returns numeric
language sql stable security definer set search_path = public as $$
  select greatest(0,
    coalesce((select sum(valor) from public.saldo_creditos where user_id = p_user), 0)
    - coalesce((select sum(saldo_usado) from public.patrocinios
                 where user_id = p_user and saldo_usado > 0 and (p_excluir is null or id <> p_excluir)
                   and (status in ('pago', 'conflito')
                        or (status = 'pendente' and criado_em > now() - make_interval(mins => coalesce((select minutos_reserva from public.site where id = 1), 30))))), 0));
$$;
revoke all on function public.saldo_de(uuid, uuid) from public, anon, authenticated;

create or replace function public.meu_saldo()
returns numeric
language sql stable security definer set search_path = public as $$
  select case when auth.uid() is null then 0 else public.saldo_de(auth.uid()) end;
$$;
revoke all on function public.meu_saldo() from public;
grant execute on function public.meu_saldo() to authenticated;

-- só o dono: saldo de cada pessoa que tem algum crédito
create or replace function public.saldos_contas()
returns table (user_id uuid, saldo numeric, creditos numeric)
language sql stable security definer set search_path = public as $$
  select c.user_id, public.saldo_de(c.user_id), sum(c.valor)
  from public.saldo_creditos c
  where public.sou_dono()
  group by c.user_id;
$$;
revoke all on function public.saldos_contas() from public;
grant execute on function public.saldos_contas() to authenticated;

-- o banco confere o saldo usado, com trava por pessoa (dois pedidos ao mesmo tempo não gastam o mesmo saldo)
create or replace function public.conferir_saldo_usado() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if coalesce(new.saldo_usado, 0) <= 0 then return new; end if;
  if tg_op = 'UPDATE' and coalesce(new.saldo_usado, 0) <= coalesce(old.saldo_usado, 0) then return new; end if;
  if new.user_id is null then raise exception 'SALDO_INSUFICIENTE' using errcode = 'P0001'; end if;
  perform pg_advisory_xact_lock(hashtext('saldo:' || new.user_id::text));
  if new.saldo_usado > public.saldo_de(new.user_id, new.id) + 0.001 then
    raise exception 'SALDO_INSUFICIENTE' using errcode = 'P0001';
  end if;
  return new;
end $$;
drop trigger if exists patrocinios_conferir_saldo on public.patrocinios;
create trigger patrocinios_conferir_saldo before insert or update of saldo_usado on public.patrocinios
  for each row execute function public.conferir_saldo_usado();

-- ===== migracao-2026-12-periodo-simples.sql =====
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

-- (2026-12) Regra do desenho curto removida: ver migracao-2026-12-sem-desenho-curto.sql
update public.categorias set regra_curto = null where regra_curto is not null;

-- ===== migracao-2026-12-classificacao.sql =====
-- =====================================================================
-- Classificação indicativa e filtro de conteúdo (nudez e terror muito pesado).
-- Rode uma vez no SQL Editor do Supabase. Pode rodar de novo sem problema.
-- Depois de rodar, o filtro já liga com o padrão: só 18 proibido, nudez e terror muito pesado
-- bloqueados, título sem classificação permitido. Mude no painel → Classificação.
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
