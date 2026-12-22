// Painel do dono: dias liberados, patrocínios, tipos e preços, metas e dados do site.
import { api, modoDemo } from './api.js?v=mxysosfe';
import {
  PERIODOS, nomePeriodo, DIAS_CURTOS, MESES, brl, esc, ymd, deYmd, somaDias, inicioSemana, hoje,
  fmtDiaCurto, fotoOu, icone, ICONE_GOOGLE, reduzirImagem, aviso, abrirModal, fecharModal, carregando, textoEps,
  ORIGENS, nomeOrigem, iconeOrigem, tipoCatalogo, classeTitulo, tipoAceita,
} from './util.js?v=mxysosfe';
import { estadoInicial, planoMes, resumoPlano, diasDoEscopo } from './dias-massa.js?v=mxysosfe';
import { duracaoEscolhida } from './duracao.js?v=mxysosfe';
import { CLASSES, FILTRO_PADRAO, NOME_CLASSE, lerFiltro, veredito, seloClasse } from './conteudo.js?v=mxysosfe';
import { ligarVoltar } from './voltar.js?v=mxysosfe';
import { minutosPorItem } from './tempo.js?v=mxysosfe';

const $ = (s, el = document) => el.querySelector(s);
const est = { aba: 'dias', mes: new Date(), filtro: '', categorias: [], metas: [], site: null };

// =====================================================================
//  Acesso
// =====================================================================
async function iniciar() {
  if (modoDemo) {
    const f = $('#faixa-demo');
    f.hidden = false;
    f.innerHTML = '<b>Modo demonstração:</b> qualquer pessoa que entrar vira dono aqui. No site real, só quem estiver na tabela <code>admins</code>.';
  }
  est.site = await api.site();
  $('#site-nome').textContent = est.site.nome;
  if (est.site.avatar_url) $('#site-avatar').src = est.site.avatar_url;

  const usuario = await api.usuario();
  if (!usuario) return telaAcesso('entrar');
  if (!(await api.souDono())) return telaAcesso('negado', usuario);
  $('#acesso').hidden = true;
  $('#conteudo').hidden = false;
  // abas visitadas (para o Voltar do celular levar à aba anterior)
  const visitadas = [est.aba];
  const irAba = (aba) => {
    est.aba = aba;
    const i = visitadas.indexOf(aba);
    if (i >= 0) visitadas.length = i + 1; else visitadas.push(aba);
    document.querySelectorAll('.abas-painel button').forEach((x) => x.setAttribute('aria-selected', String(x.dataset.aba === aba)));
    abrirAba();
  };
  document.querySelector('.abas-painel').onclick = (e) => {
    const b = e.target.closest('[data-aba]');
    if (b) irAba(b.dataset.aba);
  };
  abrirAba();
  ligarVoltar(() => {
    const c = visitadas.slice(1).map(() => ({ fechar: () => { visitadas.pop(); irAba(visitadas[visitadas.length - 1]); } }));
    if (document.querySelector('.modal-fundo')) c.push({ fechar: () => fecharModal() });
    return c;
  });
}

function telaAcesso(tipo, usuario) {
  const el = $('#acesso');
  el.hidden = false;
  if (tipo === 'entrar') {
    el.innerHTML = `<div class="cartao"><h2>Painel do dono</h2><p>Entre com a conta Google de quem administra o site.</p>
      <button class="btn btn-google btn-grande" id="a-entrar">${ICONE_GOOGLE} Entrar com Google</button></div>`;
    $('#a-entrar').onclick = async (e) => {
      carregando(e.currentTarget, true, 'Abrindo…');
      await api.entrar();
      if (modoDemo) location.reload();
    };
  } else {
    el.innerHTML = `<div class="cartao"><h2>Sem acesso</h2>
      <p>Esta conta (${esc(usuario.email || '')}) ainda não é dona do site. Para liberar, rode no Supabase → SQL Editor:</p>
      <code>insert into public.admins (user_id) values ('${esc(usuario.id)}');</code>
      <button class="btn btn-vidro" id="a-sair">${icone('sair')} Sair e trocar de conta</button></div>`;
    $('#a-sair').onclick = async () => { await api.sair(); location.reload(); };
  }
}

function abrirAba() {
  const fn = { dias: abaDias, patrocinios: abaPatrocinios, contas: abaContas, tipos: abaTipos, conteudo: abaConteudo, metas: abaMetas, acessos: abaAcessos, site: abaSite }[est.aba];
  document.body.classList.add('tela-fixa'); // no PC, cada aba cabe na tela e rola só por dentro
  $('#aba').innerHTML = '<div class="esqueleto" style="height:300px"></div>';
  fn().catch((e) => { console.error(e); aviso(e.message, 'erro'); });
}

async function enviarArquivo(arquivo, pasta, maximo = 1280) {
  const blob = await reduzirImagem(arquivo, maximo, 0.85);
  return api.enviarImagem(blob, pasta);
}
function escolherArquivo() {
  return new Promise((ok) => {
    const i = document.createElement('input');
    i.type = 'file';
    i.accept = 'image/*';
    i.onchange = () => ok(i.files[0] || null);
    i.click();
  });
}

// =====================================================================
//  Dias liberados
// =====================================================================
async function abaDias() {
  const m = est.mes;
  const ini = inicioSemana(new Date(m.getFullYear(), m.getMonth(), 1));
  const fim = somaDias(ini, 41);
  const [disp, ag] = await Promise.all([api.disponibilidade(ymd(ini), ymd(fim)), api.agenda(ymd(ini), ymd(fim))]);
  const on = new Set(disp.map((x) => `${x.data}|${x.periodo}`));
  const lims = new Map(disp.map((x) => [`${x.data}|${x.periodo}`, x]));
  est.site ||= await api.site();
  // patrocínios ativos de cada período (pode haver vários, dividindo o tempo)
  const oc = new Map();
  ag.forEach((x) => { const k = `${x.data}|${x.periodo}`; if (!oc.has(k)) oc.set(k, []); oc.get(k).push(x); });
  const h = hoje();

  // caixas do "Em massa": começam mostrando o que já vale no mês
  const onMap = new Map(disp.map((x) => [`${x.data}|${x.periodo}`, x]));
  const ocupados = new Set(oc.keys());
  let persPreferidos = null;
  try { persPreferidos = JSON.parse(localStorage.getItem('massa-periodos') || 'null'); } catch { /* ignora */ }
  const ini0 = estadoInicial({ ano: m.getFullYear(), mes: m.getMonth(), hoje: h, on: onMap, persPreferidos });

  // semanas (seg. a dom.) do mês mostrado que ainda não passaram
  const semanasDoMes = [];
  for (let w = 0; w < 6; w++) {
    const a = somaDias(ini, w * 7), b = somaDias(ini, w * 7 + 6);
    if (a.getMonth() !== m.getMonth() && b.getMonth() !== m.getMonth()) continue;
    if (ymd(b) < h) continue;
    const curto = (x) => `${x.getDate()}/${String(x.getMonth() + 1).padStart(2, '0')}`;
    semanasDoMes.push({ de: ymd(a), ate: ymd(b), nome: `Semana de ${curto(a)} a ${curto(b)}` });
  }
  let grade = DIAS_CURTOS.map((d) => `<div class="dsem">${d}</div>`).join('');
  for (let i = 0; i < 42; i++) {
    const dt = somaDias(ini, i);
    if (i === 35 && dt.getMonth() !== m.getMonth()) break;
    const d = ymd(dt);
    const fora = dt.getMonth() !== m.getMonth();
    const passado = d < h;
    grade += `<div class="dd ${fora ? 'fora' : ''} ${passado ? 'passado' : ''} ${d === h ? 'hoje' : ''}">
      <button class="dd-num" data-dia="${d}" ${passado ? 'disabled' : ''} title="Liberar/bloquear o dia todo">${dt.getDate()}</button>
      <div class="dd-pers">${PERIODOS.map((p) => {
        const k = `${d}|${p.id}`;
        const o = oc.get(k);
        const l = lims.get(k);
        if (o) {
          // já tem patrocínio: tocar abre o dia
          const nomes = o.map((x) => `${x.titulo || 'Reservado'}${x.patrocinador_nome ? ' · ' + x.patrocinador_nome : ''}`).join(' | ');
          return `<button class="pt ocup" data-dia="${d}" data-ocup="1" ${passado ? 'disabled' : ''} title="${p.nome}: ${esc(nomes)}">${p.nome[0]}${o.length > 1 ? `<sup>${o.length}</sup>` : ''}</button>`;
        }
        const temLim = l && l.max_eps;
        return `<button class="pt ${on.has(k) ? 'on' : ''} ${temLim ? 'lim' : ''}" data-dia="${d}" data-per="${p.id}" ${passado ? 'disabled' : ''} title="${p.nome}: ${on.has(k) ? 'liberado' : 'bloqueado'}${temLim ? ` · até ${l.max_eps} ep.` : ''}">${p.nome[0]}</button>`;
      }).join('')}</div></div>`;
  }

  $('#aba').innerHTML = `
    <div class="aba-cab"><div><h2>Dias liberados</h2>
      <p class="sub">Toque em M (manhã), T (tarde) ou N (noite) para liberar ou bloquear. Toque no <b>número do dia</b> para definir o máximo de episódios de cada período. Cada período liberado recebe um patrocínio. Letra roxa = já patrocinado.</p></div>
      <div class="cal-nav"><button class="btn-icone" id="d-ant">${icone('esquerda')}</button>
        <strong>${MESES[m.getMonth()]} ${m.getFullYear()}</strong>
        <button class="btn-icone" id="d-prox">${icone('direita')}</button></div></div>
    <div class="dias-corpo"><div class="cartao dias-cal" style="padding:14px"><div class="dias-grade">${grade}</div>
      <div class="legenda"><span><i class="ponto livre"></i> Liberado</span><span><i class="ponto limite"></i> Com máx. de episódios</span><span><i class="ponto ocupado"></i> Já patrocinado</span><span><i class="ponto bloqueado"></i> Bloqueado</span></div></div>
    <div class="cartao massa">
      <strong>Em massa</strong>
      <div class="m-escopo">
        <select class="campo" id="m-esc" aria-label="Onde aplicar">
          <option value="semana">Numa semana</option>
          <option value="mes" selected>No mês (${esc(MESES[m.getMonth()].toLowerCase())})</option>
          <option value="ano">No ano de ${m.getFullYear()}</option></select>
        <select class="campo" id="m-semana" hidden aria-label="Qual semana">${semanasDoMes.map((w) => `<option value="${w.de}">${esc(w.nome)}</option>`).join('')}</select></div>
      <span class="dica">Marcado = liberado; desmarcado = bloqueado.</span>
      <div class="grupo">${DIAS_CURTOS.map((d, i) => `<label class="chk"><input type="checkbox" name="ds" value="${(i + 1) % 7}" ${ini0.dows.includes((i + 1) % 7) ? 'checked' : ''}>${d}</label>`).join('')}</div>
      <div class="grupo">${PERIODOS.map((p) => `<label class="chk"><input type="checkbox" name="pr" value="${p.id}" ${ini0.pers.includes(p.id) ? 'checked' : ''}>${p.nome}</label>`).join('')}</div>
      <div class="grupo lim-massa"><label title="Máximo de episódios em cada período">Máx. episódios <input class="campo" id="m-eps" type="number" min="1" value="${ini0.limites.max_eps ?? ''}" placeholder="sem limite"></label></div>
      <p class="massa-resumo" id="m-resumo"></p>
      <div class="grupo"><button class="btn btn-primario btn-mini" id="m-aplicar">Aplicar ao mês</button></div>
    </div></div>`;

  $('#d-ant').onclick = () => { est.mes = new Date(m.getFullYear(), m.getMonth() - 1, 1); abaDias(); };
  $('#d-prox').onclick = () => { est.mes = new Date(m.getFullYear(), m.getMonth() + 1, 1); abaDias(); };
  $('.dias-grade').onclick = async (e) => {
    const b = e.target.closest('button[data-dia]');
    if (!b || b.disabled) return;
    const d = b.dataset.dia;
    if (b.dataset.ocup) { editarDia(d, on, lims, oc); return; }
    if (b.dataset.per) {
      await api.definirDisponibilidade([{ data: d, periodo: b.dataset.per }], !b.classList.contains('on'));
    } else {
      editarDia(d, on, lims, oc);
      return;
    }
    abaDias();
  };
  const ano = m.getFullYear();
  // o ano todo precisa dos dias liberados e patrocínios do ano inteiro (busca uma vez, quando escolhe)
  let doAno = null;
  const carregarAno = async () => {
    if (doAno) return doAno;
    const de = `${ano}-01-01` < h ? h : `${ano}-01-01`, ate = `${ano}-12-31`;
    const [dA, aA] = await Promise.all([api.disponibilidade(de, ate), api.agenda(de, ate)]);
    doAno = { on: new Map(dA.map((x) => [`${x.data}|${x.periodo}`, x])), ocupados: new Set(aA.map((x) => `${x.data}|${x.periodo}`)) };
    return doAno;
  };
  const escopo = () => $('#m-esc').value || 'mes';
  const lerMassa = () => ({
    escopo: escopo(),
    dows: [...document.querySelectorAll('input[name=ds]:checked')].map((x) => Number(x.value)),
    pers: [...document.querySelectorAll('input[name=pr]:checked')].map((x) => x.value),
    limites: { max_eps: $('#m-eps').value },
  });
  const planoAtual = () => {
    const sel = lerMassa();
    const dias = diasDoEscopo({ escopo: sel.escopo, ano, mes: m.getMonth(), de: $('#m-semana').value, hoje: h });
    const base = sel.escopo === 'ano' && doAno ? doAno : { on: onMap, ocupados };
    return { sel, plano: planoMes({ hoje: h, ...base, ...sel, dias }) };
  };
  const NOME_BOTAO = { semana: 'Aplicar à semana', mes: 'Aplicar ao mês', ano: `Aplicar ao ano de ${ano}` };
  const atualizarResumo = async () => {
    const e = escopo();
    $('#m-semana').hidden = e !== 'semana';
    if (e === 'semana' && !semanasDoMes.length) { $('#m-resumo').textContent = 'Este mês não tem mais semanas pela frente.'; $('#m-aplicar').disabled = true; return; }
    $('#m-aplicar').textContent = NOME_BOTAO[e];
    if (e === 'ano' && !doAno) { $('#m-resumo').textContent = 'Carregando o ano…'; $('#m-aplicar').disabled = true; await carregarAno(); if (escopo() !== 'ano') return; }
    const { sel, plano } = planoAtual();
    $('#m-resumo').textContent = resumoPlano(plano, sel);
    $('#m-aplicar').disabled = !plano.liberar.length && !plano.bloquear.length;
  };
  document.querySelector('.massa').addEventListener('input', atualizarResumo);
  document.querySelector('.massa').addEventListener('change', (e) => { if (e.target.matches('select')) atualizarResumo(); });
  atualizarResumo();
  $('#m-aplicar').onclick = async (e) => {
    const { plano } = planoAtual();
    if (!plano.liberar.length && !plano.bloquear.length) return;
    const b = e.currentTarget;
    carregando(b, true, 'Aplicando…');
    try {
      await api.definirDisponibilidade(plano.liberar, true);
      await api.definirDisponibilidade(plano.bloquear, false);
      try { localStorage.setItem('massa-periodos', JSON.stringify(lerMassa().pers)); } catch { /* ignora */ }
      aviso(`Pronto: ${plano.liberar.length} liberado(s), ${plano.bloquear.length} bloqueado(s)${plano.intocados.length ? `, ${plano.intocados.length} já patrocinado(s) sem mudança` : ''}.`);
      abaDias();
    } catch (err) { aviso(err.message, 'erro'); carregando(b, false); }
  };
}

// Um dia: liberar/bloquear cada período e definir o limite de episódios e de horas.
function editarDia(d, on, lims, oc) {
  const pad = est.site?.max_eps_dia ? `${est.site.max_eps_dia} ep` : '';
  const m = abrirModal(`
    <h3>${esc(fmtDiaCurto(d))}</h3>
    <p class="sub">Libere os períodos: cada um recebe <b>um</b> patrocínio. Diga quantos episódios cabem em cada um
      (em branco = padrão da aba Site${pad ? `, <b>${pad}</b>` : ', sem limite'}).</p>
    <form id="fd" class="dia-ed">
      <div class="dia-ed-cab"><span></span><span>Liberado</span><span>Máx. episódios</span></div>
      ${PERIODOS.map((p) => {
        const k = `${d}|${p.id}`;
        const l = lims.get(k) || {};
        const o = oc.get(k) || [];
        return `<div class="dia-ed-linha"><b>${p.nome}</b>
          <label class="chk"><input type="checkbox" name="on-${p.id}" ${on.has(k) ? 'checked' : ''}></label>
          <input class="campo" name="eps-${p.id}" type="number" min="1" value="${l.max_eps ?? ''}" placeholder="padrão">
          ${o.length ? `<p class="dia-ed-ja">Já patrocinado: ${o.map((x) => `<b>${esc(x.titulo || 'Reservado')}</b>`).join(', ')}</p>` : ''}</div>`;
      }).join('')}
      <p class="dica">Ex.: Noite com máx. 4 → quem patrocinar anime, série ou desenho pede até 4 episódios. Filme não usa esse limite.</p>
      <div class="modal-acoes"><button class="btn btn-primario btn-grande" type="submit">Salvar o dia</button></div>
    </form>`, { classe: 'modal-dia-ed' });
  $('#fd', m).onsubmit = async (e) => {
    e.preventDefault();
    const v = new FormData(e.target);
    const liberar = [], bloquear = [];
    for (const p of PERIODOS) {
      const k = `${d}|${p.id}`;
      const lim = { max_eps: Number(v.get(`eps-${p.id}`)) || null, max_horas: null };
      if (v.get(`on-${p.id}`)) liberar.push({ data: d, periodo: p.id, ...lim });
      else if (on.has(k)) bloquear.push({ data: d, periodo: p.id });
    }
    const b = e.submitter;
    carregando(b, true, 'Salvando…');
    try {
      await api.definirDisponibilidade(liberar, true);
      await api.definirDisponibilidade(bloquear, false);
      fecharModal(); aviso('Dia salvo!'); abaDias();
    } catch (err) { aviso(err.message, 'erro'); carregando(b, false); }
  };
}

// =====================================================================
//  Patrocínios
// =====================================================================
const NOMES_STATUS = { pago: 'Pago', pendente: 'Aguardando', conflito: 'Conflito', cancelado: 'Cancelado' };

