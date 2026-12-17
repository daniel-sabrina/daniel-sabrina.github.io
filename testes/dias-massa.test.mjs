// Testes do "Em massa, neste mês" (aba Dias liberados).
// Rodar:  node --test testes/
// Usa a lógica de verdade (js/dias-massa.js) e o backend de demonstração de verdade (js/backend-demo.js),
// com um localStorage de mentira.
import test from 'node:test';
import assert from 'node:assert/strict';

const guardado = new Map();
globalThis.document ??= { addEventListener() {}, querySelector() { return null; }, createElement() { return {}; } }; // util.js liga atalhos de teclado ao carregar
globalThis.localStorage = { getItem: (k) => guardado.get(k) ?? null, setItem: (k, v) => guardado.set(k, String(v)), removeItem: (k) => guardado.delete(k) };

const { diasDoMes, diasDoEscopo, estadoInicial, planoMes, resumoPlano, PERIODOS_IDS } = await import('../js/dias-massa.js');
const { criar } = await import('../js/backend-demo.js');

const DOWS = [0, 1, 2, 3, 4, 5, 6];
const LIMITES = [{}, { max_eps: 4 }, { max_horas: 2.5 }, { max_eps: 3, max_horas: 1 }];
const conjuntos = (xs) => xs.reduce((acc, x) => acc.concat(acc.map((c) => [...c, x])), [[]]);

// banco de demonstração limpo, só com a disponibilidade dada
async function banco(disp = []) {
  guardado.clear();
  const api = criar();
  await api.disponibilidade('2000-01-01', '2000-01-01'); // garante que o banco de exemplo foi criado
  const bd = JSON.parse(guardado.get('patrocinios-demo-v1'));
  bd.disponibilidade = disp.map((x) => ({ ...x }));
  guardado.set('patrocinios-demo-v1', JSON.stringify(bd));
  return criar();
}
async function estado(api, ano, mes) {
  const ini = `${ano}-${String(mes + 1).padStart(2, '0')}-01`;
  const fim = `${ano}-${String(mes + 1).padStart(2, '0')}-31`;
  const disp = await api.disponibilidade(ini, fim);
  return new Map(disp.map((x) => [`${x.data}|${x.periodo}`, x]));
}
async function aplicar(api, plano) {
  await api.definirDisponibilidade(plano.liberar, true);
  await api.definirDisponibilidade(plano.bloquear, false);
}
const lim = (v) => (Number(v) > 0 ? Number(v) : null);

// confere que o mês ficou exatamente como as caixas pediam
function confere(on, { ano, mes, hoje, dows, pers, limites }, antes, ocupados = new Set()) {
  for (const { data, dow } of diasDoMes(ano, mes, hoje)) {
    for (const p of PERIODOS_IDS) {
      const k = `${data}|${p}`;
      const ago = on.get(k);
      if ((ocupados.has(k) && !dows.includes(dow)) || !pers.includes(p)) {
        // período desmarcado, ou já patrocinado num dia desmarcado: igual a antes
        assert.equal(!!ago, !!antes.get(k), `${k} não devia mudar`);
        if (ago) assert.deepEqual([lim(ago.max_eps), lim(ago.max_horas)], [lim(antes.get(k).max_eps), lim(antes.get(k).max_horas)], `${k}: limite não devia mudar`);
        continue;
      }
      if (dows.includes(dow)) {
        assert.ok(ago, `${k} devia estar liberado`);
        assert.equal(lim(ago.max_eps), lim(limites.max_eps), `${k}: máx. episódios`);
        assert.equal(lim(ago.max_horas), null, `${k}: o tempo por período não existe mais`);
      } else {
        assert.ok(!ago, `${k} devia estar bloqueado`);
      }
    }
  }
}

test('só entram os dias do mês (nunca os esmaecidos de outro mês) e de hoje em diante', () => {
  const d = diasDoMes(2027, 0, '2026-12-15');
  assert.equal(d.length, 31);
  assert.equal(d[0].data, '2027-01-01'); assert.equal(d[0].dow, 5); // 1º de janeiro de 2027 é sexta
  assert.equal(d.at(-1).data, '2027-01-31');
  const fev = diasDoMes(2027, 1, '2026-12-15');
  assert.equal(fev.length, 28);
  const dez = diasDoMes(2026, 11, '2026-12-15');
  assert.equal(dez[0].data, '2026-12-15'); // dias que já passaram não mudam
  assert.equal(diasDoMes(2028, 1, '2026-12-15').length, 29); // ano bissexto
});

