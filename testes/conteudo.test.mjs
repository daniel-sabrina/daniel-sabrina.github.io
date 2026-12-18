// Classificação e filtro de conteúdo. Palavras-chave como aparecem no TMDB em títulos reais.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { lerConteudo, classeBR, classeUS, veredito, lerFiltro, FILTRO_PADRAO, conferirPedido, conferirTexto } from '../supabase/functions/_shared/conteudo.js';
import * as site from '../js/conteudo.js';

const filme = (br, palavras, { terror = false, us, adult = false, descriptors } = {}) => lerConteudo({
  adult, genres: terror ? [{ id: 27 }] : [{ id: 18 }], keywords: { keywords: palavras.map((name) => ({ name })) },
  release_dates: { results: [...(br != null ? [{ iso_3166_1: 'BR', release_dates: [{ certification: br, type: 3, descriptors }] }] : []),
    ...(us ? [{ iso_3166_1: 'US', release_dates: [{ certification: us, type: 3 }] }] : [])] },
}, 'movie');
const motivo = (c, f = FILTRO_PADRAO) => veredito(f, c, 1, 'movie');

test('classificação: Brasil primeiro, Estados Unidos aproximado', () => {
  assert.deepEqual(['L', 'AL', '6', '10', 'A12', '14', '16', '18', '', 'NR'].map(classeBR), [0, 0, 6, 10, 12, 14, 16, 18, null, null]);
  assert.deepEqual(['G', 'PG-13', 'R', 'TV-MA', 'NR'].map(classeUS), [0, 12, 16, 16, null]);
  assert.equal(filme('14', [], { us: 'R' }).classe, 14);
  assert.deepEqual([filme(null, [], { us: 'R' }).classe, filme(null, [], { us: 'R' }).aprox], [16, true]);
  assert.equal(filme(null, []).classe, null);
  const tv = lerConteudo({ genres: [], content_ratings: { results: [{ iso_3166_1: 'BR', rating: '16' }] }, keywords: { results: [{ name: 'survival horror' }, { name: 'gore' }, { name: 'cannibal' }] } }, 'tv');
  assert.deepEqual([tv.classe, tv.terror], [16, true]);
});

test('nudez: barra a partir de 16, não barra comédia 12 nem 14', () => {
  assert.match(motivo(filme('16', ['striptease', 'erotic thriller'])), /Nudez/);
  assert.equal(motivo(filme('12', ['fake marriage', 'nudity'])), null);
  assert.equal(motivo(filme('14', ['sex'])), null);
  assert.match(motivo(filme(null, ['female nudity'])), /Nudez/);
  assert.match(motivo(filme('14', ['softcore'])), /Nudez/);
  assert.match(motivo(filme(null, [], { adult: true })), /Nudez/);
  assert.match(motivo(filme('16', [], { descriptors: ['Nudez'] })), /Nudez/);
  assert.equal(motivo(filme('16', [], { descriptors: ['Conteúdo sexual', 'Nudez velada'] })), null);
});

test('terror: barra o muito pesado, deixa o comum', () => {
  const t = (br, p) => motivo(filme(br, p, { terror: true }));
  for (const p of [['sadism', 'torture', 'gore'], ['torture porn'], ['gore', 'body horror'], ['new french extremism']]) assert.match(t('16', p), /Terror/);
  for (const p of [['exorcism', 'haunted house'], ['slasher', 'serial killer'], ['gore'], ['supernatural horror']]) assert.equal(t('16', p), null);
  assert.equal(motivo(filme('16', ['sadism', 'brutality', 'gore'])), null, 'só vale para terror');
});

test('regras do dono e exceções', () => {
  assert.match(motivo(filme('18', [])), /Classificação 18/);
  assert.equal(motivo(filme('16', [])), null);
  assert.equal(motivo(filme(null, [])), null);
  assert.match(motivo(filme(null, []), { ...FILTRO_PADRAO, sem_classificacao: 'proibir' }), /sem classificação/);
  assert.match(motivo(filme('L', []), { ...FILTRO_PADRAO, proibidas: [0] }), /livre/);
  const ex = (modo) => ({ ...FILTRO_PADRAO, excecoes: [{ id: 1, midia: 'movie', modo }] });
  assert.equal(motivo(filme('18', ['nudity']), ex('permitir')), null);
  assert.match(motivo(filme('L', []), ex('proibir')), /não é aceito/);
  assert.notEqual(veredito(ex('permitir'), filme('18', []), 1, 'tv'), null, 'série e filme têm ids separados');
  assert.equal(lerFiltro({ nome: 'x' }), null, 'sem o SQL o filtro fica desligado');
});

test('site e servidor usam a mesma regra', () => {
  const trecho = (a) => fs.readFileSync(new URL(a, import.meta.url), 'utf8').replace(/\r/g, '').match(/export const NOME_CLASSE[\s\S]*?\/\/ ===== fim/)[0];
  assert.equal(trecho('../js/conteudo.js'), trecho('../supabase/functions/_shared/conteudo.js'));
  assert.deepEqual(site.FILTRO_PADRAO, FILTRO_PADRAO);
});

test('servidor: barra, libera e não deixa passar sem conferir', async () => {
  const antes = globalThis.fetch;
  globalThis.Deno = { env: { get: () => 'chave' } };
  const s = { filtro_conteudo: { ...FILTRO_PADRAO, excecoes: [{ id: 7, midia: 'movie', modo: 'permitir' }] } };
  const d18 = { id: 5, title: 'Nome real', genres: [], release_dates: { results: [{ iso_3166_1: 'BR', release_dates: [{ certification: '18', type: 3 }] }] } };
  try {
    globalThis.fetch = async (u) => new Response(JSON.stringify(String(u).includes('search') ? { results: [{ id: 5, media_type: 'movie', title: 'Nome Real' }] } : d18));
    assert.equal((await conferirPedido(s, { id: 5, midia: 'movie' })).status, 400);
    assert.equal((await conferirPedido({}, { id: 5, midia: 'movie' })).d.title, 'Nome real');
    assert.match(await conferirTexto(s, 'nome real!'), /18/);
    assert.equal(await conferirTexto(s, 'outro nome'), null);
    globalThis.fetch = async () => new Response('{}', { status: 404 });
    assert.equal((await conferirPedido(s, { id: 5, midia: 'movie' })).status, 400);
    globalThis.fetch = async () => { throw new Error('fora do ar'); };
    assert.equal((await conferirPedido(s, { id: 5, midia: 'movie' })).status, 503);
    assert.equal((await conferirPedido(s, { id: 7, midia: 'movie' })).erro, undefined, 'liberado pelo dono');
    assert.equal((await conferirPedido({}, { id: 5, midia: 'movie' })).erro, undefined, 'sem o SQL, como antes');
  } finally { globalThis.fetch = antes; delete globalThis.Deno; }
});
