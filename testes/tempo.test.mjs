// Testes do tempo disponível por período (js/tempo.js): rode com  node --test testes/tempo.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { situacao, cabe, minutosPedido, textoTempo, horasDeCampos, camposDeHoras, capacidade } from '../js/tempo.js';

const anime = { usa_quantidade: true };
const filme = { usa_quantidade: false };

test('noite de 5 h: 2 episódios de anime e depois um filme cabem; filme grande demais não', () => {
  const disp = { max_horas: 5 };
  const eps = minutosPedido({ categoria: anime, opcao: { minutos: 25 }, quantidade: 2, tipo: 'anime' });
  assert.equal(eps, 50);
  const itens = [{ status: 'pago', minutos: eps }];
  const s = situacao({ site: {}, disp, itens });
  assert.equal(s.restante, 250); // 4h10
  assert.equal(textoTempo(s.restante), '4h10');
  assert.ok(s.livre);
  assert.ok(cabe({ site: {}, disp, itens, min: 166 })); // filme de 2h46
  const itens2 = [...itens, { status: 'pago', minutos: 166 }];
  assert.equal(situacao({ site: {}, disp, itens: itens2 }).restante, 84);
  assert.ok(!cabe({ site: {}, disp, itens: itens2, min: 160 })); // 2h40 não cabe em 1h24
  assert.ok(cabe({ site: {}, disp, itens: itens2, min: 84 }));
});

test('filme usa a duração real do catálogo; sem ela, a da faixa; sem faixa, um padrão', () => {
  assert.equal(minutosPedido({ categoria: filme, opcao: { minutos: 180 }, duracao: 166, tipo: 'filme' }), 166);
  assert.equal(minutosPedido({ categoria: filme, opcao: { minutos: 120 }, tipo: 'filme' }), 120);
  assert.equal(minutosPedido({ categoria: filme, opcao: {}, tipo: 'filme' }), 120);
  assert.equal(minutosPedido({ categoria: anime, opcao: {}, quantidade: 3, tipo: 'anime' }), 75);
  assert.equal(minutosPedido({ categoria: { usa_quantidade: true }, opcao: {}, quantidade: 2, tipo: 'serie' }), 90);
  // filme ignora quantidade
  assert.equal(minutosPedido({ categoria: filme, opcao: { minutos: 120 }, quantidade: 5 }), 120);
});

test('sem tempo definido: vale a regra antiga, um patrocínio por período', () => {
  const s0 = situacao({ site: {}, disp: {}, itens: [] });
  assert.equal(s0.cap, null); assert.ok(s0.livre);
  const s1 = situacao({ site: {}, disp: {}, itens: [{ status: 'pago', minutos: 50 }] });
  assert.ok(!s1.livre);
  assert.ok(!cabe({ site: {}, disp: {}, itens: [{ status: 'pago' }], min: 10 }));
});

test('padrão do site vale quando o dia não tem tempo próprio; período bloqueado nunca é livre', () => {
  assert.equal(capacidade({ max_horas_dia: 3.5 }, {}), 210);
  assert.equal(capacidade({ max_horas_dia: 3.5 }, { max_horas: 1 }), 60);
  assert.ok(!situacao({ site: { max_horas_dia: 5 }, disp: null, itens: [] }).livre);
  assert.ok(!situacao({ site: {}, disp: { max_horas: 5 }, itens: [], passado: true }).livre);
});

test('reserva em andamento também ocupa tempo; sobra pequena não conta como livre', () => {
  const s = situacao({ site: {}, disp: { max_horas: 1 }, itens: [{ status: 'pendente', minutos: 55 }] });
  assert.equal(s.restante, 5);
  assert.ok(!s.livre);
});

test('campo de horas e minutos do painel', () => {
  assert.equal(horasDeCampos('5', ''), 5);
  assert.equal(horasDeCampos('3', '30'), 3.5);
  assert.equal(Math.round(horasDeCampos('3', '20') * 60), 200);
  assert.equal(horasDeCampos('0', '45') * 60, 45);
  assert.equal(horasDeCampos('', ''), null);
  assert.deepEqual(camposDeHoras(3.5), { h: '3', m: '30' });
  assert.deepEqual(camposDeHoras(5), { h: '5', m: '' });
  assert.deepEqual(camposDeHoras(null), { h: '', m: '' });
  assert.deepEqual(camposDeHoras(horasDeCampos('3', '20')), { h: '3', m: '20' });
  assert.equal(textoTempo(45), '45 min');
  assert.equal(textoTempo(300), '5h');
});

// Modo demonstração de verdade (mesma regra do banco), com localStorage de mentira
test('demonstração: vários pedidos dividem a noite e o que não cabe é recusado com o tempo que sobra', async () => {
  const guardado = new Map();
  globalThis.document ??= { addEventListener() {}, querySelector() { return null; }, createElement() { return {}; } };
  globalThis.localStorage = { getItem: (k) => guardado.get(k) ?? null, setItem: (k, v) => guardado.set(k, String(v)), removeItem: (k) => guardado.delete(k) };
  const { criar } = await import('../js/backend-demo.js');
  criar();
  const bd = JSON.parse(guardado.get('patrocinios-demo-v1'));
  const dia = '2030-01-10';
  bd.disponibilidade = [{ data: dia, periodo: 'noite', max_horas: 5 }, { data: dia, periodo: 'tarde' }];
  bd.usuario = { id: 'u1', email: 'teste@exemplo.com' };
  guardado.set('patrocinios-demo-v1', JSON.stringify(bd));
  const api = criar();
  const anime = (q) => ({ categoria_id: 'c3', opcao: 0, quantidade: q, titulo: 'Frieren', data: dia, periodo: 'noite' });
  const filme = (opcao) => ({ categoria_id: 'c1', opcao, quantidade: 1, titulo: 'Filme', data: dia, periodo: 'noite' });
  const a = await api.pagar(anime(2)); await api.confirmarDemo(a.id);           // 50 min
  const b = await api.pagar(filme(3)); await api.confirmarDemo(b.id);           // faixa "3h ou mais" = 240 min → 290
  let ag = (await api.agenda(dia, dia)).filter((x) => x.periodo === 'noite');
  assert.equal(ag.length, 2);
  assert.equal(ag.reduce((s, x) => s + x.minutos, 0), 290);
  await assert.rejects(api.pagar(filme(0)), /só sobram 10 min/);               // 120 min não cabe
  // outra pessoa pede 10 min? anime de 25 min não cabe
  await assert.rejects(api.pagar(anime(1)), /só sobram 10 min/);
  // tarde sem tempo definido: um por período
  const c = await api.pagar({ ...anime(1), periodo: 'tarde' }); await api.confirmarDemo(c.id);
  const bd2 = JSON.parse(guardado.get('patrocinios-demo-v1')); bd2.usuario = { id: 'u2' }; guardado.set('patrocinios-demo-v1', JSON.stringify(bd2));
  await assert.rejects(criar().pagar({ ...anime(1), periodo: 'tarde' }), /Alguém acabou de reservar/);
});

test('antes da migração (patrocínio sem "minutos"): um por período, mesmo com tempo definido', () => {
  const s = situacao({ site: {}, disp: { max_horas: 5 }, itens: [{ status: 'pago' }] });
  assert.equal(s.cap, null);
  assert.ok(!s.livre);
  assert.ok(situacao({ site: {}, disp: { max_horas: 5 }, itens: [] }).livre);
});
