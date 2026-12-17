-- =====================================================================
-- Tira a regra do desenho curto (episódio com menos de 15 min pela metade do preço).
-- Desenhos passam a custar o preço normal por episódio (R$ 5,00), qualquer que seja a duração.
-- Rode uma vez no SQL Editor do Supabase. Pode rodar de novo sem problema.
-- =====================================================================
update public.categorias set regra_curto = null where regra_curto is not null;

-- garante R$ 5,00 por episódio no tipo Desenhos (só se estiver diferente)
update public.categorias
   set opcoes = '[{"rotulo": "Episódio de até 25 min", "valor": 5, "minutos": 25}]'::jsonb
 where nome ilike '%desenho%'
   and (jsonb_array_length(opcoes) <> 1 or (opcoes->0->>'valor')::numeric <> 5);