test('o caso relatado: desmarcar terça bloqueia as terças', async () => {
  const ano = 2027, mes = 0, hoje = '2026-12-15';
  // antes: Seg a Sex com Noite liberada (como na primeira captura)
  const ini = planoMes({ ano, mes, hoje, dows: [1, 2, 3, 4, 5], pers: ['noite'], limites: {}, on: new Map() });
  const api = await banco();
  await aplicar(api, ini);
  let on = await estado(api, ano, mes);
  assert.ok(on.has('2027-01-05|noite')); // terça
  // depois: tira a terça e põe máx. 4 episódios
  const sel = { dows: [1, 3, 4, 5], pers: ['noite'], limites: { max_eps: 4 } };
  const plano = planoMes({ ano, mes, hoje, on, ...sel });
  assert.match(resumoPlano(plano, sel), /bloquear Noite em Ter, Sáb e Dom \(4 horários\)/);
  await aplicar(api, plano);
  on = await estado(api, ano, mes);
  for (const terca of ['2027-01-05', '2027-01-12', '2027-01-19', '2027-01-26']) assert.ok(!on.has(`${terca}|noite`), `${terca} devia estar bloqueada`);
  assert.equal(on.get('2027-01-04|noite').max_eps, 4);
  // as caixas voltam mostrando exatamente isso
  const e = estadoInicial({ ano, mes, hoje, on });
  assert.deepEqual(e.dows, [1, 3, 4, 5]); assert.deepEqual(e.pers, ['noite']); assert.equal(e.limites.max_eps, 4);
});

test('liberar sem limite apaga o limite antigo (o amarelo "Com limite" não fica sobrando)', async () => {
  const ano = 2027, mes = 0, hoje = '2026-12-15';
  const api = await banco();
  await aplicar(api, planoMes({ ano, mes, hoje, dows: [1, 2, 3, 4, 5], pers: ['noite'], limites: { max_eps: 4, max_horas: 2 }, on: new Map() }));
  let on = await estado(api, ano, mes);
  const plano = planoMes({ ano, mes, hoje, dows: [1, 2, 3, 4, 5], pers: ['noite'], limites: { max_eps: '', max_horas: '' }, on });
  assert.equal(plano.liberar.length, 21); // todos mudam (perdem o limite)
  await aplicar(api, plano);
  on = await estado(api, ano, mes);
  for (const [, x] of on) { assert.equal(lim(x.max_eps), null); assert.equal(lim(x.max_horas), null); }
});

test('todas as combinações de dias da semana × períodos × limites, em meses que começam em dias diferentes', async () => {
  const hoje = '2026-12-15';
  // meses que começam em todos os dias da semana
  const meses = [[2027, 0], [2027, 1], [2027, 2], [2027, 3], [2027, 4], [2027, 5], [2027, 7], [2027, 8]];
  const inicios = new Set(meses.map(([a, m]) => new Date(a, m, 1).getDay()));
  assert.equal(inicios.size, 7, 'os meses testados começam em todos os dias da semana');
  const todosDows = conjuntos(DOWS); // 128 combinações
  const todosPers = conjuntos(PERIODOS_IDS).filter((p) => p.length); // 7
  let casos = 0;
  for (const [ano, mes] of meses) {
    // estado de partida bagunçado: alguns horários liberados com limites variados
    const partida = [];
    diasDoMes(ano, mes, hoje).forEach(({ data }, i) => PERIODOS_IDS.forEach((p, j) => { if ((i + j) % 3 === 0) partida.push({ data, periodo: p, ...(i % 4 === 0 ? { max_eps: 2 } : {}) }); }));
    for (let n = 0; n < todosDows.length; n += 3) {
      const dows = todosDows[n];
      const pers = todosPers[n % todosPers.length];
      const limites = LIMITES[n % LIMITES.length];
      const api = await banco(partida);
      const antes = await estado(api, ano, mes);
      const sel = { ano, mes, hoje, dows, pers, limites };
      const plano = planoMes({ ...sel, on: antes });
      await aplicar(api, plano);
      const depois = await estado(api, ano, mes);
      confere(depois, sel, antes);
      // aplicar de novo não muda nada
      const denovo = planoMes({ ...sel, on: depois });
      assert.equal(denovo.liberar.length + denovo.bloquear.length, 0, 'aplicar duas vezes seguidas não muda nada');
      assert.equal(resumoPlano(denovo, sel), 'Nada muda: o mês já está assim.');
      // fora do mês e antes de hoje nada mudou
      for (const [k] of depois) if (!k.startsWith(`${ano}-${String(mes + 1).padStart(2, '0')}`)) assert.fail(`mexeu fora do mês: ${k}`);
      casos++;
    }
  }
  assert.ok(casos > 300, `${casos} casos`);
});

