// "Em massa" (aba Dias liberados): o que as caixas mostram e o que "Aplicar" grava, numa semana,
// no mês ou no ano todo. Cada período liberado recebe um patrocínio; o dono escolhe o máximo de episódios.
// Funções puras, sem tela nem banco, para poderem ser testadas (testes/dias-massa.test.mjs).

export const PERIODOS_IDS = ['manha', 'tarde', 'noite'];
const NOMES_PER = { manha: 'Manhã', tarde: 'Tarde', noite: 'Noite' };
const NOMES_DOW = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
const ORDEM_DOW = [1, 2, 3, 4, 5, 6, 0]; // segunda primeiro

const doisDig = (n) => String(n).padStart(2, '0');
const limpaLim = (v) => (v == null || v === '' || !(Number(v) > 0) ? null : Number(v));

// Só os dias do mês (não os dias de outro mês que aparecem esmaecidos no calendário), de hoje em diante
export function diasDoMes(ano, mes, hoje) {
  const fim = new Date(ano, mes + 1, 0).getDate();
  const lista = [];
  for (let d = 1; d <= fim; d++) {
    const data = `${ano}-${doisDig(mes + 1)}-${doisDig(d)}`;
    if (data < hoje) continue;
    lista.push({ data, dow: new Date(ano, mes, d).getDay() });
  }
  return lista;
}

// Dias de um intervalo (AAAA-MM-DD, os dois inclusos), de hoje em diante
export function diasEntre(de, ate, hoje) {
  const lista = [];
  const [a, m, d] = de.split('-').map(Number);
  for (let dt = new Date(a, m - 1, d); ; dt.setDate(dt.getDate() + 1)) {
    const data = `${dt.getFullYear()}-${doisDig(dt.getMonth() + 1)}-${doisDig(dt.getDate())}`;
    if (data > ate) break;
    if (data >= hoje) lista.push({ data, dow: dt.getDay() });
  }
  return lista;
}
// Onde aplicar: { escopo: 'semana', de } (de = segunda-feira), { escopo: 'mes', ano, mes } ou { escopo: 'ano', ano }
export function diasDoEscopo({ escopo = 'mes', ano, mes, de, hoje }) {
  if (escopo === 'semana') {
    const [a, m, d] = de.split('-').map(Number);
    const f = new Date(a, m - 1, d + 6);
    return diasEntre(de, `${f.getFullYear()}-${doisDig(f.getMonth() + 1)}-${doisDig(f.getDate())}`, hoje);
  }
  if (escopo === 'ano') return diasEntre(`${ano}-01-01`, `${ano}-12-31`, hoje);
  return diasDoMes(ano, mes, hoje);
}

// Como as caixas começam: o que já está valendo no mês.
// on: Map "AAAA-MM-DD|periodo" -> { max_eps }
// persPreferidos: os períodos que o dono usou da última vez (assim a caixa de Manhã não aparece marcada
// só porque um sábado teve manhã liberada à mão).
export function estadoInicial({ ano, mes, hoje, on, persPreferidos = null }) {
  const dias = diasDoMes(ano, mes, hoje);
  const comAlgo = PERIODOS_IDS.filter((p) => dias.some((d) => on.has(`${d.data}|${p}`)));
  const pref = (persPreferidos || []).filter((p) => PERIODOS_IDS.includes(p));
  const pers = pref.length ? PERIODOS_IDS.filter((p) => pref.includes(p)) : comAlgo;
  if (!comAlgo.length || !pers.some((p) => comAlgo.includes(p))) {
    const vazio = { dows: [1, 2, 3, 4, 5], pers: pref.length ? pers : ['noite'], limites: { max_eps: null }, padrao: true, misturado: false };
    return { ...vazio, uniforme: !comAlgo.length };
  }
  const dows = [...new Set(dias.filter((d) => pers.some((p) => on.has(`${d.data}|${p}`))).map((d) => d.dow))];
  // limite: só preenche se todos os horários liberados tiverem o mesmo
  const valores = [];
  dias.forEach((d) => pers.forEach((p) => { const l = on.get(`${d.data}|${p}`); if (l) valores.push(l); }));
  // se forem diferentes, usa o que a maioria tem (para "Aplicar" não apagar o limite de quase todos os dias)
  const maisComum = (campo) => {
    const cont = new Map();
    valores.forEach((l) => { const x = limpaLim(l[campo]); cont.set(x, (cont.get(x) || 0) + 1); });
    return [...cont].sort((p, q) => q[1] - p[1])[0][0];
  };
  const todosIguais = (campo) => valores.every((l) => limpaLim(l[campo]) === limpaLim(valores[0][campo]));
  const eps = maisComum('max_eps');
  const r = {
    dows: ORDEM_DOW.filter((d) => dows.includes(d)), pers,
    limites: { max_eps: eps },
    padrao: false, misturado: !todosIguais('max_eps'),
  };
  // o mês está igualzinho às caixas? (senão, a tela avisa que aplicar vai deixar todos iguais)
  const p = planoMes({ ano, mes, hoje, on, ...r });
  r.uniforme = !p.liberar.length && !p.bloquear.length;
  return r;
}

