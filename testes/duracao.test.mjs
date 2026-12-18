// Duração dos episódios escolhidos (js/duracao.js), igual no site e no servidor.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { mediana, infoTemporada, duracaoEscolhida, maximoPelaDuracao } from '../js/duracao.js';
import { infoDuracao, temporadaPedida } from '../supabase/functions/_shared/conteudo.js';

globalThis.document ??= { addEventListener() {}, querySelector() { return null; }, createElement() { return {}; } };
const { limiteSerie } = await import('../js/util.js');
const temp = (...min) => min.map((runtime, i) => ({ episode_number: i + 1, runtime }));
const max = (info, ep, teto = 4, tipo = 'serie') => maximoPelaDuracao((m) => limiteSerie(tipo, m), info, ep, teto);

test('site e servidor usam o mesmo arquivo', () => {
  const l = (a) => fs.readFileSync(new URL(a, import.meta.url), 'utf8').replace(/\r/g, '');
  assert.equal(l('../js/duracao.js'), l('../supabase/functions/_shared/duracao.js'));
});

test('usa os episódios escolhidos; o mais longo define a faixa e a soma, os minutos', () => {
  const t = infoTemporada(temp(65, 43, 44, null, 64), 45);
  assert.deepEqual(duracaoEscolhida(t, 2, 1), { maior: 43, total: 43, iguais: true });
  assert.deepEqual(duracaoEscolhida(t, 2, 2), { maior: 44, total: 87, iguais: false });
  assert.equal(duracaoEscolhida(t, 1, 1).maior, 65);
  assert.equal(duracaoEscolhida(t, 4, 1).maior, 54, 'sem tempo: mediana da temporada (43, 44, 64, 65)');
  assert.equal(duracaoEscolhida(infoTemporada([], 45), 3, 2).total, 90, 'temporada sem nada: mediana da série');
  assert.equal(duracaoEscolhida(infoTemporada([], null), 1, 1), null);
  assert.equal(mediana([0, null, undefined]), null);
});

test('máximo de episódios: testa quantidade por quantidade', () => {
  const t = infoTemporada(temp(43, 44, 65, 43));
  assert.equal(max(t, 1).max, 2);
  assert.deepEqual(max(t, 2), { max: 1, motivo: 'o seguinte é episódio de mais de 1h' });
  assert.equal(max(t, 3).max, 1);
  const curto = infoTemporada(temp(15, 14, 15, 38));
  assert.equal(max(curto, 1, 3, 'dorama'), null, 'até 25 min: só o máximo do painel');
  assert.equal(max(curto, 1, 4, 'dorama').max, 3, 'o quarto tem 38 min');
  assert.deepEqual(max(null, 1), { max: 2, motivo: 'título sem duração no catálogo' });
  assert.equal(max(t, 1, 4, 'anime'), null);
});

test('servidor: temporada pedida, reserva na série e nunca o último episódio', async () => {
  assert.deepEqual([2, '3', 0, null, '', 'x'].map(temporadaPedida), [2, 3, 0, 1, 1, 1]);
  const d = { id: 9, last_episode_to_air: { runtime: 129 }, seasons: [{ season_number: 1 }, { season_number: 2 }, { season_number: 3 }], 'season/2': { episodes: temp(50, 51) } };
  assert.equal((await infoDuracao(d, 'tv', 2)).mediana, 51);
  const antes = globalThis.fetch;
  globalThis.Deno = { env: { get: () => 'chave' } };
  let pedida = '';
  globalThis.fetch = async (u) => { pedida = decodeURIComponent(String(u)); return new Response(JSON.stringify({ 'season/1': { episodes: temp(48, 50) }, 'season/2': { episodes: temp(52) } })); };
  try {
    const i = await infoDuracao(d, 'tv', 3);
    assert.deepEqual([i.mediana, i.serie], [null, 50]);
    assert.match(pedida, /season\/1,season\/2/);
    assert.deepEqual(await infoDuracao({ runtime: 100 }, 'movie', 1), { filme: 100 });
  } finally { globalThis.fetch = antes; delete globalThis.Deno; }
});