test('cada dia da semana e cada período, sozinho, marcado e desmarcado', async () => {
  const ano = 2027, mes = 2, hoje = '2026-12-15';
  for (const d of DOWS) for (const p of PERIODOS_IDS) for (const marcado of [true, false]) {
    const api = await banco();
    // começa com tudo liberado no período
    await aplicar(api, planoMes({ ano, mes, hoje, dows: DOWS, pers: [p], limites: {}, on: new Map() }));
    const antes = await estado(api, ano, mes);
    const dows = marcado ? [d] : DOWS.filter((x) => x !== d);
    const sel = { ano, mes, hoje, dows, pers: [p], limites: {} };
    await aplicar(api, planoMes({ ...sel, on: antes }));
    confere(await estado(api, ano, mes), sel, antes);
  }
});

test('desfazer: aplicar A, depois B, depois A de novo volta exatamente para A', async () => {
  const ano = 2027, mes = 3, hoje = '2026-12-15';
  const A = { dows: [1, 2, 3, 4, 5], pers: ['tarde', 'noite'], limites: { max_eps: 3 } };
  const B = { dows: [0, 6], pers: ['noite'], limites: {} };
  const api = await banco();
  await aplicar(api, planoMes({ ano, mes, hoje, on: new Map(), ...A }));
  const fotoA = await estado(api, ano, mes);
  await aplicar(api, planoMes({ ano, mes, hoje, on: fotoA, ...B }));
  await aplicar(api, planoMes({ ano, mes, hoje, on: await estado(api, ano, mes), ...A }));
  const volta = await estado(api, ano, mes);
  assert.deepEqual([...volta.keys()].sort(), [...fotoA.keys()].sort());
  for (const [k, x] of volta) assert.equal(lim(x.max_eps), lim(fotoA.get(k).max_eps), k);
});

test('horários já patrocinados nunca são bloqueados, mas recebem o tempo escolhido', async () => {
  const ano = 2027, mes = 0, hoje = '2026-12-15';
  const api = await banco();
  await aplicar(api, planoMes({ ano, mes, hoje, dows: DOWS, pers: ['noite'], limites: { max_eps: 2 }, on: new Map() }));
  const antes = await estado(api, ano, mes);
  const ocupados = new Set(['2027-01-05|noite', '2027-01-06|noite']); // uma terça e uma quarta
  const sel = { ano, mes, hoje, dows: [1, 3, 4, 5], pers: ['noite'], limites: { max_eps: 5 } };
  const plano = planoMes({ ...sel, on: antes, ocupados });
  assert.ok(!plano.bloquear.some((x) => ocupados.has(`${x.data}|${x.periodo}`)));
  // a quarta patrocinada (dia marcado) ganha o novo limite; a terça (desmarcada) não é bloqueada
  assert.ok(plano.liberar.some((x) => x.data === '2027-01-06' && x.periodo === 'noite' && x.max_eps === 5));
  assert.ok(!plano.liberar.some((x) => x.data === '2027-01-05'));
  assert.equal(plano.intocados.length, 1);
  assert.match(resumoPlano(plano, sel), /1 horário já patrocinado não é bloqueado/);
  await aplicar(api, plano);
  const depois = await estado(api, ano, mes);
  confere(depois, sel, antes, ocupados);
  assert.equal(depois.get('2027-01-05|noite').max_eps, 2);
  assert.equal(depois.get('2027-01-06|noite').max_eps, 5);
});

test('dias que já passaram não mudam', async () => {
  const ano = 2026, mes = 11, hoje = '2026-12-15';
  const api = await banco([{ data: '2026-12-01', periodo: 'noite' }, { data: '2026-12-14', periodo: 'noite' }]);
  await aplicar(api, planoMes({ ano, mes, hoje, dows: [], pers: PERIODOS_IDS, limites: {}, on: await estado(api, ano, mes) }));
  const on = await estado(api, ano, mes);
  assert.ok(on.has('2026-12-01|noite')); assert.ok(on.has('2026-12-14|noite'));
});

test('estado inicial: mês vazio usa o padrão; limites diferentes deixam o campo vazio e avisam', () => {
  const vazio = estadoInicial({ ano: 2027, mes: 0, hoje: '2026-12-15', on: new Map() });
  assert.deepEqual([vazio.dows, vazio.pers, vazio.padrao], [[1, 2, 3, 4, 5], ['noite'], true]);
  const on = new Map([['2027-01-04|noite', { max_eps: 2 }], ['2027-01-05|noite', { max_eps: 3 }], ['2027-01-09|manha', {}]]);
  const e = estadoInicial({ ano: 2027, mes: 0, hoje: '2026-12-15', on });
  assert.deepEqual(e.pers, ['manha', 'noite']);
  assert.deepEqual(e.dows, [1, 2, 6]);
  assert.equal(e.limites.max_eps, 2); assert.equal(e.misturado, true);
});

