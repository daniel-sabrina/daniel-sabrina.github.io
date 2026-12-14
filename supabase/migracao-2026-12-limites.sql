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