async function abaPatrocinios() {
  est.categorias = await api.categorias({ todas: true });
  est.metas = await api.metas({ todas: true });
  const [lista, trocas] = await Promise.all([api.patrocinios({ status: est.filtro || null }), api.trocasPatrocinios ? api.trocasPatrocinios().catch(() => null) : null]);
  const nTrocas = new Map();
  (trocas || []).forEach((t) => nTrocas.set(String(t.patrocinio_id), (nTrocas.get(String(t.patrocinio_id)) || 0) + 1));
  $('#aba').innerHTML = `
    <div class="aba-cab"><div><h2>Patrocínios</h2>
      <p class="sub">Confira, troque a capa (busca no TMDB), ajuste ou lance um patrocínio recebido por fora (ex.: incentive.gg).</p></div>
      <div class="linha-botoes">
        <select class="campo" id="p-filtro" style="width:auto">
          <option value="">Todos</option>${Object.entries(NOMES_STATUS).map(([k, v]) => `<option value="${k}" ${est.filtro === k ? 'selected' : ''}>${v}</option>`).join('')}
        </select>
        <button class="btn btn-vidro" id="p-trocas">${icone('copiar')} Trocas e saldo${trocas?.length ? ` · ${trocas.length}` : ''}</button>
        <button class="btn btn-primario" id="p-novo">${icone('mais')} Lançar manual</button></div></div>
    <div class="lista-adm rola-aba">${lista.length ? lista.map((p) => {
      const nome = p.perfil?.nome || p.nome_livre || '—';
      return `<div class="cartao linha-patro">
        <img class="c" src="${esc(p.capa_url || 'img/categorias/filme.svg')}" alt="">
        <div style="min-width:0"><h4>${esc(p.titulo || p.categoria_nome || '')}</h4>
          <div class="meta-l">${esc(p.categoria_nome || '')}${textoEps(p) ? ` · ${esc(textoEps(p))}` : ''} · ${brl(p.valor)} · por <b>${esc(nome)}</b></div>
          <div class="meta-l">${p.data ? `${fmtDiaCurto(p.data)} · ${nomePeriodo(p.periodo)}` : 'Meta coletiva'}${p.metodo ? ` · ${esc(p.metodo)}` : ''}${p.mp_payment_id ? ` · MP #${esc(p.mp_payment_id)}` : ''}${Number(p.saldo_usado) > 0 ? ` · ${brl(p.saldo_usado)} com saldo` : ''}${nTrocas.get(String(p.id)) ? ` · <span class="tag-trocado">trocado ${nTrocas.get(String(p.id))}×</span>` : ''}</div>
          <div class="meta-l pt-regra" data-regra="${esc(p.id)}" hidden></div>
          ${p.mensagem ? `<div class="msg">“${esc(p.mensagem)}”</div>` : ''}</div>
        <div class="acoes"><span class="status ${p.status}">${NOMES_STATUS[p.status] || p.status}</span>
          <button class="btn btn-vidro btn-mini" data-ed="${esc(p.id)}">Editar</button></div></div>`;
    }).join('') : '<div class="vazio">Nenhum patrocínio por aqui.</div>'}</div>`;

  // já pagos que ainda vão acontecer e que a regra de hoje barraria: só avisa, não muda nada
  conferirProximos(lista).then((r) => (r || []).forEach((x) => {
    const el = document.querySelector(`[data-regra="${CSS.escape(String(x.p.id))}"]`);
    if (!el || !x.motivo) return;
    el.innerHTML = `${seloClasse(x.conteudo)}<span>${x.livre ? 'Atenção' : 'Fora da regra atual'}: ${esc(x.motivo)}${x.certo ? '' : ' (achado pelo nome, confira)'}. Continua na agenda; você decide.</span>`;
    el.hidden = false;
  })).catch(() => {});

  $('#p-filtro').onchange = (e) => { est.filtro = e.target.value; abaPatrocinios(); };
  $('#p-novo').onclick = () => editarPatrocinio(null);
  $('#p-trocas').onclick = () => abrirTrocasSaldo(trocas);
  $('.lista-adm').onclick = (e) => {
    const id = e.target.closest('[data-ed]')?.dataset.ed;
    if (id) editarPatrocinio(lista.find((x) => String(x.id) === id));
  };
}

// Trocas de título feitas por quem patrocinou e o saldo de cada pessoa (sobra de trocas)
async function abrirTrocasSaldo(trocas) {
  const m = abrirModal('<div class="ts"><p class="sub">Carregando…</p></div>', { classe: 'largo modal-trocas' });
  const caixa = m.querySelector('.ts');
  const saldos = api.saldosContas ? await api.saldosContas().catch(() => []) : [];
  const ids = [...new Set([...(trocas || []).map((t) => t.user_id), ...saldos.map((x) => x.user_id)].filter(Boolean))];
  const perfis = new Map((ids.length ? await api.perfisPorId(ids).catch(() => []) : []).map((x) => [x.id, x]));
  const quem = (id) => { const pf = perfis.get(id); return `<span class="ts-quem"><img src="${esc(fotoOu(pf?.foto_url, pf?.nome))}" alt=""><b>${esc(pf?.nome || 'Conta')}</b></span>`; };
  const quando = (t) => `${fmtDiaCurto(ymd(new Date(t)))} ${new Date(t).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`;
  const comSaldo = saldos.filter((x) => Number(x.saldo) > 0).sort((a, b) => b.saldo - a.saldo);
  caixa.innerHTML = trocas === null
    ? '<h3>Trocas e saldo</h3><p class="nr-aviso">Falta rodar no Supabase o SQL <code>supabase/migracao-2026-12-trocas-saldo.sql</code> e publicar a função <code>trocar-patrocinio</code>.</p>'
    : `<h3>Trocas e saldo</h3>
      <p class="sub">Quem patrocinou pode trocar o título ou tirar da agenda até o fim do dia anterior. A sobra de uma troca, ou o valor todo de quem tirou da agenda, vira saldo da pessoa e é descontado no próximo patrocínio.</p>
      <div class="ts-grade">
        <section><h4>Saldo das pessoas · ${comSaldo.length}</h4>
          ${comSaldo.length ? `<ul class="ts-lista">${comSaldo.map((x) => `<li>${quem(x.user_id)}<span class="ts-valor">${brl(x.saldo)}</span></li>`).join('')}</ul>` : '<p class="sub">Ninguém tem saldo agora.</p>'}
        </section>
        <section><h4>Trocas · ${trocas.length}</h4>
          ${trocas.length ? `<ul class="ts-lista ts-trocas">${trocas.map((t) => `<li>
            <div class="ts-linha">${quem(t.user_id)}<time>${esc(quando(t.criado_em))}</time></div>
            <div class="ts-de"><span>${esc(t.de_titulo || '')} <small>${brl(Number(t.de_valor) || 0)}</small></span>${icone('direita')}${t.para_titulo ? `<span><b>${esc(t.para_titulo)}</b> <small>${brl(Number(t.para_valor) || 0)}</small></span>` : '<span><b>Tirou da agenda</b></span>'}</div>
            ${Number(t.credito) > 0 ? `<div class="ts-cred">+ ${brl(Number(t.credito))} de saldo</div>` : Number(t.credito) < 0 ? `<div class="ts-cred ts-usou">− ${brl(-Number(t.credito))} do saldo</div>` : ''}</li>`).join('')}</ul>` : '<p class="sub">Nenhuma troca ainda.</p>'}
        </section>
      </div>`;
}

// =====================================================================
//  Contas (Google e usuário e senha): ver, trocar nome e foto, senha, bloquear
// =====================================================================
const NOME_TIPO = { usuario: 'Usuário e senha', google: 'Google', email: 'E-mail' };
async function abaContas() {
  let lista;
  try { lista = (await api.adminContas('listar')).contas; } catch (e) {
    $('#aba').innerHTML = `<div class="aba-cab"><div><h2>Contas</h2></div></div><div class="cartao vazio">${esc(e.message)}</div>`;
    return;
  }
  if (est.aba !== 'contas') return;
  est.ctFiltro = est.ctFiltro || '';
  est.ctBusca = est.ctBusca || '';
  const tot = { todos: lista.length, usuario: lista.filter((c) => c.tipo === 'usuario').length, google: lista.filter((c) => c.tipo !== 'usuario').length };
  $('#aba').innerHTML = `
    <div class="aba-cab"><div><h2>Contas</h2>
      <p class="sub">Todas as pessoas com conta no site. Troque nome e foto, crie uma senha nova para quem esqueceu ou bloqueie uma conta.</p></div>
      <div class="linha-botoes">
        <input class="campo" id="ct-busca" placeholder="Buscar nome ou usuário" value="${esc(est.ctBusca)}" style="width:220px">
        <select class="campo" id="ct-filtro" style="width:auto">
          <option value="">Todas (${tot.todos})</option>
          <option value="usuario" ${est.ctFiltro === 'usuario' ? 'selected' : ''}>Usuário e senha (${tot.usuario})</option>
          <option value="google" ${est.ctFiltro === 'google' ? 'selected' : ''}>Google (${tot.google})</option>
        </select></div></div>
    <div class="lista-adm rola-aba" id="ct-lista"></div>`;
  const desenhar = () => {
    const b = est.ctBusca.trim().toLowerCase();
    const vis = lista.filter((c) => (!est.ctFiltro || (est.ctFiltro === 'usuario' ? c.tipo === 'usuario' : c.tipo !== 'usuario'))
      && (!b || [c.nome, c.usuario, c.email].some((x) => String(x || '').toLowerCase().includes(b))));
    $('#ct-lista').innerHTML = vis.length ? vis.map((c) => `<div class="cartao linha-conta${c.bloqueado ? ' bloqueada' : ''}">
        <img class="ct-foto" src="${esc(fotoOu(c.foto_url, c.nome || c.usuario))}" alt="">
        <div style="min-width:0"><h4>${esc(c.nome || c.usuario || '—')}${c.dono ? ' <span class="ct-tag dono">Dono</span>' : ''}${c.bloqueado ? ' <span class="ct-tag bloq">Bloqueada</span>' : ''}${!c.confirmado ? ' <span class="ct-tag">Sem foto ainda</span>' : ''}</h4>
          <div class="meta-l">${c.tipo === 'usuario' ? `@${esc(c.usuario)}` : esc(c.email || '')} · ${esc(NOME_TIPO[c.tipo] || c.tipo)}</div>
          <div class="meta-l">Desde ${new Date(c.criado_em).toLocaleDateString('pt-BR')}${c.patrocinios ? ` · ${c.patrocinios} patrocínio${c.patrocinios > 1 ? 's' : ''} · ${brl(c.total)}` : ' · nenhum patrocínio'}</div></div>
        <div class="acoes"><button class="btn btn-vidro btn-mini" data-lancar="${esc(c.id)}">${icone('mais')} Lançar patrocínio</button><button class="btn btn-vidro btn-mini" data-ct="${esc(c.id)}">Editar</button></div></div>`).join('')
      : '<div class="vazio">Nenhuma conta encontrada.</div>';
  };
  desenhar();
  $('#ct-busca').oninput = (e) => { est.ctBusca = e.target.value; desenhar(); };
  $('#ct-filtro').onchange = (e) => { est.ctFiltro = e.target.value; desenhar(); };
  $('#ct-lista').onclick = (e) => {
    const lc = e.target.closest('[data-lancar]')?.dataset.lancar;
    if (lc) { lancarParaConta(lista.find((x) => x.id === lc)); return; }
    const id = e.target.closest('[data-ct]')?.dataset.ct;
    if (id) editarConta(lista.find((x) => x.id === id));
  };
}

async function lancarParaConta(c) {
  est.categorias = est.categorias?.length ? est.categorias : await api.categorias({ todas: true });
  est.metas = est.metas?.length ? est.metas : await api.metas({ todas: true });
  editarPatrocinio(null, { conta: c });
}

async function editarConta(c) {
  let fotoNova = null, tirarFoto = false;
  const porUsuario = c.tipo === 'usuario';
  // patrocínios lançados à mão (sem conta), agrupados pelo nome, para juntar com esta conta
  const manuais = new Map();
  (await api.patrocinios().catch(() => [])).filter((p) => !p.user_id && p.nome_livre && p.status !== 'cancelado').forEach((p) => {
    const k = p.nome_livre.trim().toLowerCase();
    const g = manuais.get(k) || { nome: p.nome_livre.trim(), n: 0, total: 0, foto: p.foto_livre };
    g.n++; g.total += Number(p.valor) || 0; manuais.set(k, g);
  });
  const parecido = (g) => [c.nome, c.usuario].filter(Boolean).some((x) => { const a = x.toLowerCase(), b = g.nome.toLowerCase(); return a === b || a.includes(b) || b.includes(a); });
  const grupos = [...manuais.values()].sort((a, b) => parecido(b) - parecido(a) || a.nome.localeCompare(b.nome));
  const m = abrirModal(`
    <h3>Editar conta</h3>
    <p class="sub">${porUsuario ? `Entra com usuário e senha: <b>@${esc(c.usuario)}</b>` : `Entra pelo Google: ${esc(c.email || '')}`}</p>
    <form id="fc" class="form-grid">
      <div class="inteiro patro-ed">
        <img id="ct-prev" class="ct-foto grande" src="${esc(fotoOu(c.foto_url, c.nome || c.usuario))}" alt="">
        <div class="linha-botoes"><button type="button" class="btn btn-vidro btn-mini" id="ct-trocar">${icone('camera')} Trocar foto</button>
          ${c.foto_url ? '<button type="button" class="btn btn-vidro btn-mini" id="ct-tirar">Tirar foto</button>' : ''}</div>
      </div>
      <label class="inteiro"><span class="rotulo">Nome que aparece no site</span><input class="campo" name="nome" maxlength="40" value="${esc(c.nome || '')}" required></label>
      ${porUsuario ? `
      <label><span class="rotulo">Nome de usuário</span><input class="campo" name="usuario" maxlength="20" value="${esc(c.usuario)}" autocapitalize="none" spellcheck="false"></label>
      <label><span class="rotulo">Nova senha</span><input class="campo" name="senha" type="text" minlength="6" maxlength="72" placeholder="vazio = mantém a atual" autocomplete="off"></label>` : ''}
      <div class="inteiro ct-manuais"><span class="rotulo">Juntar patrocínios lançados à mão com esta conta</span>
        ${grupos.length ? `<p class="ct-ajuda">Marque o nome que você usou ao lançar (ex.: o apelido da pessoa). Os patrocínios passam para esta conta e somam no pódio.</p>
        <div class="ct-grupos">${grupos.map((g, i) => `<label class="ct-grupo${parecido(g) ? ' sugerido' : ''}"><input type="checkbox" name="juntar" value="${i}">
          <img src="${esc(fotoOu(g.foto, g.nome))}" alt=""><span><b>${esc(g.nome)}</b><small>${g.n} patrocínio${g.n > 1 ? 's' : ''} · ${brl(g.total)}${parecido(g) ? ' · parece ser a mesma pessoa' : ''}</small></span></label>`).join('')}</div>`
        : '<p class="ct-ajuda">Não há patrocínios lançados à mão sem conta.</p>'}</div>
      <div class="inteiro ct-bloq"><label class="chk"><input type="checkbox" name="bloquear" ${c.bloqueado ? 'checked' : ''} ${c.dono ? 'disabled' : ''}> Conta bloqueada (não consegue entrar)</label></div>
      <div class="inteiro modal-acoes"><button type="button" class="btn btn-vidro" id="ct-cancelar">Cancelar</button><button class="btn btn-primario" type="submit">Salvar</button></div>
    </form>`, { classe: 'modal-conta-adm' });
  $('#ct-cancelar', m).onclick = fecharModal;
  $('#ct-trocar', m).onclick = async () => {
    const arq = await escolherArquivo(); if (!arq) return;
    fotoNova = await reduzirImagem(arq, 480, 0.88); tirarFoto = false;
    $('#ct-prev', m).src = URL.createObjectURL(fotoNova);
  };
  const tirar = $('#ct-tirar', m);
  if (tirar) tirar.onclick = () => { fotoNova = null; tirarFoto = true; $('#ct-prev', m).src = fotoOu(null, c.nome || c.usuario); };
  const campoU = m.querySelector('[name=usuario]');
  if (campoU) campoU.oninput = () => { const v = campoU.value.toLowerCase().replace(/\s+/g, '_').replace(/[^a-z0-9_.]/g, ''); if (v !== campoU.value) campoU.value = v; };
  $('#fc', m).onsubmit = async (e) => {
    e.preventDefault();
    const v = Object.fromEntries(new FormData(e.target));
    const b = e.submitter || $('button[type=submit]', m);
    carregando(b, true, 'Salvando…');
    try {
      const dados = { id: c.id, nome: v.nome };
      if (fotoNova) { dados.foto_url = await api.enviarImagem(fotoNova, 'perfis'); dados.confirmado = true; }
      else if (tirarFoto) dados.foto_url = null;
      await api.adminContas('perfil', dados);
      if (porUsuario && v.usuario && v.usuario !== c.usuario) await api.adminContas('usuario', { id: c.id, usuario: v.usuario });
      if (porUsuario && v.senha) await api.adminContas('senha', { id: c.id, senha: v.senha });
      const juntar = new FormData(e.target).getAll('juntar').map((i) => grupos[Number(i)]);
      let juntados = 0;
      for (const g of juntar) juntados += (await api.ligarConta(g.nome, c.id))?.length || 0;
      const bloq = !!v.bloquear;
      if (!c.dono && bloq !== c.bloqueado) await api.adminContas('bloquear', { id: c.id, bloquear: bloq });
      fecharModal();
      const extra = juntados ? ` ${juntados} patrocínio${juntados > 1 ? 's' : ''} juntado${juntados > 1 ? 's' : ''} a esta conta.` : '';
      aviso(v.senha ? `Salvo. Senha nova de @${v.usuario || c.usuario}: ${v.senha}.${extra}` : `Conta salva.${extra}`, 'ok', v.senha || juntados ? 9000 : 3500);
      abaContas();
    } catch (err) { aviso(err.message, 'erro'); carregando(b, false); }
  };
}

