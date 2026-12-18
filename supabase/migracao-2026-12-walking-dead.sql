-- =====================================================================
-- Filtro de conteúdo: The Walking Dead sempre permitido (decisão do dono).
-- Rode uma vez no SQL Editor do Supabase, depois do SQL da classificação. Pode rodar de novo sem problema.
-- Só acrescenta esta exceção: não mexe no resto do filtro nem nas outras exceções. Se The Walking Dead
-- já estiver na lista (permitido ou proibido no painel), não muda nada.
-- =====================================================================
update public.site
set filtro_conteudo = jsonb_set(
  filtro_conteudo, '{excecoes}',
  '[{"id":1402,"midia":"tv","titulo":"The Walking Dead","ano":"2010","capa":"https://image.tmdb.org/t/p/w342/9lb02gTh4LLB17yAEXFd4C3R4JP.jpg","modo":"permitir"}]'::jsonb
    || coalesce(filtro_conteudo -> 'excecoes', '[]'::jsonb))
where id = 1
  and not coalesce(filtro_conteudo -> 'excecoes', '[]'::jsonb) @> '[{"id": 1402, "midia": "tv"}]'::jsonb;

-- confere: deve mostrar The Walking Dead com "permitir"
select filtro_conteudo -> 'excecoes' as excecoes from public.site where id = 1;
