// Testes dos períodos (js/tempo.js) e do preço do desenho curto (js/util.js):  node --test testes/
// Regra atual: cada período liberado recebe UM patrocínio, sem tempo por período.
import test from 'node:test';
import assert from 'node:assert/strict';
import { situacao, cabe, minutosPedido, textoTempo, capacidade } from '../js/tempo.js';

globalThis.document ??= { addEventListener() {}, querySelector() { return null; }, createElement() { return {}; } };
const { precoItem, precoCurto, ehCurto, regraCurto, limitesHorario } = await import('../js/util.js');

const anime = { usa_quantidade: true };
const filme = { usa_quantidade: false };

test('um patrocínio por período; o tempo antigo (max_horas) não vale mais', () => {
  assert.equal(capacidade({ max_horas_dia: 5 }, { max_horas: 5 }), null);
  const vazio = situacao({ site: { max_horas_dia: 5 }, disp: { max_horas: 5 }, itens: [] });
  assert.equal(vazio.cap, null); assert.ok(vazio.livre);
  const um = situacao({ site: {}, disp: { max_horas: 5 }, itens: [{ status: 'pago', minutos: 50 }] });
  assert.ok(!um.livre);
  assert.ok(!cabe({ site: {}, disp: { max_horas: 5 }, itens: [{ status: 'pago', minutos: 10 }], min: 10 }));
  assert.ok(cabe({ site: {}, disp: {}, itens: [], min: 600 }));
  // reserva em andamento também ocupa; bloqueado ou passado nunca é livre
  assert.ok(!situacao({ site: {}, disp: {}, itens: [{ status: 'pendente', minutos: 25 }] }).livre);
  assert.ok(!situacao({ site: {}, disp: null, itens: [] }).livre);
  assert.ok(!situacao({ site: {}, disp: {}, itens: [], passado: true }).livre);
});

test('máximo de episódios: do período, senão o padrão do site; sem minutos', () => {
  assert.deepEqual(limitesHorario({ max_eps_dia: 6, max_horas_dia: 5 }, { max_eps: 4, max_horas: 2 }), { eps: 4, minutos: null });
  assert.deepEqual(limitesHorario({ max_eps_dia: 6 }, {}), { eps: 6, minutos: null });
  assert.deepEqual(limitesHorario({}, {}), { eps: null, minutos: null });
});

test('duração guardada só para mostrar: real do catálogo, senão a da faixa, senão um padrão', () => {
  assert.equal(minutosPedido({ categoria: filme, opcao: { minutos: 180 }, duracao: 166, tipo: 'filme' }), 166);
  assert.equal(minutosPedido({ categoria: filme, opcao: {}, tipo: 'filme' }), 120);
  assert.equal(minutosPedido({ categoria: anime, opcao: {}, quantidade: 3, tipo: 'anime' }), 75);
  assert.equal(textoTempo(45), '45 min');
  assert.equal(textoTempo(136), '2h16');
});

const CATS = [
  { nome: 'Animes', ativo: true, opcoes: [{ rotulo: 'Episódio', valor: 5 }] },
  { nome: 'Desenhos', ativo: true, opcoes: [{ rotulo: 'Episódio', valor: 5 }], regra_curto: { ate_min: 15, pct: 50 } },
  { nome: 'Séries', ativo: true, opcoes: [{ rotulo: 'Episódio', valor: 15 }], regra_curto: { ate_min: 15, pct: 50 } },
];
test('desenho curto: episódio com menos de 15 min custa metade do preço do anime', () => {
  const [, des, serie] = CATS;
  assert.deepEqual(regraCurto(des), { ate: 15, pct: 50 });
  assert.equal(precoCurto(des, CATS), 2.5);
  assert.ok(ehCurto(des, 11)); assert.ok(!ehCurto(des, 15)); assert.ok(!ehCurto(des, null));
  assert.equal(precoItem(des, des.opcoes[0], 11, CATS), 2.5);
  assert.equal(precoItem(des, des.opcoes[0], 15, CATS), 5);   // 15 min ou mais: preço normal
  assert.equal(precoItem(des, des.opcoes[0], null, CATS), 5); // duração desconhecida: preço normal
  assert.equal(precoItem(serie, serie.opcoes[0], 11, CATS), 15); // só vale para Desenhos
  assert.equal(precoItem({ ...des, regra_curto: null }, des.opcoes[0], 11, CATS), 5); // regra desligada
  assert.equal(precoCurto({ ...des, regra_curto: { ate_min: 15, pct: 40 } }, CATS), 2);
  assert.equal(precoCurto(des, [CATS[1]]), null); // sem tipo Animes ativo, não há preço de curto
});

// Modo demonstração de verdade (mesma regra do banco), com localStorage de mentira
test('demonstração: um por período, máximo de episódios e preço do desenho curto', async () => {
  const guardado = new Map();
  globalThis.localStorage = { getItem: (k) => guardado.get(k) ?? null, setItem: (k, v) => guardado.set(k, String(v)), removeItem: (k) => guardado.delete(k) };
  const { criar } = await import('../js/backend-demo.js');
  criar();
  const bd = JSON.parse(guardado.get('patrocinios-demo-v1'));
  const dia = '2030-01-10';
  bd.disponibilidade = [{ data: dia, periodo: 'noite', max_horas: 5, max_eps: 4 }, { data: dia, periodo: 'tarde' }, { data: dia, periodo: 'manha' }];
  bd.usuario = { id: 'u1', email: 'teste@exemplo.com' };
  guardado.set('patrocinios-demo-v1', JSON.stringify(bd));
  const api = criar();
  const anime = (q, periodo = 'noite') => ({ categoria_id: 'c3', opcao: 0, quantidade: q, titulo: 'Frieren', data: dia, periodo });
  await assert.rejects(api.pagar(anime(5)), /no máximo 4 episódios/);
  const a = await api.pagar(anime(4)); await api.confirmarDemo(a.id);
  // a noite já tem um: mais ninguém, nem filme curto (o tempo de 5 h não vale mais)
  const bd2 = JSON.parse(guardado.get('patrocinios-demo-v1')); bd2.usuario = { id: 'u2' }; guardado.set('patrocinios-demo-v1', JSON.stringify(bd2));
  const api2 = criar();
  await assert.rejects(api2.pagar({ categoria_id: 'c1', opcao: 0, quantidade: 1, titulo: 'Toy Story', data: dia, periodo: 'noite' }), /Alguém acabou de reservar/);
  // desenho com episódio de 11 min: R$ 2,50 por episódio; com 22 min: R$ 5
  const curto = await api2.pagar({ categoria_id: 'c4', opcao: 0, quantidade: 4, titulo: 'Hora de Aventura', duracao: 11, data: dia, periodo: 'tarde' });
  assert.equal(curto.valor, 10);
  const normal = await api2.pagar({ categoria_id: 'c4', opcao: 0, quantidade: 2, titulo: 'Avatar', duracao: 23, data: dia, periodo: 'manha' });
  assert.equal(normal.valor, 10);
});