function editarPatrocinio(p, { conta = null } = {}) {
  const novo = !p;
  p = p ? { ...p } : { status: 'pago', quantidade: 1, valor: 0, periodo: 'noite', data: hoje() };
  const ehMeta = !!p.meta_id;
  // lançado à mão (sem conta do Google): dá para pôr nome e foto
  const manual = novo || !p.user_id;
  const m = abrirModal(`
    <h3>${novo ? 'Lançar patrocínio manual' : 'Editar patrocínio'}</h3>
    <p class="sub">${novo ? 'Para patrocínios pagos por fora (PIX direto, incentive.gg). Conta no pódio e nas metas.' : `Patrocinador: ${esc(p.perfil?.nome || p.nome_livre || '—')}`}</p>
    <form id="fp" class="form-grid">
      ${novo ? `<div class="inteiro"><span class="rotulo">Tipo</span><select class="campo" name="destino">
        <option value="horario">Horário na agenda</option>${est.metas.map((x) => `<option value="meta:${esc(x.id)}">Meta: ${esc(x.titulo)}</option>`).join('')}</select></div>
` : ''}
      ${novo ? `<div class="inteiro quem-patro"><span class="rotulo">Quem patrocinou</span>
        <div class="seg-quem" role="radiogroup">
          <label><input type="radio" name="quem" value="conta" ${conta ? 'checked' : ''}> Pessoa com conta no site</label>
          <label><input type="radio" name="quem" value="nome" ${conta ? '' : 'checked'}> Só um nome</label></div>
        <div class="quem-conta" ${conta ? '' : 'hidden'}>
          <div class="conta-escolhida" id="fp-conta"></div>
          <input class="campo" id="fp-conta-busca" placeholder="Buscar pelo nome ou @usuário…" autocomplete="off">
          <ul class="lista-contas" id="fp-contas"></ul>
          <p class="dica-quem">Fica na conta da pessoa: aparece com a foto e o nome dela no pódio e em "Meus patrocínios", como se ela tivesse pagado pelo site.</p>
        </div></div>` : ''}
      ${manual ? `<div class="inteiro patro-ed${novo ? ' quem-nome' : ''}" ${novo && conta ? 'hidden' : ''}>
        <img id="fp-foto-img" src="${esc(fotoOu(p.foto_livre, p.nome_livre || '?'))}" alt="">
        <div><span class="rotulo">Nome do patrocinador</span><input class="campo" name="nome_livre" required maxlength="40" value="${esc(p.nome_livre || '')}"></div>
        <div class="linha-botoes"><button type="button" class="btn btn-vidro" id="fp-foto">${icone('camera')} ${p.foto_livre ? 'Trocar foto' : 'Escolher foto'}</button>
          <button type="button" class="btn btn-vidro" id="fp-foto-tirar" ${p.foto_livre ? '' : 'hidden'}>${icone('lixo')} Tirar foto</button></div>
        ${novo ? '' : `<label class="chk inteiro"><input type="checkbox" name="foto_todos" checked> Usar esta foto em todos os patrocínios com esse nome</label>
        <div class="ligar-conta inteiro"><div><b>A pessoa já tem conta no site?</b><small>Ligue à conta dela para não virar duas pessoas no pódio.</small></div>
          <button type="button" class="btn btn-vidro" id="fp-ligar">${icone('usuario')} Ligar a uma conta</button></div>`}
      </div>` : ''}
      <div class="inteiro campos-horario" ${ehMeta ? 'hidden' : ''}>
        <span class="rotulo">Capa</span>
        <div class="capa-ed"><img id="fp-capa" src="${esc(p.capa_url || 'img/categorias/filme.svg')}" alt="">
          <div><div class="linha-botoes"><input class="campo" id="fp-busca" placeholder="Buscar no TMDB…" style="flex:1;min-width:140px">
            <button type="button" class="btn btn-vidro" id="fp-buscar">${icone('busca')}</button>
            <button type="button" class="btn btn-vidro" id="fp-enviar" title="Enviar imagem">${icone('imagem')}</button></div>
            <div id="fp-res" class="tmdb-res"></div></div></div></div>
      <div class="inteiro campos-horario" ${ehMeta ? 'hidden' : ''}><span class="rotulo">Título</span><input class="campo" name="titulo" maxlength="120" value="${esc(p.titulo || '')}"></div>
      ${novo ? `<div class="campos-horario"><span class="rotulo">Tipo de patrocínio</span><select class="campo" name="categoria_id">${est.categorias.map((c) => `<option value="${esc(c.id)}">${esc(c.nome)}</option>`).join('')}</select></div>
        <div class="campos-horario"><span class="rotulo">Quantidade</span><input class="campo" name="quantidade" type="number" min="1" value="1"></div>` : ''}
      <div class="campos-horario" ${ehMeta ? 'hidden' : ''}><span class="rotulo">Temporada (opcional)</span><input class="campo" name="temporada" type="number" min="0" max="300" value="${p.temporada ?? ''}" placeholder="ex.: 1"></div>
      <div class="campos-horario" ${ehMeta ? 'hidden' : ''}><span class="rotulo">Começa no episódio (opcional)</span><input class="campo" name="ep_inicio" type="number" min="1" value="${p.ep_inicio ?? ''}" placeholder="ex.: 5"></div>
      ${novo ? '' : `<div class="campos-horario" ${ehMeta ? 'hidden' : ''}><span class="rotulo">Quantidade</span><input class="campo" name="quantidade_ed" type="number" min="1" value="${p.quantidade || 1}"></div>`}
      <div class="campos-horario" ${ehMeta ? 'hidden' : ''}><span class="rotulo">Duração total (minutos)</span><input class="campo" name="minutos" type="number" min="1" max="6000" value="${p.minutos ?? ''}" placeholder="conta no pódio"><small class="dica-min" id="fp-min-dica">Conta no pódio (horas de conteúdo).</small></div>
      <div class="campos-horario" ${ehMeta ? 'hidden' : ''}><span class="rotulo">Dia</span><input class="campo" type="date" name="data" value="${esc(p.data || '')}"></div>
      <div class="campos-horario" ${ehMeta ? 'hidden' : ''}><span class="rotulo">Período</span><select class="campo" name="periodo">${PERIODOS.map((x) => `<option value="${x.id}" ${p.periodo === x.id ? 'selected' : ''}>${x.nome}</option>`).join('')}</select></div>
      <div><span class="rotulo">Valor (R$)</span><input class="campo" name="valor" type="number" min="0" step="0.01" value="${Number(p.valor || 0)}"></div>
      <div><span class="rotulo">Situação</span><select class="campo" name="status">${Object.entries(NOMES_STATUS).map(([k, v]) => `<option value="${k}" ${p.status === k ? 'selected' : ''}>${v}</option>`).join('')}</select></div>
      <div class="inteiro"><span class="rotulo">Mensagem</span><textarea class="campo" name="mensagem" maxlength="300">${esc(p.mensagem || '')}</textarea></div>
      <div class="inteiro linha-botoes" style="justify-content:space-between">
        ${novo ? '<span></span>' : `<button type="button" class="btn btn-perigo" id="fp-excluir">${icone('lixo')} Excluir</button>`}
        <button class="btn btn-primario" type="submit">Salvar</button></div>
    </form>`, { classe: 'largo' });

  const f = $('#fp', m);
  let fotoLivre = p.foto_livre || null;
  // escolher a conta de quem patrocinou (Google ou usuário e senha)
  let contaSel = conta;
  if (novo) {
    let contas = null;
    const sem = (x) => String(x || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    const mostrarSel = () => {
      $('#fp-conta', m).innerHTML = contaSel ? `<img src="${esc(fotoOu(contaSel.foto_url, contaSel.nome))}" alt=""><span><b>${esc(contaSel.nome || contaSel.usuario || '')}</b><small>${contaSel.usuario ? '@' + esc(contaSel.usuario) : esc(contaSel.email || 'conta Google')}</small></span><button type="button" class="btn btn-vidro btn-mini" id="fp-conta-trocar">Trocar</button>` : '';
      $('#fp-conta', m).hidden = !contaSel;
      $('#fp-conta-busca', m).hidden = !!contaSel;
      $('#fp-contas', m).hidden = !!contaSel;
      const tr = $('#fp-conta-trocar', m); if (tr) tr.onclick = () => { contaSel = null; mostrarSel(); desenharContas(); $('#fp-conta-busca', m).focus(); };
    };
    const desenharContas = async () => {
      if (!contas) {
        $('#fp-contas', m).innerHTML = '<li class="sub">Carregando contas…</li>';
        try { contas = (await api.adminContas('listar')).contas; } catch { contas = (await api.contas()).map((c) => ({ ...c })); }
      }
      const termo = sem($('#fp-conta-busca', m).value.trim());
      const achadas = contas.filter((c) => !termo || [c.nome, c.usuario, c.email].some((x) => sem(x).includes(termo))).slice(0, 30);
      $('#fp-contas', m).innerHTML = achadas.length ? achadas.map((c) => `<li><button type="button" class="conta-op" data-id="${esc(c.id)}">
          <img src="${esc(fotoOu(c.foto_url, c.nome))}" alt=""><b>${esc(c.nome || c.usuario || '')}<small>${c.usuario ? ' @' + esc(c.usuario) : c.email ? ' ' + esc(c.email) : ''}</small></b>${icone('direita')}</button></li>`).join('')
        : '<li class="sub">Nenhuma conta encontrada. A pessoa precisa criar a conta no site primeiro.</li>';
    };
    $('#fp-contas', m).onclick = (e) => {
      const id = e.target.closest('[data-id]')?.dataset.id;
      if (!id) return;
      contaSel = contas.find((c) => c.id === id);
      mostrarSel();
    };
    $('#fp-conta-busca', m).oninput = desenharContas;
    const trocarQuem = () => {
      const porConta = f.elements.quem.value === 'conta';
      $('.quem-conta', m).hidden = !porConta;
      $('.quem-nome', m).hidden = porConta;
      f.elements.nome_livre.required = !porConta;
      if (porConta && !contaSel) desenharContas();
    };
    m.querySelectorAll('[name=quem]').forEach((r) => { r.onchange = trocarQuem; });
    mostrarSel();
    trocarQuem();
  }
  // duração: pelo catálogo (TMDB) × quantidade, ou o padrão do tipo; o dono pode mudar à mão
  let itemDur = null, infoDur = null, buscaDur = 0, minManual = p.minutos != null;
  const catAtual = () => est.categorias.find((x) => String(x.id) === String(f.elements.categoria_id?.value ?? p.categoria_id)) || null;
  const qtdAtual = () => Math.max(1, Number(f.elements.quantidade?.value || f.elements.quantidade_ed?.value || p.quantidade) || 1);
  const calcMin = () => {
    if (minManual) return;
    const tipo = tipoCatalogo(catAtual() || { nome: p.categoria_nome });
    // catálogo: o filme, ou a soma dos episódios escolhidos (temporada, episódio inicial e quantidade)
    const doCat = infoDur?.filme || duracaoEscolhida(infoDur, f.elements.ep_inicio?.value, qtdAtual())?.total || null;
    f.elements.minutos.value = doCat || (tipo === 'filme' ? 1 : qtdAtual()) * minutosPorItem({ tipo });
    $('#fp-min-dica', m).textContent = doCat ? `Pela duração do catálogo${infoDur.filme ? '' : ' (soma dos episódios escolhidos)'}. Conta no pódio.` : 'Duração padrão do tipo. Escolha a capa no TMDB para usar a duração real. Conta no pódio.';
  };
  f.elements.minutos.oninput = () => { minManual = true; $('#fp-min-dica', m).textContent = 'Você ajustou à mão. Conta no pódio.'; };
  const verDuracao = () => {
    const n = ++buscaDur;
    const t = f.elements.temporada?.value;
    api.buscarDuracao(itemDur.id, itemDur.midia, itemDur.midia === 'tv' ? (t ? Number(t) : 1) : null).catch(() => null).then((info) => {
      if (n !== buscaDur) return;
      infoDur = info;
      if (info) { minManual = false; calcMin(); }
    });
  };
  f.elements.temporada?.addEventListener('change', () => { if (itemDur?.midia === 'tv') verDuracao(); });
  ['categoria_id', 'quantidade', 'quantidade_ed', 'ep_inicio'].forEach((n) => f.elements[n]?.addEventListener('input', calcMin));
  f.elements.categoria_id?.addEventListener('change', calcMin);
  calcMin();
  const destino = f.elements.destino;
  if (destino) {
    destino.onchange = () => {
      const meta = destino.value.startsWith('meta:');
      m.querySelectorAll('.campos-horario').forEach((x) => { x.hidden = meta; });
    };
  }
  $('#fp-foto', m)?.addEventListener('click', async (e) => {
    const b = e.currentTarget;
    const arq = await escolherArquivo();
    if (!arq) return;
    carregando(b, true, 'Enviando…');
    try {
      fotoLivre = await enviarArquivo(arq, 'patrocinadores', 320);
      $('#fp-foto-img', m).src = fotoLivre;
      b.innerHTML = `${icone('camera')} Trocar foto`;
      $('#fp-foto-tirar', m).hidden = false;
    } catch (err) { aviso(err.message, 'erro'); b.innerHTML = `${icone('camera')} Escolher foto`; }
    b.disabled = false;
  });
  $('#fp-ligar', m)?.addEventListener('click', () => escolherConta(p.nome_livre || f.elements.nome_livre.value));
  $('#fp-foto-tirar', m)?.addEventListener('click', (e) => {
    fotoLivre = null;
    $('#fp-foto-img', m).src = fotoOu(null, f.elements.nome_livre.value || '?');
    e.currentTarget.hidden = true;
    $('#fp-foto', m).innerHTML = `${icone('camera')} Escolher foto`;
  });
  $('#fp-enviar', m).onclick = async () => {
    const arq = await escolherArquivo();
    if (!arq) return;
    try { p.capa_url = await enviarArquivo(arq, 'capas', 600); $('#fp-capa', m).src = p.capa_url; }
    catch (err) { aviso(err.message, 'erro'); }
  };
  let itemCat = null; // título do catálogo escolhido agora
  const buscar = async () => {
    const termo = $('#fp-busca', m).value.trim() || f.elements.titulo.value.trim();
    if (!termo) return;
    const res = $('#fp-res', m);
    res.innerHTML = '<span class="dica">Buscando…</span>';
    try {
      const itens = await buscarTmdb(termo);
      res.innerHTML = itens.length ? itens.map((x, i) => `<button type="button" data-i="${i}"><img src="${esc(x.capa)}" alt="" loading="lazy"><span>${esc(x.titulo)}${x.ano ? ` (${x.ano})` : ''}</span></button>`).join('')
        + '<p class="atribuicao" style="grid-column:1/-1">This product uses the TMDB API but is not endorsed or certified by TMDB.</p>'
        : '<span class="dica">Nada encontrado.</span>';
      res.onclick = (e) => {
        const b = e.target.closest('[data-i]');
        if (!b) return;
        const it = itens[Number(b.dataset.i)];
        p.capa_url = it.capa;
        itemCat = it.id ? it : null;
        if (it.id) { itemDur = it; infoDur = null; verDuracao(); }
        $('#fp-capa', m).src = it.capa;
        if (!f.elements.titulo.value.trim()) f.elements.titulo.value = it.titulo;
      };
    } catch (err) { res.innerHTML = `<span class="dica">${esc(err.message)}</span>`; }
  };
  $('#fp-buscar', m).onclick = buscar;
  $('#fp-busca', m).onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); buscar(); } };

  $('#fp-excluir', m)?.addEventListener('click', async () => {
    if (!confirm('Excluir este patrocínio de vez? Isso não pode ser desfeito. (Se foi pago, faça o reembolso no Mercado Pago.)')) return;
    await api.excluirPatrocinio(p.id);
    fecharModal(); aviso('Patrocínio excluído.'); abaPatrocinios();
  });

  f.onsubmit = async (e) => {
    e.preventDefault();
    const v = Object.fromEntries(new FormData(f));
    const reg = { ...p, valor: Number(v.valor), status: v.status, mensagem: v.mensagem || null };
    const meta = v.destino?.startsWith('meta:');
    if (meta || ehMeta) {
      if (novo) {
        const mt = est.metas.find((x) => String(x.id) === v.destino.slice(5));
        Object.assign(reg, { meta_id: mt.id, categoria_nome: 'Meta coletiva', titulo: mt.titulo, capa_url: mt.imagem_url, data: null, periodo: null });
      }
    } else {
      Object.assign(reg, { minutos: Number(v.minutos) > 0 ? Math.round(Number(v.minutos)) : null, titulo: v.titulo || null, data: v.data || null, periodo: v.periodo,
        temporada: v.temporada === '' ? null : Number(v.temporada), ep_inicio: Number(v.ep_inicio) || null });
      // guarda de que título do catálogo é (para a classificação); nome mudado à mão solta o antigo
      if (est.site.filtro_conteudo !== undefined) {
        if (itemCat) Object.assign(reg, { catalogo_id: itemCat.id, catalogo_midia: itemCat.midia, classificacao: itemCat.conteudo?.classe ?? null });
        else if (!novo && (v.titulo || null) !== (p.titulo || null)) Object.assign(reg, { catalogo_id: null, catalogo_midia: null, classificacao: null });
      }
      if (!novo && v.quantidade_ed) reg.quantidade = Math.max(1, Number(v.quantidade_ed) || 1);
      if (novo) {
        const c = est.categorias.find((x) => String(x.id) === v.categoria_id);
        Object.assign(reg, { categoria_id: c.id, categoria_nome: c.nome, quantidade: Number(v.quantidade) || 1 });
      }
    }
    if (novo && v.quem === 'conta') {
      if (!contaSel) { aviso('Escolha a conta de quem patrocinou.', 'erro'); return; }
      Object.assign(reg, { user_id: contaSel.id, nome_livre: null, foto_livre: null });
    } else if (manual) Object.assign(reg, { nome_livre: v.nome_livre.trim(), foto_livre: fotoLivre });
    if (novo) reg.pago_em = v.status === 'pago' ? new Date().toISOString() : null;
    else if (v.status === 'pago' && !p.pago_em) reg.pago_em = new Date().toISOString();
    const b = e.submitter;
    carregando(b, true, 'Salvando…');
    try {
      await api.salvarPatrocinio(reg);
      // mesma foto nos outros lançamentos com esse nome (pódio, agenda, vitrine)
      if (manual && !novo && v.foto_todos) await api.fotoPatrocinadorLivre(reg.nome_livre, fotoLivre);
      fecharModal();
      aviso(reg.user_id && novo ? `Lançado na conta de ${contaSel.nome || contaSel.usuario}.` : 'Salvo!');
      if (est.aba === 'contas') abaContas(); else abaPatrocinios();
    } catch (err) {
      aviso(/duplicate|unique/i.test(err.message) ? 'Já existe um patrocínio pago nesse dia e período.' : err.message, 'erro');
      carregando(b, false);
    }
  };
}

// Busca no TMDB pelo servidor (a chave fica guardada no Supabase, nunca no navegador).
async function buscarTmdb(termo) {
  const itens = await api.buscarCatalogo(termo);
  if (!itens.length) return [];
  return itens.map((x) => ({ titulo: x.titulo, ano: x.ano, capa: x.capa, id: x.id, midia: x.midia, conteudo: x.conteudo || null }));
}

// =====================================================================
//  Tipos e preços
// =====================================================================
// Liga os lançamentos à mão de um nome à conta do Google de quem já entrou no site
async function escolherConta(nome) {
  nome = String(nome || '').trim();
  if (!nome) return;
  const contas = await api.contas();
  const m = abrirModal(`
    <h3>Ligar "${esc(nome)}" a uma conta</h3>
    <p class="sub">Escolha quem é essa pessoa entre as contas que já entraram no site. Todos os patrocínios lançados à mão com o nome "${esc(nome)}" passam a ser dessa conta: no pódio vira uma pessoa só, com a foto da conta, e eles aparecem em "Meus patrocínios" dela.</p>
    <input class="campo" id="lc-busca" placeholder="Buscar pelo nome…" value="${esc(nome)}">
    <ul class="lista-contas" id="lc-lista"></ul>
    <p class="sub" style="margin-top:10px">Não achou? A pessoa precisa criar a conta no site uma vez (Google ou usuário e senha; não precisa pagar).</p>`);
  const lista = $('#lc-lista', m);
  const sem = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const desenhar = () => {
    const termo = sem($('#lc-busca', m).value.trim());
    const achadas = contas.filter((c) => !termo || sem(c.nome).includes(termo));
    lista.innerHTML = achadas.length ? achadas.map((c) => `<li><button type="button" class="conta-op" data-id="${esc(c.id)}">
        <img src="${esc(fotoOu(c.foto_url, c.nome))}" alt=""><b>${esc(c.nome)}</b>${icone('direita')}</button></li>`).join('')
      : '<li class="sub">Nenhuma conta com esse nome.</li>';
  };
  $('#lc-busca', m).oninput = desenhar;
  desenhar();
  lista.onclick = async (e) => {
    const b = e.target.closest('.conta-op');
    if (!b) return;
    const c = contas.find((x) => x.id === b.dataset.id);
    if (!confirm(`Ligar todos os patrocínios lançados à mão como "${nome}" à conta de ${c.nome}?\n\nEles passam a contar como a mesma pessoa.`)) return;
    carregando(b, true, 'Ligando…');
    try {
      const feitos = await api.ligarConta(nome, c.id);
      fecharModal();
      aviso(`${feitos.length} ${feitos.length === 1 ? 'patrocínio ligado' : 'patrocínios ligados'} à conta de ${c.nome}.`);
      abaPatrocinios();
    } catch (err) { aviso(err.message, 'erro'); carregando(b, false); }
  };
}

const FORA_CATALOGO = 'vídeo fora do catálogo, não conferido: veja antes da live';
// Patrocínios já pagos, de hoje em diante, com a classificação e o motivo se a regra atual barraria.
// null = não deu para conferir (função buscar-catalogo antiga ou sem resposta).
async function conferirProximos(lista, filtro = lerFiltro(est.site)) {
  if (!filtro) return [];
  const prox = lista.filter((p) => p.status === 'pago' && p.data && p.data >= hoje() && p.titulo).slice(0, 40);
  if (!prox.length) return [];
  const sem = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  const comId = [...new Map(prox.filter((p) => p.catalogo_id).map((p) => [`${p.catalogo_midia}:${p.catalogo_id}`, { id: p.catalogo_id, midia: p.catalogo_midia }])).values()];
  const achados = new Map();
  for (let i = 0; i < comId.length; i += 20) {
    const r = await api.conferirTitulos(comId.slice(i, i + 20));
    if (!r) return null;
    r.forEach((x) => achados.set(`${x.midia}:${x.id}`, x));
  }
  // os antigos não têm o título do catálogo gravado: procura pelo nome igual e do mesmo tipo
  const nomes = new Map();
  for (const p of prox.filter((x) => !x.catalogo_id)) {
    const tipo = tipoCatalogo({ nome: p.categoria_nome });
    const k = `${tipo}:${sem(p.titulo)}`;
    if (!nomes.has(k)) {
      const r = await api.buscarCatalogo(p.titulo).catch(() => []);
      if (r.length && !('conteudo' in r[0])) return null;
      const iguais = r.filter((x) => sem(x.titulo) === sem(p.titulo));
      nomes.set(k, iguais.find((x) => tipoAceita(tipo, classeTitulo(x))) || iguais[0] || null);
    }
    achados.set(`nome:${p.id}`, nomes.get(k));
  }
  return prox.map((p) => {
    const item = achados.get(p.catalogo_id ? `${p.catalogo_midia}:${p.catalogo_id}` : `nome:${p.id}`) || null;
    // pedido da pessoa sem título do catálogo: ninguém conferiu, então não aparece como aprovado
    const livre = !p.catalogo_id && !!p.user_id && (!tipoCatalogo({ nome: p.categoria_nome }) || sem(p.titulo) === sem(p.categoria_nome));
    if (livre) return { p, item: null, livre, certo: true, conteudo: null, motivo: FORA_CATALOGO };
    return { p, item, certo: !!p.catalogo_id, conteudo: item?.conteudo || null, motivo: item ? veredito(filtro, item.conteudo, item.id, item.midia) : null };
  });
}

