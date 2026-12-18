import { infoTemporada, mediana } from './duracao.js';

// Classificação indicativa e filtro de conteúdo (nudez e terror muito pesado).
// Usado por buscar-catalogo, criar-pagamento e trocar-patrocinio: os dados vêm sempre do TMDB, no servidor.
// `veredito` e `NOME_CLASSE` são iguais em js/conteudo.js (o teste testes/conteudo.test.mjs confere).

export const FILTRO_PADRAO = { proibidas: [18], nudez: true, terror: true, sem_classificacao: 'permitir', fora_catalogo: 'proibir', excecoes: [] };

const limpo = (s) => String(s ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();

// ---------- Classificação ----------
// Brasil: L (ou AL), 6, 10, 12, 14, 16, 18 (também A10, A12…). Livre = 0.
export function classeBR(t) {
  const s = limpo(t).toUpperCase();
  if (/^(L|AL|LIVRE)$/.test(s)) return 0;
  const n = Number((s.match(/^A?(\d{1,2})$/) || [])[1]);
  return [6, 10, 12, 14, 16, 18].includes(n) ? n : null;
}
// Sem classificação brasileira: aproxima pela dos Estados Unidos (aparece com "aprox.")
const DOS_EUA = { G: 0, PG: 10, 'PG-13': 12, R: 16, 'NC-17': 18, 'TV-Y': 0, 'TV-G': 0, 'TV-Y7': 6, 'TV-Y7-FV': 6, 'TV-PG': 10, 'TV-14': 14, 'TV-MA': 16 };
export const classeUS = (t) => DOS_EUA[String(t ?? '').trim().toUpperCase()] ?? null;

// ---------- Palavras-chave do TMDB (nomes em inglês, comparados por inteiro) ----------
// Sexo explícito: barra com qualquer classificação
const EXPLICITO = new Set(['hentai', 'softcore', 'hardcore', 'pornographic', 'unsimulated sex', 'explicit sex', 'sexploitation', 'pink film', 'erotic movie']);
// Indicam cenas de nudez ou sexo, mas aparecem até em comédia romântica 12 anos:
// só barram a partir de 16 (ou sem classificação)
const NUDEZ = new Set(['nudity', 'female nudity', 'male nudity', 'full frontal nudity', 'female full frontal nudity', 'male full frontal nudity',
  'naked', 'naked woman', 'naked scene', 'nude scene', 'topless', 'nudism', 'sex', 'sex scene', 'sex addiction', 'sex comedy', 'teen sex comedy', 'sex party', 'group sex',
  'gay sex', 'lesbian sex', 'public sex', 'rough sex', 'casual sex', 'orgy', 'erotic', 'erotica', 'eroticism', 'erotic thriller', 'bdsm', 'sadomasochism',
  'striptease', 'stripping', 'stripper', 'pornography', 'pornographic video', 'porn star', 'porno star', 'porn actor', 'porn actress', 'ecchi']);
// Terror extremo: uma basta (a partir de 16 ou sem classificação)
const TERROR_FORTE = new Set(['torture porn', 'splatter', 'splatter horror', 'splatterpunk', 'snuff', 'extreme horror', 'sadistic horror', 'new french extremism',
  'shocksploitation', 'body mutilation', 'gory violence', 'extreme sadism']);
// Sinais de violência pesada, por grupo: sozinho, um grupo só barra título 18; dois grupos barram
const GRUPOS_TERROR = [
  ['gore', 'gory', 'blood bath', 'bloodbath'],
  ['extreme violence', 'graphic violence', 'brutal violence', 'brutality', 'ultraviolence', 'sexual violence'],
  ['torture', 'sadism', 'sadistic', 'sadist', 'torture chamber', 'tortured to death', 'torturing'],
  ['mutilation', 'dismemberment', 'bodily dismemberment', 'decapitation', 'body horror', 'genital mutilation', 'disembowelment', 'eye gouging'],
  ['cannibal', 'cannibals', 'cannibalism'],
  ['massacre'],
].map((g) => new Set(g));
const PALAVRA_TERROR = /\bhorror\b|\bslasher\b|\bsplatter\b/;

/** Lê os detalhes do TMDB (com release_dates/content_ratings e keywords) e diz o que o título tem. */
export function lerConteudo(d, midia) {
  const tv = midia === 'tv';
  const paises = (tv ? d?.content_ratings?.results : d?.release_dates?.results) || [];
  const doPais = (sigla) => {
    const p = paises.filter((x) => x?.iso_3166_1 === sigla);
    const itens = tv ? p.map((x) => ({ c: x.rating, d: x.descriptors, t: 3 }))
      : p.flatMap((x) => (x.release_dates || []).map((y) => ({ c: y.certification, d: y.descriptors, t: y.type })));
    return itens.sort((a, b) => (b.t === 3) - (a.t === 3)); // cinema vale mais que vídeo e TV
  };
  // no mesmo tipo de lançamento, fica a mais alta
  const maior = (itens, ler) => {
    const v = itens.map((x) => ({ n: ler(x.c), t: x.t })).filter((x) => x.n != null);
    if (!v.length) return null;
    const cinema = v.filter((x) => x.t === 3);
    return Math.max(...(cinema.length ? cinema : v).map((x) => x.n));
  };
  const br = doPais('BR'), us = doPais('US');
  let classe = maior(br, classeBR), aprox = false;
  if (classe == null) { classe = maior(us, classeUS); aprox = classe != null; }

  const palavras = (d?.keywords?.keywords || d?.keywords?.results || []).map((k) => limpo(k?.name)).filter(Boolean);
  const avisos = [...br, ...us].flatMap((x) => x.d || []).map(limpo);
  const tem = (conjunto) => palavras.some((p) => conjunto.has(p));
  const pesado = classe == null || classe >= 16;

  const explicito = d?.adult === true || tem(EXPLICITO) || avisos.some((a) => /sexo explicito|nudez explicita|pornogr|explicit sex/.test(a));
  // "conteúdo sexual" (só conversa) e "nudez velada" ou "não sexual" não contam
  const avisoNudez = avisos.some((a) => /\bnudez\b|\bnudity\b|^sexo$|relacao sexual/.test(a) && !/velada|nao sexual|brief|partial|non-sexual/.test(a));
  const nudez = explicito || (pesado && (tem(NUDEZ) || avisoNudez));

  const ehTerror = (d?.genres || []).some((g) => g?.id === 27) || (tv && palavras.some((p) => PALAVRA_TERROR.test(p) && !/parody|spoof|comedy/.test(p))); // séries não têm o gênero terror no TMDB
  let pontos = GRUPOS_TERROR.filter(tem).length;
  if (avisos.some((a) => /violencia extrema|extreme violence|tortura|mutilacao|\bgore\b/.test(a))) pontos += 1;
  if (tem(TERROR_FORTE)) pontos += 2;
  const terror = ehTerror && pesado && (pontos >= 2 || (pontos >= 1 && classe === 18));

  return { classe, aprox, nudez, terror };
}

/** Os sinais crus do TMDB (públicos), para calibrar a regra com títulos reais. */
export function sinais(d, midia) {
  const tv = midia === 'tv';
  const paises = (tv ? d?.content_ratings?.results : d?.release_dates?.results) || [];
  const itens = paises.filter((x) => ['BR', 'US'].includes(x?.iso_3166_1)).flatMap((x) => (tv ? [{ p: x.iso_3166_1, c: x.rating, d: x.descriptors }]
    : (x.release_dates || []).map((y) => ({ p: x.iso_3166_1, c: y.certification, d: y.descriptors }))));
  return { classificacoes: itens, palavras: (d?.keywords?.keywords || d?.keywords?.results || []).map((k) => k?.name) };
}

/** Configuração do dono. Sem a coluna no banco (SQL ainda não rodado), o filtro fica desligado. */
export function lerFiltro(site) {
  if (!site || site.filtro_conteudo === undefined) return null;
  return { ...FILTRO_PADRAO, ...(site.filtro_conteudo || {}) };
}

// ===== igual em js/conteudo.js =====
export const NOME_CLASSE = (n) => (n == null ? 'Sem classificação' : n === 0 ? 'Livre' : `${n} anos`);

/** Motivo do bloqueio (texto para a pessoa) ou null se pode. Exceções do dono valem mais que tudo. */
export function veredito(filtro, conteudo, id, midia) {
  if (!filtro) return null;
  const ex = (filtro.excecoes || []).find((e) => Number(e.id) === Number(id) && e.midia === midia);
  if (ex?.modo === 'permitir') return null;
  if (ex?.modo === 'proibir') return 'Este título não é aceito na live';
  if (!conteudo) return null;
  if (conteudo.classe != null && (filtro.proibidas || []).map(Number).includes(conteudo.classe)) {
    return conteudo.classe === 0 ? 'Classificação livre não é aceita na live' : `Classificação ${conteudo.classe} não é aceita na live`;
  }
  if (filtro.nudez && conteudo.nudez) return 'Nudez ou sexo não é aceito na live';
  if (filtro.terror && conteudo.terror) return 'Terror muito pesado não é aceito na live';
  if (conteudo.classe == null && filtro.sem_classificacao === 'proibir') return 'Título sem classificação não é aceito na live';
  return null;
}
// ===== fim =====

// ---------- TMDB ----------
export async function tmdb(caminho, parametros = {}, espera = 6000) {
  const chave = globalThis.Deno?.env.get('TMDB_KEY');
  if (!chave) return { erro: 'sem chave' };
  const longa = chave.length > 40; // token de leitura (v4) ou chave (v3)
  const u = new URL(`https://api.themoviedb.org/3/${caminho}`);
  for (const [k, v] of Object.entries(parametros)) u.searchParams.set(k, v);
  if (!longa) u.searchParams.set('api_key', chave);
  for (let vez = 0; vez < 2; vez++) {
    try {
      const r = await fetch(u, { headers: longa ? { Authorization: `Bearer ${chave}` } : {}, signal: AbortSignal.timeout(espera) });
      if (r.ok) return { dados: await r.json() };
      await r.body?.cancel();
      if (r.status === 404) return { naoExiste: true };
    } catch { /* tenta mais uma vez */ }
  }
  return { erro: 'sem resposta' };
}

/** Detalhes de um título (nome em português, capa, duração, classificação e palavras-chave) numa busca só. */
export async function detalhes(id, midia, espera, temporada = null) {
  const n = parseInt(String(id), 10);
  if (!(n > 0) || !['tv', 'movie'].includes(midia)) return { naoExiste: true };
  return await tmdb(`${midia}/${n}`, { language: 'pt-BR', append_to_response: `keywords,${midia === 'tv' ? 'content_ratings' : 'release_dates'}${midia === 'tv' && temporada != null ? `,season/${temporada}` : ''}` }, espera);
}

/** Temporada pedida (0 = especiais); sem ela, vale a primeira. */
export const temporadaPedida = (t) => (t !== null && t !== '' && Number.isInteger(Number(t)) && Number(t) >= 0 && Number(t) <= 300 ? Number(t) : 1);

/**
 * Duração no catálogo. Filme: { filme: minutos }. Série: os minutos de cada episódio da temporada
 * (ver duracao.js). `d` vem de detalhes() com a mesma temporada. null = sem dados.
 */
export async function infoDuracao(d, midia, temporada) {
  if (!d) return null;
  if (midia !== 'tv') return Number(d.runtime) > 0 ? { filme: Number(d.runtime) } : null;
  const info = infoTemporada(d[`season/${temporada}`]?.episodes, mediana(d.episode_run_time));
  if (info.mediana || info.serie) return info;
  // a temporada não tem tempo nenhum: mediana dos episódios das outras temporadas
  const outras = (d.seasons || []).map((s) => s.season_number).filter((n) => n > 0 && n !== temporada).slice(0, 15);
  if (!outras.length) return info;
  const { dados } = await tmdb(`tv/${d.id}`, { append_to_response: outras.map((n) => `season/${n}`).join(',') });
  info.serie = mediana(outras.flatMap((n) => (dados?.[`season/${n}`]?.episodes || []).map((e) => e.runtime)));
  return info;
}

/**
 * Confere um pedido (pagamento ou troca) contra o filtro do dono.
 * Devolve { erro, status } se não pode, ou { d, conteudo } com os dados do catálogo (d = null se o TMDB
 * não respondeu e o filtro está desligado ou o dono liberou o título).
 * Se o TMDB não responder, não dá para saber: pede para tentar de novo (nada é cobrado).
 */
export async function conferirPedido(site, catalogo, temporada = null) {
  const filtro = lerFiltro(site);
  const midia = catalogo?.midia === 'tv' ? 'tv' : 'movie';
  const r = await detalhes(catalogo?.id, midia, undefined, temporada);
  if (r.naoExiste) return { erro: 'Esse título não existe mais no catálogo. Escolha outro na lista.', status: 400 };
  if (!r.dados) {
    const ex = (filtro?.excecoes || []).find((e) => Number(e.id) === Number(catalogo?.id) && e.midia === midia);
    const proibido = veredito(filtro, null, catalogo?.id, midia);
    if (proibido) return { erro: `${proibido}. Escolha outro título.`, status: 400 };
    if (filtro && ex?.modo !== 'permitir') return { erro: 'O catálogo não respondeu agora e não deu para conferir o título. Tente de novo em instantes.', status: 503 };
    return { d: null, conteudo: null };
  }
  const conteudo = lerConteudo(r.dados, midia);
  const motivo = veredito(filtro, conteudo, r.dados.id, midia);
  if (motivo) return { erro: `${motivo}. Escolha outro título.`, status: 400 };
  return { d: r.dados, conteudo };
}

/** Tipos de título livre (sem lista): se o texto for o nome exato de um título proibido, devolve o motivo. */
export async function conferirTexto(site, titulo) {
  const filtro = lerFiltro(site);
  const nome = limpo(titulo).replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  if (!filtro || nome.length < 2) return null;
  const { dados } = await tmdb('search/multi', { query: String(titulo).slice(0, 80), language: 'pt-BR', include_adult: 'true' });
  const igual = (x) => [x.title, x.name, x.original_title, x.original_name].some((t) => t && limpo(t).replace(/[^\p{L}\p{N}]+/gu, ' ').trim() === nome);
  // o mais conhecido com esse nome
  const x = (dados?.results || []).filter((y) => ['tv', 'movie'].includes(y.media_type) && igual(y)).sort((a, b) => (b.popularity || 0) - (a.popularity || 0))[0];
  if (!x) return null;
  const r = await detalhes(x.id, x.media_type);
  return r.dados ? veredito(filtro, lerConteudo(r.dados, x.media_type), x.id, x.media_type) : veredito(filtro, null, x.id, x.media_type);
}
