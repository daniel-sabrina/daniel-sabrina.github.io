// Função de servidor: busca filmes, séries, animes e desenhos no catálogo do TMDB
// (em português) para o público escolher o título e a capa ao patrocinar.
// A chave do TMDB fica só nos segredos do Supabase (TMDB_KEY), nunca no navegador.
const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const resposta = (corpo: unknown, status = 200) =>
  new Response(JSON.stringify(corpo), {
    status,
    headers: { ...cors, 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=3600' },
  });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  try {
    const { q } = await req.json().catch(() => ({}));
    const termo = String(q ?? '').trim().slice(0, 80);
    if (termo.length < 2) return resposta({ resultados: [] });

    const chave = Deno.env.get('TMDB_KEY');
    if (!chave) return resposta({ erro: 'Busca indisponível no momento.' }, 503);
    const longa = chave.length > 40; // token de leitura (v4) ou chave (v3)
    const url = new URL('https://api.themoviedb.org/3/search/multi');
    url.searchParams.set('query', termo);
    url.searchParams.set('language', 'pt-BR');
    url.searchParams.set('include_adult', 'false');
    if (!longa) url.searchParams.set('api_key', chave);
    const r = await fetch(url, { headers: longa ? { Authorization: `Bearer ${chave}` } : {} });
    if (!r.ok) return resposta({ erro: 'A busca não respondeu agora.' }, 502);
    const j = await r.json();
    const resultados = (j.results || [])
      .filter((x: any) => x.poster_path && (x.media_type === 'movie' || x.media_type === 'tv'))
      .slice(0, 8)
      .map((x: any) => ({
        titulo: x.title || x.name,
        ano: (x.release_date || x.first_air_date || '').slice(0, 4),
        tipo: x.media_type === 'movie' ? 'Filme' : 'Série',
        capa: `https://image.tmdb.org/t/p/w342${x.poster_path}`,
      }));
    return resposta({ resultados });
  } catch (e) {
    console.error(e);
    return resposta({ erro: 'Erro na busca.' }, 500);
  }
});