// =====================================================================
//  Classificação e conteúdo: o que pode ser pedido
// =====================================================================
async function abaConteudo() {
  est.site = await api.site();
  const semSql = est.site.filtro_conteudo === undefined;
  const f = structuredClone(lerFiltro(est.site) || FILTRO_PADRAO);
  $('#aba').innerHTML = `
    <div class="aba-cab"><div><h2>Classificação e conteúdo</h2><p class="sub">Escolha o que as pessoas podem pedir. Vale para novos pedidos e trocas; o que já foi pago não muda.</p></div>
      <button class="btn btn-primario" id="ct-salvar" ${semSql ? 'disabled' : ''}>Salvar</button></div>
    <div class="rola-aba">
      ${semSql ? '<p class="ct-aviso">Para ligar o filtro, rode antes o arquivo <code>supabase/migracao-2026-12-classificacao.sql</code> no SQL Editor do Supabase.</p>' : ''}
      <div class="ct-grade">
        <div class="cartao ct-bloco"><h3>Classificação indicativa</h3>
          <p class="dica">Toque para permitir ou proibir.</p>
          <div class="ct-classes">${CLASSES.map((n) => `<button type="button" data-classe="${n}">${seloClasse({ classe: n })}<span><b>${NOME_CLASSE(n)}</b><small></small></span></button>`).join('')}</div>
          <p class="dica">Usa a classificação do Brasil no TMDB. Se não houver, aproxima pela dos Estados Unidos.</p></div>
        <div class="cartao ct-bloco"><h3>Conteúdo</h3>
          <label class="ct-op"><input type="checkbox" id="ct-nudez"><span><b>Bloquear nudez e sexo</b><small>Títulos de 16 e 18 anos, ou sem classificação, marcados com nudez ou sexo. Sexo explícito é barrado sempre.</small></span></label>
          <label class="ct-op"><input type="checkbox" id="ct-terror"><span><b>Bloquear terror muito pesado</b><small>Só terror com tortura, mutilação ou violência extrema. Terror comum continua permitido.</small></span></label>
          <label class="ct-op"><input type="checkbox" id="ct-sem"><span><b>Bloquear título sem classificação</b><small>Desligado: pode, se os outros filtros não barrarem.</small></span></label>
          <label class="ct-op"><input type="checkbox" id="ct-fora"><span><b>Bloquear vídeo fora do catálogo</b><small>Título digitado não dá para conferir. Desligado: entra, com aviso no painel.</small></span></label></div>
        <div class="cartao ct-bloco"><h3>Exceções</h3>
          <p class="dica">Valem mais que os filtros. Busque um título e escolha.</p>
          <input class="campo" id="ct-busca" placeholder="Buscar no catálogo" aria-label="Buscar título no catálogo" autocomplete="off"><div class="ct-res" id="ct-res" hidden></div>
          <ul class="ct-lista" id="ct-lista"></ul></div>
        <div class="cartao ct-bloco"><h3>Já pagos para conferir</h3>
          <p class="dica">Próximos patrocínios. Nada é cancelado: você decide.</p>
          <ul class="ct-lista" id="ct-prox"><li class="dica">Conferindo…</li></ul></div>
      </div></div>`;
  let proximos; // undefined = conferindo; null = não deu
  const prever = () => {
    const el = $('#ct-prox');
    if (!el || proximos === undefined) return;
    if (proximos === null) { el.innerHTML = '<li class="dica">Não deu para conferir agora. Se acabou de atualizar o site, publique a função <code>buscar-catalogo</code>.</li>'; return; }
    const fora = proximos.map((x) => ({ ...x, motivo: x.livre ? x.motivo : x.item ? veredito(f, x.item.conteudo, x.item.id, x.item.midia) : null })).filter((x) => x.motivo);
    const nada = proximos.filter((x) => !x.conteudo && !x.livre).length;
    el.innerHTML = (fora.length ? fora.map((x) => `<li><img src="${esc(x.p.capa_url || 'img/categorias/filme.svg')}" alt=""><span><b>${esc(x.p.titulo)}</b><small>${seloClasse(x.conteudo)}${fmtDiaCurto(x.p.data)} · ${nomePeriodo(x.p.periodo)}</small><small>${esc(x.motivo)}${x.certo ? '' : ' (achado pelo nome, confira)'}</small></span></li>`).join('') : '<li class="dica">Nenhum.</li>')
      + (nada ? `<li class="dica">${nada} sem dados no catálogo: confira você mesmo.</li>` : '');
  };
  const salvarBt = $('#ct-salvar');
  const marcarMudou = () => { salvarBt.textContent = 'Salvar mudanças'; prever(); };
  const pintarClasses = () => document.querySelectorAll('[data-classe]').forEach((b) => {
    const nao = f.proibidas.map(Number).includes(Number(b.dataset.classe));
    b.classList.toggle('nao', nao);
    b.setAttribute('aria-pressed', String(!nao));
    b.querySelector('small').textContent = nao ? 'Proibido' : 'Permitido';
  });
  $('.ct-classes').onclick = (e) => {
    const b = e.target.closest('[data-classe]');
    if (!b) return;
    const n = Number(b.dataset.classe);
    f.proibidas = f.proibidas.map(Number).includes(n) ? f.proibidas.filter((x) => Number(x) !== n) : [...f.proibidas, n].sort((x, y) => x - y);
    pintarClasses(); marcarMudou();
  };
  const liga = (id, valor, gravar) => { const el = $(id); el.checked = valor; el.onchange = () => { gravar(el.checked); marcarMudou(); }; };
  liga('#ct-nudez', f.nudez, (v) => { f.nudez = v; });
  liga('#ct-terror', f.terror, (v) => { f.terror = v; });
  liga('#ct-sem', f.sem_classificacao === 'proibir', (v) => { f.sem_classificacao = v ? 'proibir' : 'permitir'; });

  liga('#ct-fora', f.fora_catalogo !== 'permitir', (v) => { f.fora_catalogo = v ? 'proibir' : 'permitir'; });

  // ---------- exceções ----------
  const pintarExcecoes = () => {
    $('#ct-lista').innerHTML = f.excecoes.length ? f.excecoes.map((x, i) => `<li><img src="${esc(x.capa || 'img/categorias/filme.svg')}" alt=""><span><b>${esc(x.titulo)}</b><small>${esc(x.ano || '')}${x.ano ? ' · ' : ''}${x.midia === 'tv' ? 'Série' : 'Filme'}</small></span>
      <button type="button" class="ct-modo ${x.modo === 'proibir' ? 'nao' : ''}" data-modo="${i}" title="Toque para inverter">${x.modo === 'proibir' ? 'Sempre proibir' : 'Sempre permitir'}</button>
      <button type="button" class="btn-icone" data-tirar="${i}" aria-label="Tirar ${esc(x.titulo)} das exceções">${icone('lixo')}</button></li>`).join('') : '<li class="dica">Nenhuma exceção.</li>';
  };
  $('#ct-lista').onclick = (e) => {
    const modo = e.target.closest('[data-modo]'), tirar = e.target.closest('[data-tirar]');
    if (modo) { const x = f.excecoes[Number(modo.dataset.modo)]; x.modo = x.modo === 'proibir' ? 'permitir' : 'proibir'; }
    else if (tirar) f.excecoes.splice(Number(tirar.dataset.tirar), 1);
    else return;
    pintarExcecoes(); marcarMudou();
  };
  const campo = $('#ct-busca'), res = $('#ct-res');
  let timer;
  campo.oninput = () => {
    clearTimeout(timer);
    const q = campo.value.trim();
    if (q.length < 2) { res.hidden = true; return; }
    timer = setTimeout(async () => {
      res.hidden = false; res.innerHTML = '<p class="dica">Buscando…</p>';
      const itens = await api.buscarCatalogo(q).catch(() => []);
      if (campo.value.trim() !== q) return;
      res.innerHTML = itens.length ? itens.map((x, i) => {
        const motivo = veredito({ ...f, excecoes: [] }, x.conteudo, x.id, x.midia);
        return `<div class="ct-item"><img src="${esc(x.capa)}" alt="" loading="lazy"><span><b>${esc(x.titulo)}</b><small>${seloClasse(x.conteudo)}${esc(x.ano || '')}${x.conteudo ? ` · ${motivo ? 'barrado pela regra' : 'permitido pela regra'}` : ''}</small></span>
          <span class="ct-botoes"><button type="button" class="btn btn-vidro btn-mini" data-i="${i}" data-por="permitir">Permitir</button><button type="button" class="btn btn-vidro btn-mini" data-i="${i}" data-por="proibir">Proibir</button></span></div>`;
      }).join('') + '<p class="atribuicao">This product uses the TMDB API but is not endorsed or certified by TMDB.</p>' : '<p class="dica">Nada encontrado.</p>';
      res.onclick = (e) => {
        const b = e.target.closest('[data-por]');
        if (!b) return;
        const x = itens[Number(b.dataset.i)];
        f.excecoes = [{ id: x.id, midia: x.midia, titulo: x.titulo, ano: x.ano || '', capa: x.capa, modo: b.dataset.por },
          ...f.excecoes.filter((y) => !(Number(y.id) === Number(x.id) && y.midia === x.midia))];
        campo.value = ''; res.hidden = true;
        pintarExcecoes(); marcarMudou();
      };
    }, 350);
  };
  campo.onkeydown = (e) => { if (e.key === 'Enter') e.preventDefault(); if (e.key === 'Escape') res.hidden = true; };

  pintarClasses(); pintarExcecoes();
  api.patrocinios({ status: 'pago' }).then((l) => conferirProximos(l, f)).then((r) => { proximos = r; prever(); }).catch(() => { proximos = null; prever(); });

  salvarBt.onclick = async () => {
    if (f.proibidas.length >= CLASSES.length && !confirm('Todas as classificações estão proibidas. Quase nada vai poder ser pedido. Salvar assim?')) return;
    carregando(salvarBt, true, 'Salvando…');
    try { est.site = await api.salvarSite({ filtro_conteudo: f }); aviso('Regras salvas! Já valem para os próximos pedidos.'); } catch (err) { aviso(err.message, 'erro'); carregando(salvarBt, false); return; }
    carregando(salvarBt, false);
    salvarBt.textContent = 'Salvar';
  };
}

async function abaTipos() {
  est.categorias = await api.categorias({ todas: true });
  $('#aba').innerHTML = `
    <div class="aba-cab"><div><h2>Tipos e preços</h2><p class="sub">Cada tipo tem sua imagem, sua tabela de preços e, se quiser, escolha de quantidade (episódios).</p></div>
      <button class="btn btn-primario" id="t-novo">${icone('mais')} Novo tipo</button></div>
    <div class="lista-adm rola-aba" id="t-lista"></div>`;
  const lista = $('#t-lista');
  est.categorias.forEach((c) => { lista.append(editorTipo(c)); });
  $('#t-novo').onclick = () => {
    const el = editorTipo({ nome: '', descricao: '', imagem_url: '', opcoes: [{ rotulo: 'Sessão', valor: 10 }], usa_quantidade: false,
      rotulo_quantidade: 'episódios', max_quantidade: 10, pede_titulo: true, dica_titulo: '', ativo: true, ordem: est.categorias.length + 1 });
    lista.prepend(el);
    el.querySelector('[name=nome]').focus();
  };
}


function editorTipo(c) {
  const el = document.createElement('form');
  el.className = 'cartao editor';
  let opcoes = (c.opcoes || []).map((o) => ({ ...o }));
  let imagem = c.imagem_url;
  const htmlOpcoes = () => opcoes.map((o, i) => `<div class="op">
      <input class="campo" data-r="${i}" value="${esc(o.rotulo)}" placeholder="Ex.: Até 2h" required>
      <label class="op-campo"><small>R$</small><input class="campo" data-v="${i}" type="number" min="0" step="0.01" value="${o.valor}" required></label>
      <label class="op-campo"><small>min</small><input class="campo" data-m="${i}" type="number" min="1" value="${o.minutos ?? ''}" placeholder="duração" title="Duração máxima em minutos (o site escolhe a faixa pela duração do título)"></label>
      <button type="button" class="btn-icone" data-x="${i}" title="Remover">${icone('lixo')}</button></div>`).join('');
  el.innerHTML = `
    <div class="editor-img"><img src="${esc(imagem || 'img/categorias/filme.svg')}" alt="">
      <button type="button" class="btn btn-vidro btn-mini" data-img>${icone('imagem')} Trocar imagem</button>
      <span class="dica">Ideal: 1280×720 (16:9).</span></div>
    <div class="editor-campos">
      <div><span class="rotulo">Nome</span><input class="campo" name="nome" required maxlength="40" value="${esc(c.nome)}"></div>
      <div><span class="rotulo">Ordem</span><input class="campo" name="ordem" type="number" value="${c.ordem ?? 0}"></div>
      <div class="inteiro"><span class="rotulo">Descrição (regras do preço)</span><textarea class="campo" name="descricao" maxlength="300">${esc(c.descricao || '')}</textarea></div>
      <div class="inteiro"><span class="rotulo">Preços (nome da faixa · valor · duração em minutos)</span><div class="opcoes-ed">${htmlOpcoes()}</div>
        <button type="button" class="btn btn-vidro btn-mini" data-add style="margin-top:6px">${icone('mais')} Adicionar faixa de preço</button></div>
      <div><label class="chk"><input type="checkbox" name="usa_quantidade" ${c.usa_quantidade ? 'checked' : ''}> Pessoa escolhe a quantidade</label></div>
      <div class="linha-botoes"><input class="campo" name="rotulo_quantidade" value="${esc(c.rotulo_quantidade || 'episódios')}" style="flex:1" title="Nome da quantidade">
        <input class="campo" name="max_quantidade" type="number" min="1" value="${c.max_quantidade || 10}" style="width:90px" title="Máximo por sessão"></div>
      <div class="inteiro dica">Nome da quantidade (ex.: episódios) e o máximo por sessão. O limite de cada dia fica em "Dias liberados".</div>
      <div><label class="chk"><input type="checkbox" name="pede_titulo" ${c.pede_titulo ? 'checked' : ''}> Pede o título</label></div>
      <div><input class="campo" name="dica_titulo" placeholder="Dica do campo (ex.: Nome do filme)" value="${esc(c.dica_titulo || '')}"></div>
      <div><label class="chk"><input type="checkbox" name="ativo" ${c.ativo ? 'checked' : ''}> Aparece no site</label></div>
    </div>
    <div class="editor-rodape">
      ${c.id ? `<button type="button" class="btn btn-perigo" data-del>${icone('lixo')} Excluir</button>` : ''}
      <button class="btn btn-primario" type="submit">Salvar</button></div>`;
  const redesenhar = () => { el.querySelector('.opcoes-ed').innerHTML = htmlOpcoes(); };
  el.addEventListener('input', (e) => {
    if (e.target.dataset.r) opcoes[e.target.dataset.r].rotulo = e.target.value;
    if (e.target.dataset.v) opcoes[e.target.dataset.v].valor = Number(e.target.value);
    if (e.target.dataset.m) opcoes[e.target.dataset.m].minutos = Number(e.target.value) || null;
  });
  el.addEventListener('click', async (e) => {
    const x = e.target.closest('[data-x]');
    if (x) { if (opcoes.length > 1) { opcoes.splice(Number(x.dataset.x), 1); redesenhar(); } return; }
    if (e.target.closest('[data-add]')) { opcoes.push({ rotulo: '', valor: 0 }); redesenhar(); return; }
    if (e.target.closest('[data-img]')) {
      const arq = await escolherArquivo();
      if (!arq) return;
      try { imagem = await enviarArquivo(arq, 'tipos'); el.querySelector('.editor-img img').src = imagem; aviso('Imagem enviada. Clique em Salvar.'); }
      catch (err) { aviso(err.message, 'erro'); }
      return;
    }
    if (e.target.closest('[data-del]')) {
      if (!confirm(`Excluir o tipo "${c.nome}"? Os patrocínios antigos continuam guardados.`)) return;
      await api.excluirCategoria(c.id); aviso('Tipo excluído.'); abaTipos();
    }
  });
  el.onsubmit = async (e) => {
    e.preventDefault();
    const v = new FormData(el);
    const reg = {
      ...(c.id ? { id: c.id } : {}),
      nome: v.get('nome').trim(), descricao: v.get('descricao').trim() || null, imagem_url: imagem || null,
      opcoes: opcoes.filter((o) => o.rotulo.trim()).map((o) => ({ rotulo: o.rotulo.trim(), valor: Number(o.valor), ...(o.minutos ? { minutos: Number(o.minutos) } : {}) })),
      usa_quantidade: !!v.get('usa_quantidade'), rotulo_quantidade: v.get('rotulo_quantidade').trim() || 'episódios',
      max_quantidade: Number(v.get('max_quantidade')) || 1, pede_titulo: !!v.get('pede_titulo'),
      dica_titulo: v.get('dica_titulo').trim() || null, ativo: !!v.get('ativo'), ordem: Number(v.get('ordem')) || 0,
    };
    if (!reg.opcoes.length) { aviso('Coloque pelo menos uma faixa de preço.', 'erro'); return; }
    const b = e.submitter;
    carregando(b, true, 'Salvando…');
    try { await api.salvarCategoria(reg); aviso(`"${reg.nome}" salvo!`); abaTipos(); }
    catch (err) { aviso(err.message, 'erro'); carregando(b, false); }
  };
  return el;
}

// =====================================================================
//  Metas
// =====================================================================
async function abaMetas() {
  [est.metas, est.categorias] = await Promise.all([api.metas({ todas: true }), api.categorias({ todas: true })]);
  $('#aba').innerHTML = `
    <div class="aba-cab"><div><h2>Metas coletivas</h2><p class="sub">Uma temporada ou série inteira, com barra de progresso. Cada pessoa doa o valor que quiser.</p></div>
      <button class="btn btn-primario" id="mt-nova">${icone('mais')} Nova meta</button></div>
    <div class="lista-adm rola-aba" id="mt-lista"></div>`;
  const lista = $('#mt-lista');
  est.metas.forEach((m) => lista.append(editorMeta(m)));
  $('#mt-nova').onclick = () => {
    const el = editorMeta({ titulo: '', descricao: '', imagem_url: '', valor_meta: 100, valor_minimo: 1, ativo: true, ordem: est.metas.length + 1 });
    lista.prepend(el);
    el.querySelector('[name=titulo]').focus();
  };
}

function editorMeta(mt) {
  const el = document.createElement('form');
  el.className = 'cartao editor';
  let imagem = mt.imagem_url;
  const pct = mt.id ? Math.min(100, (Number(mt.arrecadado) / Number(mt.valor_meta)) * 100) : 0;
  el.innerHTML = `
    <div class="editor-img"><img src="${esc(imagem || 'img/meta.svg')}" alt="">
      <button type="button" class="btn btn-vidro btn-mini" data-img>${icone('imagem')} Trocar imagem</button>
      ${mt.id ? `<div class="meta-numeros"><span><b>${brl(mt.arrecadado)}</b> de ${brl(mt.valor_meta)}</span><span>${Math.floor(pct)}%</span></div>
        <div class="barra"><i style="width:${pct}%"></i></div><span class="dica">${mt.apoiadores || 0} apoiador(es)</span>` : ''}</div>
    <div class="editor-campos">
      <div class="inteiro mt-busca"><span class="rotulo">Buscar no catálogo</span>
        <input class="campo" data-busca autocomplete="off" placeholder="Digite o nome do anime, série, desenho ou filme">
        <div class="mt-res" hidden></div></div>
      <div class="inteiro"><span class="rotulo">Título</span><input class="campo" name="titulo" required maxlength="80" value="${esc(mt.titulo)}"></div>
      <div class="mt-eps inteiro">
        <div><span class="rotulo">O que entra na meta</span><select class="campo" name="temporada_sel"></select></div>
        <div><span class="rotulo">Episódios</span><input class="campo" name="episodios" type="number" min="1" max="10000" value="${mt.episodios ?? ''}" placeholder="—"></div>
        <div><span class="rotulo">Preço por episódio</span><select class="campo" name="preco_ep"></select></div>
        <p class="mt-sugestao inteiro"></p>
      </div>
      <div class="inteiro"><span class="rotulo">Descrição</span><textarea class="campo" name="descricao" maxlength="300">${esc(mt.descricao || '')}</textarea></div>
      <div><span class="rotulo">Meta (R$)</span><input class="campo" name="valor_meta" type="number" min="1" step="0.01" required value="${mt.valor_meta}"></div>
      <div><span class="rotulo">Valor mínimo por apoio (R$)</span><input class="campo" name="valor_minimo" type="number" min="1" step="0.01" value="${mt.valor_minimo}"></div>
      <div><span class="rotulo">Ordem</span><input class="campo" name="ordem" type="number" value="${mt.ordem ?? 0}"></div>
      <div style="align-self:end"><label class="chk"><input type="checkbox" name="ativo" ${mt.ativo ? 'checked' : ''}> Aberta no site</label></div>
    </div>
    <div class="editor-rodape">
      ${mt.id ? `<button type="button" class="btn btn-perigo" data-del>${icone('lixo')} Excluir</button>` : ''}
      <button class="btn btn-primario" type="submit">Salvar</button></div>`;
  ligarCatalogoMeta(el, mt, (url) => { imagem = url; el.querySelector('.editor-img img').src = url; });
  el.addEventListener('click', async (e) => {
    if (e.target.closest('[data-img]')) {
      const arq = await escolherArquivo();
      if (!arq) return;
      try { imagem = await enviarArquivo(arq, 'metas'); el.querySelector('.editor-img img').src = imagem; aviso('Imagem enviada. Clique em Salvar.'); }
      catch (err) { aviso(err.message, 'erro'); }
    }
    if (e.target.closest('[data-del]')) {
      if (!confirm(`Excluir a meta "${mt.titulo}"? Os apoios já pagos continuam registrados, mas a barra some do site.`)) return;
      await api.excluirMeta(mt.id); aviso('Meta excluída.'); abaMetas();
    }
  });
  el.onsubmit = async (e) => {
    e.preventDefault();
    const v = new FormData(el);
    const reg = {
      ...(mt.id ? { id: mt.id } : {}),
      titulo: v.get('titulo').trim(), descricao: v.get('descricao').trim() || null, imagem_url: imagem || null,
      valor_meta: Number(v.get('valor_meta')), valor_minimo: Number(v.get('valor_minimo')) || 1,
      ordem: Number(v.get('ordem')) || 0, ativo: !!v.get('ativo'),
      tmdb_id: el._cat?.id || null, midia: el._cat?.midia || null,
      temporada: el._cat?.temporada ?? null,
      episodios: Number(v.get('episodios')) || null,
    };
    const b = e.submitter;
    carregando(b, true, 'Salvando…');
    try { await api.salvarMeta(reg); aviso('Meta salva!'); abaMetas(); }
    catch (err) { aviso(err.message, 'erro'); carregando(b, false); }
  };
  return el;
}

