// Função de servidor: busca filmes, séries, animes e desenhos no catálogo do TMDB
// (em português) para o público escolher o título e a capa ao patrocinar.
// A chave do TMDB fica só nos segredos do Supabase (TMDB_KEY), nunca no navegador.
import { detalhes, infoDuracao, lerConteudo, sinais, temporadaPedida } from '../_shared/conteudo.js';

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

// Classificação e conteúdo de um título, guardados por 1 hora na memória da função.
// null = o TMDB não respondeu (o site mostra sem selo; quem decide é o servidor na hora do pedido).
const guardados = new Map<string, { t: number; c: any }>();
async function conteudoDe(id: number, midia: string) {
  const k = `${midia}:${id}`;
  const g = guardados.get(k);
  if (g && Date.now() - g.t < 3600_000) return g.c;
  const r: any = await detalhes(id, midia, 2500);
  if (!r.dados) return null;
  const c = lerConteudo(r.dados, midia);
  if (guardados.size > 2000) guardados.clear();
  guardados.set(k, { t: Date.now(), c });
  return c;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  try {
    const body = await req.json().catch(() => ({})) || {};
    const { q, temporadas, duracao, conferir } = body;
    const chave = Deno.env.get('TMDB_KEY');
    if (!chave) return resposta({ erro: 'Busca indisponível no momento.' }, 503);
    const longa = chave.length > 40; // token de leitura (v4) ou chave (v3)

    // Duração. Filme: { minutos }. Série, anime, desenho ou dorama: os minutos de cada episódio da temporada pedida
    // (sem temporada, a primeira); `minutos` é a mediana, nunca o último episódio exibido.
    if (duracao) {
      const midia = duracao.midia === 'tv' ? 'tv' : 'movie';
      const temporada = temporadaPedida(duracao.temporada ?? null);
      const rd: any = await detalhes(duracao.id, midia, undefined, temporada);
      const info: any = await infoDuracao(rd.dados, midia, temporada);
      if (midia === 'movie') return resposta({ minutos: info?.filme ?? null });
      return resposta({ minutos: info?.mediana ?? info?.serie ?? null, temporada, episodios: info?.episodios ?? {}, mediana: info?.mediana ?? null, serie: info?.serie ?? null });
    }

    // Sinais crus do TMDB (classificações, descritores e palavras-chave), para calibrar o filtro
    if (body.sinais) {
      const midia = body.sinais.midia === 'tv' ? 'tv' : 'movie';
      const rs: any = await detalhes(body.sinais.id, midia);
      return resposta(rs.dados ? sinais(rs.dados, midia) : { erro: 'Sem dados.' });
    }

    // Classificação e conteúdo de títulos já conhecidos (o painel confere os próximos patrocínios)
    if (Array.isArray(conferir)) {
      const lista = conferir.slice(0, 20).map((x: any) => ({ id: parseInt(String(x?.id), 10), midia: x?.midia === 'tv' ? 'tv' : 'movie' })).filter((x) => x.id > 0);
      return resposta({ conteudos: await Promise.all(lista.map(async (x) => ({ ...x, conteudo: await conteudoDe(x.id, x.midia) }))) });
    }

    // Temporadas de uma série/anime/desenho (número, nome e quantos episódios)
    if (temporadas) {
      const id = parseInt(String(temporadas), 10);
      if (!(id > 0)) return resposta({ temporadas: [] });
      const u = new URL(`https://api.themoviedb.org/3/tv/${id}`);
      u.searchParams.set('language', 'pt-BR');
      if (!longa) u.searchParams.set('api_key', chave);
      const rt = await fetch(u, { headers: longa ? { Authorization: `Bearer ${chave}` } : {} });
      if (!rt.ok) return resposta({ temporadas: [] });
      const t = await rt.json();
      const lista = (t.seasons || [])
        .filter((x: any) => x.episode_count > 0)
        .map((x: any) => ({ numero: x.season_number, nome: x.name || `Temporada ${x.season_number}`, episodios: x.episode_count }))
        .sort((a: any, b: any) => (a.numero || 999) - (b.numero || 999)); // especiais (0) por último
      return resposta({ temporadas: lista });
    }

    const termo = String(q ?? '').trim().slice(0, 80);
    if (termo.length < 2) return resposta({ resultados: [] });
    const url = new URL('https://api.themoviedb.org/3/search/multi');
    url.searchParams.set('query', termo);
    url.searchParams.set('language', 'pt-BR');
    url.searchParams.set('include_adult', 'false');
    if (!longa) url.searchParams.set('api_key', chave);
    const r = await fetch(url, { headers: longa ? { Authorization: `Bearer ${chave}` } : {} });
    if (!r.ok) return resposta({ erro: 'A busca não respondeu agora.' }, 502);
    const j = await r.json();
    const achados = (j.results || [])
      .filter((x: any) => x.poster_path && (x.media_type === 'movie' || x.media_type === 'tv'))
      .slice(0, 8)
      .map((x: any) => ({
        id: x.id,
        midia: x.media_type,
        titulo: x.title || x.name,
        ano: (x.release_date || x.first_air_date || '').slice(0, 4),
        tipo: x.media_type === 'movie' ? 'Filme' : 'Série',
        capa: `https://image.tmdb.org/t/p/w342${x.poster_path}`,
        generos: x.genre_ids || [],
        pais: x.origin_country || [],
        idioma: x.original_language || '',
        fundo: x.backdrop_path ? `https://image.tmdb.org/t/p/w780${x.backdrop_path}` : null,
      }));
    const resultados = await Promise.all(achados.map(async (x: any) => ({ ...x, conteudo: await conteudoDe(x.id, x.midia).catch(() => null) })));
    return resposta({ resultados });
  } catch (e) {
    console.error(e);
    return resposta({ erro: 'Erro na busca.' }, 500);
  }
});