// O que "Aplicar" faz, nos períodos marcados (na semana, no mês ou no ano):
//  dia da semana marcado    → liberado, com exatamente o máximo de episódios escolhido (vazio = sem limite)
//  dia da semana desmarcado → bloqueado
// Períodos desmarcados ficam como estão. Horários já patrocinados nunca são bloqueados (o patrocínio continua).
// O tempo antigo do período (max_horas) é apagado ao liberar: não existe mais.
// ocupados: Set "AAAA-MM-DD|periodo"; dias: lista pronta (diasDoEscopo), senão os do mês
export function planoMes({ ano, mes, hoje, dows, pers, limites = {}, on, ocupados = new Set(), dias = null }) {
  const lim = { max_eps: limpaLim(limites.max_eps), max_horas: null };
  const liberar = [], bloquear = [], intocados = [];
  for (const { data, dow } of dias || diasDoMes(ano, mes, hoje)) {
    for (const p of pers) {
      const k = `${data}|${p}`;
      const atual = on.get(k);
      const quer = dows.includes(dow);
      if (ocupados.has(k) && !quer) { if (atual) intocados.push(k); continue; }
      if (quer) {
        if (!atual || limpaLim(atual.max_eps) !== lim.max_eps || limpaLim(atual.max_horas) != null) liberar.push({ data, periodo: p, ...lim });
      } else if (atual) {
        bloquear.push({ data, periodo: p });
      }
    }
  }
  return { liberar, bloquear, intocados, limites: lim };
}

const lista = (xs) => (xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} e ${xs[xs.length - 1]}`);

// Frase curta do que vai acontecer, mostrada antes de aplicar
const ONDE = { semana: 'a semana', mes: 'o mês', ano: 'o ano' };
export function resumoPlano(plano, { dows, pers, escopo = 'mes' }) {
  if (!pers.length) return 'Marque pelo menos um período.';
  const nomesPer = lista(pers.map((p) => NOMES_PER[p]));
  const sim = ORDEM_DOW.filter((d) => dows.includes(d)).map((d) => NOMES_DOW[d]);
  const nao = ORDEM_DOW.filter((d) => !dows.includes(d)).map((d) => NOMES_DOW[d]);
  const { liberar, bloquear, intocados, limites } = plano;
  if (!liberar.length && !bloquear.length) return `Nada muda: ${ONDE[escopo] || 'o mês'} já está assim.`;
  const partes = [];
  const lim = limites.max_eps ? `até ${limites.max_eps} ep. no período` : 'sem limite de episódios';
  if (liberar.length) partes.push(`liberar ${nomesPer} em ${lista(sim)} (${liberar.length} ${liberar.length === 1 ? 'horário' : 'horários'}, ${lim})`);
  if (bloquear.length) partes.push(`bloquear ${nomesPer} em ${lista(nao)} (${bloquear.length} ${bloquear.length === 1 ? 'horário' : 'horários'})`);
  let txt = `Vai ${partes.join(' e ')}.`;
  if (intocados.length) txt += ` ${intocados.length} ${intocados.length === 1 ? 'horário já patrocinado não é bloqueado' : 'horários já patrocinados não são bloqueados'}.`;
  return txt;
}