// Meta ligada ao catálogo: busca o título, a imagem, as temporadas e os episódios,
// e sugere o valor da meta (episódios × preço por episódio).
function ligarCatalogoMeta(el, mt, trocarImagem) {
  const busca = el.querySelector('[data-busca]');
  const res = el.querySelector('.mt-res');
  const selT = el.querySelector('[name=temporada_sel]');
  const eps = el.querySelector('[name=episodios]');
  const selP = el.querySelector('[name=preco_ep]');
  const sug = el.querySelector('.mt-sugestao');
  const desc = el.querySelector('[name=descricao]');
  const titulo = el.querySelector('[name=titulo]');
  el._cat = mt.tmdb_id ? { id: mt.tmdb_id, midia: mt.midia, temporada: mt.temporada ?? null } : null;
  let temporadas = [];
  let descAuto = '';

  // preços por episódio dos tipos com quantidade (Animes, Séries, Desenhos...)
  const precos = [];
  est.categorias.filter((c) => c.usa_quantidade).forEach((c) => (c.opcoes || []).forEach((o) => precos.push({ rot: `${c.nome}: ${o.rotulo}`, v: Number(o.valor) })));
  selP.innerHTML = precos.length ? precos.map((p, i) => `<option value="${i}">${esc(p.rot)} · ${brl(p.v)}</option>`).join('') : '<option value="">Cadastre um tipo com episódios</option>';

  const desenharTemporadas = () => {
    const total = temporadas.filter((t) => t.numero > 0).reduce((s, t) => s + t.episodios, 0);
    const ops = [];
    if (el._cat?.midia === 'tv' && temporadas.length) {
      ops.push(`<option value="">Série inteira (${total} episódios)</option>`);
      temporadas.forEach((t) => ops.push(`<option value="${t.numero}">${t.numero ? `Temporada ${t.numero}` : 'Especiais'} (${t.episodios} episódios)</option>`));
    } else if (el._cat?.midia === 'movie') ops.push('<option value="">Filme</option>');
    else ops.push(`<option value="">${mt.temporada ? `Temporada ${mt.temporada}` : (mt.episodios ? 'Série inteira' : 'Busque no catálogo acima')}</option>`);
    selT.innerHTML = ops.join('');
    selT.disabled = !(el._cat?.midia === 'tv' && temporadas.length);
    if (el._cat?.temporada != null) selT.value = String(el._cat.temporada);
  };
  const totalSel = () => {
    if (!temporadas.length) return null;
    const n = selT.value === '' ? null : Number(selT.value);
    return n == null ? temporadas.filter((t) => t.numero > 0).reduce((s, t) => s + t.episodios, 0) : (temporadas.find((t) => t.numero === n)?.episodios ?? null);
  };
  const textoDesc = () => {
    const n = Number(eps.value);
    if (!n) return '';
    const parte = selT.value === '' ? '' : (Number(selT.value) ? ` da temporada ${selT.value}` : ' dos especiais');
    return `Total: ${n} episódios${parte}. Quando a meta fechar, a gente assiste tudo ao vivo!`;
  };
  const atualizarSugestao = () => {
    const n = Number(eps.value);
    const p = precos[Number(selP.value)];
    if (!n || !p) { sug.innerHTML = ''; return; }
    const total = n * p.v;
    sug.innerHTML = `Sugestão: ${n} episódios × ${brl(p.v)} = <b>${brl(total)}</b> <button type="button" class="btn btn-vidro btn-mini" data-usar>Usar esse valor</button>`;
    sug.querySelector('[data-usar]').onclick = () => { el.querySelector('[name=valor_meta]').value = total.toFixed(2); };
  };
  const aposMudarEps = () => {
    // a descrição acompanha enquanto for a gerada automaticamente (ou vazia)
    const atual = desc.value.trim();
    if (!atual || atual === descAuto) { descAuto = textoDesc(); if (descAuto) desc.value = descAuto; }
    atualizarSugestao();
  };
  selT.onchange = () => {
    if (el._cat) el._cat.temporada = selT.value === '' ? null : Number(selT.value);
    const n = totalSel(); if (n) eps.value = n;
    aposMudarEps();
  };
  eps.oninput = aposMudarEps;
  selP.onchange = atualizarSugestao;

  const carregarTemporadas = async () => {
    temporadas = el._cat?.midia === 'tv' ? await api.buscarTemporadas(el._cat.id).catch(() => []) : [];
    desenharTemporadas();
  };

  let timer;
  busca.oninput = () => {
    clearTimeout(timer);
    const q = busca.value.trim();
    if (q.length < 2) { res.hidden = true; return; }
    timer = setTimeout(async () => {
      const itens = await api.buscarCatalogo(q).catch(() => []);
      if (busca.value.trim() !== q) return;
      res.innerHTML = itens.length
        ? itens.map((x, i) => `<button type="button" data-i="${i}"><img src="${esc(x.capa)}" alt="" loading="lazy"><span><b>${esc(x.titulo)}</b><small>${esc(x.tipo)}${x.ano ? ' · ' + esc(x.ano) : ''}</small></span></button>`).join('')
          + '<p class="atribuicao">This product uses the TMDB API but is not endorsed or certified by TMDB.</p>'
        : '<span class="dica">Nada encontrado.</span>';
      res.hidden = false;
      res.onclick = async (e) => {
        const b = e.target.closest('[data-i]');
        if (!b) return;
        const it = itens[Number(b.dataset.i)];
        res.hidden = true; busca.value = '';
        titulo.value = it.titulo;
        trocarImagem(it.fundo || it.capa);
        el._cat = { id: it.id, midia: it.midia, temporada: null };
        eps.value = '';
        await carregarTemporadas();
        const n = totalSel(); if (n) eps.value = n;
        aposMudarEps();
      };
    }, 350);
  };
  busca.onkeydown = (e) => { if (e.key === 'Enter') e.preventDefault(); if (e.key === 'Escape') res.hidden = true; };
  document.addEventListener('click', (e) => { if (!e.target.closest('.mt-busca')) res.hidden = true; });

  descAuto = desc.value.trim();
  desenharTemporadas();
  if (el._cat?.midia === 'tv') carregarTemporadas();
  atualizarSugestao();
}

// =====================================================================
//  Site
// =====================================================================
// =====================================================================
//  Acessos: de onde vêm as pessoas
// =====================================================================
// períodos: [chave, rótulo, duração, tamanho de cada barra, como chamar o período anterior]
const AC_PERIODOS = [
  ['30m', '30 min', 30 * 60e3, 60e3, 'nos 30 min anteriores'],
  ['1h', '1 hora', 3600e3, 2 * 60e3, 'na hora anterior'],
  ['24h', '24 horas', 24 * 3600e3, 3600e3, 'nas 24 h anteriores'],
  ['48h', '48 horas', 48 * 3600e3, 3600e3, 'nas 48 h anteriores'],
  ['hoje', 'Hoje', 0, 3600e3, 'ontem até esta hora'],
  ['7d', '7 dias', 7, 0, 'nos 7 dias anteriores'],
  ['30d', '30 dias', 30, 0, 'nos 30 dias anteriores'],
  ['90d', '90 dias', 90, 0, 'nos 90 dias anteriores'],
];
const AC_CORES = ['#38bdf8', '#f97316', '#a3e635', '#f472b6', '#facc15', '#2dd4bf', '#fb7185', '#c084fc'];
const AO_VIVO_MS = 75e3;
// o que cada passo quer dizer, com ícone
const PASSOS = {
  viu_agenda: ['Viu a agenda da semana', 'calendario'],
  viu_podio: ['Viu o pódio', 'trofeu'],
  viu_opcoes: ['Viu as opções de patrocínio', 'lista'],
  abriu_calendario: ['Abriu o calendário', 'calendario'],
  abriu_opcao: ['Abriu a opção', 'play'],
  abriu_meta: ['Abriu a meta', 'alvo'],
  escolheu_dia: ['Escolheu o dia', 'calendario'],
  escolheu_periodo: ['Escolheu o período', 'relogio'],
  escolheu_titulo: ['Escolheu o título', 'busca'],
  pediu_login: ['Foi entrar com o Google', 'usuario'],
  abriu_meus: ['Abriu "Meus patrocínios"', 'lista'],
  mudou_podio: ['Olhou outro mês do pódio', 'trofeu'],
  iniciou_pagamento: ['Foi para o pagamento', 'cartao'],
  voltou_pagamento: ['Voltou do Mercado Pago', 'cartao'],
  pagou: ['Pagou', 'check'],
  fez_login: ['Entrou com a conta do Google', 'usuario'],
  criou_conta: ['Criou a conta no site', 'usuario'],
  completou_cadastro: ['Se cadastrou (escolheu nome e foto)', 'usuario'],
  abriu_link: ['Abriu', 'link'],
  abriu_tutorial: ['Abriu o tutorial', 'play'],
  fechou_tutorial: ['Tutorial', 'check'],
  viu_dia: ['Viu os patrocínios do dia', 'calendario'],
  viu_metas: ['Viu as metas', 'alvo'],
  cal_vista: ['Calendário: trocou a vista', 'calendario'],
  cal_navegou: ['Calendário: mudou a data', 'direita'],
  cal_dia: ['Calendário: clicou no dia', 'calendario'],
  cal_mes: ['Calendário: clicou no mês', 'calendario'],
  cal_periodo: ['Calendário: clicou no período', 'relogio'],
  cal_capa: ['Calendário: clicou na capa', 'play'],
  cal_patrocinar: ['Calendário: foi patrocinar', 'cartao'],
  cal_faixa: ['Calendário: clicou na capa (faixa de baixo)', 'play'],
  cal_clique: ['Calendário: clicou em', 'direita'],
  viu_item: ['Abriu um patrocínio em tela grande', 'imagem'],
  buscou_titulo: ['Pesquisou o título', 'busca'],
  abriu_troca: ['Abriu a troca de título', 'copiar'],
  trocou_titulo: ['Trocou o título', 'check'],
};
// ações do calendário mostradas na visão "Calendário": chave, rótulo curto, cor, como reconhece
const CAL_ACOES = [
  ['abrir', 'Abriu', '#a78bfa', (x) => x.tipo === 'abriu_calendario'],
  ['semana', 'Semana', '#38bdf8', (x) => x.tipo === 'cal_vista' && x.detalhe === 'Semana'],
  ['mes', 'Mês', '#2dd4bf', (x) => x.tipo === 'cal_vista' && x.detalhe === 'Mês'],
  ['ano', 'Ano', '#a3e635', (x) => x.tipo === 'cal_vista' && x.detalhe === 'Ano'],
  ['navegou', '‹ › e Hoje', '#94a3b8', (x) => x.tipo === 'cal_navegou'],
  ['dia', 'Clicou em dia', '#f472b6', (x) => x.tipo === 'cal_dia'],
  ['mesclick', 'Clicou no mês', '#facc15', (x) => x.tipo === 'cal_mes'],
  ['periodo', 'Período', '#fb923c', (x) => x.tipo === 'cal_periodo' || x.tipo === 'escolheu_periodo'],
  ['capa', 'Capa no dia', '#c084fc', (x) => x.tipo === 'cal_capa'],
  ['faixa', 'Clicou na capa (faixa de baixo)', '#e879f9', (x) => x.tipo === 'cal_faixa'],
  ['patro', 'Foi patrocinar', '#ef4444', (x) => x.tipo === 'cal_patrocinar'],
  ['outro', 'Outros cliques', '#64748b', (x) => x.tipo === 'cal_clique'],
];
// frase legível de cada ação do calendário, para o registro geral
function frasesCal(x) {
  const d = x.detalhe || '';
  const p = d.split(' · ');
  switch (x.tipo) {
    case 'abriu_calendario': return `Abriu o calendário (${d || 'Ver calendário'})`;
    case 'cal_vista': return `Trocou para ${d}`;
    case 'cal_navegou': return `${p[1] || ''} · ${p[0] === 'Hoje' ? 'tocou em Hoje' : p[0] + (p[2] ? ': ' + p[2] : '')}`;
    case 'cal_dia': return `${p[1] || ''} · clicou no dia ${p[0]}`;
    case 'cal_mes': return `Ano · clicou no mês ${d}`;
    case 'cal_periodo': return `Semana · clicou em ${p[0]} do dia ${p[1] || ''}`;
    case 'escolheu_periodo': return `Dia escolhido · período ${d}`;
    case 'cal_capa': return `${p[1] || ''} · capa do dia ${p[0]}`;
    case 'cal_faixa': return `${p[0]} · capa de baixo: ${p.slice(2).join(' · ') || '—'} (${p[1] || ''})`;
    case 'cal_patrocinar': return `Foi patrocinar: ${d}`;
    case 'cal_clique': return `${p[0]} · clicou em "${p.slice(1).join(' · ')}"`;
    default: return d ? `${(PASSOS[x.tipo] || [x.tipo])[0]}: ${d}` : (PASSOS[x.tipo] || [x.tipo])[0];
  }
}
const acaoCal = (x) => CAL_ACOES.find((a) => a[3](x));
const FUNIL = [
  ['Entraram no site', () => true],
  ['Viram as opções', (p) => p.some((x) => ['viu_opcoes', 'abriu_opcao', 'abriu_meta', 'abriu_calendario'].includes(x.tipo))],
  ['Abriram uma opção ou meta', (p) => p.some((x) => ['abriu_opcao', 'abriu_meta', 'abriu_calendario'].includes(x.tipo))],
  ['Escolheram um dia ou valor', (p) => p.some((x) => ['escolheu_dia', 'abriu_meta'].includes(x.tipo))],
  ['Foram para o pagamento', (p) => p.some((x) => x.tipo === 'iniciou_pagamento')],
  ['Pagaram', (p) => p.some((x) => x.tipo === 'pagou' || (x.tipo === 'voltou_pagamento' && x.detalhe === 'aprovado'))],
];

function janelaAcessos(chave) {
  const [, nome, dur, passo, antes] = AC_PERIODOS.find((p) => p[0] === chave) || AC_PERIODOS[2];
  const agora = Date.now();
  if (chave === 'hoje') {
    const ini = new Date(); ini.setHours(0, 0, 0, 0);
    return { nome, antes, passo, baldes: 24, ini: +ini, fim: agora, antIni: +ini - 864e5, antFim: agora - 864e5 };
  }
  if (passo) {
    const ini = Math.ceil(agora / passo) * passo - dur;
    return { nome, antes, passo, baldes: dur / passo, ini, fim: agora, antIni: ini - dur, antFim: agora - dur, rolando: true };
  }
  const ini = new Date(); ini.setHours(0, 0, 0, 0); ini.setDate(ini.getDate() - (dur - 1));
  const antIni = new Date(ini); antIni.setDate(antIni.getDate() - dur);
  return { nome, antes, passo: 0, baldes: dur, ini: +ini, fim: agora, antIni: +antIni, antFim: agora - dur * 864e5 };
}

const hhmm = (t) => new Date(t).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
function fmtDuracao(s) {
  s = Math.round(s || 0);
  if (s < 60) return `${s} s`;
  if (s < 3600) { const m = Math.floor(s / 60), r = s % 60; return r && m < 10 ? `${m} min ${r} s` : `${m} min`; }
  const h = Math.floor(s / 3600), m = Math.round((s % 3600) / 60); return m ? `${h} h ${m} min` : `${h} h`;
}
function chipDelta(agora, antes) {
  if (!agora && !antes) return '<span class="ac-delta igual">sem mudança</span>';
  if (!antes) return '<span class="ac-delta sobe">▲ novo</span>';
  const p = Math.round(((agora - antes) / antes) * 100);
  return p > 0 ? `<span class="ac-delta sobe">▲ ${p}%</span>` : p < 0 ? `<span class="ac-delta desce">▼ ${-p}%</span>` : '<span class="ac-delta igual">= igual</span>';
}

function iconeOrigemHtml(origem, dominio, cls = 'ac-ico') {
  const letra = esc(nomeOrigem(origem).charAt(0));
  if (origem === 'direto') return `<span class="${cls} ac-ico-letra">${icone('link')}</span>`;
  if (!dominio) return `<span class="${cls} ac-ico-letra">${letra}</span>`;
  return `<img class="${cls}" src="${esc(iconeOrigem(dominio))}" alt="" loading="lazy" onerror="this.replaceWith(Object.assign(document.createElement('span'),{className:'${cls} ac-ico-letra',textContent:'${letra}'}))">`;
}
const dominioDe = (a) => a.dominio || ORIGENS[a.origem]?.dominio || '';
const fotoPessoa = (p, cls = 'ac-av') => (p ? `<img class="${cls}" src="${esc(fotoOu(p.foto_url, p.nome))}" alt="">` : `<span class="${cls} ac-av-anon">${icone('usuario')}</span>`);
const aparelho = (d) => (d ? `<span>${icone(d === 'pc' ? 'pc' : 'celular')} ${d === 'pc' ? 'Computador' : 'Celular'}</span>` : '');
const haQuanto = (t) => { const m = Math.floor((Date.now() - t) / 60e3); return m < 1 ? 'agora há pouco' : m < 60 ? `há ${m} min` : `há ${Math.floor(m / 60)} h ${m % 60 ? `${m % 60} min` : ''}`.trim(); };
// a conta foi criada durante a visita? vira um passo "Criou a conta no site"
function passosComConta(passos, a, p) {
  const lista = [...(passos || [])];
  if (p?.criado_em) {
    const c = +new Date(p.criado_em), ini = +new Date(a.criado_em) - 60e3, fim = +new Date(a.ultimo_em || a.criado_em) + 5 * 60e3;
    if (c >= ini && c <= fim) lista.push({ tipo: 'criou_conta', criado_em: p.criado_em });
  }
  return lista.sort((x, y) => new Date(x.criado_em) - new Date(y.criado_em));
}