test('o resumo diz o que vai acontecer', () => {
  const sel = { dows: [1, 3, 4, 5], pers: ['noite'] };
  const p = planoMes({ ano: 2027, mes: 0, hoje: '2026-12-15', on: new Map([['2027-01-05|noite', {}]]), limites: { max_eps: 4 }, ...sel });
  const r = resumoPlano(p, sel);
  assert.match(r, /^Vai liberar Noite em Seg, Qua, Qui e Sex \(17 horários, até 4 ep\. no período\) e bloquear Noite em Ter, Sáb e Dom \(1 horário\)\.$/);
  assert.equal(resumoPlano(p, { dows: [], pers: [] }), 'Marque pelo menos um período.');
});

test('períodos preferidos: a caixa de Manhã não aparece marcada só porque um sábado teve manhã', () => {
  const on = new Map([['2027-01-04|noite', {}], ['2027-01-05|noite', {}], ['2027-01-09|manha', {}]]);
  const e = estadoInicial({ ano: 2027, mes: 0, hoje: '2026-12-15', on, persPreferidos: ['noite'] });
  assert.deepEqual(e.pers, ['noite']);
  assert.deepEqual(e.dows, [1, 2]);
  // aplicar o que as caixas mostram não mexe na manhã do sábado
  const p = planoMes({ ano: 2027, mes: 0, hoje: '2026-12-15', on, ...e });
  assert.ok(![...p.liberar, ...p.bloquear].some((x) => x.periodo === 'manha'));
  // mês uniforme → "Nada muda"
  const igual = new Map(diasDoMes(2027, 0, '2026-12-15').filter((d) => [1, 3, 4, 5].includes(d.dow)).map((d) => [`${d.data}|noite`, { max_eps: 4 }]));
  const u = estadoInicial({ ano: 2027, mes: 0, hoje: '2026-12-15', on: igual, persPreferidos: ['noite'] });
  assert.equal(u.uniforme, true); assert.equal(u.limites.max_eps, 4);
  assert.equal(resumoPlano(planoMes({ ano: 2027, mes: 0, hoje: '2026-12-15', on: igual, ...u }), u), 'Nada muda: o mês já está assim.');
});

test('um dia com limite diferente: o campo vem com o limite da maioria e aplicar só acerta aquele dia', () => {
  const ano = 2027, mes = 0, hoje = '2026-12-15';
  const on = new Map(diasDoMes(ano, mes, hoje).filter((d) => [1, 3, 4, 5].includes(d.dow)).map((d) => [`${d.data}|noite`, { max_eps: 4 }]));
  on.set('2027-01-06|noite', { max_eps: 2 });
  const e = estadoInicial({ ano, mes, hoje, on, persPreferidos: ['noite'] });
  assert.equal(e.limites.max_eps, 4); assert.equal(e.misturado, true); assert.equal(e.uniforme, false);
  const p = planoMes({ ano, mes, hoje, on, ...e });
  assert.deepEqual(p.liberar.map((x) => x.data), ['2027-01-06']); assert.equal(p.bloquear.length, 0);
});

test('em massa numa semana (seg. a dom., de hoje em diante) e no ano todo', () => {
  const sem = diasDoEscopo({ escopo: 'semana', de: '2026-12-14', hoje: '2026-12-17' });
  assert.deepEqual(sem.map((x) => x.data), ['2026-12-17', '2026-12-18', '2026-12-19', '2026-12-20']);
  const virada = diasDoEscopo({ escopo: 'semana', de: '2026-12-28', hoje: '2026-12-17' });
  assert.deepEqual([virada[0].data, virada.at(-1).data, virada.length], ['2026-12-28', '2027-01-03', 7]);
  assert.equal(diasDoEscopo({ escopo: 'ano', ano: 2027, hoje: '2026-12-17' }).length, 365);
  assert.equal(diasDoEscopo({ escopo: 'ano', ano: 2026, hoje: '2026-12-17' }).length, 15);
  // plano no ano: libera as noites de seg. a sex. do ano inteiro com até 6 episódios
  const dias = diasDoEscopo({ escopo: 'ano', ano: 2027, hoje: '2026-12-17' });
  const p = planoMes({ hoje: '2026-12-17', dows: [1, 2, 3, 4, 5], pers: ['noite'], limites: { max_eps: 6 }, on: new Map(), dias });
  assert.equal(p.liberar.length, 261);
  assert.ok(p.liberar.every((x) => x.max_eps === 6 && x.max_horas === null));
  assert.match(resumoPlano(p, { dows: [1, 2, 3, 4, 5], pers: ['noite'], escopo: 'ano' }), /261 horários, até 6 ep\. no período/);
  assert.equal(resumoPlano(planoMes({ hoje: '2026-12-17', dows: [], pers: ['noite'], on: new Map(), dias: sem }), { dows: [], pers: ['noite'], escopo: 'semana' }), 'Nada muda: a semana já está assim.');
});