// Quem está com o site aberto agora (atualiza sozinho a cada 15 s, em qualquer período)
let agoraConhecidos = null;
async function renderAgora() {
  const el = document.getElementById('ac-agora-bloco');
  if (!el || !api.acessosAgora) return;
  const lista = (await api.acessosAgora().catch(() => [])).filter((a) => Date.now() - new Date(a.ultimo_em) < AO_VIVO_MS && !est.acFora?.filtro.ignora(a));
  const ids = [...new Set(lista.map((a) => a.user_id).filter(Boolean))];
  const [perfis, primeiras] = await Promise.all([
    ids.length ? api.perfisPorId(ids).catch(() => []) : [],
    api.primeirasVisitas([...new Set(lista.map((a) => a.visitante).filter(Boolean))]).catch(() => ({})),
  ]);
  if (!document.getElementById('ac-agora-bloco')) return;
  const porId = new Map(perfis.map((p) => [p.id, p]));
  const novos = agoraConhecidos ? lista.filter((a) => !agoraConhecidos.has(a.id)).map((a) => a.id) : [];
  agoraConhecidos = new Set(lista.map((a) => a.id));
  const cartoes = lista.map((a) => {
    const p = porId.get(a.user_id);
    const t = +new Date(a.criado_em);
    const voltou = a.visitante && primeiras[a.visitante] && new Date(primeiras[a.visitante]) < t - 60e3;
    const chegou = Date.now() - t < 2 * 60e3;
    return `<li class="ac-pes ${chegou ? 'chegou' : ''} ${novos.includes(a.id) ? 'entrando' : ''}">
      <div class="ac-pes-foto">${fotoPessoa(p)}${iconeOrigemHtml(a.origem, dominioDe(a), 'ac-ico-p ac-pes-origem')}</div>
      <div class="ac-pes-info">
        <div class="ac-ev-linha">${p ? `<button class="ac-nome-btn" data-pessoa="${esc(p.id)}">${esc(p.nome || 'Sem nome')}</button>` : '<b>Visitante</b>'}
          ${chegou ? '<span class="ac-tag chegou">Acabou de chegar</span>' : ''}${a.visitante ? `<span class="ac-tag ${voltou ? 'volta' : 'nova'}">${voltou ? 'Voltou' : 'Pessoa nova'}</span>` : ''}</div>
        <div class="ac-ev-det"><span>${esc(nomeOrigem(a.origem))}</span>${aparelho(a.dispositivo)}<span>${icone('relogio')} entrou ${esc(haQuanto(t))}</span></div>
        ${a.secao_atual ? `<div class="ac-pes-onde">${icone('direita')} Agora: <b>${esc(a.secao_atual)}</b></div>` : ''}
      </div></li>`;
  }).join('');
  el.innerHTML = lista.length ? `<ul class="ac-pessoas">${cartoes}</ul>` : '<p class="sub">Ninguém está com o site aberto neste momento.</p>';
  const mini = document.getElementById('ac-agora-mini');
  if (mini) {
    const rostos = lista.slice(0, 4).map((a) => fotoPessoa(porId.get(a.user_id), 'ac-av ac-av-mini')).join('');
    mini.classList.toggle('tem', lista.length > 0);
    mini.classList.toggle('chegou', lista.some((a) => Date.now() - new Date(a.criado_em) < 2 * 60e3));
    mini.innerHTML = `<span class="ac-mini-tit"><i></i>No site agora</span><span class="ac-mini-linha"><b>${lista.length}</b>${lista.length ? `<span class="ac-rostos">${rostos}${lista.length > 4 ? `<span class="ac-av ac-av-mini ac-mais-n">+${lista.length - 4}</span>` : ''}</span>` : '<small>ninguém</small>'}</span>`;
  }
  el.querySelectorAll('[data-pessoa]').forEach((b) => { b.onclick = () => abrirPessoa(b.dataset.pessoa, porId.get(b.dataset.pessoa)); });
}

// ---------------------------------------------------------------------
//  Quem não entra nas contas de Acessos
//  - o dono (qualquer conta de admin) nunca entra, logado ou não, neste ou noutro aparelho em que já entrou
//  - "Não registrar este aparelho": marca o navegador; o site não conta nada dele, nem sem login
//  - lista escolhida pelo dono: pessoas com conta ou visitantes (pelo código curto)
// ---------------------------------------------------------------------
async function carregarFora() {
  const [donos, lista] = await Promise.all([
    api.idsDonos ? api.idsDonos().catch(() => []) : [],
    api.exclusoes ? api.exclusoes().catch(() => null) : null,
  ]);
  return { donos, lista };
}
const meuVisitante = () => { try { return localStorage.getItem('visitante') || ''; } catch { return ''; } };
const aparelhoFora = () => { try { return localStorage.getItem('nao-registrar') === '1'; } catch { return false; } };
function montarFiltroFora(fora, linhas) {
  const contas = new Set([...fora.donos, ...(fora.lista || []).map((e) => e.user_id)].filter(Boolean));
  const prefixos = (fora.lista || []).map((e) => e.visitante).filter(Boolean);
  if (aparelhoFora() && meuVisitante()) prefixos.push(meuVisitante());
  // navegadores que já entraram com a conta de alguém de fora: as visitas sem login deles também saem
  const vis = new Set(linhas.filter((a) => a.visitante && contas.has(a.user_id)).map((a) => a.visitante));
  const ignora = (a) => contas.has(a.user_id) || (!!a.visitante && (vis.has(a.visitante) || prefixos.some((x) => a.visitante.startsWith(x))));
  return { ignora, contas, vis };
}

async function abrirNaoRegistrar() {
  const m = abrirModal('<div class="nr"><p class="sub">Carregando…</p></div>', { classe: 'largo', aoFechar: () => { if (est.aba === 'acessos') abaAcessos(true); } });
  const caixa = m.querySelector('.nr');
  const desenhar = async () => {
    const fora = await carregarFora();
    const brutos = est.acFora?.brutos || [];
    const semTabela = fora.lista === null;
    const lista = fora.lista || [];
    const filtro = montarFiltroFora(fora, brutos);
    const ids = [...new Set([...brutos.map((a) => a.user_id), ...lista.map((e) => e.user_id)].filter(Boolean))];
    const perfis = new Map((ids.length && api.perfisPorId ? await api.perfisPorId(ids).catch(() => []) : []).map((p) => [p.id, p]));
    // quem apareceu no período escolhido e ainda conta
    const contas = new Map(), visitantes = new Map();
    brutos.forEach((a) => {
      if (filtro.ignora(a)) return;
      if (a.user_id) { const c = contas.get(a.user_id) || { n: 0 }; c.n++; contas.set(a.user_id, c); }
      else if (a.visitante) {
        const v = visitantes.get(a.visitante) || { n: 0, ultimo: a.criado_em, a };
        v.n++; if (a.criado_em > v.ultimo) { v.ultimo = a.criado_em; v.a = a; }
        visitantes.set(a.visitante, v);
      }
    });
    const aqui = aparelhoFora();
    const ligado = !aqui && filtro.vis.has(meuVisitante()); // já entrou aqui com a conta de dono
    const quando = (t) => `${fmtDiaCurto(ymd(new Date(t)))} ${hhmm(new Date(t))}`;
    const vezes = (n) => `${n} ${n === 1 ? 'visita' : 'visitas'}`;
    const off = semTabela ? 'disabled' : '';
    caixa.innerHTML = `
      <h3>Não registrar</h3>
      <p class="sub">Quem está aqui não entra em nenhuma conta de Acessos: visitas, pessoas, tempo, origens, linha do tempo, calendário e "No site agora". Os dados antigos somem do painel na hora e nada novo é gravado. Você (dono) nunca é contado.</p>
      <div class="nr-aparelho ${aqui || ligado ? 'fora' : ''}">
        <div class="nr-ap-txt">${icone(matchMedia('(pointer: coarse)').matches ? 'celular' : 'pc')}<b>${aqui ? 'Este aparelho não é registrado' : ligado ? 'Este aparelho não é registrado (você já entrou nele como dono)' : 'Este aparelho é registrado quando você não está logado'}</b></div>
        <button type="button" class="btn btn-mini ${aqui ? 'btn-vidro' : ''}" data-aparelho>${aqui ? 'Voltar a registrar' : 'Não registrar este aparelho'}</button>
      </div>
      ${semTabela ? '<p class="nr-aviso">Para escolher pessoas, falta rodar no Supabase o SQL <code>supabase/migracao-2026-12-nao-registrar.sql</code>. O botão do aparelho já funciona.</p>' : ''}
      <div class="nr-grade">
        <section><h4>Não registrados · ${lista.length}</h4>
          ${lista.length ? `<ul class="nr-lista">${lista.map((e) => {
            const pf = e.user_id && perfis.get(e.user_id);
            const quem = e.user_id ? `${fotoPessoa(pf || { nome: e.nome }, 'ac-av ac-av-p')}<span>${esc(pf?.nome || e.nome || 'Conta')}</span>`
              : `<span class="ac-av ac-av-p ac-av-vis">${icone('usuario')}</span><span>${esc(e.nome || 'visitante')} <code>${esc(e.visitante.slice(0, 6))}</code></span>`;
            return `<li>${quem}<button type="button" class="btn btn-vidro btn-mini" data-tirar="${esc(String(e.id))}">Voltar a contar</button></li>`;
          }).join('')}</ul>` : '<p class="sub">Ninguém na lista.</p>'}
        </section>
        <section><h4>Pessoas com conta</h4>
          ${contas.size ? `<ul class="nr-lista">${[...contas].sort((x, y) => y[1].n - x[1].n).map(([id, c]) => {
            const pf = perfis.get(id);
            return `<li>${fotoPessoa(pf, 'ac-av ac-av-p')}<span>${esc(pf?.nome || 'Sem nome')}<small>${vezes(c.n)}</small></span><button type="button" class="btn btn-mini" data-conta="${esc(id)}" data-nome="${esc(pf?.nome || '')}" ${off}>Não registrar</button></li>`;
          }).join('')}</ul>` : '<p class="sub">Nenhuma pessoa com conta no período escolhido.</p>'}
        </section>
        <section><h4>Visitantes sem conta</h4>
          <form class="nr-codigo"><input class="campo" name="codigo" maxlength="24" placeholder="Código (ex.: abc12x)" autocomplete="off" ${off}><button class="btn btn-mini" ${off}>Não registrar</button></form>
          ${visitantes.size ? `<ul class="nr-lista">${[...visitantes].sort((x, y) => y[1].ultimo.localeCompare(x[1].ultimo)).slice(0, 80).map(([v, c]) => `<li><span class="ac-av ac-av-p ac-av-vis">${icone('usuario')}</span><span>visitante <code>${esc(v.slice(0, 6))}</code><small>${esc(nomeOrigem(c.a.origem))} · ${c.a.dispositivo === 'pc' ? 'PC' : 'celular'} · ${vezes(c.n)} · ${esc(quando(c.ultimo))}</small></span><button type="button" class="btn btn-mini" data-vis="${esc(v)}" ${off}>Não registrar</button></li>`).join('')}</ul>` : '<p class="sub">Nenhum visitante sem conta no período escolhido.</p>'}
        </section>
      </div>`;
    const agir = async (b, fn) => {
      b.disabled = true;
      try { await fn(); await desenhar(); } catch (err) { aviso(err.message, 'erro'); b.disabled = false; }
    };
    caixa.querySelector('[data-aparelho]').onclick = (ev) => agir(ev.currentTarget, async () => {
      const vis = meuVisitante();
      if (!aparelhoFora()) {
        localStorage.setItem('nao-registrar', '1');
        // as visitas antigas deste navegador também somem (quando a lista existe)
        if (vis && !semTabela) await api.excluirDeAcessos({ visitante: vis, nome: 'Aparelho do dono' }).catch(() => {});
        aviso('Pronto: este aparelho não é mais registrado, nem sem login.');
      } else {
        localStorage.removeItem('nao-registrar');
        const e = lista.find((x) => x.visitante && x.visitante === vis);
        if (e) await api.tirarExclusao(e.id).catch(() => {});
        aviso('Este aparelho volta a ser registrado quando você não estiver logado.');
      }
    });
    caixa.querySelectorAll('[data-tirar]').forEach((b) => { b.onclick = () => agir(b, async () => {
      const e = lista.find((x) => String(x.id) === b.dataset.tirar);
      await api.tirarExclusao(e.id);
      if (e.visitante && e.visitante === meuVisitante()) localStorage.removeItem('nao-registrar');
    }); });
    caixa.querySelectorAll('[data-conta]').forEach((b) => { b.onclick = () => agir(b, () => api.excluirDeAcessos({ user_id: b.dataset.conta, nome: b.dataset.nome })); });
    caixa.querySelectorAll('[data-vis]').forEach((b) => { b.onclick = () => agir(b, () => api.excluirDeAcessos({ visitante: b.dataset.vis })); });
    const form = caixa.querySelector('.nr-codigo');
    form.onsubmit = (ev) => {
      ev.preventDefault();
      const cod = form.codigo.value.trim().replace(/[^a-zA-Z0-9]/g, '');
      if (cod.length < 5) { aviso('Digite pelo menos 5 letras ou números do código do visitante.', 'erro'); return; }
      // o código curto do registro: completa com o visitante que começa assim, se houver um só
      const achados = [...new Set(brutos.map((a) => a.visitante).filter((v) => v && v.startsWith(cod)))];
      if (achados.length > 1) { aviso('Mais de um visitante começa assim. Digite mais letras.', 'erro'); return; }
      agir(form.querySelector('button'), () => api.excluirDeAcessos({ visitante: achados[0] || cod }));
    };
  };
  desenhar().catch((e) => { caixa.innerHTML = `<p class="sub">${esc(e.message)}</p>`; });
}

// Tudo de uma pessoa com conta: visitas, por onde andou e patrocínios
async function abrirPessoa(id, perfil) {
  const m = abrirModal(`<div class="ac-hist"><p class="sub">Carregando…</p></div>`, { classe: 'largo' });
  let h;
  try { h = await api.historicoPessoa(id); } catch (e) { m.querySelector('.ac-hist').innerHTML = `<p class="sub">${esc(e.message)}</p>`; return; }
  const p = perfil || (await api.perfisPorId([id]).catch(() => []))[0] || { nome: 'Pessoa', id };
  const passos = new Map();
  h.eventos.forEach((x) => { if (!passos.has(x.acesso_id)) passos.set(x.acesso_id, []); passos.get(x.acesso_id).push(x); });
  const pagos = h.patrocinios.filter((x) => x.status === 'pago');
  const tempoTotal = h.acessos.reduce((s, a) => s + (a.duracao_seg || 0), 0);
  const quando = (t) => `${fmtDiaCurto(ymd(new Date(t)))} às ${hhmm(t)}`;
  const status = { pago: 'Pago', pendente: 'Esperando pagamento', cancelado: 'Cancelado', conflito: 'Conflito' };
  m.querySelector('.ac-hist').innerHTML = `
    <div class="ac-hist-cab">${fotoPessoa(p, 'ac-av ac-av-g')}<div><h3>${esc(p.nome || 'Sem nome')}</h3>
      <p class="sub">${p.criado_em ? `Conta criada em ${esc(quando(p.criado_em))}` : 'Tem conta no site'}</p></div></div>
    <div class="ac-hist-num">
      <div><b>${h.acessos.length}</b><span>${h.acessos.length === 1 ? 'visita' : 'visitas'}</span></div>
      <div><b>${esc(fmtDuracao(tempoTotal))}</b><span>no site</span></div>
      <div><b>${pagos.length}</b><span>${pagos.length === 1 ? 'patrocínio pago' : 'patrocínios pagos'}</span></div>
      <div><b>${brl(pagos.reduce((s, x) => s + Number(x.valor || 0), 0))}</b><span>no total</span></div>
    </div>
    <h4 class="ac-hist-tit">Patrocínios</h4>
    ${h.patrocinios.length ? `<ul class="ac-hist-lista">${h.patrocinios.map((x) => `<li><div><b>${esc(x.titulo || 'Patrocínio')}</b><small>${esc(quando(x.criado_em))}${x.data ? ` · para ${esc(fmtDiaCurto(x.data))}` : ''}</small></div>
      <span class="ac-hist-valor">${brl(x.valor)}</span><span class="ac-tag ${x.status === 'pago' ? 'pago' : 'sumiu'}">${esc(status[x.status] || x.status)}</span></li>`).join('')}</ul>` : '<p class="sub">Ainda não patrocinou.</p>'}
    <h4 class="ac-hist-tit">Visitas</h4>
    ${h.acessos.length ? `<ul class="ac-hist-lista">${h.acessos.map((a) => {
      const ps = passosComConta(passos.get(a.id), a, p);
      return `<li class="ac-hist-visita">${iconeOrigemHtml(a.origem, dominioDe(a), 'ac-ico-p')}<div><b>${esc(quando(a.criado_em))}</b>
        <small>${esc(nomeOrigem(a.origem))} · ${a.dispositivo === 'pc' ? 'Computador' : 'Celular'}${a.duracao_seg ? ` · ficou ${esc(fmtDuracao(a.duracao_seg))}` : ''}</small>
        ${ps.length ? `<details class="ac-caminho"><summary>${icone('direita')} Por onde andou · ${ps.length} ${ps.length === 1 ? 'passo' : 'passos'}</summary><ol>${ps.map((x) => `<li class="${x.tipo === 'pagou' ? 'ok' : ''}"><time>${esc(hhmm(new Date(x.criado_em)))}</time>${icone(PASSOS[x.tipo]?.[1] || 'direita')}<span>${esc((PASSOS[x.tipo]?.[0] || x.tipo) + (x.detalhe ? `: ${x.detalhe}` : ''))}</span></li>`).join('')}</ol></details>` : ''}
      </div></li>`;
    }).join('')}</ul>` : '<p class="sub">Nenhuma visita registrada com a conta ainda.</p>'}`;
}

async function abaAcessos(atualizando = false) {
  clearInterval(est.acTimer);
  est.acPeriodo = AC_PERIODOS.some((p) => p[0] === est.acPeriodo) ? est.acPeriodo : '24h';
  est.acFiltro = est.acFiltro || '';
  est.acMostrar = atualizando ? est.acMostrar || 40 : 40;
  const J = janelaAcessos(est.acPeriodo);
  const [todosBrutos, passosBrutos, fora] = await Promise.all([
    api.acessos(new Date(J.antIni).toISOString()),
    api.eventosAcessos ? api.eventosAcessos(new Date(J.ini).toISOString()).catch(() => []) : [],
    carregarFora(),
  ]);
  // o dono e quem está na lista "não registrar" somem de todas as contas (dados antigos também)
  const filtroFora = montarFiltroFora(fora, todosBrutos);
  est.acFora = { ...fora, filtro: filtroFora, brutos: todosBrutos };
  const idsFora = new Set(todosBrutos.filter(filtroFora.ignora).map((a) => a.id));
  const todos = todosBrutos.filter((a) => !idsFora.has(a.id));
  const listaPassos = passosBrutos.filter((x) => !idsFora.has(x.acesso_id));
  const passosDe = new Map();
  listaPassos.forEach((p) => { if (!passosDe.has(p.acesso_id)) passosDe.set(p.acesso_id, []); passosDe.get(p.acesso_id).push(p); });
  if (est.aba !== 'acessos') return;
  const tempo = (a) => +new Date(a.criado_em);
  const atual = todos.filter((a) => tempo(a) >= J.ini && tempo(a) <= J.fim + 60e3).sort((a, b) => tempo(b) - tempo(a));
  const antes = todos.filter((a) => tempo(a) >= J.antIni && tempo(a) < J.antFim);
  const temTempo = todos.some((a) => 'duracao_seg' in a);

  // ---- números do resumo, agora e antes
  const resumo = (l) => {
    const comTempo = l.filter((a) => a.duracao_seg > 0);
    return {
      acessos: l.length,
      pessoas: new Set(l.map((a) => a.visitante || Math.random())).size,
      celular: l.length ? Math.round((l.filter((a) => a.dispositivo === 'celular').length / l.length) * 100) : 0,
      tempo: comTempo.length ? comTempo.reduce((s, a) => s + a.duracao_seg, 0) / comTempo.length : 0,
    };
  };
  const R = resumo(atual), RA = resumo(antes);

  // ---- origens (cor, ícone, agora x antes)
  const origens = new Map();
  const pegar = (a) => {
    if (!origens.has(a.origem)) origens.set(a.origem, { origem: a.origem, dominio: a.dominio || ORIGENS[a.origem]?.dominio || '', agora: 0, antes: 0, pessoas: new Set() });
    return origens.get(a.origem);
  };
  atual.forEach((a) => { const o = pegar(a); o.agora++; o.pessoas.add(a.visitante); });
  antes.forEach((a) => { pegar(a).antes++; });
  const lista = [...origens.values()].sort((a, b) => b.agora - a.agora || b.antes - a.antes);
  let extra = 0;
  lista.forEach((o) => { o.cor = ORIGENS[o.origem]?.cor || AC_CORES[extra++ % AC_CORES.length]; });
  const maiorOrigem = Math.max(1, ...lista.map((o) => Math.max(o.agora, o.antes)));

  const iconeDe = (o, cls = 'ac-ico') => iconeOrigemHtml(o.origem, o.dominio, cls);

  // ---- gráfico: uma barra por minuto/hora/dia, pintada por origem, com a marca do período anterior
  const diaDe = (t) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return +d; };
  const indice = (t, base) => (J.passo ? Math.floor((t - base) / J.passo) : Math.round((diaDe(t) - base) / 864e5));
  const baldes = Array.from({ length: J.baldes }, (_, i) => ({ i, total: 0, antes: 0, por: new Map() }));
  atual.forEach((a) => { const b = baldes[indice(tempo(a), J.ini)]; if (b) { b.total++; b.por.set(a.origem, (b.por.get(a.origem) || 0) + 1); } });
  antes.forEach((a) => { const b = baldes[indice(tempo(a), J.antIni)]; if (b) b.antes++; });
  const inicioBalde = (i) => (J.passo ? J.ini + i * J.passo : +somaDias(new Date(J.ini), i));
  const rotuloBalde = (i, curto = false) => {
    const t = inicioBalde(i);
    if (!J.passo) return fmtDiaCurto(ymd(new Date(t)));
    if (J.passo < 3600e3) return curto ? hhmm(t) : `${hhmm(t)} – ${hhmm(t + J.passo)}`;
    const h = `${String(new Date(t).getHours()).padStart(2, '0')}h`;
    const dia = diaDe(t) === diaDe(Date.now()) ? 'hoje' : diaDe(t) === diaDe(Date.now() - 864e5) ? 'ontem' : fmtDiaCurto(ymd(new Date(t)));
    return curto ? (J.baldes > 24 || est.acPeriodo === '24h' ? `${dia} ${h}` : h) : `${dia}, ${h} – ${String((new Date(t).getHours() + 1) % 24).padStart(2, '0')}h`;
  };
  const maxBalde = Math.max(1, ...baldes.map((b) => Math.max(b.total, b.antes)));
  const futuro = (i) => inicioBalde(i) > Date.now();
  const marcas = [...new Set([0, Math.round((J.baldes - 1) / 3), Math.round(((J.baldes - 1) * 2) / 3), J.baldes - 1])];

  // ---- frase do que mudou
  const subiu = lista.filter((o) => o.agora > o.antes).sort((a, b) => b.agora - b.antes - (a.agora - a.antes))[0];
  const caiu = lista.filter((o) => o.antes > o.agora).sort((a, b) => b.antes - b.agora - (a.antes - a.agora))[0];
  const novas = lista.filter((o) => o.agora && !o.antes);
  const nomeComIcone = (o) => `<span class="ac-nome-ico">${iconeDe(o, 'ac-ico-p')}<b>${esc(nomeOrigem(o.origem))}</b></span>`;
  const frases = [];
  if (!R.acessos && !RA.acessos) frases.push(`Ninguém entrou nesse período nem ${esc(J.antes)}.`);
  else {
    const dif = R.acessos - RA.acessos;
    frases.push(`<b>${R.acessos}</b> ${R.acessos === 1 ? 'acesso' : 'acessos'} contra <b>${RA.acessos}</b> ${esc(J.antes)} ${dif > 0 ? `<span class="ac-delta sobe">+${dif}</span>` : dif < 0 ? `<span class="ac-delta desce">${dif}</span>` : '<span class="ac-delta igual">igual</span>'}`);
    if (subiu) frases.push(`Mais cresceu: ${nomeComIcone(subiu)} <span class="ac-delta sobe">+${subiu.agora - subiu.antes}</span>`);
    if (caiu) frases.push(`Mais caiu: ${nomeComIcone(caiu)} <span class="ac-delta desce">−${caiu.antes - caiu.agora}</span>`);
    if (novas.length) frases.push(`${novas.length === 1 ? 'Origem nova' : 'Origens novas'}: ${novas.slice(0, 4).map(nomeComIcone).join(' ')}`);
  }

  // ---- por onde andaram: funil, partes mais vistas, opções mais abertas
  const temPassos = listaPassos.length > 0;
  const funil = FUNIL.map(([nome, f]) => [nome, atual.filter((a) => f(passosDe.get(a.id) || [])).length]);
  const contaTipo = new Map(), contaOpcao = new Map();
  atual.forEach((a) => {
    const p = passosDe.get(a.id) || [];
    new Set(p.map((x) => x.tipo)).forEach((tp) => contaTipo.set(tp, (contaTipo.get(tp) || 0) + 1));
    new Set(p.filter((x) => ['abriu_opcao', 'abriu_meta'].includes(x.tipo) && x.detalhe).map((x) => `${x.tipo}|${x.detalhe}`)).forEach((k) => contaOpcao.set(k, (contaOpcao.get(k) || 0) + 1));
  });
  const tiposVistos = [...contaTipo].filter(([tp]) => PASSOS[tp]).sort((a, b) => b[1] - a[1]);
  const opcoesVistas = [...contaOpcao].sort((a, b) => b[1] - a[1]).slice(0, 8);
  const maxTipo = Math.max(1, ...tiposVistos.map((x) => x[1]));
  const textoPasso = (x) => {
    const [nome] = PASSOS[x.tipo] || [x.tipo.replace(/_/g, ' ')];
    return x.detalhe ? `${nome}: ${x.detalhe}` : nome;
  };
  const caminho = (a) => {
    const p = passosComConta(passosDe.get(a.id), a, perfis.get(a.user_id));
    if (!p?.length) return '';
    return `<details class="ac-caminho"><summary>${icone('direita')} Por onde andou · ${p.length} ${p.length === 1 ? 'passo' : 'passos'}</summary>
      <ol>${p.map((x) => `<li class="${x.tipo === 'pagou' ? 'ok' : ''}"><time>${esc(hhmm(new Date(x.criado_em)))}</time>${icone(PASSOS[x.tipo]?.[1] || 'direita')}<span>${esc(textoPasso(x))}</span></li>`).join('')}</ol></details>`;
  };

  // ---- calendário: como as pessoas usam ("Ver calendário" e as janelas de cada tipo)
  const calEv = listaPassos.filter((x) => +new Date(x.criado_em) >= J.ini && acaoCal(x));
  const calTot = new Map(CAL_ACOES.map((a) => [a[0], 0]));
  const calBaldes = Array.from({ length: J.baldes }, () => new Map());
  const diasClic = new Map(), abertoDe = new Map(), calVisitas = new Map();
  calEv.forEach((x) => {
    const a = acaoCal(x);
    calTot.set(a[0], calTot.get(a[0]) + 1);
    const b = calBaldes[indice(+new Date(x.criado_em), J.ini)];
    if (b) b.set(a[0], (b.get(a[0]) || 0) + 1);
    const dia = /(\d{2}\/\d{2})/.exec(x.detalhe || '')?.[1];
    if (dia && ['dia', 'periodo', 'capa', 'faixa'].includes(a[0])) diasClic.set(dia, (diasClic.get(dia) || 0) + 1);
    if (a[0] === 'abrir') { const de = x.detalhe || 'Ver calendário'; abertoDe.set(de, (abertoDe.get(de) || 0) + 1); }
    if (!calVisitas.has(x.acesso_id)) calVisitas.set(x.acesso_id, []);
    calVisitas.get(x.acesso_id).push(x);
  });
  const calMax = Math.max(1, ...calBaldes.map((m) => [...m.values()].reduce((s, n) => s + n, 0)));
  const diasTop = [...diasClic].sort((a, b) => b[1] - a[1]).slice(0, 10);
  const abertoTop = [...abertoDe].sort((a, b) => b[1] - a[1]);
  const capasClic = new Map();
  calEv.filter((x) => x.tipo === 'cal_faixa').forEach((x) => { const tit = (x.detalhe || '').split(' · ').slice(2).join(' · ') || '—'; capasClic.set(tit, (capasClic.get(tit) || 0) + 1); });
  const capasTop = [...capasClic].sort((a, b) => b[1] - a[1]).slice(0, 10);
  // registro geral: cada clique, do mais novo ao mais antigo, com o tipo de calendário aberto naquela visita
  const registroCal = [];
  calVisitas.forEach((ev) => { let tipoCal = 'Ver calendário'; ev.forEach((x) => { if (x.tipo === 'abriu_calendario') tipoCal = x.detalhe || 'Ver calendário'; registroCal.push({ x, tipoCal, acao: acaoCal(x)[0] }); }); });
  registroCal.sort((a, b) => +new Date(b.x.criado_em) - +new Date(a.x.criado_em));
  const porId = new Map(todos.map((a) => [a.id, a]));
  const barraLista = (itens, cor, ico) => `<ul class="ac-partes">${itens.map(([nome, n]) => `<li>${icone(ico(nome))}<div><div class="ac-o-linha"><span>${esc(nome)}</span><b>${n}</b></div><div class="ac-barra"><i style="width:${Math.max(3, (n / itens[0][1]) * 100)}%;background:${cor}"></i></div></div></li>`).join('')}</ul>`;
  const htmlCalVisita = ([id, ev]) => {
    const a = porId.get(id) || {};
    const pf = perfis.get(a.user_id);
    const t0 = +new Date(ev[0].criado_em), t1 = +new Date(ev.at(-1).criado_em);
    const quem = pf ? `${fotoPessoa(pf, 'ac-av ac-av-p')}<button class="ac-nome-btn" data-pessoa="${esc(pf.id)}">${esc(pf.nome || 'Sem nome')}</button>` : `<b>${esc(a.origem ? nomeOrigem(a.origem) : 'Visitante')}</b>`;
    const info = `${esc(nomeDia(t0))} ${esc(hhmm(t0))} · ${ev.length} ${ev.length === 1 ? 'ação' : 'ações'}${t1 - t0 >= 1000 ? ` em ${esc(fmtDuracao((t1 - t0) / 1000))}` : ''}${a.duracao_seg ? ` · no site ${esc(fmtDuracao(a.duracao_seg))}` : ''}`;
    const passos = ev.map((x) => {
      const ac = acaoCal(x);
      const det = x.detalhe && !['semana', 'mes', 'ano'].includes(ac[0]) ? `: ${esc(x.detalhe)}` : '';
      return `<li style="--c:${ac[2]}" title="${esc(hhmm(new Date(x.criado_em)))}"><i></i>${esc(ac[1])}${det}</li>`;
    }).join('');
    return `<li><div class="ac-cal-quem">${quem}<small>${info}</small></div><ol class="ac-cal-passos">${passos}</ol></li>`;
  };
  const calVisitasHtml = [...calVisitas].sort((a, b) => +new Date(b[1].at(-1).criado_em) - +new Date(a[1].at(-1).criado_em)).slice(0, 60);
  const calColunas = calBaldes.map((m, i) => {
    const tot = [...m.values()].reduce((s, n) => s + n, 0);
    const pilha = CAL_ACOES.filter((a) => m.get(a[0])).map((a) => `<i style="flex:${m.get(a[0])};background:${a[2]}"></i>`).join('');
    return `<button type="button" class="ac-col ac-col-cal ${futuro(i) ? 'futuro' : ''}" data-ci="${i}" aria-label="${esc(rotuloBalde(i))}: ${tot}"><span class="ac-pilha" style="height:${(tot / calMax) * 100}%">${pilha}</span></button>`;
  }).join('');

  // ---- linha do tempo
  const idsContas = [...new Set(atual.map((a) => a.user_id).filter(Boolean))];
  const [primeiras, listaPerfis] = await Promise.all([
    api.primeirasVisitas([...new Set(atual.map((a) => a.visitante).filter(Boolean))]).catch(() => ({})),
    idsContas.length && api.perfisPorId ? api.perfisPorId(idsContas).catch(() => []) : [],
  ]);
  if (est.aba !== 'acessos') return;
  const perfis = new Map(listaPerfis.map((p) => [p.id, p]));
  const comConta = atual.filter((a) => a.user_id);
  const filtrados = est.acFiltro === '__contas' ? comConta : est.acFiltro ? atual.filter((a) => a.origem === est.acFiltro) : atual;
  const mostrar = filtrados.slice(0, est.acMostrar);
  const nomeDia = (t) => (diaDe(t) === diaDe(Date.now()) ? 'Hoje' : diaDe(t) === diaDe(Date.now() - 864e5) ? 'Ontem' : fmtDiaCurto(ymd(new Date(t))));
  let diaAnterior = null;
  const eventos = mostrar.map((a) => {
    const o = origens.get(a.origem);
    const pf = perfis.get(a.user_id);
    const t = tempo(a);
    const vivo = a.ultimo_em && Date.now() - new Date(a.ultimo_em) < AO_VIVO_MS;
    const voltou = a.visitante && primeiras[a.visitante] && new Date(primeiras[a.visitante]) < t - 60e3;
    const cab = diaDe(t) !== diaAnterior ? `<li class="ac-ev-dia">${esc(nomeDia(t))}</li>` : '';
    diaAnterior = diaDe(t);
    const ficou = !temTempo ? '' : vivo
      ? `<span class="ac-vivo"><i></i>no site agora · ${esc(fmtDuracao(a.duracao_seg))}</span>`
      : a.duracao_seg > 0 ? `<span>${icone('relogio')} ficou ${esc(fmtDuracao(a.duracao_seg))}</span>` : `<span>${icone('relogio')} saiu logo</span>`;
    return `${cab}<li class="ac-ev" style="--cor:${o.cor}">
      <time datetime="${esc(a.criado_em)}">${esc(hhmm(t))}</time>
      <span class="ac-ev-ponto"></span>
      ${iconeDe(o)}
      <div class="ac-ev-info">
        <div class="ac-ev-linha">${pf ? `${fotoPessoa(pf, 'ac-av ac-av-p')}<button class="ac-nome-btn" data-pessoa="${esc(pf.id)}">${esc(pf.nome || 'Sem nome')}</button>` : `<b>${esc(nomeOrigem(a.origem))}</b>`}${a.visitante ? `<span class="ac-tag ${voltou ? 'volta' : 'nova'}">${voltou ? 'Voltou' : 'Pessoa nova'}</span>` : ''}</div>
        <div class="ac-ev-det">${pf ? `<span>${esc(nomeOrigem(a.origem))}</span>` : ''}${aparelho(a.dispositivo)}${ficou}</div>
        ${caminho(a)}
      </div>
    </li>`;
  }).join('');

  const base = location.origin + location.pathname.replace(/admin\.html$/, '');
  const rolagens = {};
  document.querySelectorAll('#aba [data-rola]').forEach((e) => { rolagens[e.dataset.rola] = e.scrollTop; });
  const agoraAntes = document.getElementById('ac-agora-bloco')?.innerHTML;
  const miniAntes = document.getElementById('ac-agora-mini')?.innerHTML;
  est.acVista = est.acVista || 'geral';
  const VISTAS = [['geral', 'Visão geral'], ['origens', 'Origens e links'], ['tempo', `Linha do tempo · ${atual.length}`], ['andaram', 'Por onde andaram'], ['calendario', `Calendário · ${calEv.length}`], ['calreg', 'Registro do calendário'], ...(temTempo ? [['agora', 'No site agora']] : [])];
  const tituloGraf = `Acessos ${J.passo && J.passo < 3600e3 ? `a cada ${J.passo / 60e3 === 1 ? 'minuto' : `${J.passo / 60e3} minutos`}` : J.passo ? 'por hora' : 'por dia'}`;
  const kpi = (rot, val, delta, antes) => `<div class="cartao ac-num"><span>${rot}</span><b>${val}</b><small>${delta}${antes ? `<em>antes ${antes}</em>` : ''}</small></div>`;
  $('#aba').innerHTML = `<div class="ac-raiz">
    <div class="ac-topo">
      <h2>Acessos</h2>
      <button type="button" class="ac-fora-btn" id="ac-fora" title="Quem não entra nas contas">${icone('cadeado')}<span>Não registrar${(fora.lista || []).length ? ` · ${fora.lista.length}` : ''}</span></button>
      <div class="ac-periodo" role="group" aria-label="Período">${AC_PERIODOS.map(([k, t]) => `<button class="${k === est.acPeriodo ? 'ativo' : ''}" data-periodo="${k}">${t}</button>`).join('')}</div>
    </div>

    <div class="ac-kpis">
      ${kpi('Acessos', R.acessos, chipDelta(R.acessos, RA.acessos), String(RA.acessos))}
      ${kpi('Pessoas', R.pessoas, chipDelta(R.pessoas, RA.pessoas), String(RA.pessoas))}
      ${kpi('Tempo médio', temTempo && R.tempo ? esc(fmtDuracao(R.tempo)) : '—', temTempo && (R.tempo || RA.tempo) ? chipDelta(R.tempo, RA.tempo) : '', temTempo && RA.tempo ? esc(fmtDuracao(RA.tempo)) : '')}
      ${kpi('Pelo celular', `${R.celular}%`, '', `${RA.celular}%`)}
      ${temTempo ? `<button class="cartao ac-mini" id="ac-agora-mini" data-ir="agora">${miniAntes || '<span class="ac-agora"><i></i><b>…</b> no site agora</span>'}</button>` : ''}
    </div>

    <nav class="ac-vistas" role="tablist">${VISTAS.map(([k, t]) => `<button role="tab" data-vista="${k}" aria-selected="${k === est.acVista}">${t}</button>`).join('')}</nav>

    <div class="ac-corpo">
      <section class="ac-vista ac-v-geral" data-v="geral">
        <div class="cartao ac-graf-cartao">
          <div class="ac-graf-cab"><h3 class="ac-tit">${tituloGraf}</h3>
            <div class="ac-legenda">${lista.filter((o) => o.agora).slice(0, 7).map((o) => `<span><i style="background:${o.cor}"></i>${esc(nomeOrigem(o.origem))}</span>`).join('')}<span class="ac-leg-antes"><i></i>Antes</span></div></div>
          <div class="ac-graf-area">
            <div class="ac-graf" style="--n:${J.baldes}">${baldes.map((b) => `<button type="button" class="ac-col ${futuro(b.i) ? 'futuro' : ''}" data-i="${b.i}" aria-label="${esc(rotuloBalde(b.i))}: ${b.total}">
              <span class="ac-pilha" style="height:${(b.total / maxBalde) * 100}%">${[...b.por].sort((x, y) => y[1] - x[1]).map(([og, n]) => `<i style="flex:${n};background:${origens.get(og).cor}"></i>`).join('')}</span>
              ${b.antes ? `<b class="ac-fant" style="bottom:${(b.antes / maxBalde) * 100}%"></b>` : ''}
            </button>`).join('')}</div>
            <div class="ac-dica" id="ac-dica" hidden></div>
          </div>
          <div class="ac-eixo">${marcas.map((i, k) => `<span style="left:${((i + 0.5) / J.baldes) * 100}%" class="${k === 0 ? 'ini' : k === marcas.length - 1 ? 'fim' : ''}">${esc(k === marcas.length - 1 && J.rolando ? 'agora' : rotuloBalde(i, true))}</span>`).join('')}</div>
        </div>
        <div class="cartao ac-mudou">
          <h3 class="ac-tit">Antes e depois</h3>
          <div class="ac-frases ac-rola" data-rola="frases">${frases.map((f) => `<p>${f}</p>`).join('')}</div>
        </div>
      </section>

      <section class="ac-vista ac-v-duas" data-v="origens">
        <div class="cartao ac-cartao-rola">
          <h3 class="ac-tit">Por origem <small>agora × antes</small></h3>
          ${lista.length ? `<ul class="ac-origens ac-rola" data-rola="origens">${lista.map((o) => `<li>
            ${iconeDe(o)}
            <div class="ac-o-info"><div class="ac-o-linha"><b>${esc(nomeOrigem(o.origem))}${!o.antes && o.agora ? ' <span class="ac-tag nova">Nova</span>' : ''}${o.antes && !o.agora ? ' <span class="ac-tag sumiu">Sumiu</span>' : ''}</b><span>${o.agora}${R.acessos ? ` · ${Math.round((o.agora / R.acessos) * 100)}%` : ''}</span></div>
              <div class="ac-barra"><i style="width:${o.agora ? Math.max(3, (o.agora / maiorOrigem) * 100) : 0}%;background:${o.cor}"></i></div>
              <div class="ac-barra ac-barra-antes"><i style="width:${o.antes ? Math.max(3, (o.antes / maiorOrigem) * 100) : 0}%"></i></div>
              <small>${o.pessoas.size} ${o.pessoas.size === 1 ? 'pessoa' : 'pessoas'} · antes ${o.antes} ${chipDelta(o.agora, o.antes)}</small></div>
          </li>`).join('')}</ul>` : '<p class="sub">Nenhum acesso nesse período nem no anterior.</p>'}
        </div>
        <div class="cartao ac-gerador ac-cartao-rola">
          <h3 class="ac-tit">Criar link com rastreio</h3>
          <div class="ac-rola" data-rola="link">
            <p class="sub">Cada acesso pelo link aparece com o nome e o ícone do lugar.</p>
            <div class="ac-chips">${Object.entries(ORIGENS).filter(([k]) => k !== 'direto' && k !== 'google').map(([k, o]) => `<button class="ac-chip" data-origem="${k}"><img src="${esc(iconeOrigem(o.dominio))}" alt="">${esc(o.nome)}</button>`).join('')}</div>
            <div class="linha-botoes ac-gerar"><input class="campo" id="ac-nome" maxlength="40" placeholder="ou digite um nome (ex.: grupo-familia)"></div>
            <div class="ac-link" id="ac-link" hidden><code id="ac-url"></code><button class="btn btn-primario" id="ac-copiar">${icone('copiar')} Copiar</button></div>
          </div>
        </div>
      </section>

      <section class="ac-vista" data-v="tempo">
        <div class="cartao ac-cartao-rola">
          ${atual.length ? `<div class="ac-filtro">
            <button class="ac-chip ${!est.acFiltro ? 'ativo' : ''}" data-filtro="">Todas · ${atual.length}</button>
            ${comConta.length ? `<button class="ac-chip ${est.acFiltro === '__contas' ? 'ativo' : ''}" data-filtro="__contas">${icone('usuario')} Só cadastrados · ${comConta.length}</button>` : ''}
            ${lista.filter((o) => o.agora).map((o) => `<button class="ac-chip ${est.acFiltro === o.origem ? 'ativo' : ''}" data-filtro="${esc(o.origem)}">${iconeDe(o, 'ac-ico-p')}${esc(nomeOrigem(o.origem))} · ${o.agora}</button>`).join('')}
          </div>
          <div class="ac-rola" data-rola="linha"><ul class="ac-linha">${eventos}</ul>
          ${filtrados.length > mostrar.length ? `<button class="btn btn-vidro ac-mais" id="ac-mais">Mostrar mais (${filtrados.length - mostrar.length})</button>` : ''}</div>`
          : '<p class="sub">Ninguém entrou nesse período ainda.</p>'}
        </div>
      </section>

      <section class="ac-vista" data-v="andaram">
        ${temPassos ? `<div class="ac-andaram-grade">
          <div class="cartao ac-cartao-rola"><h3 class="ac-tit">Do acesso ao pagamento</h3><ol class="ac-funil ac-rola" data-rola="funil">${funil.map(([nome, n], i) => `<li style="--p:${funil[0][1] ? (n / funil[0][1]) * 100 : 0}%"><span>${esc(nome)}</span><b>${n}</b>${i && funil[0][1] ? `<em>${Math.round((n / funil[0][1]) * 100)}%</em>` : ''}</li>`).join('')}</ol></div>
          <div class="cartao ac-cartao-rola"><h3 class="ac-tit">Partes mais vistas</h3><ul class="ac-partes ac-rola" data-rola="partes">${tiposVistos.map(([tp, n]) => `<li>${icone(PASSOS[tp][1])}<div><div class="ac-o-linha"><span>${esc(PASSOS[tp][0])}</span><b>${n}</b></div><div class="ac-barra"><i style="width:${Math.max(3, (n / maxTipo) * 100)}%"></i></div></div></li>`).join('')}</ul></div>
          <div class="cartao ac-cartao-rola"><h3 class="ac-tit">Opções e metas mais abertas</h3>${opcoesVistas.length ? `<ul class="ac-partes ac-rola" data-rola="opcoes">${opcoesVistas.map(([k, n]) => { const [tp, nome] = k.split('|'); return `<li>${icone(tp === 'abriu_meta' ? 'alvo' : 'play')}<div><div class="ac-o-linha"><span>${esc(nome)}</span><b>${n}</b></div><div class="ac-barra"><i style="width:${Math.max(3, (n / opcoesVistas[0][1]) * 100)}%"></i></div></div></li>`; }).join('')}</ul>` : '<p class="sub">Ninguém abriu uma opção nesse período.</p>'}</div>
        </div>` : '<div class="cartao"><p class="sub">Ainda não há passos registrados nesse período.</p></div>'}
      </section>

      <section class="ac-vista ac-v-cal" data-v="calendario">
        <div class="cartao ac-graf-cartao ac-cal-graf">
          <div class="ac-graf-cab"><h3 class="ac-tit">Uso do calendário ${J.passo && J.passo < 3600e3 ? 'por minuto' : J.passo ? 'por hora' : 'por dia'}</h3></div>
          <div class="ac-cal-tot">${CAL_ACOES.map(([k, nome, cor]) => `<span class="${calTot.get(k) ? '' : 'zero'}"><i style="background:${cor}"></i>${esc(nome)} <b>${calTot.get(k)}</b></span>`).join('')}</div>
          ${calEv.length ? `<div class="ac-graf-area"><div class="ac-graf" style="--n:${J.baldes}">${calColunas}</div><div class="ac-dica" id="ac-cal-dica" hidden></div></div>
          <div class="ac-eixo">${marcas.map((i, k) => `<span style="left:${((i + 0.5) / J.baldes) * 100}%" class="${k === 0 ? 'ini' : k === marcas.length - 1 ? 'fim' : ''}">${esc(k === marcas.length - 1 && J.rolando ? 'agora' : rotuloBalde(i, true))}</span>`).join('')}</div>`
          : '<p class="sub">Ninguém mexeu no calendário nesse período ainda.</p>'}
        </div>
        <div class="cartao ac-cartao-rola ac-cal-dias">
          <h3 class="ac-tit">Dias mais clicados</h3>
          <div class="ac-rola" data-rola="caldias">
            ${diasTop.length ? barraLista(diasTop, '#f472b6', () => 'calendario') : '<p class="sub">Nenhum dia clicado ainda.</p>'}
            <h3 class="ac-tit ac-tit-2">Capas mais clicadas <small>faixa de baixo</small></h3>
            ${capasTop.length ? barraLista(capasTop, '#e879f9', () => 'play') : '<p class="sub">Ninguém clicou numa capa da faixa ainda.</p>'}
            <h3 class="ac-tit ac-tit-2">Abriram o calendário por</h3>
            ${abertoTop.length ? barraLista(abertoTop, '#a78bfa', (de) => (de === 'Ver calendário' ? 'calendario' : 'play')) : '<p class="sub">Ninguém abriu ainda.</p>'}
          </div>
        </div>
        <div class="cartao ac-cartao-rola ac-cal-visitas">
          <h3 class="ac-tit">Quem usou e o que fez <small>${calVisitas.size} ${calVisitas.size === 1 ? 'visita' : 'visitas'}</small></h3>
          <div class="ac-rola" data-rola="calvisitas">${calVisitasHtml.length ? `<ul class="ac-cal-lista">${calVisitasHtml.map(htmlCalVisita).join('')}</ul>` : '<p class="sub">Ninguém usou o calendário nesse período.</p>'}</div>
        </div>
      </section>

      <section class="ac-vista" data-v="calreg">
        <div class="cartao ac-cartao-rola ac-calreg">
          <div class="ac-calreg-cab"><h3 class="ac-tit">Registro do calendário <small>tudo o que clicaram, do mais novo ao mais antigo</small></h3></div>
          <div class="ac-filtro ac-calreg-filtro">
            <button class="ac-chip ativo" data-calfiltro="">Todas · ${registroCal.length}</button>
            ${CAL_ACOES.filter((a) => calTot.get(a[0])).map(([k, nome, cor]) => `<button class="ac-chip" data-calfiltro="${k}"><i class="ac-dica-cor" style="background:${cor}"></i>${esc(nome)} · ${calTot.get(k)}</button>`).join('')}
          </div>
          <div class="ac-rola" data-rola="calreg">${registroCal.length ? `<ul class="ac-calreg-lista">${registroCal.slice(0, 400).map(({ x, tipoCal, acao }) => {
            const a = porId.get(x.acesso_id) || {};
            const pf = perfis.get(a.user_id);
            const t = +new Date(x.criado_em);
            const cor = CAL_ACOES.find((c) => c[0] === acao)[2];
            const quem = pf ? `${fotoPessoa(pf, 'ac-av ac-av-p')}<button class="ac-nome-btn" data-pessoa="${esc(pf.id)}">${esc(pf.nome || 'Sem nome')}</button>`
              : `<span class="ac-av ac-av-p ac-av-vis">${icone('usuario')}</span><span>visitante <code>${esc(String(a.visitante || x.acesso_id).slice(0, 6))}</code></span>`;
            return `<li data-acao="${acao}" style="--c:${cor}"><time>${esc(nomeDia(t))} ${esc(hhmm(t))}</time><span class="ac-calreg-quem">${quem}</span><span class="ac-calreg-tipo">${esc(tipoCal)}</span><span class="ac-calreg-acao"><i></i>${esc(frasesCal(x))}</span></li>`;
          }).join('')}</ul>` : '<p class="sub">Ninguém clicou no calendário nesse período.</p>'}</div>
        </div>
      </section>

      ${temTempo ? `<section class="ac-vista" data-v="agora">
        <div class="cartao ac-cartao-rola"><div class="ac-rola" data-rola="agora" id="ac-agora-bloco">${agoraAntes || '<p class="sub">Vendo quem está no site…</p>'}</div></div>
      </section>` : ''}
    </div>
  </div>`;

  const aba = $('#aba');
  const mostrarVista = (v) => {
    est.acVista = aba.querySelector(`.ac-vista[data-v="${v}"]`) ? v : 'geral';
    aba.querySelectorAll('.ac-vista').forEach((s) => { s.hidden = s.dataset.v !== est.acVista; });
    aba.querySelectorAll('[data-vista]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.vista === est.acVista)));
  };
  mostrarVista(est.acVista);
  aba.querySelectorAll('[data-vista]').forEach((b) => { b.onclick = () => mostrarVista(b.dataset.vista); });
  if ($('#ac-agora-mini')) $('#ac-agora-mini').onclick = () => mostrarVista('agora');
  aba.querySelectorAll('[data-rola]').forEach((e) => { if (rolagens[e.dataset.rola]) e.scrollTop = rolagens[e.dataset.rola]; });
  aba.querySelectorAll('[data-periodo]').forEach((b) => { b.onclick = () => { est.acPeriodo = b.dataset.periodo; est.acFiltro = ''; abaAcessos(); }; });
  aba.querySelectorAll('[data-filtro]').forEach((b) => { b.onclick = () => { est.acFiltro = b.dataset.filtro; abaAcessos(); }; });
  if ($('#ac-mais')) $('#ac-mais').onclick = () => { est.acMostrar += 60; abaAcessos(true); };
  $('#ac-fora').onclick = () => abrirNaoRegistrar();

  // dica ao passar o dedo/mouse numa barra
  const dica = $('#ac-dica'), area = aba.querySelector('.ac-graf-area');
  const mostrarDica = (col) => {
    const b = baldes[Number(col.dataset.i)];
    aba.querySelectorAll('.ac-col.sel').forEach((c) => c.classList.remove('sel'));
    col.classList.add('sel');
    dica.innerHTML = `<b>${esc(rotuloBalde(b.i))}</b>
      <div class="ac-dica-tot">${b.total} ${b.total === 1 ? 'acesso' : 'acessos'} <span>antes ${b.antes}</span></div>
      ${[...b.por].sort((x, y) => y[1] - x[1]).map(([og, n]) => `<div class="ac-dica-o">${iconeDe(origens.get(og), 'ac-ico-p')}<span>${esc(nomeOrigem(og))}</span><b>${n}</b></div>`).join('') || '<div class="ac-dica-o"><span>Ninguém entrou</span></div>'}`;
    dica.hidden = false;
    const r = area.getBoundingClientRect(), c = col.getBoundingClientRect();
    const larg = dica.offsetWidth;
    dica.style.left = `${Math.min(Math.max(0, c.left - r.left + c.width / 2 - larg / 2), r.width - larg)}px`;
  };
  aba.querySelectorAll('.ac-col').forEach((col) => {
    col.onpointerenter = () => mostrarDica(col);
    col.onfocus = () => mostrarDica(col);
    col.onclick = () => mostrarDica(col);
  });
  area.onpointerleave = (e) => { if (e.pointerType === 'mouse') { dica.hidden = true; aba.querySelectorAll('.ac-col.sel').forEach((c) => c.classList.remove('sel')); } };

  // filtro do registro do calendário (só esconde/mostra as linhas)
  aba.querySelectorAll('[data-calfiltro]').forEach((b) => {
    b.onclick = () => {
      aba.querySelectorAll('[data-calfiltro]').forEach((c) => c.classList.toggle('ativo', c === b));
      const k = b.dataset.calfiltro;
      aba.querySelectorAll('.ac-calreg-lista > li').forEach((li) => { li.hidden = !!k && li.dataset.acao !== k; });
    };
  });
  // dica do gráfico do calendário
  const calDica = $('#ac-cal-dica'), calArea = aba.querySelector('.ac-cal-graf .ac-graf-area');
  aba.querySelectorAll('.ac-col-cal').forEach((col) => {
    const ver = () => {
      const i = Number(col.dataset.ci), m = calBaldes[i];
      aba.querySelectorAll('.ac-col-cal.sel').forEach((c) => c.classList.remove('sel'));
      col.classList.add('sel');
      const linhas = CAL_ACOES.filter((a) => m.get(a[0])).map((a) => `<div class="ac-dica-o"><i class="ac-dica-cor" style="background:${a[2]}"></i><span>${esc(a[1])}</span><b>${m.get(a[0])}</b></div>`).join('');
      calDica.innerHTML = `<b>${esc(rotuloBalde(i))}</b>${linhas || '<div class="ac-dica-o"><span>Nada nesse horário</span></div>'}`;
      calDica.hidden = false;
      const r = calArea.getBoundingClientRect(), c = col.getBoundingClientRect(), larg = calDica.offsetWidth;
      calDica.style.left = `${Math.min(Math.max(0, c.left - r.left + c.width / 2 - larg / 2), r.width - larg)}px`;
    };
    col.onpointerenter = ver; col.onfocus = ver; col.onclick = ver;
  });
  if (calArea) calArea.onpointerleave = (e) => { if (e.pointerType === 'mouse') calDica.hidden = true; };

  // gerador de link
  const mostrarLink = (nome) => {
    const limpo = String(nome || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9._-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
    $('#ac-link').hidden = !limpo;
    $('#ac-url').textContent = `${base}?de=${limpo}`;
    aba.querySelectorAll('[data-origem]').forEach((c) => c.classList.toggle('ativo', c.dataset.origem === limpo));
  };
  aba.querySelectorAll('[data-origem]').forEach((c) => { c.onclick = () => { $('#ac-nome').value = ''; mostrarLink(c.dataset.origem); }; });
  $('#ac-nome').oninput = (e) => mostrarLink(e.target.value);
  $('#ac-copiar').onclick = async (e) => {
    const t = $('#ac-url').textContent;
    try { await navigator.clipboard.writeText(t); } catch { const r = document.createRange(); r.selectNode($('#ac-url')); getSelection().removeAllRanges(); getSelection().addRange(r); document.execCommand('copy'); }
    e.currentTarget.innerHTML = `${icone('check')} Copiado!`;
    setTimeout(() => { if ($('#ac-copiar')) $('#ac-copiar').innerHTML = `${icone('copiar')} Copiar`; }, 1800);
  };

  // atualiza sozinho nos períodos curtos (sem atrapalhar quem está digitando ou com um link na tela)
  aba.querySelectorAll('[data-pessoa]').forEach((b) => { b.onclick = () => abrirPessoa(b.dataset.pessoa, perfis.get(b.dataset.pessoa)); });

  // quem está no site agora: sempre, a cada 15 s
  clearInterval(est.acAgoraTimer);
  if (temTempo) {
    if (!atualizando) agoraConhecidos = null;
    renderAgora();
    est.acAgoraTimer = setInterval(() => {
      if (est.aba !== 'acessos' || !document.getElementById('ac-agora-bloco')) { clearInterval(est.acAgoraTimer); return; }
      if (document.visibilityState === 'visible') renderAgora();
    }, 15000);
  }

  if (J.rolando || est.acPeriodo === 'hoje') {
    est.acTimer = setInterval(() => {
      if (est.aba !== 'acessos') { clearInterval(est.acTimer); return; }
      if (document.visibilityState !== 'visible' || aba.contains(document.activeElement) && document.activeElement.matches('input') || !$('#ac-link')?.hidden) return;
      abaAcessos(true);
    }, 30000);
  }
}

async function abaSite() {
  const s = est.site = await api.site();
  let avatar = s.avatar_url;
  $('#aba').innerHTML = `
    <div class="aba-cab"><div><h2>Dados do site</h2><p class="sub">Nome, foto (logo D&amp;S), textos do topo e limites padrão de todos os dias.</p></div></div>
    <div class="rola-aba"><form class="cartao editor" id="fs">
      <div class="editor-img foto-edicao" style="align-items:center">
        <img src="${esc(fotoOu(avatar, s.nome))}" alt="" style="width:140px;height:140px;aspect-ratio:1;border-radius:50%">
        <button type="button" class="btn btn-vidro btn-mini" data-img>${icone('camera')} Trocar foto</button></div>
      <div class="editor-campos">
        <div class="inteiro"><span class="rotulo">Nome do canal</span><input class="campo" name="nome" required maxlength="60" value="${esc(s.nome)}"></div>
        <div class="inteiro"><span class="rotulo">Descrição</span><textarea class="campo" name="descricao" maxlength="200">${esc(s.descricao || '')}</textarea></div>
        <div class="inteiro"><span class="rotulo">Link da Twitch (ou outro canal)</span><input class="campo" name="twitch_url" type="url" value="${esc(s.twitch_url || '')}" placeholder="https://www.twitch.tv/seu_canal"></div>
        <div><span class="rotulo">Minutos de reserva enquanto a pessoa paga</span><input class="campo" name="minutos_reserva" type="number" min="5" max="120" value="${s.minutos_reserva}"></div>
        <div><span class="rotulo">Máx. episódios por período (padrão de todos os dias)</span><input class="campo" name="max_eps_dia" type="number" min="1" value="${s.max_eps_dia ?? ''}" placeholder="sem limite"></div>
        <div style="align-self:end"><label class="chk"><input type="checkbox" name="mostrar_valores_podio" ${s.mostrar_valores_podio ? 'checked' : ''}> Mostrar valores no pódio</label></div>
        ${'troca_ativa' in s ? `<div style="align-self:end"><label class="chk"><input type="checkbox" name="troca_ativa" ${s.troca_ativa !== false ? 'checked' : ''}> Quem patrocinou pode trocar o título</label></div>
        <div><span class="rotulo">Trocar até quantas horas antes do dia (0 = até 23h59 do dia anterior)</span><input class="campo" name="troca_horas_antes" type="number" min="0" max="168" value="${Number(s.troca_horas_antes) || 0}"></div>` : ''}
      </div>
      <div class="editor-rodape"><button class="btn btn-primario" type="submit">Salvar</button></div>
    </form>
    ${modoDemo ? `<div class="cartao" style="margin-top:18px;padding:20px"><h3 style="font-size:19px;margin-bottom:6px">Demonstração</h3>
      <p class="sub" style="margin-bottom:12px">Apaga os dados de teste deste navegador e volta aos exemplos.</p>
      <button class="btn btn-perigo" id="demo-zerar">Recomeçar a demonstração</button></div>` : ''}</div>`;
  const f = $('#fs');
  f.querySelector('[data-img]').onclick = async () => {
    const arq = await escolherArquivo();
    if (!arq) return;
    try { avatar = await enviarArquivo(arq, 'site', 400); f.querySelector('img').src = avatar; aviso('Foto enviada. Clique em Salvar.'); }
    catch (err) { aviso(err.message, 'erro'); }
  };
  f.onsubmit = async (e) => {
    e.preventDefault();
    const v = new FormData(f);
    const b = e.submitter;
    carregando(b, true, 'Salvando…');
    try {
      est.site = await api.salvarSite({
        nome: v.get('nome').trim(), descricao: v.get('descricao').trim() || null, twitch_url: v.get('twitch_url').trim() || null,
        avatar_url: avatar || null, minutos_reserva: Number(v.get('minutos_reserva')) || 30,
        mostrar_valores_podio: !!v.get('mostrar_valores_podio'),
        max_eps_dia: Number(v.get('max_eps_dia')) || null, max_horas_dia: null,
        ...('troca_ativa' in s ? { troca_ativa: !!v.get('troca_ativa'), troca_horas_antes: Math.min(168, Math.max(0, parseInt(v.get('troca_horas_antes'), 10) || 0)) } : {}),
      });
      aviso('Dados do site salvos!');
    } catch (err) { aviso(err.message, 'erro'); }
    carregando(b, false);
  };
  $('#demo-zerar')?.addEventListener('click', () => api.reiniciarDemo());
}

iniciar().catch((e) => { console.error(e); aviso('Não foi possível carregar o painel: ' + e.message, 'erro', 10000); });
