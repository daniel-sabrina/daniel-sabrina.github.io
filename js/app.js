// Página pública: agenda da semana, pódio, metas, calendário e patrocínio.
import { api, modoDemo } from './api.js?v=mxysosfe';
import { abrirTutorial, jaViu } from './tutorial.js?v=mxysosfe';
import { situacao, minutosPedido, minutosPorItem, textoTempo } from './tempo.js?v=mxysosfe';
import { duracaoEscolhida, maximoPelaDuracao } from './duracao.js?v=mxysosfe';
import { lerFiltro, veredito, seloClasse } from './conteudo.js?v=mxysosfe';
import { ligarVoltar } from './voltar.js?v=mxysosfe';
import {
  PERIODOS, nomePeriodo, DIAS_CURTOS, MESES, brl, esc, ymd, deYmd, somaDias, inicioSemana, hoje,
  fmtDia, fmtDiaCurto, fotoOu, icone, ICONE_GOOGLE, reduzirImagem, aviso, abrirModal, fecharModal, carregando,
  limitesHorario, limiteSerie, maxQtdPermitida, textoHoras, textoEps, textoMeta, textoMetaCurto, tipoCatalogo, classeTitulo, tipoAceita, origemDoAcesso,
  precoItem,
} from './util.js?v=mxysosfe';

const $ = (s, el = document) => el.querySelector(s);

const est = {
  site: null,
  categorias: [],
  metas: [],
  usuario: null,
  perfil: null,
  dono: false,
  vista: matchMedia('(max-width: 640px)').matches ? 'semana' : 'mes',
  ref: new Date(),
  dia: null,          // dia escolhido (AAAA-MM-DD)
  periodo: null,      // período escolhido
  categoria: null,    // tipo escolhido
  form: { opcao: 0, quantidade: 1, titulo: '', capa: '', mensagem: '', tmdb: null, temporadas: [], temporada: 1, ep: 1 },
  disp: new Set(),    // "data|periodo" liberados
  ocup: new Map(),    // "data|periodo" -> patrocínios ativos do período (pagos e reservas)
};

const chave = (d, p) => `${d}|${p}`;

// =====================================================================
//  Início
// =====================================================================
async function iniciar() {
  if (modoDemo) mostrarFaixaDemo();
  tratarRetornoPagamento();
  registrarAcesso();

  est.usuario = await api.usuario();
  const avisarLogin = () => {
    try { if (est.usuario && sessionStorage.getItem('rastro-login')) { sessionStorage.removeItem('rastro-login'); marcar('fez_login'); } } catch { /* ignora */ }
  };
  avisarLogin();
  api.aoMudarLogin(async (u) => { est.usuario = u; avisarLogin(); await carregarConta(); });

  const [site, categorias, metas] = await Promise.all([api.site(), api.categorias(), api.metas()]);
  est.site = site; est.categorias = categorias; est.metas = metas;
  aplicarSite();
  renderOpcoes();

  await Promise.all([renderSemana(), renderPodio(), carregarConta(), renderCalendario()]);
  retomarPedidoPendente();
  retomarRascunho();
  ligarTutorial();
  ligarTrocas();
}

// Tutorial "Como funciona": sozinho só na 1ª visita (se nada estiver aberto), depois pelo botão
function ligarTutorial() {
  const abrir = (sozinho) => { marcar('abriu_tutorial', sozinho ? 'primeira visita' : 'botão'); abrirTutorial({
    aoTerminar: (como) => marcar('fechou_tutorial', como),
    ganchos: {
      abrirFolha: (catId) => abrirFolha(est.categorias.find((c) => String(c.id) === String(catId)) || null),
      fecharFolha: () => { if (!$('#folha').hidden) fecharFolha(); },
      voltarCalendario: () => $('#pd-fechar')?.click(),
      abrirMetas: () => abrirMetas(),
      fecharModal: () => fecharModal(),
    },
  }); };
  $('#btn-como').onclick = () => abrir(false);
  // abre sozinho só para quem já entrou na conta (e ainda não viu), quando a tela está livre
  est.tutorialAuto = () => setTimeout(() => {
    const ocupado = !$('#folha').hidden || document.querySelector('.modal-fundo, .modal') || /[?&](status|collection_status|payment_id|pago)=/.test(location.search);
    if (est.usuario && !ocupado && !jaViu()) abrir(true);
  }, 900);
  est.tutorialAuto();
}

// Conta de onde a pessoa veio (link com ?de=cinefy, ou o site que mandou)
function registrarAcesso() {
  try {
    if (/^(localhost|127\.)/.test(location.hostname) && !modoDemo) return;
    // aparelho do dono marcado no painel ("Não registrar este aparelho"): nada é contado, nem sem login
    if (localStorage.getItem('nao-registrar') === '1') { pararRastro(); return; }
    const { origem, dominio } = origemDoAcesso();
    let visitante = localStorage.getItem('visitante');
    if (!visitante) { visitante = Math.random().toString(36).slice(2, 12) + Date.now().toString(36); localStorage.setItem('visitante', visitante); }
    const dispositivo = matchMedia('(pointer: coarse)').matches || innerWidth < 760 ? 'celular' : 'pc';
    rastro.visitante = visitante;
    api.registrarAcesso({ origem, dominio, dispositivo, visitante }).then((r) => {
      // se o dono entrou enquanto isso, só liga esta visita à conta dele (o servidor não conta mais nada)
      if (r?.id && rastro.parado) api.duracaoAcesso?.(r.id, visitante, 0);
      if (!r?.id || rastro.parado) { pararRastro(); return; }
      contarTempo(r.id, visitante, Number(r.base) || 0);
      rastro.id = r.id;
      (rastro.fila || []).forEach((e) => api.eventoAcesso?.(r.id, visitante, e.tipo, e.detalhe));
      rastro.fila = null;
    }).catch(() => { rastro.fila = null; });
    olharSecoes();
    // tira o ?de= do endereço, para não contar de novo se a pessoa compartilhar
    const tirar = ['de', 'origem', 'utm_source', 'utm_medium', 'utm_campaign', 'ref'];
    const partes = location.search.slice(1).split('&').filter(Boolean);
    const ficam = partes.filter((p) => !tirar.includes(decodeURIComponent(p.split('=')[0])));
    if (ficam.length !== partes.length) history.replaceState(history.state, '', location.pathname + (ficam.length ? '?' + ficam.join('&') : '') + location.hash);
  } catch { /* contagem nunca atrapalha o site */ }
}

// Por onde a pessoa anda no site (anônimo: só seções e ações, nunca nome, e-mail ou mensagem)
const rastro = { id: null, visitante: null, fila: [], ultimo: null, parado: false };
// o dono (ou aparelho marcado) não entra na contagem: para tudo nesta página
function pararRastro() { rastro.parado = true; rastro.id = null; rastro.fila = null; }
function marcar(tipo, detalhe = '') {
  try {
    if (rastro.parado) return;
    detalhe = String(detalhe || '').slice(0, 60);
    // durante o tutorial, os toques de exemplo não contam como passos de verdade
    if (document.body.classList.contains('com-tutorial') && !tipo.includes('tutorial')) return;
    const u = rastro.ultimo;
    if (u && u.tipo === tipo && u.detalhe === detalhe && Date.now() - u.t < 4000) return;
    rastro.ultimo = { tipo, detalhe, t: Date.now() };
    if (rastro.id) api.eventoAcesso?.(rastro.id, rastro.visitante, tipo, detalhe);
    else if (rastro.fila && rastro.fila.length < 30) rastro.fila.push({ tipo, detalhe });
  } catch { /* nunca atrapalha o site */ }
}
// conta quando cada parte da página fica pelo menos 1,5 s na tela (uma vez por página aberta)
function olharSecoes() {
  if (!('IntersectionObserver' in window)) return;
  const partes = [['.bloco-agenda', 'viu_agenda'], ['.bloco-podio', 'viu_podio'], ['.bloco-opcoes', 'viu_opcoes']];
  const timers = new Map();
  const obs = new IntersectionObserver((itens) => itens.forEach((it) => {
    const tipo = it.target.dataset.rastro;
    if (it.isIntersecting) timers.set(tipo, setTimeout(() => { marcar(tipo); obs.unobserve(it.target); }, 1500));
    else clearTimeout(timers.get(tipo));
  }), { threshold: 0.4 });
  partes.forEach(([s, tipo]) => { const el = document.querySelector(s); if (el) { el.dataset.rastro = tipo; obs.observe(el); } });
  document.addEventListener('click', (e) => {
    const a = e.target.closest('a[href]');
    if (!a) return;
    const h = a.getAttribute('href') || '';
    const nome = /privacidade/.test(h) ? 'Privacidade' : /termos/.test(h) ? 'Termos de uso' : /twitch\.tv/.test(h) ? 'Twitch' : /admin\.html/.test(h) ? 'Painel' : '';
    if (nome) marcar('abriu_link', nome);
  }, true);
}

// Em que parte do site a pessoa está agora (janela aberta, calendário ou a parte mais visível da página)
function secaoAtual() {
  try {
    const janela = document.querySelector('.modal-fundo .modal h3');
    if (janela) return `Janela: ${janela.textContent.trim()}`.slice(0, 60);
    const folha = document.getElementById('folha');
    if (folha && !folha.hidden) {
      const tit = document.getElementById('folha-titulo')?.textContent.trim() || 'Calendário';
      return (folha.dataset.passo === 'dia' ? `${tit} · escolhendo horário` : tit).slice(0, 60);
    }
    const partes = [['.bloco-agenda', 'Agenda da semana'], ['.bloco-podio', 'Pódio do mês'], ['.bloco-opcoes', 'Opções de patrocínio']];
    let melhor = 'Início do site', maior = 0;
    partes.forEach(([sel, nome]) => {
      const r = document.querySelector(sel)?.getBoundingClientRect();
      if (!r || !r.height) return;
      const vis = Math.min(r.bottom, innerHeight) - Math.max(r.top, 0);
      if (vis > maior) { maior = vis; melhor = nome; }
    });
    return melhor;
  } catch { return ''; }
}

// Conta só o tempo com a página na tela; avisa a cada 30 s e quando a pessoa sai
function contarTempo(id, visitante, base) {
  let total = 0, desde = document.visibilityState === 'visible' ? Date.now() : 0, enviado = -1;
  const agora = () => total + (desde ? (Date.now() - desde) / 1000 : 0);
  let secaoEnviada = '', ultimoEnvio = 0;
  const enviar = (forcar = false) => {
    const s = Math.round(base + agora()), secao = secaoAtual();
    if (s === enviado && secao === secaoEnviada && !forcar) return;
    enviado = s; secaoEnviada = secao; ultimoEnvio = Date.now();
    if (rastro.parado) return;
    api.duracaoAcesso?.(id, visitante, s, secao);
  };
  // quando a pessoa muda de parte do site, avisa logo (no máximo a cada 4 s)
  let espera = null;
  const mudou = () => {
    clearTimeout(espera);
    espera = setTimeout(() => {
      if (!desde || secaoAtual() === secaoEnviada) return;
      if (Date.now() - ultimoEnvio < 4000) { espera = setTimeout(mudou, 4000); return; }
      enviar(true);
    }, 1200);
  };
  addEventListener('scroll', mudou, { passive: true });
  document.addEventListener('click', mudou);
  addEventListener('keyup', mudou);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') { if (!desde) desde = Date.now(); }
    else { total = agora(); desde = 0; enviar(); }
  });
  addEventListener('pagehide', () => enviar());
  setInterval(() => { if (desde) enviar(); }, 30000);
  setTimeout(() => enviar(true), 3000);
}

function mostrarFaixaDemo() {
  const f = $('#faixa-demo');
  f.hidden = false;
  f.innerHTML = `<b>Modo demonstração:</b> dados de exemplo salvos só neste navegador. Nenhum pagamento é real.
    <button id="demo-reiniciar">Recomeçar a demonstração</button>`;
  $('#demo-reiniciar').onclick = () => api.reiniciarDemo?.();
}

function aplicarSite() {
  const s = est.site;
  document.title = `${s.nome} · Patrocínios da live`;
  $('#site-nome').textContent = s.nome;
  if (s.descricao) $('#site-descricao').textContent = s.descricao;
  if (s.avatar_url) $('#site-avatar').src = s.avatar_url;
  if (s.twitch_url) { const l = $('#link-twitch'); l.href = s.twitch_url; l.hidden = false; }
}

function tratarRetornoPagamento() {
  const q = new URLSearchParams(location.search);
  if (q.has('error')) { // erro devolvido pelo login (ex.: clique duplo em "Entrar")
    ['error', 'error_code', 'error_description'].forEach((k) => q.delete(k));
    history.replaceState(history.state, '', location.pathname + (q.toString() ? '?' + q : '') + location.hash);
  }
  const r = q.get('pagamento');
  if (!r) return;
  marcar('voltou_pagamento', r === 'sucesso' ? 'aprovado' : r === 'pendente' ? 'em análise' : 'não concluído');
  if (r === 'sucesso') aviso('Pagamento aprovado! Obrigado pelo patrocínio 💜 Ele aparece na agenda em instantes.', 'ok', 8000);
  else if (r === 'pendente') aviso('Pagamento em análise ou PIX aguardando. Assim que for confirmado, seu horário aparece na agenda.', 'ok', 9000);
  else aviso('O pagamento não foi concluído. O horário fica livre de novo em alguns minutos.', 'erro', 8000);
  q.delete('pagamento'); q.delete('collection_id'); q.delete('collection_status'); q.delete('payment_id');
  q.delete('status'); q.delete('external_reference'); q.delete('payment_type'); q.delete('merchant_order_id');
  q.delete('preference_id'); q.delete('site_id'); q.delete('processing_mode'); q.delete('merchant_account_id');
  history.replaceState(history.state, '', location.pathname + (q.toString() ? '?' + q : '') + location.hash);
}

// =====================================================================
//  Conta (login com Google, perfil)
// =====================================================================
async function carregarConta() {
  est.perfil = est.usuario ? await api.perfil() : null;
  est.dono = est.usuario ? await api.souDono().catch(() => false) : false;
  est.saldo = est.usuario && api.meuSaldo ? await api.meuSaldo().catch(() => 0) : 0;
  est.meusCache = null;
  if (est.dono && !rastro.parado) {
    if (rastro.id) api.duracaoAcesso?.(rastro.id, rastro.visitante, 0); // liga a visita ao dono, para sumir do painel
    pararRastro();
  }
  renderConta();
}

function renderConta() {
  const el = $('#conta');
  if (!est.usuario) {
    el.innerHTML = `<button class="btn btn-vidro" id="btn-entrar">${ICONE_GOOGLE} Entrar</button>`;
    $('#btn-entrar').onclick = () => abrirLogin();
    return;
  }
  const nome = est.perfil?.nome || 'Minha conta';
  el.innerHTML = `${est.dono ? `<a class="btn btn-vidro btn-painel" href="admin.html">${icone('engrenagem')}<span>Painel</span></a>` : ''}
    <button class="chip-conta" id="btn-conta" aria-haspopup="menu" aria-expanded="false">
      <img src="${esc(fotoOu(est.perfil?.foto_url, nome))}" alt=""><span>${esc(nome)}</span>
    </button>
    <div class="menu-conta" id="menu-conta" role="menu" hidden>
      <button data-acao="perfil">${icone('usuario')} Editar nome e foto</button>
      ${est.saldo > 0 ? `<div class="menu-saldo">${icone('estrela')}<span>Seu saldo: <b>${brl(est.saldo)}</b><small>Descontado no próximo patrocínio</small></span></div>` : ''}
      <button data-acao="meus">${icone('lista')} Meus patrocínios</button>
      ${est.dono ? `<a href="admin.html">${icone('engrenagem')} Painel do dono</a>` : ''}
      <button data-acao="sair">${icone('sair')} Sair</button>
    </div>`;
  const menu = $('#menu-conta');
  const botao = $('#btn-conta');
  botao.onclick = (e) => {
    e.stopPropagation();
    menu.hidden = !menu.hidden;
    botao.setAttribute('aria-expanded', String(!menu.hidden));
  };
  menu.onclick = async (e) => {
    const a = e.target.closest('[data-acao]')?.dataset.acao;
    menu.hidden = true;
    if (a === 'perfil') abrirPerfil();
    if (a === 'meus') abrirMeus();
    if (a === 'sair') { await api.sair(); est.usuario = null; await carregarConta(); aviso('Você saiu da conta.'); }
  };
}

// Janela de entrar: usuário e senha (sem e-mail) ou Google. Se veio de um clique, mostra o que a pessoa escolheu.
const OLHO = '<svg viewBox="0 0 24 24" class="ico" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>';
const usuarioValido = (u) => /^[a-z0-9_.]{3,20}$/.test(u);
function abrirLogin(motivo = '', escolha = null, modo = 'entrar') {
  marcar('pediu_login', escolha ? 'escolheu no catálogo' : motivo ? 'para patrocinar' : '');
  try { sessionStorage.setItem('rastro-login', '1'); } catch { /* ignora */ }
  const m = abrirModal('<div id="cx"></div>', { classe: 'modal-conta' });
  const caixa = $('#cx', m);
  const chip = escolha ? `<div class="cx-escolha"><img src="${esc(escolha.capa || 'img/categorias/filme.svg')}" alt=""><span><small>${esc(escolha.rotulo || 'Você escolheu')}</small><b>${esc(escolha.titulo)}</b>${escolha.detalhe ? `<em>${esc(escolha.detalhe)}</em>` : ''}</span></div>` : '';
  const google = `<button type="button" class="cx-sec" id="cx-google">${ICONE_GOOGLE} Google</button>`;
  const campoSenha = (id, auto) => `<span class="cx-senha"><input class="cx-campo" id="${id}" type="password" minlength="6" maxlength="72" required autocomplete="${auto}" placeholder="Sua senha"><button type="button" class="cx-olho" aria-label="Mostrar senha">${OLHO}</button></span>`;
  const depoisDeEntrar = async () => {
    fecharModal();
    est.usuario = await api.usuario();
    await carregarConta();
    retomarPedidoPendente();
    await retomarRascunho();
    est.tutorialAuto?.();
  };
  const ligarOlhos = () => m.querySelectorAll('.cx-olho').forEach((b) => {
    b.onclick = () => { const i = b.previousElementSibling; i.type = i.type === 'password' ? 'text' : 'password'; b.classList.toggle('on', i.type === 'text'); };
  });
  const ligarGoogle = () => {
    $('#cx-google', m).onclick = async (e) => {
      carregando(e.currentTarget, true, 'Abrindo…');
      try { await api.entrar(); if (modoDemo) await depoisDeEntrar(); } catch (err) { aviso(err.message, 'erro'); carregando(e.currentTarget, false); }
    };
  };
  const erro = (txt) => { const p = $('.cx-erro', m); p.textContent = txt; p.hidden = !txt; };

  const telaEntrar = () => {
    caixa.innerHTML = `<img class="cx-logo" src="${esc(est.site?.avatar_url || 'img/favicon.svg')}" alt="">
      ${chip}
      <h3>Entrar na sua conta</h3>
      <p class="cx-sub">${escolha ? 'Entre para continuar. O que você escolheu fica guardado.' : esc(motivo || 'Que bom te ver de novo!')}</p>
      <form id="cx-form" novalidate>
        <label class="cx-rot" for="cx-usuario">Usuário</label>
        <input class="cx-campo" id="cx-usuario" maxlength="60" required autocomplete="username" autocapitalize="none" spellcheck="false" placeholder="Seu nome de usuário">
        <label class="cx-rot" for="cx-senha">Senha</label>
        ${campoSenha('cx-senha', 'current-password')}
        <button type="button" class="cx-link cx-esqueci" id="cx-esqueci">Esqueceu sua senha?</button>
        <p class="cx-erro" hidden></p>
        <button class="cx-principal" type="submit">Entrar</button>
      </form>
      <div class="cx-outros"><button type="button" class="cx-sec" id="cx-criar">Criar conta</button><span>ou</span>${google}</div>`;
    ligarOlhos(); ligarGoogle();
    $('#cx-criar', m).onclick = telaCriar;
    $('#cx-esqueci', m).onclick = telaEsqueci;
    setTimeout(() => $('#cx-usuario', m)?.focus(), 60);
    $('#cx-form', m).onsubmit = async (e) => {
      e.preventDefault(); erro('');
      const u = $('#cx-usuario', m).value.trim(), p = $('#cx-senha', m).value;
      if (!u || !p) { erro('Preencha usuário e senha.'); return; }
      const b = $('.cx-principal', m);
      carregando(b, true, 'Entrando…');
      try { await api.entrarSenha(u, p); marcar('fez_login', 'usuário e senha'); await depoisDeEntrar(); } catch (err) { erro(err.message); carregando(b, false); }
    };
  };

  const telaCriar = () => {
    caixa.innerHTML = `<img class="cx-logo" src="${esc(est.site?.avatar_url || 'img/favicon.svg')}" alt="">
      ${chip}
      <h3>Criar sua conta</h3>
      <p class="cx-sub">Só um nome de usuário e uma senha. Sem e-mail.</p>
      <form id="cx-form" novalidate>
        <label class="cx-rot" for="cx-usuario">Nome de usuário</label>
        <input class="cx-campo" id="cx-usuario" maxlength="20" required autocomplete="username" autocapitalize="none" spellcheck="false" placeholder="ex.: ana_lima">
        <small class="cx-dica">De 3 a 20 letras ou números. Pode usar _ e ponto.</small>
        <label class="cx-rot" for="cx-senha">Senha</label>
        ${campoSenha('cx-senha', 'new-password')}
        <small class="cx-dica">Pelo menos 6 caracteres.</small>
        <p class="cx-erro" hidden></p>
        <button class="cx-principal" type="submit">Criar conta</button>
      </form>
      <div class="cx-outros"><button type="button" class="cx-sec" id="cx-voltar">Já tenho conta</button><span>ou</span>${google}</div>`;
    ligarOlhos(); ligarGoogle();
    $('#cx-voltar', m).onclick = telaEntrar;
    const cu = $('#cx-usuario', m);
    cu.oninput = () => { const v = cu.value.toLowerCase().replace(/\s+/g, '_').replace(/[^a-z0-9_.]/g, ''); if (v !== cu.value) cu.value = v; };
    setTimeout(() => cu.focus(), 60);
    $('#cx-form', m).onsubmit = async (e) => {
      e.preventDefault(); erro('');
      const u = cu.value.trim(), p = $('#cx-senha', m).value;
      if (!usuarioValido(u)) { erro('O nome de usuário precisa ter de 3 a 20 letras ou números (pode _ e ponto).'); return; }
      if (p.length < 6) { erro('A senha precisa ter pelo menos 6 caracteres.'); return; }
      const b = $('.cx-principal', m);
      carregando(b, true, 'Criando…');
      try { await api.criarConta({ usuario: u, senha: p }); marcar('criou_conta', 'usuário e senha'); await depoisDeEntrar(); } catch (err) { erro(err.message); carregando(b, false); }
    };
  };

  const telaEsqueci = () => {
    caixa.innerHTML = `<img class="cx-logo" src="${esc(est.site?.avatar_url || 'img/favicon.svg')}" alt="">
      <h3>Esqueceu sua senha?</h3>
      <p class="cx-sub">Se você entrou com o <b>Google</b>, é só tocar no botão do Google de novo.</p>
      <p class="cx-sub">Se criou com <b>usuário e senha</b>, chame a gente no chat da live com seu nome de usuário que a gente libera uma senha nova.</p>
      <button class="cx-principal" type="button" id="cx-voltar">Voltar para entrar</button>
      <div class="cx-outros cx-so">${google}</div>`;
    ligarGoogle();
    $('#cx-voltar', m).onclick = telaEntrar;
  };

  (modo === 'criar' ? telaCriar : telaEntrar)();
}

// Escolheu no catálogo sem estar com a conta: guarda o pedido até aqui e volta nele depois de entrar
const CHAVE_RASCUNHO = 'rascunho-catalogo';
function pedirLoginNoCatalogo(r) {
  try {
    sessionStorage.setItem(CHAVE_RASCUNHO, JSON.stringify({
      categoria: est.categoria?.id, fixa: !!est.catFixa, dia: est.dia, periodo: est.periodo, r,
    }));
  } catch { /* ignora */ }
  const detalhe = [est.categoria?.nome, est.dia ? fmtDia(est.dia, { weekday: 'short', day: 'numeric', month: 'short' }) : '', est.periodo ? nomePeriodo(est.periodo) : ''].filter(Boolean).join(' · ');
  abrirLogin('', { titulo: r.titulo, capa: r.capa, detalhe });
}
async function retomarRascunho() {
  let salvo = null;
  try { salvo = JSON.parse(sessionStorage.getItem(CHAVE_RASCUNHO) || 'null'); } catch { /* ignora */ }
  if (!salvo || !est.usuario) return;
  sessionStorage.removeItem(CHAVE_RASCUNHO);
  if (!est.perfil?.confirmado && !(await abrirCadastro())) return;
  if (salvo.meta) { abrirMetas(salvo.meta); return; }
  const c = est.categorias.find((x) => String(x.id) === String(salvo.categoria));
  if (c && salvo.soCategoria) { abrirFolha(c); return; }
  if (!c || !salvo.dia) return;
  abrirFolha(salvo.fixa ? c : null);
  est.dia = salvo.dia; est.periodo = salvo.periodo; est.ref = deYmd(salvo.dia); est.faixaMes = segundaDe(salvo.dia);
  await renderCalendario();
  if (estadoSlot(salvo.dia, salvo.periodo) !== 'livre') { aviso('Esse horário não está mais livre. Escolha outro.', 'erro', 6000); return; }
  est.categoria = c;
  renderPainelDia();
  mostrarPasso('dia');
  est.escolherCatalogo?.(salvo.r);
  aviso('Pronto, você entrou! Seu pedido continua daqui.');
}

// Criar conta (1ª vez): passo 1 escolhe a foto (obrigatória), passo 2 escolhe o nome
function abrirCadastro() {
  return new Promise((resolver) => {
    const fotoGoogle = est.perfil?.foto_url || '';
    let fotoNova = null;       // foto recortada (quadrada) pronta para enviar
    let usarGoogle = false;    // ou a foto da conta Google
    let orig = null;           // foto escolhida agora, ainda sendo ajustada
    let zoom = 1, ox = 0, oy = 0;
    const LADO = 200;          // tamanho do círculo de ajuste (px)
    let nome = est.perfil?.nome || '';
    let feito = false;
    const m = abrirModal('<div id="cad"></div>', { classe: 'modal-cadastro', aoFechar: () => resolver(feito) });
    const caixa = $('#cad', m);
    const previa = () => (fotoNova ? URL.createObjectURL(fotoNova) : usarGoogle ? fotoGoogle : '');
    // ajuste da foto: arrasta para enquadrar e aproxima com a barra (como no WhatsApp)
    const medidas = () => { const base = LADO / Math.min(orig.width, orig.height); return { w: orig.width * base * zoom, h: orig.height * base * zoom }; };
    const prender = () => { const { w, h } = medidas(); const mx = (w - LADO) / 2, my = (h - LADO) / 2; ox = Math.max(-mx, Math.min(mx, ox)); oy = Math.max(-my, Math.min(my, oy)); };
    const desenhar = () => {
      const i = $('.cad-recorte img', m); if (!i) return;
      prender(); const { w, h } = medidas();
      i.style.width = w + 'px'; i.style.height = h + 'px';
      i.style.transform = `translate(calc(-50% + ${ox}px), calc(-50% + ${oy}px))`;
    };
    const recortar = () => new Promise((ok) => {
      const SAIDA = 480, k = SAIDA / LADO; const { w, h } = medidas();
      const c = document.createElement('canvas'); c.width = c.height = SAIDA;
      const ctx = c.getContext('2d'); ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(orig, (SAIDA - w * k) / 2 + ox * k, (SAIDA - h * k) / 2 + oy * k, w * k, h * k);
      c.toBlob(ok, 'image/jpeg', 0.88);
    });
    const ligarRecorte = () => {
      const area = $('.cad-recorte', m); if (!area) return;
      desenhar();
      let ini = null;
      area.onpointerdown = (e) => { area.setPointerCapture(e.pointerId); ini = { x: e.clientX - ox, y: e.clientY - oy }; area.classList.add('arrastando'); };
      area.onpointermove = (e) => { if (!ini) return; ox = e.clientX - ini.x; oy = e.clientY - ini.y; desenhar(); };
      area.onpointerup = area.onpointercancel = () => { ini = null; area.classList.remove('arrastando'); };
      area.onwheel = (e) => { e.preventDefault(); zoom = Math.max(1, Math.min(4, zoom * (e.deltaY < 0 ? 1.08 : 0.92))); $('#cad-zoom', m).value = zoom; desenhar(); };
      $('#cad-zoom', m).oninput = (e) => { zoom = Number(e.target.value); desenhar(); };
    };
    const passos = (n) => `<div class="cad-passos"><span class="${n >= 1 ? 'on' : ''}">1 · Foto</span><i></i><span class="${n >= 2 ? 'on' : ''}">2 · Nome</span></div>`;
    const ligarArquivo = () => {
      $('#cad-arq', m).onchange = async (e) => {
        const arq = e.target.files[0];
        if (!arq) return;
        if (!arq.type.startsWith('image/')) { aviso('Escolha uma imagem (foto).', 'erro'); return; }
        const url = URL.createObjectURL(arq);
        const img = new Image();
        img.onload = () => { orig = img; zoom = 1; ox = 0; oy = 0; fotoNova = null; usarGoogle = false; passo1(); };
        img.onerror = () => aviso('Não consegui abrir essa imagem. Tente outra.', 'erro');
        img.src = url;
      };
    };
    const passo1 = () => {
      if (orig) {
        caixa.innerHTML = `${passos(1)}
          <h3>Ajuste sua foto</h3>
          <p class="sub">Arraste para enquadrar e use a barra para aproximar.</p>
          <div class="cad-recorte" style="--lado:${LADO}px"><img src="${esc(orig.src)}" alt="" draggable="false"></div>
          <label class="cad-zoom">${icone('busca')}<input type="range" id="cad-zoom" min="1" max="4" step="0.01" value="${zoom}" aria-label="Aproximar"></label>
          <div class="modal-acoes"><button class="btn btn-primario btn-grande" id="cad-seguir">Usar esta foto</button></div>
          <label class="cad-outra">Escolher outra foto<input type="file" id="cad-arq" accept="image/*"></label>`;
        ligarRecorte();
        ligarArquivo();
        $('#cad-seguir', m).onclick = async (e) => { carregando(e.currentTarget, true, 'Preparando…'); fotoNova = await recortar(); usarGoogle = false; passo2(); };
        return;
      }
      const src = previa();
      caixa.innerHTML = `${passos(1)}
        <h3>Escolha sua foto</h3>
        <p class="sub">Ela aparece na agenda e no pódio, ao lado do que você patrocinar.</p>
        <label class="cad-foto${src ? ' tem' : ''}">
          ${src ? `<img src="${esc(src)}" alt="Sua foto">` : `<span class="cad-vazia">${icone('camera')}<b>Toque para escolher</b><small>da galeria ou da câmera</small></span>`}
          <span class="cad-troca">${icone('camera')}</span>
          <input type="file" id="cad-arq" accept="image/*">
        </label>
        ${fotoGoogle ? `<button type="button" class="cad-google${usarGoogle ? ' on' : ''}" id="cad-google"><img src="${esc(fotoGoogle)}" alt="">Usar a foto da minha conta Google${usarGoogle ? ` ${icone('check')}` : ''}</button>` : ''}
        <div class="modal-acoes"><button class="btn btn-primario btn-grande" id="cad-seguir" ${src ? '' : 'disabled'}>Continuar</button></div>
        ${src ? '' : '<p class="cad-aviso">Escolha uma foto para continuar.</p>'}`;
      ligarArquivo();
      const g = $('#cad-google', m); if (g) g.onclick = () => { usarGoogle = true; fotoNova = null; orig = null; passo1(); };
      $('#cad-seguir', m).onclick = () => { if (previa()) passo2(); };
    };
    const passo2 = () => {
      caixa.innerHTML = `${passos(2)}
        <div class="cad-mini"><img src="${esc(previa())}" alt=""><button type="button" class="cad-voltar" id="cad-voltar">Trocar foto</button></div>
        <h3>Como te chamam?</h3>
        <p class="sub">Esse nome aparece na agenda e no pódio. Dá para mudar depois.</p>
        <form id="cad-form">
          <input class="campo campo-grande" id="cad-nome" maxlength="40" required value="${esc(nome)}" placeholder="Seu nome ou apelido da live" autocomplete="nickname">
          <div class="modal-acoes"><button class="btn btn-primario btn-grande" type="submit">Pronto, criar meu perfil</button></div>
        </form>`;
      const campo = $('#cad-nome', m);
      setTimeout(() => campo.focus(), 50);
      campo.oninput = () => { nome = campo.value; };
      $('#cad-voltar', m).onclick = passo1;
      $('#cad-form', m).onsubmit = async (e) => {
        e.preventDefault();
        nome = campo.value.trim();
        if (nome.length < 2) { aviso('Escreva um nome com pelo menos 2 letras.', 'erro'); return; }
        const b = e.submitter || $('button[type=submit]', m);
        carregando(b, true, 'Criando…');
        try {
          est.perfil = await api.salvarPerfil({ nome, foto: fotoNova });
          marcar('completou_cadastro');
          feito = true;
          renderConta();
          aviso(`Bem-vindo(a), ${nome}!`);
          fecharModal();
        } catch (err) { aviso(err.message, 'erro'); carregando(b, false); }
      };
    };
    passo1();
  });
}

function abrirPerfil({ obrigatorio = false } = {}) {
  if (obrigatorio) return abrirCadastro();
  return new Promise((resolver) => {
    const nomeAtual = est.perfil?.nome || '';
    let fotoNova = null;
    const m = abrirModal(`
      <h3>${obrigatorio ? 'Como você quer aparecer?' : 'Seu perfil'}</h3>
      <p class="sub">${obrigatorio ? 'Só desta vez. Seu nome e sua foto aparecem na agenda e no pódio.' : 'Nome e foto que aparecem na agenda e no pódio.'}</p>
      <form id="f-perfil">
        <div class="foto-edicao">
          <label title="Trocar foto">
            <img id="p-foto" src="${esc(fotoOu(est.perfil?.foto_url, nomeAtual))}" alt="Sua foto">
            <span class="troca">${icone('camera')}</span>
            <input type="file" id="p-arquivo" accept="image/*">
          </label>
          <span class="dica">Toque na foto para trocar</span>
        </div>
        <label class="rotulo" for="p-nome">Nome de exibição</label>
        <input class="campo" id="p-nome" maxlength="40" required value="${esc(nomeAtual)}" placeholder="Como te chamam na live">
        <div class="modal-acoes"><button class="btn btn-primario btn-grande" type="submit">Salvar</button></div>
      </form>`, { aoFechar: () => resolver(!!est.perfil?.confirmado) });
    $('#p-arquivo', m).onchange = async (e) => {
      const arq = e.target.files[0];
      if (!arq) return;
      try {
        fotoNova = await reduzirImagem(arq, 480);
        $('#p-foto', m).src = URL.createObjectURL(fotoNova);
      } catch (err) { aviso(err.message, 'erro'); }
    };
    $('#f-perfil', m).onsubmit = async (e) => {
      e.preventDefault();
      const nome = $('#p-nome', m).value.trim();
      if (nome.length < 2) { aviso('Escreva um nome com pelo menos 2 letras.', 'erro'); return; }
      const b = e.submitter || $('button[type=submit]', m);
      carregando(b, true, 'Salvando…');
      try {
        const eraNovo = !est.perfil?.confirmado;
        est.perfil = await api.salvarPerfil({ nome, foto: fotoNova });
        if (eraNovo) marcar('completou_cadastro');
        renderConta();
        aviso('Perfil salvo!');
        fecharModal();
      } catch (err) { aviso(err.message, 'erro'); carregando(b, false); }
    };
  });
}

async function abrirMeus() {
  marcar('abriu_meus');
  // valores começam escondidos; o olho mostra/esconde (sem texto)
  const m = abrirModal(`<div class="meus-cab"><h3>Meus patrocínios</h3><button type="button" class="btn-icone meus-olho" id="l-olho" aria-label="Mostrar valores" aria-pressed="false" title="Mostrar valores">${icone('olhoFechado')}</button></div><p class="sub">Os últimos que você fez.</p><div class="meus-corpo valores-ocultos" id="l-corpo"><div id="l-saldo"></div><ul class="lista-meus" id="l-meus"><li>Carregando…</li></ul></div>`, { classe: 'largo' });
  const valor = (v) => `<span class="meus-valor"><span class="mv-sim">${brl(v)}</span><span class="mv-nao" aria-hidden="true">R$ •••</span></span>`;
  $('#l-olho', m).onclick = (e) => {
    const b = e.currentTarget, ver = b.getAttribute('aria-pressed') !== 'true';
    b.setAttribute('aria-pressed', String(ver));
    b.setAttribute('aria-label', ver ? 'Esconder valores' : 'Mostrar valores'); b.title = b.getAttribute('aria-label');
    b.innerHTML = icone(ver ? 'olho' : 'olhoFechado');
    $('#l-corpo', m).classList.toggle('valores-ocultos', !ver);
  };
  const [lista, saldo] = await Promise.all([api.meusPatrocinios(), api.meuSaldo ? api.meuSaldo().catch(() => 0) : 0]);
  if (saldo > 0) $('#l-saldo', m).innerHTML = `<p class="meus-saldo">${icone('estrela')}<span>Seu saldo: <b>${valor(saldo)}</b> · descontado sozinho no próximo patrocínio.</span></p>`;
  const nomes = { pago: 'Confirmado', pendente: 'Aguardando pagamento', conflito: 'Em análise', cancelado: 'Cancelado' };
  $('#l-meus', m).innerHTML = lista.length ? lista.map((p) => `
    <li><div><b>${esc(p.titulo || p.categoria_nome)}</b>
      <small>${p.data ? `${fmtDiaCurto(p.data)} · ${nomePeriodo(p.periodo)} · ` : ''}${esc(p.categoria_nome || '')}${textoEps(p) ? ` · ${textoEps(p)}` : ''} · ${valor(p.valor)}</small></div>
      <span class="meus-dir"><span class="status ${p.status}">${nomes[p.status] ?? p.status}</span>${p.status === 'pago' && p.categoria_id && podeTrocar(p) ? `<span class="meus-botoes"><button type="button" class="btn btn-vidro btn-mini" data-trocar-meu="${esc(String(p.id))}">Trocar</button><button type="button" class="btn btn-vidro btn-mini meus-tirar" data-tirar-meu="${esc(String(p.id))}">Tirar</button></span>` : ''}</span></li>`).join('')
    : '<li>Você ainda não patrocinou nada. Que tal escolher um dia? 😉</li>';
  m.querySelectorAll('[data-trocar-meu]').forEach((b) => { b.onclick = () => { const p = lista.find((x) => String(x.id) === b.dataset.trocarMeu); abrirTroca(p, p, () => abrirMeus()); }; });
  m.querySelectorAll('[data-tirar-meu]').forEach((b) => { b.onclick = () => { const p = lista.find((x) => String(x.id) === b.dataset.tirarMeu); abrirTirar(p, () => abrirMeus()); }; });
}

// =====================================================================
//  Agenda da semana
// =====================================================================
async function renderSemana() {
  const ini = inicioSemana(new Date());
  const fim = somaDias(ini, 6);
  $('#semana-intervalo').textContent =
    `${ini.getDate()} de ${MESES[ini.getMonth()].toLowerCase()} a ${fim.getDate()} de ${MESES[fim.getMonth()].toLowerCase()}`;
  const itens = (await api.agenda(ymd(ini), ymd(fim))).filter((i) => i.status === 'pago');
  const ordemP = Object.fromEntries(PERIODOS.map((p, i) => [p.id, i]));
  itens.sort((a, b) => a.data.localeCompare(b.data) || ordemP[a.periodo] - ordemP[b.periodo]);
  const lista = $('#lista-semana');
  if (!itens.length) {
    lista.innerHTML = `<li class="vazio"><h3>Nada marcado ainda nesta semana</h3>
      Seja a primeira pessoa a escolher o que a gente assiste!<br>
      <button class="btn btn-primario js-abrir-cal">Patrocinar um dia</button></li>`;
    return;
  }
  const h = hoje();
  let html = '';
  let diaAnterior = '';
  for (const i of itens) {
    if (i.data !== diaAnterior) {
      diaAnterior = i.data;
      html += `<li class="dia-sep">${esc(fmtDia(i.data, { weekday: 'long', day: 'numeric', month: 'short' }))}${i.data === h ? '<span class="tag-hoje">Hoje</span>' : ''}</li>`;
    }
    const per = PERIODOS.find((p) => p.id === i.periodo);
    const qtd = textoEps(i) ? ` · ${textoEps(i)}` : '';
    // dia que já passou: selo verde de finalizado no lugar do período
    const fim = i.data < h;
    // dias que ainda vão chegar: selo "Em breve" com o período
    const breve = i.data > h;
    const selo = fim ? `<span class="etiqueta fim" title="${esc(per?.nome || '')}">${icone('check')} Finalizado</span>`
      : breve ? `<span class="etiqueta breve">${icone(per?.icone || 'lua')} Em breve · ${esc(per?.nome || '')}</span>` : '';
    html += `<li class="item-agenda ${i.data < h ? 'passou' : ''}" data-ver-dia="${i.data}" data-id="${esc(String(i.id))}" tabindex="0" role="button" aria-label="Ver os patrocínios de ${esc(fmtDia(i.data))}">
      <img class="capa" src="${esc(i.capa_url || i.categoria_imagem || 'img/categorias/filme.svg')}" alt="" loading="lazy">
      <div class="item-info">
        <div class="etiquetas"><span class="etiqueta cat">${esc(i.categoria_nome || '')}${qtd}</span>
          ${selo ? selo.replace(/etiqueta (fim|breve)/, 'etiqueta $1 so-celular') : `<span class="etiqueta so-celular">${icone(per?.icone || 'lua')} ${esc(per?.nome || '')}</span>`}</div>
        <h3 title="${esc(i.titulo)}">${esc(i.titulo)}</h3>
        <div class="patrocinador"><img src="${esc(fotoOu(i.patrocinador_foto, i.patrocinador_nome))}" alt="">
          <span>por <b>${esc(i.patrocinador_nome || 'Anônimo')}</b></span></div>
      </div>
      ${selo || `<span class="etiqueta">${icone(per?.icone || 'lua')} ${esc(per?.nome || '')}</span>`}
    </li>`;
  }
  lista.innerHTML = html;
  requestAnimationFrame(() => { medirListaAgenda(); dicaRolagem(lista, 'dica-agenda-v1'); });
  const abrirDaAgenda = async (li) => {
    const d = li.dataset.verDia;
    if (!est.porDia?.has(d)) { try { await carregarIntervalo(deYmd(d), deYmd(d)); } catch { /* mostra o que tiver */ } }
    abrirItem(d, Math.max(0, pagosDoDia(d).findIndex((x) => String(x.id) === li.dataset.id)));
  };
  lista.onclick = (e) => { const li = e.target.closest('[data-ver-dia]'); if (li) abrirDaAgenda(li); };
  lista.onkeydown = (e) => { const li = e.target.closest('[data-ver-dia]'); if (li && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); abrirDaAgenda(li); } };
}

// =====================================================================
//  Pódio do mês
// =====================================================================
// Pódio com histórico: setas para ver os meses e anos anteriores
async function renderPodio() {
  const hojeD = new Date();
  const atual = new Date(hojeD.getFullYear(), hojeD.getMonth(), 1);
  est.podioMes ||= atual;
  const agora = est.podioMes;
  const ehAtual = agora.getTime() === atual.getTime();
  const futuro = agora > atual;
  $('#podio-mes').textContent = `${MESES[agora.getMonth()]} de ${agora.getFullYear()}`;
  // cada patrocínio conta no mês do dia da live: os meses seguintes já vão se formando
  $('#podio-titulo').textContent = ehAtual ? 'Pódio do mês' : futuro ? 'Pódio se formando' : 'Pódio';
  const ant = $('#podio-ant'), prox = $('#podio-prox');
  if (!ant.innerHTML) {
    ant.innerHTML = icone('esquerda'); prox.innerHTML = icone('direita');
    ant.onclick = () => { marcar('mudou_podio'); est.podioMes = new Date(est.podioMes.getFullYear(), est.podioMes.getMonth() - 1, 1); renderPodio(); };
    prox.onclick = () => { est.podioMes = new Date(est.podioMes.getFullYear(), est.podioMes.getMonth() + 1, 1); renderPodio(); };
  }
  // dá para avançar até o último mês com patrocínio pago na agenda (e pelo menos o mês seguinte)
  est.podioUltimo ??= api.ultimoDiaPago ? await api.ultimoDiaPago().catch(() => null) : null;
  const ult = est.podioUltimo ? deYmd(est.podioUltimo) : atual;
  const limite = new Date(Math.max(new Date(atual.getFullYear(), atual.getMonth() + 1, 1), new Date(ult.getFullYear(), ult.getMonth(), 1)));
  prox.disabled = agora >= limite;
  ant.disabled = agora.getFullYear() < 2026 || (agora.getFullYear() === 2026 && agora.getMonth() === 0);
  const vez = (renderPodio.vez = (renderPodio.vez || 0) + 1);
  const top = await api.podio(ymd(agora));
  if (vez !== renderPodio.vez) return; // mudou de mês no meio: vale só o último
  // o pódio e a lista de baixo usam o mesmo ranking (antes do SQL novo, o banco ainda conta pelo pagamento
  // e a lista completa com quem tem patrocínio na agenda do mês)
  let rank = top;
  try { rank = await renderRanking(top, agora); } catch { $('#podio-lista').hidden = true; }
  if (vez !== renderPodio.vez) return;
  const titulos = ['Lendário', 'Campeão', 'Mestre'];
  const lugar = (pos) => {
    const p = rank.find((x) => x.posicao === pos);
    const nome = p?.nome || 'Vaga aberta';
    const foto = p ? fotoOu(p.foto_url, p.nome) : 'img/avatar-vago.svg';
    return `<div class="lugar l${pos} ${p ? '' : 'vago'}">
      <div class="lugar-pessoa">
        ${pos === 1 ? `<div class="coroa">${icone('coroa')}</div>` : ''}
        <div class="anel">
          ${pos === 1 && p ? '<i class="faisca"></i><i class="faisca"></i><i class="faisca"></i><i class="faisca"></i>' : ''}
          <img src="${esc(foto)}" alt="">
        </div>
        <div class="lugar-nome" title="${esc(nome)}">${esc(nome)}</div>
        <div class="titulo-rank">${titulos[pos - 1]}</div>
        ${p?.total != null ? `<div class="lugar-total">${placarPodio(p)}</div>` : ''}
      </div>
      <div class="pedestal">${pos}</div>
    </div>`;
  };
  $('#podio-palco').innerHTML = lugar(2) + lugar(1) + lugar(3);
  requestAnimationFrame(caberNomesPodio);
}

// Embaixo do pódio: todos que patrocinaram no mês (1º, 2º, 3º no topo, depois 4º, 5º...),
// cada um com as capas do que patrocinou trocando em loop. A lista rola quando é grande.
let timerRanking = [];
// o que aparece no pódio: o valor (se o dono deixou mostrar)
function placarPodio(p) {
  return p.total != null ? brl(p.total) : '';
}

async function renderRanking(top, agora) {
  const el = $('#podio-lista');
  timerRanking.forEach(clearInterval); timerRanking = [];
  const de = ymd(new Date(agora.getFullYear(), agora.getMonth(), 1));
  const ate = ymd(new Date(agora.getFullYear(), agora.getMonth() + 1, 0));
  const itens = (await api.agenda(de, ate)).filter((i) => i.status === 'pago' && i.patrocinador_nome);
  const chaveNome = (n) => String(n || '').trim().toLowerCase();
  const porNome = new Map();
  for (const i of itens) {
    const k = chaveNome(i.patrocinador_nome);
    if (!porNome.has(k)) porNome.set(k, { nome: i.patrocinador_nome, foto_url: i.patrocinador_foto, lista: [] });
    porNome.get(k).lista.push(i);
  }
  // ranking: o do banco (todos, em ordem de valor); se o banco só mandar o top 3,
  // completa com quem aparece na agenda do mês, pela quantidade de patrocínios
  const ranking = [...top].sort((a, b) => a.posicao - b.posicao);
  const ja = new Set(ranking.map((p) => chaveNome(p.nome)));
  if (ranking.length <= 3) {
    [...porNome.entries()].filter(([k]) => !ja.has(k))
      .sort((a, b) => b[1].lista.length - a[1].lista.length || a[1].nome.localeCompare(b[1].nome))
      .forEach(([, x]) => ranking.push({ posicao: ranking.length + 1, nome: x.nome, foto_url: x.foto_url, total: null }));
  }
  if (!ranking.length) { el.hidden = true; el.innerHTML = ''; return ranking; }
  const linha = (p) => {
    const lista = porNome.get(chaveNome(p.nome))?.lista || [];
    const n = lista.length;
    const capas = n ? lista.map((i, k) => `<img class="${k === 0 ? 'ativo' : ''}" src="${esc(capaDe(i))}" alt="" loading="lazy">`).join('')
      : `<span class="rank-sem-capa">${icone('coracao')}</span>`;
    const titulos = n ? lista.map((i, k) => `<span class="${k === 0 ? 'ativo' : ''}">${esc(i.titulo || i.categoria_nome || '')}${textoEps(i) ? ` · ${esc(textoEps(i))}` : ''}</span>`).join('')
      : '<span class="ativo">Apoiou uma meta</span>';
    return `<li class="rank${p.posicao <= 3 ? ` top r${p.posicao}` : ''}" data-n="${n}">
      <span class="rank-pos">${p.posicao}º</span>
      <img class="rank-foto" src="${esc(fotoOu(p.foto_url, p.nome))}" alt="">
      <span class="rank-info"><b>${esc(p.nome || 'Apoiador')}</b><small class="rank-titulo">${titulos}</small></span>
      <span class="rank-dir">${p.total != null ? `<em>${placarPodio(p)}</em>` : ''}${n > 1 ? `<small class="rank-n"><b>1</b>/${n}</small>` : ''}</span>
      <span class="rank-capa">${capas}</span>
    </li>`;
  };
  const lista = `<ol class="rank-lista">${ranking.map(linha).join('')}</ol>`;
  el.innerHTML = `<h3 class="rank-cab"><span>Todos que patrocinaram</span><button type="button" class="rank-ver">${ranking.length}<span class="rv-p"> ${ranking.length === 1 ? 'pessoa' : 'pessoas'}</span> · ver todos</button></h3><div class="rank-area">${lista}</div><p class="rank-mais" hidden>Role para ver mais ↓</p>`;
  el.hidden = false;
  prepararListaPodio(el);
  // "ver todos": a lista inteira numa janela (útil em tela baixa, onde sobra pouco espaço no cartão)
  el.querySelector('.rank-ver').onclick = () => {
    const m = abrirModal(`<h3>Ranking de ${esc(MESES[agora.getMonth()].toLowerCase())}</h3>
      <p class="sub">Todos que patrocinaram no mês, do 1º lugar em diante.</p>${lista}`, { classe: 'modal-ranking' });
    girarRanking(m);
  };
  girarRanking(el);
  return ranking;
}
// Celular: a lista mostra 5 pessoas inteiras; o resto rola só dentro dela.
// Na 1ª vez que aparece (e se houver mais de 5), dá uma "empurradinha" para mostrar que rola.
function prepararListaPodio(el) {
  const ol = el.querySelector('.rank-lista'), area = el.querySelector('.rank-area'), mais = el.querySelector('.rank-mais');
  if (!ol) return;
  const atualizar = () => {
    const sobra = ol.scrollHeight - ol.clientHeight - ol.scrollTop;
    const tem = ol.scrollHeight > ol.clientHeight + 2;
    area.classList.toggle('tem-mais', tem && sobra > 4);
    mais.hidden = !tem || ol.scrollTop > 8;
  };
  ol.addEventListener('scroll', atualizar, { passive: true });
  medirListaPodio(el);
  requestAnimationFrame(() => { medirListaPodio(el); atualizar(); dicaListaPodio(); });
}
// Celular: a lista ocupa o espaço que sobra entre o pódio e a barra de baixo, sem a página rolar.
// Cabem de 3 a 5 pessoas inteiras (a altura "encaixa" em pessoas inteiras); o resto rola dentro.
// Se nem 3 couberem (tela baixa), o pódio fica menor.
function medirListaPodio(el = document.getElementById('podio-lista')) {
  caberNomesPodio();
  const ol = el?.querySelector('.rank-lista');
  const bloco = document.querySelector('.bloco-podio');
  if (!ol || !bloco) return;
  const celular = matchMedia('(max-width: 860px)').matches && document.body.dataset.aba === 'podio';
  bloco.classList.remove('compacto', 'compacto2');
  ol.style.maxHeight = '';
  if (!celular || !ol.offsetHeight) { ol.dispatchEvent(new Event('scroll')); return; }
  const tela = document.querySelector('.tela');
  const nav = document.querySelector('.abas-celular');
  const itens = [...ol.children];
  const altItem = itens[0]?.offsetHeight || 60;
  const gap = parseFloat(getComputedStyle(ol).rowGap) || 0;
  const mais = el.querySelector('.rank-mais');
  const calcular = () => {
    const fundo = (nav && nav.offsetHeight ? nav.getBoundingClientRect().top : (window.visualViewport?.height || innerHeight)) - 8;
    const topo = ol.getBoundingClientRect().top; // medido com a tela no topo (scrollTop = 0)
    // espaço do aviso "Role para ver mais" + nota de baixo, quando houver mais gente do que cabe
    const extra = mais && itens.length > 3 ? 26 : 0;
    const livre = fundo - topo - extra;
    return Math.floor((livre + gap) / (altItem + gap));
  };
  if (tela) tela.scrollTop = 0;
  // pódio menor só se isso fizer caber mais gente (até 5); o mínimo é 3 pessoas inteiras
  let n = calcular();
  if (n < 5 && itens.length > n) {
    bloco.classList.add('compacto');
    const n2 = calcular();
    if (n2 > n) n = n2; else bloco.classList.remove('compacto');
  }
  if (n < 4 && itens.length > n) {
    const tinha = bloco.classList.contains('compacto');
    bloco.classList.add('compacto', 'compacto2');
    const n3 = calcular();
    if (n3 > n) n = n3; else { bloco.classList.remove('compacto2'); if (!tinha) bloco.classList.remove('compacto'); }
  }
  n = Math.max(1, Math.min(5, n)); // nunca corta: em tela muito baixa mostra menos gente, mas inteira
  if (itens.length > n) ol.style.maxHeight = `${n * altItem + (n - 1) * gap + 1}px`;
  ol.dispatchEvent(new Event('scroll'));
}
window.visualViewport?.addEventListener('resize', () => { clearTimeout(medirListaPodio.v); medirListaPodio.v = setTimeout(() => medirListaPodio(), 150); });
window.addEventListener('orientationchange', () => setTimeout(() => medirListaPodio(), 300));
// Nome comprido de uma palavra só (ex.: "carloseduardo94") no pódio: diminui a letra
// até caber inteiro, em vez de quebrar a palavra no meio ou passar da tela
function caberNomesPodio() {
  document.querySelectorAll('.podio-palco .lugar-nome').forEach((n) => {
    n.style.fontSize = '';
    n.style.overflowWrap = '';
    if (!n.offsetWidth) return;
    let tam = parseFloat(getComputedStyle(n).fontSize);
    while (n.scrollWidth > n.clientWidth + 1 && tam > 9) { tam -= 0.5; n.style.fontSize = tam + 'px'; }
    if (n.scrollWidth > n.clientWidth + 1) n.style.overflowWrap = 'anywhere';
  });
}
function dicaListaPodio() {
  const ol = document.querySelector('#podio-lista .rank-lista');
  if (!ol || !ol.offsetHeight || ol.scrollHeight <= ol.clientHeight + 2) return;
  if (sessionStorage.getItem('dica-podio-v1')) return;
  sessionStorage.setItem('dica-podio-v1', '1');
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return; // fica só o degradê e o aviso
  // desce ~56px e volta, com movimento suave (feito à mão: funciona em qualquer navegador)
  const alvo = Math.min(56, ol.scrollHeight - ol.clientHeight);
  const ir = (de, ate, ms, depois) => {
    const t0 = performance.now();
    const passo = (t) => {
      const k = Math.min(1, (t - t0) / ms), e = k < .5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2;
      ol.scrollTop = de + (ate - de) * e;
      if (k < 1) requestAnimationFrame(passo); else depois?.();
    };
    requestAnimationFrame(passo);
  };
  setTimeout(() => ir(0, alvo, 550, () => setTimeout(() => ir(alvo, 0, 650), 250)), 450);
}
window.addEventListener('resize', () => { clearTimeout(medirListaPodio.t); medirListaPodio.t = setTimeout(() => medirListaPodio(), 150); });

// ---------- Agenda no celular: uma rolagem só (a da lista), que termina antes da barra de baixo ----------
function medirListaAgenda() {
  const ol = document.getElementById('lista-semana');
  const mais = document.getElementById('agenda-mais');
  if (!ol) return;
  ol.style.maxHeight = '';
  ol.style.flex = '';
  const celular = matchMedia('(max-width: 860px)').matches && document.body.dataset.aba === 'inicio';
  if (!celular || !ol.offsetHeight) { if (mais) mais.hidden = true; ol.classList.remove('tem-mais'); return; }
  const tela = document.querySelector('.tela');
  if (tela) tela.scrollTop = 0;
  window.scrollTo(0, 0);
  const nav = document.querySelector('.abas-celular');
  const fundo = (nav && nav.offsetHeight ? nav.getBoundingClientRect().top : (window.visualViewport?.height || innerHeight)) - 8;
  const reserva = mais ? 24 : 0; // espaço do aviso "Role para ver mais"
  const livre = Math.max(120, Math.floor(fundo - ol.getBoundingClientRect().top - reserva));
  ol.style.flex = 'none';
  ol.style.maxHeight = `${livre}px`;
  atualizarMaisAgenda();
}
function atualizarMaisAgenda() {
  const ol = document.getElementById('lista-semana'), mais = document.getElementById('agenda-mais');
  if (!ol || !mais) return;
  const celular = matchMedia('(max-width: 860px)').matches;
  const tem = celular && ol.scrollHeight > ol.clientHeight + 2;
  ol.classList.toggle('tem-mais', tem && ol.scrollHeight - ol.clientHeight - ol.scrollTop > 4);
  mais.hidden = !tem || ol.scrollTop > 8;
}
document.getElementById('lista-semana')?.addEventListener('scroll', atualizarMaisAgenda, { passive: true });
const remedirAgenda = () => { clearTimeout(remedirAgenda.t); remedirAgenda.t = setTimeout(medirListaAgenda, 150); };
window.addEventListener('resize', remedirAgenda);
window.visualViewport?.addEventListener('resize', remedirAgenda);
window.addEventListener('orientationchange', () => setTimeout(medirListaAgenda, 300));
// Mostra que dá para rolar: desce um pouco e volta (uma vez por visita, só se houver mais coisa)
function dicaRolagem(el, chave) {
  if (!el || !el.offsetHeight || el.scrollHeight <= el.clientHeight + 2) return;
  if (!matchMedia('(max-width: 860px)').matches) return;
  try { if (sessionStorage.getItem(chave)) return; sessionStorage.setItem(chave, '1'); } catch { /* segue */ }
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return; // fica só o degradê e o aviso
  const alvo = Math.min(52, el.scrollHeight - el.clientHeight);
  const ir = (de, ate, ms, depois) => {
    const t0 = performance.now();
    const passo = (t) => {
      const k = Math.min(1, (t - t0) / ms), e = k < .5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2;
      el.scrollTop = de + (ate - de) * e;
      if (k < 1) requestAnimationFrame(passo); else depois?.();
    };
    requestAnimationFrame(passo);
  };
  setTimeout(() => ir(0, alvo, 550, () => setTimeout(() => ir(alvo, 0, 650, atualizarMaisAgenda), 250)), 450);
}

// capas e títulos de cada pessoa trocando em loop
function girarRanking(raiz) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  raiz.querySelectorAll('.rank').forEach((li) => {
    const n = Number(li.dataset.n);
    if (n < 2) return;
    let passo = 0;
    const id = setInterval(() => {
      if (!li.isConnected) { clearInterval(id); return; } // janela fechada ou pódio redesenhado
      if (document.hidden) return;
      const atual = ++passo % n;
      li.querySelectorAll('.rank-capa img, .rank-titulo > span').forEach((x) => x.classList.toggle('ativo', [...x.parentElement.children].indexOf(x) === atual));
      const c = li.querySelector('.rank-n b'); if (c) c.textContent = atual + 1;
    }, tempoTroca(n) + 600);
    timerRanking.push(id);
  });
}

// =====================================================================
//  Metas coletivas
// =====================================================================
const tempoTroca = (n) => Math.max(1400, Math.round(7000 / n));

function renderOpcoes() {
  const el = $('#opcoes-grade');
  const tipos = est.categorias.map((c) => `
    <button class="opc" data-cat="${esc(c.id)}" aria-label="Patrocinar ${esc(c.nome)}">
      <img src="${esc(c.imagem_url || 'img/categorias/filme.svg')}" alt="" loading="lazy">
      <span class="opc-corpo"><b>${esc(c.nome)}</b><span><span class="apd">a partir de </span><em>${brl(menorPreco(c))}</em></span></span>
    </button>`).join('');
  // Todas as metas num cartão só, trocando em loop (igual à vitrine do pódio).
  const slide = (m, i) => {
    const pct = Math.min(100, (Number(m.arrecadado) / Number(m.valor_meta)) * 100);
    return `<span class="meta-slide ${i === 0 ? 'ativo' : ''} ${pct >= 100 ? 'completa' : ''}" data-id="${esc(m.id)}">
      <img src="${esc(m.imagem_url || 'img/meta.svg')}" alt="" loading="lazy">
      <span class="opc-corpo"><b>${esc(m.titulo)}</b>${textoMeta(m) ? `<span class="meta-eps"><span class="me-longo">${esc(textoMeta(m))}</span><span class="me-curto">${esc(textoMetaCurto(m))}</span></span>` : ''}
        <span class="barra"><i style="width:0%" data-pct="${pct}"></i><small>${brl(m.arrecadado)} (${Math.floor(pct)}%)</small></span>
        <span>Meta <em>${brl(m.valor_meta)}</em></span></span></span>`;
  };
  const metas = est.metas.length ? `<button class="opc opc-meta" data-meta="${esc(est.metas[0].id)}" aria-label="Apoiar uma meta">
      <span class="meta-slides">${est.metas.map(slide).join('')}</span>
      ${est.metas.length > 1 ? `<span class="meta-pontos">${est.metas.map((_, i) => `<i class="${i === 0 ? 'ativo' : ''}"></i>`).join('')}</span>` : ''}
    </button>` : '';
  el.innerHTML = tipos + metas;
  // imagem da meta que não abre: a padrão
  el.querySelectorAll('.meta-slide img').forEach((im) => im.addEventListener('error', () => { if (!im.src.endsWith('img/meta.svg')) im.src = 'img/meta.svg'; }));
  setTimeout(() => el.querySelectorAll('.barra i').forEach((i) => { i.style.width = i.dataset.pct + '%'; }), 120);
  clearInterval(est.timerMetas);
  const card = el.querySelector('.opc-meta');
  if (card && est.metas.length > 1 && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    let n = 0, pausa = false, saiu = null;
    const slides = [...card.querySelectorAll('.meta-slide')];
    const imgDe = (k) => slides[k % slides.length].querySelector('img');
    const pronta = (im) => im.complete && im.naturalWidth > 0;
    // a próxima imagem já vem carregando antes da vez dela
    const preparar = (k) => { const im = imgDe(k); if (im.loading === 'lazy') im.loading = 'eager'; };
    preparar(1);
    card.onmouseenter = () => { pausa = true; };
    card.onmouseleave = () => { pausa = false; };
    est.timerMetas = setInterval(() => {
      if (pausa || document.hidden) return;
      const prox = (n + 1) % slides.length;
      if (!pronta(imgDe(prox))) { preparar(prox); return; } // espera a imagem: nunca entra um cartão sem imagem
      const antes = slides[n];
      n = prox;
      clearTimeout(saiu);
      slides.forEach((x) => x.classList.remove('saindo', 'entrando'));
      antes.classList.replace('ativo', 'saindo');
      void slides[n].offsetWidth; // recomeça a animação de entrada
      slides[n].classList.add('ativo', 'entrando');
      const novo = slides[n];
      saiu = setTimeout(() => { antes.classList.remove('saindo'); novo.classList.remove('entrando'); }, 650);
      preparar(n + 1);
      card.querySelectorAll('.meta-pontos i').forEach((x, k) => x.classList.toggle('ativo', k === n));
      card.dataset.meta = est.metas[n].id;
      card.setAttribute('aria-label', `Apoiar a meta ${est.metas[n].titulo}`);
    }, tempoTroca(est.metas.length));
  }
  el.onclick = (e) => {
    const m = e.target.closest('[data-meta]')?.dataset.meta;
    const c = e.target.closest('[data-cat]')?.dataset.cat;
    // sem conta: primeiro entra (janela bonita com a imagem do que clicou), depois continua dali
    if ((m || c) && !est.usuario) {
      const meta = m && est.metas.find((x) => String(x.id) === String(m));
      const cat = c && est.categorias.find((x) => String(x.id) === c);
      try { sessionStorage.setItem(CHAVE_RASCUNHO, JSON.stringify(meta ? { meta: meta.id } : { categoria: cat.id, soCategoria: true })); } catch { /* ignora */ }
      abrirLogin('', meta
        ? { titulo: meta.titulo, capa: meta.imagem_url || 'img/meta.svg', detalhe: `Meta coletiva · ${brl(meta.arrecadado)} de ${brl(meta.valor_meta)}`, larga: true, rotulo: 'Você quer apoiar' }
        : { titulo: cat.nome, capa: cat.imagem_url || 'img/categorias/filme.svg', detalhe: `a partir de ${brl(menorPreco(cat))}`, larga: true, rotulo: 'Você quer patrocinar' });
      return;
    }
    if (!m && !c) return;
    // conta sem foto e nome ainda: completa agora (só quando tenta patrocinar)
    if (!est.perfil?.confirmado) { abrirCadastro().then((ok) => { if (ok) { if (m) abrirMetas(m); else abrirFolha(est.categorias.find((x) => String(x.id) === c)); } }); return; }
    if (m) { abrirMetas(m); return; }
    abrirFolha(est.categorias.find((x) => String(x.id) === c));
  };
}

// Todas as metas numa janela: ativas (das mais perto de completar) e concluídas
const pctMeta = (m) => Math.min(100, (Number(m.arrecadado) / Number(m.valor_meta)) * 100 || 0);
async function abrirMetas(destaque = null) {
  marcar('viu_metas', destaque ? (est.metas.find((x) => String(x.id) === String(destaque))?.titulo || '') : 'botão');
  const m = abrirModal(`<div class="mt-cab"><span class="dd-alca" aria-hidden="true"></span>
      <h3>Metas coletivas</h3><p class="sub">Junte com outras pessoas: quando a meta completa, a gente assiste ao vivo.</p>
      <div class="mt-barra"><div class="mt-abas" role="tablist"></div><div class="mt-filtro"></div></div></div>
    <div class="mt-grade"><p class="mt-carregando">Carregando…</p></div>`, { classe: 'modal-metas' });
  const [todas, apoios] = await Promise.all([api.metas({ todas: true }).catch(() => est.metas), api.apoiadoresMetas?.().catch(() => null)]);
  if (!document.body.contains(m)) return;
  // metas desligadas pelo dono só aparecem se já foram batidas
  const lista = todas.filter((x) => x.ativo !== false || pctMeta(x) >= 100);
  const porMeta = new Map();
  (apoios || []).forEach((a) => { const k = String(a.meta_id); if (!porMeta.has(k)) porMeta.set(k, []); porMeta.get(k).push(a); });
  const ativas = lista.filter((x) => pctMeta(x) < 100).sort((a, b) => pctMeta(b) - pctMeta(a));
  const batidas = lista.filter((x) => pctMeta(x) >= 100);
  const tipos = [...new Set(lista.map((x) => x.midia).filter(Boolean))];
  let aba = destaque && batidas.some((x) => String(x.id) === String(destaque)) ? 'batidas' : 'ativas';
  let tipo = '';
  const nomeTipo = { tv: 'Séries e animes', movie: 'Filmes' };

  const cartao = (x) => {
    const pct = pctMeta(x), batida = pct >= 100;
    const falta = Math.max(0, Number(x.valor_meta) - Number(x.arrecadado));
    const ap = porMeta.get(String(x.id)) || [];
    const n = ap.length || Number(x.apoiadores) || 0;
    const maior = ap[0];
    const fotos = ap.slice(0, 5).map((a) => `<img src="${esc(fotoOu(a.foto_url, a.nome))}" alt="" title="${esc(a.nome || '')}">`).join('');
    return `<article class="mt-card${batida ? ' batida' : ''}${String(x.id) === String(destaque) ? ' mt-destaque' : ''}" data-id="${esc(x.id)}">
      <div class="mt-capa"><span class="mt-fundo" style="background-image:url('${esc(x.imagem_url || 'img/meta.svg')}')"></span>
        <img src="${esc(x.imagem_url || 'img/meta.svg')}" alt="" loading="lazy">
        ${batida ? `<span class="mt-selo">${icone('check')} Meta batida!</span>` : `<span class="mt-pct">${Math.floor(pct)}%</span>`}</div>
      <div class="mt-corpo">
        <h4>${esc(x.titulo)}</h4>
        ${textoMeta(x) ? `<p class="mt-eps">${esc(textoMeta(x))}</p>` : ''}
        <div class="mt-progresso"><span class="mt-trilho"><i style="width:0%" data-pct="${pct}"></i></span>
          <div class="mt-valores"><b>${brl(x.arrecadado)}</b><span>de ${brl(x.valor_meta)}</span></div>
          <small>${batida ? 'Completou! Logo entra na agenda.' : `Faltam <b>${brl(falta)}</b>`}</small></div>
        <div class="mt-apoio">${n ? `<span class="mt-fotos">${fotos}${ap.length > 5 ? `<i>+${ap.length - 5}</i>` : ''}</span>
          <span class="mt-quem">${n} ${n === 1 ? 'apoiador' : 'apoiadores'}${maior ? `<small>${icone('coroa')} Maior apoio: <b>${esc(maior.nome || '')}</b>${maior.total != null ? ` · ${brl(maior.total)}` : ''}</small>` : ''}</span>`
          : '<span class="mt-quem mt-primeiro">Seja a primeira pessoa a apoiar!</span>'}</div>
        ${batida ? '' : `<button class="btn btn-primario mt-contribuir" data-apoiar="${esc(x.id)}">${icone('coracao')} Contribuir</button>`}
      </div></article>`;
  };
  const desenhar = () => {
    $('.mt-abas', m).innerHTML = [['ativas', 'Ativas', ativas.length], ['batidas', 'Concluídas', batidas.length]]
      .map(([id, nome, q]) => `<button role="tab" data-aba-meta="${id}" aria-selected="${aba === id}">${nome}<span>${q}</span></button>`).join('');
    $('.mt-filtro', m).innerHTML = tipos.length > 1 ? ['', ...tipos].map((tp) => `<button data-tipo="${tp}" aria-pressed="${tipo === tp}">${tp ? nomeTipo[tp] || tp : 'Todas'}</button>`).join('') : '';
    const itens = (aba === 'ativas' ? ativas : batidas).filter((x) => !tipo || x.midia === tipo);
    $('.mt-grade', m).innerHTML = itens.length ? itens.map(cartao).join('')
      : `<p class="mt-vazio">${tipo ? 'Nenhuma meta deste tipo aqui.' : aba === 'ativas' ? 'Nenhuma meta aberta agora. Volte em breve!' : 'Nenhuma meta batida ainda. Ajude a completar a primeira!'}</p>`;
    setTimeout(() => m.querySelectorAll('.mt-trilho i').forEach((i) => { i.style.width = i.dataset.pct + '%'; }), 60);
    const alvo = destaque && m.querySelector('.mt-card.mt-destaque');
    if (alvo) alvo.scrollIntoView({ block: 'nearest' });
  };
  m.addEventListener('click', (e) => {
    const a = e.target.closest('[data-aba-meta]'); if (a) { aba = a.dataset.abaMeta; destaque = null; desenhar(); return; }
    const f = e.target.closest('[data-tipo]'); if (f) { tipo = f.dataset.tipo; destaque = null; desenhar(); return; }
    const b = e.target.closest('[data-apoiar]');
    if (b) abrirApoioMeta(lista.find((x) => String(x.id) === b.dataset.apoiar));
  });
  desenhar();
}

function abrirApoioMeta(meta) {
  marcar('abriu_meta', meta.titulo);
  const minimo = Number(meta.valor_minimo || 1);
  let valor = Math.max(10, minimo);
  const m = abrirModal(`
    <h3>${esc(meta.titulo)}</h3>${textoMeta(meta) ? `<p class="meta-eps-modal">${esc(textoMeta(meta))}</p>` : ''}
    <p class="sub">Qualquer valor a partir de ${brl(minimo)} ajuda a bater a meta.</p>
    <label class="rotulo">Valor</label>
    <div class="valores-rapidos">${[5, 10, 20, 50, 100].filter((v) => v >= minimo).map((v) => `<button type="button" data-v="${v}">${brl(v)}</button>`).join('')}</div>
    <div class="campo-valor"><span>R$</span><input class="campo" id="mv-valor" inputmode="decimal" value="${valor.toFixed(2).replace('.', ',')}"></div>
    <label class="rotulo" for="mv-msg" style="margin-top:16px">Mensagem (opcional)</label>
    <textarea class="campo" id="mv-msg" maxlength="300" placeholder="Escreva algo para a gente"></textarea>
    <div class="modal-acoes"><button class="btn btn-primario btn-grande" id="mv-ok">Apoiar com ${brl(valor)}</button>
      <div class="pagamento-info"><span>${icone('pix')} PIX</span><span>${icone('cartao')} Cartão</span><span>${icone('cadeado')} Mercado Pago</span></div></div>`);
  const entrada = $('#mv-valor', m);
  const botao = $('#mv-ok', m);
  const ler = () => Number(entrada.value.replace(/\./g, '').replace(',', '.')) || 0;
  const atualizar = () => {
    valor = ler();
    botao.innerHTML = `Apoiar com ${brl(valor)}`;
    m.querySelectorAll('[data-v]').forEach((b) => b.setAttribute('aria-pressed', String(Number(b.dataset.v) === valor)));
  };
  m.querySelector('.valores-rapidos').onclick = (e) => {
    const v = e.target.closest('[data-v]')?.dataset.v;
    if (v) { entrada.value = Number(v).toFixed(2).replace('.', ','); atualizar(); }
  };
  entrada.oninput = atualizar;
  atualizar();
  botao.onclick = () => {
    if (!(valor >= minimo)) { aviso(`O valor mínimo é ${brl(minimo)}.`, 'erro'); return; }
    patrocinar({ meta_id: meta.id, valor, mensagem: $('#mv-msg', m).value.trim() },
      { titulo: meta.titulo, imagem: meta.imagem_url, detalhe: 'Meta coletiva', valor });
  };
}

// =====================================================================
//  Tabela de preços
// =====================================================================
const menorPreco = (c) => Math.min(...(c.opcoes || []).map((o) => Number(o.valor)));

// =====================================================================
//  Calendário
// =====================================================================
function intervaloVisivel() {
  const r = est.ref;
  if (est.vista === 'semana') { const i = inicioSemana(r); return [i, somaDias(i, 6)]; }
  if (est.vista === 'mes') {
    const i = inicioSemana(new Date(r.getFullYear(), r.getMonth(), 1));
    return [i, somaDias(i, 41)];
  }
  return [new Date(r.getFullYear(), 0, 1), new Date(r.getFullYear(), 11, 31)];
}

async function carregarIntervalo(de, ate) {
  const [disp, ag] = await Promise.all([api.disponibilidade(ymd(de), ymd(ate)), api.agenda(ymd(de), ymd(ate))]);
  for (let d = new Date(de); d <= ate; d = somaDias(d, 1)) {
    for (const p of PERIODOS) { est.disp.delete(chave(ymd(d), p.id)); est.ocup.delete(chave(ymd(d), p.id)); }
  }
  est.lim ||= new Map();
  disp.forEach((x) => { est.disp.add(chave(x.data, x.periodo)); est.lim.set(chave(x.data, x.periodo), x); });
  ag.forEach((x) => { const k = chave(x.data, x.periodo); if (!est.ocup.has(k)) est.ocup.set(k, []); est.ocup.get(k).push(x); });
  // todos os patrocínios pagos de cada dia (um dia pode ter vários, até no mesmo período)
  est.porDia ||= new Map();
  for (let d = new Date(de); d <= ate; d = somaDias(d, 1)) est.porDia.delete(ymd(d));
  const ordemP = Object.fromEntries(PERIODOS.map((p, i) => [p.id, i]));
  ag.filter((x) => x.status === 'pago').sort((a, b) => ordemP[a.periodo] - ordemP[b.periodo]).forEach((x) => {
    if (!est.porDia.has(x.data)) est.porDia.set(x.data, []);
    est.porDia.get(x.data).push(x);
  });
}

// Cada período liberado recebe um patrocínio (sem tempo por período; ver js/tempo.js)
const itensSlot = (d, p) => est.ocup.get(chave(d, p)) || [];
function situacaoSlot(d, p) {
  const k = chave(d, p);
  return situacao({ site: est.site, disp: est.disp.has(k) ? (est.lim?.get(k) || {}) : null, itens: itensSlot(d, p), passado: d < hoje() });
}
function estadoSlot(d, p) {
  const s = situacaoSlot(d, p);
  if (s.livre) return 'livre';
  if (s.pagos) return 'ocupado';
  if (s.n) return 'reservado';
  return d < hoje() ? 'passado' : 'bloqueado';
}
// barrinha de ocupação do período (só quando ele tem tempo definido)
function barra(s) {
  if (s.cap == null || !s.cap) return '';
  const pct = Math.min(100, Math.round((s.usado / s.cap) * 100));
  return `<span class="p-barra" role="img" aria-label="${textoTempo(Math.min(s.usado, s.cap))} de ${textoTempo(s.cap)} já pedidos"><i style="width:${pct}%"></i></span>`;
}
const NA_PER = { manha: 'de manhã', tarde: 'à tarde', noite: 'à noite' };
function resumoDia(d) {
  const sits = PERIODOS.map((p) => situacaoSlot(d, p.id));
  const st = PERIODOS.map((p) => estadoSlot(d, p.id));
  const livres = sits.filter((x) => x.livre);
  return {
    st, sits,
    livre: livres.length > 0,
    ocupado: st.some((x) => x === 'ocupado' || x === 'reservado') || sits.some((x) => x.pagos > 0),
    nLivres: livres.length,
    // tempo livre somado (null se algum período livre não tem tempo definido)
    tempoLivre: livres.length && livres.every((x) => x.restante != null) ? livres.reduce((a, x) => a + x.restante, 0) : null,
  };
}
// "4h10 livre"; com mais de um período livre, por período: "T 1h30 · N 4h10"
function textoLivre(r) {
  const livres = PERIODOS.map((p, i) => ({ p, x: r.sits[i] })).filter(({ x }) => x.livre);
  if (livres.length > 1 && livres.some(({ x }) => x.restante != null)) {
    return livres.map(({ p, x }) => `${p.nome[0]} ${x.restante != null ? textoTempo(x.restante) : 'livre'}`).join(' · ');
  }
  if (livres.length === 1 && livres[0].x.restante != null) return `${textoTempo(livres[0].x.restante)} livre`;
  return `${r.nLivres} livre${r.nLivres > 1 ? 's' : ''}`;
}
// versão curta para célula pequena: o maior tempo livre do dia
function textoLivreCurto(r) {
  const ts = r.sits.filter((x) => x.livre && x.restante != null).map((x) => x.restante);
  return ts.length ? textoTempo(Math.max(...ts)) : `${r.nLivres} livre${r.nLivres > 1 ? 's' : ''}`;
}
// o que já foi pedido no período: "2 ep (50 min), Interestelar (2h49)"
function textoPedidos(itens) {
  return itens.map((x) => {
    const c = est.categorias?.find((k) => k.nome === x.categoria_nome);
    const q = Number(x.quantidade) || 1;
    const nome = c?.usa_quantidade || q > 1 ? `${q} ep` : (x.status === 'pago' ? (x.titulo || x.categoria_nome || 'pedido') : 'reserva');
    return `${nome}${Number(x.minutos) > 0 ? ` (${textoTempo(Number(x.minutos))})` : ''}`;
  }).join(', ');
}
// o que cabe no tempo que sobra: "cabe um filme de até 4h10" / "cabem até 10 ep. (25 min)"
function textoCabe(restante, c = est.categoria) {
  if (restante == null) return '';
  const filme = `um filme de até ${textoTempo(restante)}`;
  if (!c) { const n = Math.floor(restante / 25); return `cabe ${filme}${n >= 1 ? ` ou até ${n} ep. de anime` : ''}`; }
  if (c.usa_quantidade) {
    const m = minutosPorItem({ opcao: c.opcoes?.[0] || {}, tipo: tipoCatalogo(c) });
    const n = Math.floor(restante / m);
    return n >= 1 ? `cabe${n > 1 ? 'm' : ''} até ${n} ep. de ${textoTempo(m)}` : 'não cabe nem 1 episódio';
  }
  return tipoCatalogo(c) === 'filme' ? `cabe ${filme}` : `cabe até ${textoTempo(restante)}`;
}
// resumo de um período: "Noite: 5h no total · já pedido: 2 ep (50 min) · livre: 4h10"
function textoSituacao(nome, s, itens) {
  const partes = [];
  if (s.cap != null) partes.push(`${textoTempo(s.cap)} no total`);
  if (itens.length) partes.push(`já pedido: ${textoPedidos(itens)}`);
  if (s.livre) partes.push(s.restante != null ? `livre: ${textoTempo(s.restante)}` : 'livre');
  else if (s.pagos) partes.push(s.cap != null ? 'sem tempo livre' : 'patrocinado');
  return `${nome}: ${partes.join(' · ')}`;
}
// dica do dia (passar o mouse): uma linha por período
function dicaDia(d, r) {
  return PERIODOS.map((p, i) => {
    const x = r.sits[i];
    if (!x.livre && !x.n) return '';
    const linha = textoSituacao(p.nome, x, itensSlot(d, p.id));
    return x.livre && x.restante != null ? `${linha} (${textoCabe(x.restante)})` : linha;
  }).filter(Boolean).join('\n');
}

let renderId = 0;
async function renderCalendario() {
  const meu = ++renderId;
  document.querySelectorAll('.abas button').forEach((b) =>
    b.setAttribute('aria-selected', String(b.dataset.vista === est.vista)));
  const [de, ate] = intervaloVisivel();
  const r = est.ref;
  if (est.vista === 'semana') {
    const mesmo = de.getMonth() === ate.getMonth();
    $('#cal-rotulo').textContent = `${de.getDate()}${mesmo ? '' : ' ' + MESES[de.getMonth()].slice(0, 3).toLowerCase()} – ${ate.getDate()} ${MESES[ate.getMonth()].slice(0, 3).toLowerCase()} ${ate.getFullYear()}`;
  } else if (est.vista === 'mes') $('#cal-rotulo').textContent = `${MESES[r.getMonth()]} ${r.getFullYear()}`;
  else $('#cal-rotulo').textContent = String(r.getFullYear());

  await carregarIntervalo(de, ate);
  if (meu !== renderId) return;
  pintarCalendario();
  if (est.dia) renderPainelDia();
}
function pintarCalendario() {
  const [de] = intervaloVisivel();
  const corpo = $('#cal-corpo');
  $('#folha').dataset.vista = est.vista;
  if (est.vista === 'semana') { corpo.innerHTML = htmlSemana(de); requestAnimationFrame(caberSemana); }
  else if (est.vista === 'mes') { corpo.innerHTML = htmlMes(de); requestAnimationFrame(caberResumos); }
  else corpo.innerHTML = htmlAno();
}
// texto longo da célula ("M livre · T livre · N 5h") que não cabe na largura: usa o curto ("5h")
function caberResumos() {
  document.querySelectorAll('#cal-corpo .cm-dia .resumo').forEach((r) => {
    r.classList.remove('so-curto');
    const l = r.querySelector('.r-longo');
    if (l && l.offsetWidth && l.offsetWidth > r.clientWidth + 1) r.classList.add('so-curto');
  });
}
window.addEventListener('resize', () => { clearTimeout(caberResumos.t); caberResumos.t = setTimeout(() => { caberResumos(); caberSemana(); }, 120); });

// Semana: o título do patrocínio fica numa linha só; se não couber, o texto corre devagar
// de um lado para o outro (letreiro), mostrando o nome inteiro sem cortar com "…".
function correrTitulos(raiz = document) {
  raiz.querySelectorAll('.cal-semana .slot.ocupado .st').forEach((st) => {
    const ct = st.querySelector('.troca-txt > span.ativo .ct') || st.querySelector(':scope > .ct');
    st.querySelectorAll('.ct').forEach((x) => { if (x !== ct) x.classList.remove('correndo'); });
    if (!ct) return;
    const falta = ct.scrollWidth - st.clientWidth;
    if (falta > 2) {
      ct.style.setProperty('--corre', `-${falta + 4}px`);
      ct.style.setProperty('--dur', `${Math.max(3, (falta + 4) / 22 + 2.4).toFixed(1)}s`);
      ct.classList.add('correndo');
    } else ct.classList.remove('correndo');
  });
}
function caberSemana() {
  // horário livre sem espaço: tira o "N patrocínios" de baixo
  document.querySelectorAll('#cal-corpo .cal-semana .slot.livre').forEach((c) => {
    const ex = c.querySelector('.st-extra'); if (!ex) return;
    ex.hidden = false;
    if (c.scrollHeight > c.clientHeight + 1) ex.hidden = true;
  });
  correrTitulos();
}

// ---------- Faixa de capas: embaixo do calendário, cada capa na coluna do seu dia ----------
const segundaDe = (d) => ymd(inicioSemana(deYmd(d)));
const capaDe = (o) => o.capa_url || o.categoria_imagem || 'img/categorias/filme.svg';
function pagosDoDia(d) {
  return est.porDia?.get(d) || [];
}
// Que semana a faixa mostra: a escolhida; senão a do dia aberto, a de hoje ou a 1ª com patrocínio
function semanaDaFaixa(escolhida, dias) {
  if (escolhida && dias.some((d) => segundaDe(d) === escolhida)) return escolhida;
  const h = hoje();
  if (est.dia && dias.includes(est.dia)) return segundaDe(est.dia);
  const futura = dias.find((d) => d >= h && pagosDoDia(d).length);
  if (futura) return segundaDe(futura);
  if (dias.includes(h)) return segundaDe(h);
  const qualquer = dias.find((d) => pagosDoDia(d).length);
  return segundaDe(qualquer || dias[0]);
}
function htmlFaixa(segunda, { mesDoDia = null, mini = false } = {}) {
  const ini = deYmd(segunda);
  let algum = false;
  const cel = [];
  for (let i = 0; i < 7; i++) {
    const d = ymd(somaDias(ini, i));
    const fora = mesDoDia != null && deYmd(d).getMonth() !== mesDoDia;
    const itens = fora ? [] : pagosDoDia(d);
    if (!itens.length) {
      // sem patrocínio: marcador discreto ("livre" se dá para patrocinar, senão só um pontinho)
      const livre = !fora && d >= hoje() && PERIODOS.some((p) => estadoSlot(d, p.id) === 'livre');
      cel.push(fora ? '<span class="fc-vazio fora"></span>'
        : livre ? `<button type="button" class="fc-vazio fc-livre" data-dia="${d}" title="${esc(fmtDia(d))}: tem horário livre" aria-label="${esc(fmtDia(d))}: tem horário livre"><i></i>${mini ? '' : '<small>livre</small>'}</button>`
        : '<span class="fc-vazio" aria-hidden="true"><i></i></span>');
      continue;
    }
    algum = true;
    cel.push(htmlCapaTroca(d, itens, mini));
  }
  const fim = somaDias(ini, 6);
  const rot = `${ini.getDate()}${ini.getMonth() !== fim.getMonth() ? ' ' + MESES[ini.getMonth()].slice(0, 3).toLowerCase() : ''} a ${fim.getDate()} ${MESES[fim.getMonth()].slice(0, 3).toLowerCase()}`;
  return `<div class="faixa-capas${mini ? ' mini' : ''}">${mini ? '' : `<div class="fc-titulo">${icone('estrela')} Patrocinados de ${rot}${algum ? '' : ' <small>· nenhum ainda</small>'}</div>`}
    <div class="fc-grade">${cel.join('')}</div></div>`;
}

function htmlSlot(d, p) {
  const st = estadoSlot(d, p.id);
  const s = situacaoSlot(d, p.id);
  const pagos = itensSlot(d, p.id).filter((x) => x.status === 'pago');
  const n = pagos.length;
  const sel = est.dia === d && est.periodo === p.id ? ' selecionado' : '';
  const per = `<span class="per">${icone(p.icone)} ${p.nome}</span>`;
  // capas dos patrocínios do período: trocam sozinhas quando são várias (como no pódio)
  const capas = n ? `<span class="slot-capas">${pagos.map((o, k) => `<img class="${k === 0 ? 'ativo' : ''}" src="${esc(capaDe(o))}" alt="" loading="lazy">`).join('')}</span>` : '';
  const troca = n > 1 ? ` troca" data-n="${n}` : '';
  if (st === 'livre') {
    const tempo = s.restante != null ? `${textoTempo(s.restante)} livre` : 'Livre';
    return `<button class="slot livre${n ? ' com-patro' : ''}${sel}${troca}" data-dia="${d}" data-per="${p.id}" aria-label="${p.nome} de ${fmtDia(d)}: ${tempo}" title="${esc(textoSituacao(p.nome, s, itensSlot(d, p.id)) + (s.restante != null ? ` (${textoCabe(s.restante)})` : ''))}">${capas}${per}<span class="st">${tempo}</span>${n ? `<span class="st-extra">${n} patrocínio${n > 1 ? 's' : ''}</span>` : ''}</button>`;
  }
  if (st === 'ocupado') {
    const titulos = n > 1 ? `<span class="troca-txt">${pagos.map((o, k) => `<span class="${k === 0 ? 'ativo' : ''}"><b class="ct">${esc(o.titulo)}</b></span>`).join('')}</span>` : `<b class="ct">${esc(pagos[0]?.titulo || '')}</b>`;
    return `<button class="slot ocupado${troca}" data-capa-dia="${d}" data-capa-per="${p.id}" title="${esc(pagos.map((o) => `${o.titulo} · por ${o.patrocinador_nome || ''}`).join(' | '))}">${capas}${per}<span class="st">${titulos}</span>${n > 1 ? `<span class="fc-cont"><b>1</b>/${n}</span>` : ''}</button>`;
  }
  if (st === 'reservado') return `<div class="slot reservado">${per}<span class="st">Reservado</span></div>`;
  return `<div class="slot ${st}">${per}<span class="st">${st === 'passado' ? '—' : 'Indisponível'}</span></div>`;
}

function htmlSemana(ini) {
  const h = hoje();
  let html = '<div class="cal-semana">';
  for (let i = 0; i < 7; i++) {
    const d = ymd(somaDias(ini, i));
    html += `<div class="cs-dia ${d === h ? 'hoje' : ''}"><div class="cs-cab"><span>${DIAS_CURTOS[i]}</span><b>${deYmd(d).getDate()}</b></div>
      ${PERIODOS.map((p) => htmlSlot(d, p)).join('')}</div>`;
  }
  return html + '</div>';
}

function htmlMes(ini) {
  const mes = est.ref.getMonth();
  const h = hoje();
  const diasDoMes = [];
  for (let i = 0; i < 42; i++) { const dt = somaDias(ini, i); if (dt.getMonth() === mes) diasDoMes.push(ymd(dt)); }
  est.faixaMes = semanaDaFaixa(est.faixaMes, diasDoMes);
  const linhas = somaDias(ini, 35).getMonth() === mes ? 6 : 5;
  let html = `<div class="cal-mes" style="--linhas:${linhas}">` + DIAS_CURTOS.map((d) => `<div class="dsem">${d}</div>`).join('');
  for (let i = 0; i < 42; i++) {
    const dt = somaDias(ini, i);
    if (i === 35 && dt.getMonth() !== mes) break; // não mostra a 6ª linha se ela for toda do mês seguinte
    const d = ymd(dt);
    const r = resumoDia(d);
    const fora = dt.getMonth() !== mes;
    const clicavel = (r.livre || r.ocupado) && !fora;
    const classes = ['cm-dia', fora && 'fora', d === h && 'hoje', r.livre && !fora && 'tem-livre',
      !r.livre && r.ocupado && !fora && 'so-ocupado', est.dia === d && 'selecionado', !fora && !clicavel && 'inativo',
      segundaDe(d) === est.faixaMes && 'na-faixa'].filter(Boolean).join(' ');
    // bolinha meio roxa, meio verde: período com patrocínio e ainda com tempo livre
    const pontos = r.st.map((x, i) => (['livre', 'ocupado', 'reservado'].includes(x) ? `<i class="ponto ${x}${x === 'livre' && r.sits[i].pagos ? ' parcial' : ''}"></i>` : '')).join('');
    const dica = !fora && (r.livre || r.ocupado) ? `\n${dicaDia(d, r)}` : '';
    const longo = r.livre ? textoLivre(r) : 'Patrocinado';
    const curto = r.livre ? textoLivreCurto(r) : 'Patroc.';
    html += `<button class="${classes}" data-dia="${d}" ${fora ? 'disabled' : ''} title="${esc(fmtDia(d) + dica)}" aria-label="${fmtDia(d)}${r.livre ? ', tem horário livre' : ''}">
      <span class="num">${dt.getDate()}</span>
      ${!fora && (r.livre || r.ocupado) ? `<span class="resumo${r.livre && r.ocupado ? ' misto' : ''}"><span class="r-longo">${esc(longo)}</span><span class="r-curto">${esc(curto)}</span></span>` : ''}
      <span class="pontos">${fora ? '' : pontos}</span></button>`;
  }
  return html + '</div>' + htmlFaixa(est.faixaMes, { mesDoDia: mes });
}

function htmlAno() {
  const ano = est.ref.getFullYear();
  const h = hoje();
  let html = '<div class="cal-ano">';
  for (let m = 0; m < 12; m++) {
    const primeiro = new Date(ano, m, 1);
    const vazios = (primeiro.getDay() + 6) % 7;
    const dias = new Date(ano, m + 1, 0).getDate();
    let livres = 0;
    let grade = DIAS_CURTOS.map((d) => `<span class="dsem">${d[0]}</span>`).join('') + '<span></span>'.repeat(vazios);
    const diasM = Array.from({ length: dias }, (_, i) => ymd(new Date(ano, m, i + 1)));
    const temCapa = diasM.some((d) => pagosDoDia(d).length);
    est.faixaAno ||= {};
    const chaveM = `${ano}-${m}`;
    const semanaM = temCapa ? (est.faixaAno[chaveM] = semanaDaFaixa(est.faixaAno[chaveM], diasM)) : null;
    for (let n = 1; n <= dias; n++) {
      const d = ymd(new Date(ano, m, n));
      const r = resumoDia(d);
      if (r.livre) livres++;
      const cls = [r.livre && 'tem-livre', r.livre && r.ocupado && 'misto', !r.livre && r.ocupado && 'so-ocupado', d === h && 'hoje', !(r.livre || r.ocupado) && 'inativo',
        semanaM && segundaDe(d) === semanaM && 'na-faixa'].filter(Boolean).join(' ');
      grade += `<button class="${cls}" data-dia="${d}" data-mes-faixa="${chaveM}"${r.livre || r.ocupado ? ` title="${esc(fmtDia(d))} · ${esc(dicaDia(d, r))}"` : ''}>${n}</button>`;
    }
    const capas = semanaM ? htmlFaixa(semanaM, { mesDoDia: m, mini: true }) : '';
    html += `<div class="ca-mes"><h4><button data-mes="${m}">${MESES[m]}</button>${livres ? `<small>${livres} dia${livres > 1 ? 's' : ''} livre${livres > 1 ? 's' : ''}</small>` : ''}</h4><div class="ca-grade">${grade}</div>${capas}</div>`;
  }
  return html + '</div>';
}

const NOME_VISTA = { semana: 'Semana', mes: 'Mês', ano: 'Ano' };
const diaCurto = (d) => { const x = deYmd(d); return `${String(x.getDate()).padStart(2, '0')}/${String(x.getMonth() + 1).padStart(2, '0')}`; };
// Registro geral do calendário: todo clique/toque de verdade (não os automáticos) dentro da
// janela do calendário e dos detalhes do dia. Os cliques que já têm registro próprio
// (vista, setas, dia, mês, período, capa, Patrocinar) não são contados de novo aqui.
const JA_REGISTRADOS = '.abas [data-vista], #cal-ant, #cal-prox, #cal-hoje, #cal-corpo [data-mes], #cal-corpo [data-capa-dia], #cal-corpo [data-dia], .fp-enviar, .pd-periodos [data-per], .dd-patrocinar';
function textoDoClique(el) {
  const limpo = (t) => String(t || '').replace(/\s+/g, ' ').trim();
  let t = limpo(el.getAttribute('aria-label') || el.getAttribute('title'));
  if (!t && el.labels?.[0]) t = limpo(el.labels[0].textContent);
  // texto visível: só a 1ª linha (ex.: "Animes" em vez de "Animes a partir de R$ 5,00…")
  if (!t) t = limpo(String(el.innerText || el.textContent || '').split('\n').map((x) => x.trim()).find(Boolean));
  if (!t) t = limpo(el.getAttribute('placeholder') || el.getAttribute('name') || el.id);
  if (!t) return '';
  if (t.length > 40) t = t.slice(0, 40).replace(/\s+\S*$/, ''); // corta numa palavra inteira
  return t;
}
function registrarCliquesCalendario() {
  document.addEventListener('click', (e) => {
    if (!e.isTrusted) return; // só clique/toque de verdade
    const folha = $('#folha');
    const naFolha = folha && !folha.hidden && folha.contains(e.target);
    const noDia = e.target.closest?.('.modal-dia');
    if (!naFolha && !noDia) return;
    const el = e.target.closest('button, a, [role="button"], input, select, textarea, label, summary');
    if (!el || el.closest(JA_REGISTRADOS)) return;
    const txt = textoDoClique(el);
    if (!txt) return;
    const onde = noDia ? 'Detalhes do dia' : folha.dataset.passo === 'dia' ? 'Dia escolhido' : NOME_VISTA[est.vista] || '';
    marcar('cal_clique', `${onde} · ${txt}`);
  }, true);
}
function ligarCalendario() {
  registrarCliquesCalendario();
  document.querySelector('.abas').onclick = (e) => {
    const v = e.target.closest('[data-vista]')?.dataset.vista;
    if (v && v !== est.vista) { est.vista = v; marcar('cal_vista', NOME_VISTA[v]); if (est.dia) est.ref = deYmd(est.dia); renderCalendario(); }
  };
  $('#cal-ant').innerHTML = icone('esquerda');
  $('#cal-prox').innerHTML = icone('direita');
  const mover = (n) => {
    const r = est.ref;
    if (est.vista === 'semana') est.ref = somaDias(r, 7 * n);
    else if (est.vista === 'mes') est.ref = new Date(r.getFullYear(), r.getMonth() + n, 1);
    else est.ref = new Date(r.getFullYear() + n, 0, 1);
    renderCalendario();
    marcar('cal_navegou', `${n < 0 ? '‹ anterior' : 'próximo ›'} · ${NOME_VISTA[est.vista]} · ${$('#cal-rotulo')?.textContent || ''}`);
  };
  $('#cal-ant').onclick = () => mover(-1);
  $('#cal-prox').onclick = () => mover(1);
  $('#cal-hoje').onclick = () => { est.ref = new Date(); renderCalendario(); marcar('cal_navegou', `Hoje · ${NOME_VISTA[est.vista]}`); };
  $('#cal-corpo').onclick = (e) => {
    const mes = e.target.closest('[data-mes]');
    if (mes) { marcar('cal_mes', `${MESES[Number(mes.dataset.mes)]} ${est.ref.getFullYear()}`); est.vista = 'mes'; est.ref = new Date(est.ref.getFullYear(), Number(mes.dataset.mes), 1); renderCalendario(); return; }
    const capa = e.target.closest('[data-capa-dia]');
    if (capa) {
      // abre os detalhes já mostrando o item que estava na capa
      const itens = pagosDoDia(capa.dataset.capaDia);
      const doPer = capa.dataset.capaPer ? itens.filter((x) => x.periodo === capa.dataset.capaPer) : null;
      const foco = doPer ? itens.indexOf(doPer[Number(capa.dataset.i || 0)] || doPer[0]) : Number(capa.dataset.i || 0);
      if (capa.closest('.faixa-capas')) {
        // capa da faixa de baixo ("Patrocinados de … a …"): guarda também qual título estava na capa
        const tit = itens[foco]?.titulo || itens[0]?.titulo || '';
        marcar('cal_faixa', `${NOME_VISTA[est.vista]} · ${diaCurto(capa.dataset.capaDia)} · ${tit}`);
      } else marcar('cal_capa', `${diaCurto(capa.dataset.capaDia)} · ${NOME_VISTA[est.vista]}`);
      abrirDetalhesDia(capa.dataset.capaDia, foco);
      return;
    }
    const b = e.target.closest('[data-dia]');
    if (!b || b.disabled) return;
    const d = b.dataset.dia;
    if (b.dataset.per) marcar('cal_periodo', `${nomePeriodo(b.dataset.per)} · ${diaCurto(d)}`);
    else marcar('cal_dia', `${diaCurto(d)} · ${NOME_VISTA[est.vista]}`);
    // tocar num dia de outra semana: a faixa de capas passa a mostrar aquela semana
    if (est.vista === 'mes' && segundaDe(d) !== est.faixaMes) { est.faixaMes = segundaDe(d); trocarFaixa(); return; }
    if (est.vista === 'ano' && b.dataset.mesFaixa && est.faixaAno?.[b.dataset.mesFaixa] && segundaDe(d) !== est.faixaAno[b.dataset.mesFaixa]) {
      est.faixaAno[b.dataset.mesFaixa] = segundaDe(d); trocarFaixa(); return;
    }
    if (b.classList.contains('inativo')) return;
    if (est.vista === 'ano') { est.vista = 'mes'; est.ref = deYmd(d); est.faixaMes = segundaDe(d); }
    escolherDia(d, b.dataset.per || null);
  };
}

// Capa de um dia: se o dia tem vários patrocínios, as capas trocam sozinhas (como no pódio)
function htmlCapaTroca(d, itens, mini = false) {
  const n = itens.length;
  const nomes = itens.map((x) => x.titulo).join(', ');
  return `<button class="fc-capa${n > 1 ? ' troca' : ''}" data-capa-dia="${d}" ${n > 1 ? `data-n="${n}"` : ''} aria-label="${esc(fmtDia(d))}: ${esc(nomes)}. Ver detalhes do dia">
    <span class="fc-pilha">${itens.map((o, k) => `<img class="${k === 0 ? 'ativo' : ''}" src="${esc(capaDe(o))}" alt="" loading="lazy">`).join('')}</span>
    ${n > 1 ? (mini ? `<span class="fc-cont mini">${n}</span>` : `<span class="fc-cont"><b>1</b>/${n}</span>`) : ''}</button>`;
}
// Um relógio só para todas as capas que trocam; cada uma no seu ritmo, pausa com o mouse em cima
let relogioTroca = null;
function ligarTrocas() {
  if (relogioTroca) return;
  const reduzir = matchMedia('(prefers-reduced-motion: reduce)');
  let tique = 0;
  relogioTroca = setInterval(() => {
    if (document.hidden || reduzir.matches) return;
    tique++;
    document.querySelectorAll('.troca[data-n]').forEach((el, k) => {
      if (el.matches(':hover') || el.matches(':focus-visible')) return;
      const ritmo = 11 + (k % 3) * 2; // cerca de 2,8 a 3,8 s
      if ((tique + k * 3) % ritmo) return;
      const n = Number(el.dataset.n);
      const atual = (Number(el.dataset.i || 0) + 1) % n;
      el.dataset.i = atual;
      el.querySelectorAll('.fc-pilha img, .slot-capas img, .troca-txt > span').forEach((im) => im.classList.toggle('ativo', [...im.parentElement.children].indexOf(im) === atual));
      if (el.querySelector('.troca-txt')) correrTitulos(el);
      const b = el.querySelector('.fc-cont b'); if (b) b.textContent = atual + 1;
    });
  }, 250);
}

// Detalhes de um dia: todos os patrocínios (capa, título, episódios, quem patrocinou e o período)
async function abrirDetalhesDia(d, foco = -1, { lista = false } = {}) {
  if (!est.porDia?.has(d)) { try { await carregarIntervalo(deYmd(d), deYmd(d)); } catch { /* mostra o que tiver */ } }
  const itens = pagosDoDia(d);
  // tocou numa capa: abre direto o patrocínio em tela grande
  if (foco >= 0 && !lista && itens[foco]) { abrirItem(d, foco); return; }
  marcar('viu_dia', fmtDia(d, { weekday: 'short', day: '2-digit', month: '2-digit' }));
  const livre = d >= hoje() && PERIODOS.some((p) => estadoSlot(d, p.id) === 'livre');
  const m = abrirModal(`<div class="dd-cab"><span class="dd-alca" aria-hidden="true"></span>
      <h3>${esc(fmtDia(d, { weekday: 'long', day: 'numeric', month: 'long' }))}</h3>
      <p class="sub">${itens.length ? `${itens.length} ${itens.length === 1 ? 'patrocínio' : 'patrocínios'} neste dia` : 'Nenhum patrocínio neste dia.'}</p></div>
    <ul class="dd-lista">${itens.map((o, k) => {
      const per = PERIODOS.find((p) => p.id === o.periodo);
      return `<li${k === foco ? ' class="dd-foco"' : ''} data-item="${k}" role="button" tabindex="0" aria-label="Ver ${esc(o.titulo || '')} em tela grande"><img class="dd-capa" src="${esc(capaDe(o))}" alt="" loading="lazy">
        <div class="dd-info"><span class="dd-per">${icone(per?.icone || 'lua')} ${esc(per?.nome || '')}</span>
          <b>${esc(o.titulo || o.categoria_nome || '')}</b>
          <small>${esc(o.categoria_nome || '')}${textoEps(o) ? ` · ${esc(textoEps(o))}` : ''}</small>
          <span class="dd-quem"><img src="${esc(fotoOu(o.patrocinador_foto, o.patrocinador_nome))}" alt="">por <b>${esc(o.patrocinador_nome || 'Anônimo')}</b></span></div></li>`;
    }).join('')}</ul>
    ${livre ? '<button class="btn btn-primario btn-grande dd-patrocinar">Patrocinar neste dia</button>' : ''}`, { classe: 'modal-dia' });
  m.querySelector('.dd-foco')?.scrollIntoView({ block: 'nearest' });
  m.querySelectorAll('[data-item]').forEach((li) => {
    const abrir = () => abrirItem(d, Number(li.dataset.item), { daLista: true });
    li.onclick = abrir;
    li.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); abrir(); } };
  });
  m.querySelector('.dd-patrocinar')?.addEventListener('click', () => {
    marcar('cal_patrocinar', `${diaCurto(d)} · detalhes do dia`);
    fecharModal();
    if ($('#folha').hidden) abrirFolha();
    if (est.vista === 'ano') { est.vista = 'mes'; est.ref = deYmd(d); }
    escolherDia(d);
  });
}

// =====================================================================
//  Um patrocínio em tela grande: capa grande, duração enorme no meio, quem patrocinou,
//  busca no Google/TMDB e, para quem patrocinou, trocar o título (até o dia anterior)
// =====================================================================
const NOME_TIPO = { filme: 'filme', serie: 'série', anime: 'anime', desenho: 'desenho', dorama: 'dorama' };
// capa em boa qualidade (TMDB w780); outras imagens ficam como estão
const capaGrande = (o) => capaDe(o).replace(/(image\.tmdb\.org\/t\/p\/)w\d+\//, '$1w780/');
// só o nome da obra (sem "ep. 5 a 8", "T2"…), para pesquisar
const tituloBusca = (t) => String(t || '').replace(/\s+(ep\.?|eps\.?|epis[oó]dios?)\s.*$/i, '').replace(/\s+T\d+(\s.*)?$/i, '').trim();
const ehEpisodio = (o) => !!(Number(o.ep_inicio) || Number(o.quantidade) > 1 || /anime|s[eé]rie|desenho|dorama/i.test(o.categoria_nome || ''));
function tempoGrande(o) {
  const min = Number(o.minutos) || 0;
  const q = Math.max(1, Number(o.quantidade) || 1);
  if (ehEpisodio(o) && tipoCatalogo({ nome: o.categoria_nome })) return min ? `${q} ep · ${textoTempo(min)}` : `${q} ep`;
  return min ? textoTempo(min) : '';
}
// até quando dá para trocar: meia-noite (Brasília) do dia da live, menos as horas que o dono definiu
const prazoTroca = (data) => Date.parse(`${data}T00:00:00-03:00`) - (Number(est.site?.troca_horas_antes) || 0) * 3600e3;
const podeTrocar = (o) => est.site?.troca_ativa !== false && !!o?.data && Date.now() < prazoTroca(o.data);
function textoPrazo(data) {
  const t = new Date(prazoTroca(data) - 60e3);
  return `${fmtDia(ymd(t), { weekday: 'short', day: '2-digit', month: '2-digit' })} às ${t.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' })}`;
}
// meus patrocínios pagos (para mostrar o botão Trocar só para quem patrocinou)
async function meusPagos(forcar = false) {
  if (!est.usuario) return new Map();
  if (!forcar && est.meusCache && Date.now() - est.meusCache.t < 60e3 && est.meusCache.u === est.usuario.id) return est.meusCache.m;
  const lista = await api.meusPatrocinios().catch(() => []);
  const m = new Map(lista.filter((p) => p.status === 'pago').map((p) => [String(p.id), p]));
  est.meusCache = { t: Date.now(), u: est.usuario.id, m };
  return m;
}

async function abrirItem(d, k = 0, { daLista = false } = {}) {
  if (!est.porDia?.has(d)) { try { await carregarIntervalo(deYmd(d), deYmd(d)); } catch { /* mostra o que tiver */ } }
  const itens = pagosDoDia(d);
  if (!itens.length) { abrirDetalhesDia(d); return; }
  let i = Math.min(Math.max(0, k), itens.length - 1);
  const m = abrirModal('<div class="it" id="it"></div>', { classe: 'modal-item' });
  const caixa = $('#it', m);
  const meus = await meusPagos();
  const desenhar = (dir = 0) => {
    const o = itens[i];
    const per = PERIODOS.find((p) => p.id === o.periodo);
    const tipo = tipoCatalogo({ nome: o.categoria_nome });
    const busca = tituloBusca(o.titulo || o.categoria_nome);
    const q = encodeURIComponent;
    const tipoTxt = NOME_TIPO[tipo] || '';
    const meu = meus.get(String(o.id));
    const tempo = tempoGrande(o);
    marcar('viu_item', `${diaCurto(d)} · ${o.titulo || ''}`);
    caixa.innerHTML = `
      <div class="it-topo">
        <button type="button" class="it-voltar" data-dia-lista>${icone('voltar')}<span>${itens.length > 1 ? `Todos do dia · ${itens.length}` : 'Ver o dia'}</span></button>
        ${itens.length > 1 ? `<span class="it-cont">${i + 1}/${itens.length}</span>` : ''}
      </div>
      <div class="it-corpo">
        <div class="it-palco ${dir > 0 ? 'vem-dir' : dir < 0 ? 'vem-esq' : ''}">
          ${itens.length > 1 ? `<button type="button" class="it-seta ant" aria-label="Patrocínio anterior">${icone('esquerda')}</button>` : ''}
          <img class="it-capa" src="${esc(capaGrande(o))}" alt="Capa de ${esc(o.titulo || '')}" onerror="this.onerror=null;this.src='${esc(capaDe(o))}'">
          ${itens.length > 1 ? `<button type="button" class="it-seta prox" aria-label="Próximo patrocínio">${icone('direita')}</button>` : ''}
        </div>
        <div class="it-info">
          ${tempo ? `<div class="it-tempo" aria-label="Duração">${icone('relogio')}<b>${esc(tempo)}</b></div>` : ''}
          <h3 class="it-titulo">${esc(o.titulo || o.categoria_nome || '')}</h3>
          <p class="it-meta">${o.classificacao != null ? `<span>${seloClasse({ classe: o.classificacao })}</span>` : ''}<span>${esc(o.categoria_nome || '')}${textoEps(o) ? ` · ${esc(textoEps(o))}` : ''}</span>
            <span>${icone(per?.icone || 'lua')} ${esc(per?.nome || '')} · ${esc(fmtDia(d, { weekday: 'short', day: '2-digit', month: '2-digit' }))}</span></p>
          <div class="it-quem"><img src="${esc(fotoOu(o.patrocinador_foto, o.patrocinador_nome))}" alt=""><span>por <b>${esc(o.patrocinador_nome || 'Anônimo')}</b></span></div>
          <div class="it-busca">
            <a class="btn btn-vidro" target="_blank" rel="noopener noreferrer" href="https://www.google.com/search?tbm=isch&q=${q(`${busca} ${tipoTxt}`.trim())}" data-busca="imagens">${icone('imagem')} Ver mais imagens no Google</a>
            <a class="btn btn-vidro" target="_blank" rel="noopener noreferrer" href="https://www.themoviedb.org/search?language=pt-BR&query=${q(busca)}" data-busca="tmdb">${icone('busca')} Mais informações</a>
            <a class="btn btn-vidro" target="_blank" rel="noopener noreferrer" href="https://www.google.com/search?q=${q(`${busca} ${tipoTxt}`.trim())}" data-busca="google">${ICONE_GOOGLE} Pesquisar no Google</a>
          </div>
          ${meu && podeTrocar(o) ? `<div class="it-troca"><div class="it-troca-botoes"><button type="button" class="btn btn-primario" data-trocar>${icone('copiar')} Trocar título</button>
            <button type="button" class="btn btn-vidro" data-tirar>${icone('calendario')} Mudar de dia</button></div>
            <small>Você patrocinou. Pode trocar ou mudar de dia até ${esc(textoPrazo(o.data))}.</small></div>` : ''}
          ${meu && !podeTrocar(o) && est.site?.troca_ativa !== false && o.data >= hoje() ? '<p class="it-aviso">O prazo para trocar este título já acabou (vale até o dia anterior).</p>' : ''}
        </div>
      </div>`;
    caixa.querySelector('[data-dia-lista]').onclick = () => abrirDetalhesDia(d, i, { lista: true });
    caixa.querySelector('.it-seta.ant')?.addEventListener('click', () => ir(-1));
    caixa.querySelector('.it-seta.prox')?.addEventListener('click', () => ir(1));
    caixa.querySelectorAll('[data-busca]').forEach((a) => { a.onclick = () => marcar('buscou_titulo', `${a.dataset.busca} · ${busca}`.slice(0, 60)); });
    caixa.querySelector('[data-trocar]')?.addEventListener('click', () => abrirTroca(o, meu, () => abrirItem(d, i)));
    caixa.querySelector('[data-tirar]')?.addEventListener('click', () => abrirTirar(meu, () => abrirItem(d, i)));
  };
  const ir = (passo) => { i = (i + passo + itens.length) % itens.length; desenhar(passo); };
  // deslizar o dedo para os lados troca de patrocínio
  let x0 = null, y0 = null;
  caixa.addEventListener('touchstart', (e) => { if (e.target.closest('.it-palco')) { x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; } }, { passive: true });
  caixa.addEventListener('touchend', (e) => {
    if (x0 == null || itens.length < 2) return;
    const dx = e.changedTouches[0].clientX - x0, dy = e.changedTouches[0].clientY - y0;
    x0 = null;
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.3) ir(dx < 0 ? 1 : -1);
  });
  m.addEventListener('keydown', (e) => { if (itens.length > 1 && (e.key === 'ArrowRight' || e.key === 'ArrowLeft') && !e.target.closest('input')) ir(e.key === 'ArrowRight' ? 1 : -1); });
  desenhar();
}

// ---------- Tirar da agenda (só quem patrocinou, no mesmo prazo da troca): o valor vira saldo ----------
function abrirTirar(meu, voltar) {
  const valor = Number(meu.valor) || 0;
  const per = PERIODOS.find((p) => p.id === meu.periodo);
  const c = est.categorias.find((x) => String(x.id) === String(meu.categoria_id));
  marcar('abriu_tirar', `${meu.titulo || ''}`);
  const m = abrirModal(`<div class="tirar">
      <h3>Mudar de dia</h3>
      <p class="sub">Tirar <b>${esc(meu.titulo || meu.categoria_nome || '')}</b> de <b>${esc(fmtDia(meu.data, { weekday: 'long', day: 'numeric', month: 'short' }))}</b>${per ? ` (${esc(per.nome)})` : ''} da agenda?</p>
      <p class="tr-saldo">${icone('estrela')}<span>Os <b>${brl(valor)}</b> voltam para o seu <b>saldo</b>. Depois é só escolher outro dia: o saldo é descontado sozinho.</span></p>
      <p class="dica">O período fica livre para outra pessoa. O saldo não vira dinheiro de volta: ele vale para os próximos patrocínios.</p>
      <div class="modal-acoes"><button class="btn btn-primario btn-grande" id="ti-ok">Tirar e escolher outro dia</button><button class="btn btn-vidro" id="ti-voltar">Voltar</button></div>
    </div>`, { classe: 'modal-tirar' });
  $('#ti-voltar', m).onclick = () => voltar();
  const ok = $('#ti-ok', m);
  ok.onclick = async () => {
    carregando(ok, true, 'Tirando…');
    try {
      const out = await api.trocarPatrocinio({ id: meu.id, acao: 'tirar' });
      marcar('tirou_da_agenda', `${meu.titulo || ''} · ${meu.data}`);
      est.meusCache = null;
      est.saldo = out.saldo;
      fecharModal();
      aviso(`Tirado da agenda. ${brl(out.devolvido ?? valor)} voltaram para o seu saldo (total ${brl(out.saldo)}). Escolha outro dia.`, 'ok', 9000);
      await Promise.all([renderSemana(), renderPodio(), carregarConta(), carregarIntervalo(deYmd(meu.data), deYmd(meu.data)).catch(() => {})]);
      abrirFolha(c && c.ativo !== false ? c : null);
    } catch (err) {
      aviso(err.message, 'erro', 8000);
      carregando(ok, false);
    }
  };
}

// ---------- Trocar o título (só quem patrocinou; o servidor confere tudo de novo) ----------
async function abrirTroca(o, meu, voltar) {
  try { await carregarIntervalo(deYmd(meu.data), deYmd(meu.data)); } catch { /* o servidor confere de novo */ }
  const c = est.categorias.find((x) => String(x.id) === String(meu.categoria_id));
  if (!c) { aviso('Esse tipo de patrocínio não aceita troca agora.', 'erro'); return; }
  const tipo = tipoCatalogo(c);
  const tipoTxt = NOME_TIPO[tipo] || 'título';
  const pago = Number(meu.valor) || 0;
  // saldo da pessoa: cobre a diferença quando o título novo custa mais (o servidor confere de novo)
  const saldo = Math.max(0, Number(est.saldo) || 0);
  // máximo de episódios do período (o dono define no painel)
  const maxEpsPer = limitesHorario(est.site, est.lim?.get(chave(meu.data, meu.periodo))).eps;
  const st = { item: null, info: null, vendo: false, qtd: Math.max(1, Number(meu.quantidade) || 1), temporada: meu.temporada ?? null, ep: meu.ep_inicio ?? null };
  marcar('abriu_troca', `${meu.titulo || ''}`);
  const m = abrirModal(`<div class="tr">
      <h3>Trocar título</h3>
      <p class="sub">Você pagou <b>${brl(pago)}</b> por <b>${esc(meu.titulo || '')}</b>${Number(meu.minutos) ? ` (${esc(tempoGrande({ ...meu, categoria_nome: c.nome }))})` : ''}. Escolha outro ${esc(tipoTxt)} que caiba nesse valor${saldo > 0 ? ` (ou nele mais o seu saldo de <b>${brl(saldo)}</b>)` : ''}. Se sair mais barato, a diferença vira <b>saldo</b> para o seu próximo patrocínio.</p>
      <label class="tr-busca"><span class="rotulo">Buscar ${esc(tipoTxt)}</span><input class="campo" id="tr-q" autocomplete="off" placeholder="Digite o nome"></label>
      <div class="tr-res" id="tr-res" hidden></div>
      <div class="tr-novo" id="tr-novo" hidden></div>
      <div class="modal-acoes"><button class="btn btn-primario btn-grande" id="tr-ok" disabled>Trocar</button><button class="btn btn-vidro" id="tr-cancelar">Voltar</button></div>
      <p class="dica tr-prazo">Pode trocar quantas vezes quiser até ${esc(textoPrazo(meu.data))}. No dia da live não dá mais.</p>
    </div>`, { classe: 'modal-troca' });
  const q = $('#tr-q', m), res = $('#tr-res', m), novo = $('#tr-novo', m), ok = $('#tr-ok', m);
  $('#tr-cancelar', m).onclick = () => voltar();
  const faixaPara = (dur) => {
    const fx = c.opcoes.filter((x) => Number(x.minutos) > 0).sort((a, b) => a.minutos - b.minutos);
    let op = c.opcoes.find((x) => x.rotulo === meu.opcao_rotulo) || c.opcoes[0];
    if (dur && fx.length) op = fx.find((x) => dur <= x.minutos) || fx[fx.length - 1];
    return op;
  };
  // duração de n episódios a partir do escolhido (ou do filme): a mesma conta do servidor
  const durDe = (n) => (st.item?.midia === 'tv' ? duracaoEscolhida(st.info, st.ep ?? 1, n) : st.info?.filme ? { maior: st.info.filme, total: st.info.filme, iguais: true } : null);
  const limDur = () => maximoPelaDuracao((min) => limiteSerie(tipo, min), st.info, st.ep ?? 1, Number(c.max_quantidade) || 1);
  const conta = (n = st.qtd) => {
    const dur = durDe(n);
    const op = faixaPara(dur?.maior);
    const porItem = minutosPorItem({ duracao: dur?.maior, opcao: op, tipo });
    const unit = precoItem(c, op);
    const preco = Math.round(unit * n * 100) / 100;
    const minutos = dur?.total ?? porItem * n;
    const doSaldo = Math.max(0, Math.round((preco - pago) * 100) / 100);
    return { dur, op, porItem, unit, preco, minutos, doSaldo, falta: Math.max(0, Math.round((doSaldo - saldo) * 100) / 100), caroDemais: preco > pago + saldo + 0.001 };
  };
  // quantos episódios cabem no valor pago e no máximo do período
  const maxQtd = () => {
    let n = Math.max(1, Number(c.max_quantidade) || 1);
    if (maxEpsPer) n = Math.min(n, maxEpsPer);
    n = Math.min(n, limDur()?.max ?? n);
    while (n > 0 && conta(n).caroDemais) n--;
    return n;
  };
  const desenharNovo = () => {
    if (!st.item) { novo.hidden = true; ok.disabled = true; return; }
    if (c.usa_quantidade) st.qtd = Math.max(1, Math.min(st.qtd, maxQtd() || 1));
    const r = conta();
    const sobra = Math.round((pago - r.preco) * 100) / 100;
    const barrado = r.caroDemais || (c.usa_quantidade && maxQtd() < 1);
    const limS = c.usa_quantidade ? limDur() : null;
    novo.hidden = false;
    novo.innerHTML = `<div class="tr-escolhido"><img src="${esc(st.item.capa || '')}" alt="">
        <div><b>${esc(st.item.titulo)}</b><small>${seloClasse(st.item.conteudo)}${esc(st.item.ano || '')}${r.dur ? ` · ${r.dur.iguais ? '' : 'até '}${esc(textoTempo(r.dur.maior))}${c.usa_quantidade ? ' por ep.' : ''}` : ''} · ${esc(r.op?.rotulo || '')}</small></div></div>
      ${c.usa_quantidade ? `<div class="tr-qtd"><span>${esc(c.rotulo_quantidade || 'episódios')}</span>
        <button type="button" class="btn btn-vidro btn-mini" data-q="-1" aria-label="Menos">${icone('menos')}</button><b>${st.qtd}</b>
        <button type="button" class="btn btn-vidro btn-mini" data-q="1" aria-label="Mais">${icone('mais')}</button>
        <label>Temp. <input class="campo" type="number" min="0" max="300" id="tr-temp" value="${st.temporada ?? ''}"></label>
        <label>EP <input class="campo" type="number" min="1" max="10000" id="tr-ep" value="${st.ep ?? ''}"></label></div>${limS && (!maxEpsPer || limS.max <= maxEpsPer) ? `<p class="dica tr-limite">Máx. ${limS.max} por período: ${esc(limS.motivo)}.</p>` : ''}` : ''}
      <div class="tr-conta ${barrado ? 'ruim' : ''}">
        <div><span>Novo título</span><b>${brl(r.preco)}</b><small>${esc(textoTempo(r.minutos))}</small></div>
        <div><span>Você pagou</span><b>${brl(pago)}</b></div>
        ${r.doSaldo > 0
          ? `<div><span>${r.falta > 0 ? 'Falta' : 'Do seu saldo'}</span><b>${brl(r.falta > 0 ? r.falta : r.doSaldo)}</b></div>`
          : `<div><span>${sobra > 0 ? 'Vira saldo' : 'Diferença'}</span><b>${brl(Math.max(0, sobra))}</b></div>`}
      </div>
      ${r.caroDemais ? `<p class="aviso-lim">Esse título custa ${brl(r.preco)}. Você pagou ${brl(pago)}${saldo > 0 ? ` e tem ${brl(saldo)} de saldo` : ''}: faltam <b>${brl(r.falta)}</b>. Escolha um mais curto${c.usa_quantidade ? ' ou menos episódios' : ''}.</p>`
        : r.doSaldo > 0 ? `<p class="tr-saldo">${icone('estrela')}<span>A diferença de <b>${brl(r.doSaldo)}</b> sai do seu saldo (fica ${brl(Math.round((saldo - r.doSaldo) * 100) / 100)}).</span></p>`
        : sobra > 0 ? `<p class="tr-saldo">${icone('estrela')}<span>Sobram <b>${brl(sobra)}</b>: viram saldo seu e são descontados no próximo patrocínio.</span></p>` : ''}`;
    ok.disabled = barrado;
    novo.querySelectorAll('[data-q]').forEach((b) => { b.onclick = () => { st.qtd = Math.max(1, Math.min(maxQtd() || 1, st.qtd + Number(b.dataset.q))); desenharNovo(); }; });
    const temp = $('#tr-temp', novo), ep = $('#tr-ep', novo);
    const inteiro = (el, min, max) => Math.min(max, Math.max(min, parseInt(el.value, 10) || (min === 0 && el.value === '0' ? 0 : 1)));
    if (temp) temp.onchange = () => { st.temporada = inteiro(temp, 0, 300); verDuracao(); };
    if (ep) ep.onchange = () => { st.ep = inteiro(ep, 1, 10000); desenharNovo(); };
  };
  // busca a duração da temporada; resposta antiga (a pessoa já mudou algo) é ignorada
  let buscaTroca = 0;
  const verDuracao = async () => {
    const n = ++buscaTroca, r = st.item;
    st.info = null; ok.disabled = true;
    novo.hidden = false; novo.innerHTML = '<p class="busca-info">Vendo a duração…</p>';
    const info = await semDemora(api.buscarDuracao(r.id, r.midia, r.midia === 'tv' ? st.temporada : null));
    if (n !== buscaTroca) return;
    st.info = info;
    desenharNovo();
  };
  let espera = null, pedidoBusca = 0;
  q.oninput = () => {
    clearTimeout(espera);
    const termo = q.value.trim();
    if (termo.length < 2) { res.hidden = true; return; }
    espera = setTimeout(async () => {
      const n = ++pedidoBusca;
      res.hidden = false; res.innerHTML = '<p class="busca-info">Buscando…</p>';
      const lista = await api.buscarCatalogo(termo).catch(() => []);
      if (n !== pedidoBusca) return;
      const itens = lista.map(avaliarTitulo(tipo)).sort((x, y) => y.ok - x.ok);
      res.innerHTML = itens.length ? itens.map((r, k) => `<button type="button" class="tr-op ${r.motivo ? 'barrado' : ''}" data-k="${k}" ${r.ok ? '' : 'disabled'}>
          <img src="${esc(r.capa || '')}" alt="" loading="lazy"><span><b>${esc(r.titulo)}</b><small>${seloClasse(r.conteudo)}${r.motivo ? esc(r.motivo) : `${esc(r.ano || '')}${r.ok ? '' : ` · não é ${esc(tipoTxt)}`}`}</small></span></button>`).join('')
        : '<p class="busca-info">Nada encontrado com esse nome.</p>';
      res.querySelectorAll('[data-k]').forEach((b) => { b.onclick = async () => {
        const r = itens[Number(b.dataset.k)];
        // mesmo título: continua na temporada e no episódio que já eram; outro: começa do começo
        const mesmo = meu.catalogo_id ? Number(meu.catalogo_id) === Number(r.id) : r.titulo === meu.titulo;
        st.temporada = (mesmo ? meu.temporada : null) ?? 1; st.ep = (mesmo ? meu.ep_inicio : null) ?? 1;
        st.item = r; res.hidden = true; q.value = r.titulo;
        await verDuracao();
      }; });
    }, 350);
  };
  ok.onclick = async () => {
    const r = conta();
    carregando(ok, true, 'Trocando…');
    try {
      const out = await api.trocarPatrocinio({
        id: meu.id, catalogo: { id: st.item.id, midia: st.item.midia }, titulo: st.item.titulo, capa_url: st.item.capa || null,
        quantidade: st.qtd, ...(c.usa_quantidade ? { temporada: st.temporada, ep_inicio: st.ep } : {}),
      });
      marcar('trocou_titulo', `${meu.titulo || ''} → ${st.item.titulo}`);
      aviso(out.credito > 0 ? `Título trocado para ${st.item.titulo}. ${brl(out.credito)} viraram saldo seu (total ${brl(out.saldo)}).`
        : out.usou_saldo > 0 ? `Título trocado para ${st.item.titulo}. ${brl(out.usou_saldo)} do seu saldo cobriram a diferença (sobra ${brl(out.saldo)}).`
          : `Título trocado para ${st.item.titulo}.`, 'ok', 8000);
      est.meusCache = null;
      est.saldo = out.saldo;
      fecharModal();
      await Promise.all([renderSemana(), renderPodio(), !$('#folha').hidden ? renderCalendario() : null, carregarConta(), carregarIntervalo(deYmd(meu.data), deYmd(meu.data)).catch(() => {})]);
      abrirItem(meu.data, Math.max(0, pagosDoDia(meu.data).findIndex((x) => String(x.id) === String(meu.id))));
    } catch (err) {
      aviso(err.message, 'erro', 8000);
      carregando(ok, false);
      void r;
    }
  };
  setTimeout(() => q.focus(), 80);
}

// troca só a faixa (sem buscar de novo), com uma animação curta
function trocarFaixa() {
  const corpo = $('#cal-corpo');
  const rolagem = $('.folha-corpo')?.scrollTop;
  pintarCalendario();
  corpo.querySelectorAll('.faixa-capas').forEach((f) => f.classList.add('trocou'));
  if (rolagem != null) $('.folha-corpo').scrollTop = rolagem;
}

// ---------- Janela do calendário ----------
// A janela mostra um passo por vez: o calendário OU o dia escolhido (sem precisar rolar).
function mostrarPasso(passo) {
  $('#folha').dataset.passo = passo;
  const corpo = $('.folha-corpo');
  if (corpo) corpo.scrollTop = 0;
}

function abrirFolha(categoria = null) {
  if (categoria) marcar('abriu_opcao', categoria.nome);
  marcar('abriu_calendario', categoria ? categoria.nome : 'Ver calendário');
  est.catFixa = categoria;
  est.categoria = categoria;
  est.form = { opcao: 0, quantidade: 1, titulo: '', capa: '', mensagem: '', tmdb: null, temporadas: [], temporada: 1, ep: 1 };
  $('#folha-titulo').textContent = categoria ? `Patrocinar ${categoria.nome}` : 'Escolha o dia';
  $('#folha-sub').textContent = categoria
    ? `${categoria.descricao ? categoria.descricao + ' ' : ''}Escolha um dia liberado e um período livre.`
    : 'Dias liberados e períodos livres para patrocinar.';
  const f = $('#folha');
  f.hidden = false;
  mostrarPasso('cal');
  document.body.classList.add('com-folha');
  setTimeout(() => f.classList.add('aberto'), 10);
  renderCalendario();
}
function fecharFolha() {
  const f = $('#folha');
  f.classList.remove('aberto');
  f.hidden = true;
  document.body.classList.remove('com-folha');
  est.dia = null; est.periodo = null; est.categoria = null; est.catFixa = null;
  $('#painel-dia').hidden = true;
}

function ligarTela() {
  $('#folha-fechar').innerHTML = icone('fechar');
  $('#folha-fechar').onclick = fecharFolha;
  $('#folha').addEventListener('mousedown', (e) => { if (e.target.id === 'folha') fecharFolha(); });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !$('#folha').hidden && !document.querySelector('.modal-fundo')) fecharFolha();
  });
  $('#btn-calendario').onclick = () => abrirFolha(null);
  $('#btn-calendario-2').onclick = () => abrirFolha(null);
  document.addEventListener('click', (e) => { if (e.target.closest('.js-abrir-cal')) abrirFolha(null); });
  document.querySelector('.abas-celular').onclick = (e) => {
    const a = e.target.closest('[data-ir]')?.dataset.ir;
    if (a) document.body.dataset.aba = a;
    if (a === 'podio') requestAnimationFrame(() => { medirListaPodio(); dicaListaPodio(); });
    if (a === 'inicio') requestAnimationFrame(() => { medirListaAgenda(); dicaRolagem(document.getElementById('lista-semana'), 'dica-agenda-v1'); });
  };
}

function escolherDia(d, periodo = null) {
  if (est.dia !== d) est.categoria = est.catFixa || null;
  est.dia = d;
  est.faixaMes = segundaDe(d);
  if (!periodo) {
    // escolhe sozinho se só houver um período livre
    const livres = PERIODOS.filter((p) => estadoSlot(d, p.id) === 'livre');
    periodo = livres.length === 1 ? livres[0].id : (est.periodo && estadoSlot(d, est.periodo) === 'livre' ? est.periodo : null);
  }
  est.periodo = periodo;
  marcar('escolheu_dia', fmtDia(d, { weekday: 'short', day: '2-digit', month: '2-digit' }) + (periodo ? ' · ' + nomePeriodo(periodo).toLowerCase() : ''));
  renderCalendario();
  mostrarPasso('dia');
}

// =====================================================================
//  Painel do dia escolhido + formulário de patrocínio
// =====================================================================
function renderPainelDia() {
  const el = $('#painel-dia');
  const d = est.dia;
  el.hidden = false;
  const periodos = PERIODOS.map((p) => {
    const st = estadoSlot(d, p.id);
    const s = situacaoSlot(d, p.id);
    if (st === 'livre') {
      const tempo = s.restante != null ? `${textoTempo(s.restante)} livre` : 'Livre';
      return `<button class="periodo livre${s.pagos ? ' com-patro' : ''} ${est.periodo === p.id ? 'escolhido' : ''}" data-per="${p.id}">
        <span class="p-cab">${icone(p.icone)} ${p.nome}</span><span class="p-st">${est.periodo === p.id ? `✓ ${tempo}<span class="p-toque"> · escolhido</span>` : `${tempo}<span class="p-toque">: toque para escolher</span>`}</span>${barra(s)}${s.pagos ? `<span class="p-extra">${icone('check')} Já tem ${s.pagos} patrocínio${s.pagos > 1 ? 's' : ''}</span>` : ''}</button>`;
    }
    if (st === 'ocupado') {
      return `<div class="periodo patrocinado"><span class="p-cab">${icone(p.icone)} ${p.nome}</span><span class="p-st">${icone('check')} Patrocinado</span>${barra(s)}</div>`;
    }
    const txt = st === 'reservado' ? `Reservado: libera em até ${est.site?.minutos_reserva || 30} min se não for pago` : st === 'passado' ? 'Já passou' : 'Indisponível';
    return `<div class="periodo indisp"><span class="p-cab">${icone(p.icone)} ${p.nome}</span><span class="p-st">${txt}</span></div>`;
  }).join('');

  // Resumo do tempo de cada período, antes de pedir: total, o que já foi pedido, o que sobra e o que cabe
  const linhasTempo = PERIODOS.map((p) => {
    const s = situacaoSlot(d, p.id);
    const itens = itensSlot(d, p.id);
    if (s.cap == null || (!s.livre && !itens.length)) return '';
    const cabeTxt = s.livre ? textoCabe(s.restante) : '';
    return `<li class="${est.periodo === p.id ? 'atual' : ''}">${icone(p.icone)}<span><b>${p.nome}:</b> ${textoTempo(s.cap)} no total${itens.length ? ` · já pedido: ${esc(textoPedidos(itens))}` : ''} · <b class="${s.livre ? 'ok' : 'cheio'}">${s.livre ? `livre: ${textoTempo(s.restante)}` : 'sem tempo livre'}</b>${cabeTxt ? `<small>${cabeTxt.replace(/^./, (l) => l.toUpperCase())}.</small>` : ''}</span></li>`;
  }).filter(Boolean).join('');
  const resumoTempo = linhasTempo ? `<ul class="pd-tempo">${linhasTempo}</ul>` : '';

  // Patrocínios do dia em destaque: capa, título, tipo e quem patrocinou
  const pagos = pagosDoDia(d).map((o) => ({ p: PERIODOS.find((x) => x.id === o.periodo) || PERIODOS[0], o }));
  const destaques = pagos.length ? `<div class="pd-destaques">${pagos.map(({ p, o }) => {
    const capa = o.capa_url || o.categoria_imagem || 'img/categorias/filme.svg';
    const q = Number(o.quantidade) || 1;
    const nome = o.patrocinador_nome || 'Apoiador';
    return `<article class="destaque">
      <div class="destaque-fundo" style="background-image:url('${esc(capa)}')"></div>
      <img class="destaque-capa" src="${esc(capa)}" alt="">
      <div class="destaque-info">
        <span class="destaque-per">${icone(p.icone)} ${p.nome}</span>
        <h4>${esc(o.titulo || o.categoria_nome || '')}</h4>
        <span class="destaque-tipo">${esc(o.categoria_nome || '')}${textoEps(o) ? ` · ${esc(textoEps(o))}` : ''}</span>
        <div class="destaque-por"><img src="${esc(fotoOu(o.patrocinador_foto, nome))}" alt=""><span><small>Patrocinado por</small><b>${esc(nome)}</b></span></div>
      </div></article>`;
  }).join('')}</div>` : '';

  let passo2 = '';
  if (est.periodo && estadoSlot(d, est.periodo) === 'livre') {
    passo2 = est.categoria ? htmlFormulario() : `
      <div class="pd-passo"><h4><span class="n">2</span> O que vamos assistir?</h4>
        <div class="grade-tipos">${est.categorias.map((c) => `
          <button class="tipo" data-cat="${esc(c.id)}">
            <img src="${esc(c.imagem_url || 'img/categorias/filme.svg')}" alt="" loading="lazy">
            <div class="tipo-corpo"><h5>${esc(c.nome)}</h5><span>a partir de <b>${brl(menorPreco(c))}</b></span></div>
          </button>`).join('')}</div></div>`;
  } else if (PERIODOS.some((p) => estadoSlot(d, p.id) === 'livre')) {
    passo2 = '<p class="sub" style="margin-top:16px">Escolha um período livre para continuar.</p>';
  }

  el.innerHTML = `
    <div class="pd-cab"><h3><span class="dia-longo">${esc(fmtDia(d))}</span><span class="dia-curto">${esc(fmtDia(d, { weekday: 'short', day: 'numeric', month: 'short' }).replace(/^\p{Ll}/u, (l) => l.toUpperCase()))}</span></h3>
      <button class="btn btn-vidro" id="pd-fechar">${icone('voltar')} Ver calendário</button></div>
    <div class="pd-passo" style="margin-top:0"><h4><span class="n">1</span> Período</h4>
      <div class="pd-periodos">${periodos}</div>${resumoTempo}</div>
    ${destaques}
    ${passo2}`;

  $('#pd-fechar').onclick = () => { est.dia = null; est.periodo = null; est.categoria = est.catFixa || null; el.hidden = true; mostrarPasso('cal'); renderCalendario(); };
  el.querySelectorAll('[data-per]').forEach((b) => {
    b.onclick = () => { est.periodo = b.dataset.per; marcar('escolheu_periodo', nomePeriodo(b.dataset.per)); renderCalendario(); };
  });
  el.querySelectorAll('[data-cat]').forEach((b) => {
    b.onclick = () => {
      est.categoria = est.categorias.find((c) => String(c.id) === b.dataset.cat);
      est.form = { opcao: 0, quantidade: 1, titulo: '', capa: '', mensagem: '', tmdb: null, temporadas: [], temporada: 1, ep: 1 };
      renderPainelDia();
      el.querySelector('.form-patro')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    };
  });
  if (est.categoria && $('#f-patro')) ligarFormulario();
}

// Saldo da pessoa (sobra de trocas): descontado sozinho deste pedido. O servidor confere de novo.
const saldoNoPedido = () => Math.min(Math.max(Number(est.saldo) || 0, 0), totalAtual());
const aPagar = () => Math.round((totalAtual() - saldoNoPedido()) * 100) / 100;
function htmlTotal() {
  const usa = saldoNoPedido();
  return `<strong id="f-total">${usa > 0 ? `<s>${brl(totalAtual())}</s> ` : ''}${brl(aPagar())}</strong>`;
}
function htmlSaldoForm() {
  const usa = saldoNoPedido();
  if (!(usa > 0)) return '<p class="f-saldo" id="f-saldo" hidden></p>';
  return `<p class="f-saldo" id="f-saldo">${icone('estrela')}<span>Seu saldo: <b>− ${brl(usa)}</b>${aPagar() > 0 ? ` · você paga <b>${brl(aPagar())}</b>` : ' · cobre tudo, sem pagamento'}</span></p>`;
}
const textoBotaoPatrocinar = () => (saldoNoPedido() > 0 && aPagar() <= 0 ? 'Patrocinar com meu saldo' : 'Patrocinar');
function pintarTotal() {
  const t = $('#f-total'); if (t) t.outerHTML = htmlTotal();
  const sd = $('#f-saldo'); if (sd) sd.outerHTML = htmlSaldoForm();
  const b = $('#f-patro .fp-enviar'); if (b && !b.querySelector('.girando')) { b.textContent = textoBotaoPatrocinar(); b.classList.toggle('com-saldo', b.textContent !== 'Patrocinar'); }
}

function totalAtual() {
  const c = est.categoria;
  const o = c.opcoes[est.form.opcao] || c.opcoes[0];
  return Math.round(precoItem(c, o, est.form.duracao, est.categorias) * (c.usa_quantidade ? est.form.quantidade : 1) * 100) / 100;
}

const textoDuracao = (min) => `⏱ ${est.form.durIguais === false ? 'até ' : ''}<b>${textoHoras(min)}</b>${est.categoria.usa_quantidade ? ' por ep.' : ''} · pelo catálogo`;

// Faixa que o título exige pela duração: as mais baratas que ela ficam travadas.
function faixaMinima(c, min) {
  const ops = c.opcoes.map((o, i) => ({ i, m: Number(o.minutos) || 0 })).filter((o) => o.m > 0).sort((a, b) => a.m - b.m);
  if (!ops.length || !min) return null;
  return ops.find((o) => min <= o.m) || ops[ops.length - 1];
}
const abaixoDaFaixa = (c, o, min) => { const fx = faixaMinima(c, min); return !!fx && Number(o.minutos) > 0 && Number(o.minutos) < fx.m; };

// Baixa a quantidade para o que cabe (máximo do painel e regra das séries) e diz o motivo.
function ajustarQuantidade() {
  if (!est.categoria.usa_quantidade) return;
  const antes = est.form.quantidade;
  est.form.quantidade = Math.max(1, Math.min(antes, maxAtual() || 1));
  est.atualizarEps?.();
  const lim = limSerie();
  if (est.form.quantidade < antes && lim && est.form.quantidade === lim.max) {
    aviso(`Ajustamos para ${lim.max} ${lim.max > 1 ? 'episódios' : 'episódio'}: ${lim.motivo}.`, '', 6000);
  }
}

// ---------- Duração do título escolhido ----------
// Séries: conta os episódios escolhidos (temporada, episódio inicial e quantidade), igual ao servidor (js/duracao.js).
// Cada busca tem um número: se a pessoa mudar algo no meio, a resposta antiga é ignorada.
let buscaDur = 0;
const semDemora = (p) => Promise.race([p.catch(() => null), new Promise((r) => { setTimeout(() => r(null), 12000); })]);
function carregarDuracao() {
  const f = est.form, n = ++buscaDur;
  Object.assign(f, { infoDur: null, duracao: null, durIguais: true, semDuracao: false, vendoDur: !!f.catalogo });
  pintarFaixas();
  if (!f.catalogo) return;
  const { id, midia } = f.catalogo;
  semDemora(api.buscarDuracao(id, midia, midia === 'tv' ? f.temporada : null)).then((info) => {
    if (n !== buscaDur || est.form !== f) return;
    f.vendoDur = false; f.infoDur = info;
    recalcularDuracao();
  });
}
// Mudou o episódio, a quantidade ou chegou a duração: refaz máximo, duração, faixa e preço.
function recalcularDuracao() {
  const f = est.form, c = est.categoria;
  if (!f.catalogo || f.vendoDur || !c) return;
  ajustarQuantidade();
  const eps = f.catalogo.midia === 'tv' ? duracaoEscolhida(f.infoDur, f.ep, c.usa_quantidade ? f.quantidade : 1) : null;
  f.duracao = eps?.maior || f.infoDur?.filme || null;
  f.durIguais = eps ? eps.iguais : true;
  f.semDuracao = !f.duracao;
  const fx = faixaMinima(c, f.duracao);
  if (fx) f.opcao = fx.i; else if (!f.duracao) f.opcao = 0;
  pintarFaixas();
  est.atualizarEps?.();
}
// Faixas de preço, aviso da duração, total e botão conforme o que está escolhido agora
function pintarFaixas() {
  const f = est.form, c = est.categoria;
  if (!c) return;
  document.querySelectorAll('#f-patro [data-op]').forEach((b) => {
    const i = Number(b.dataset.op), o = c.opcoes[i];
    const baixa = abaixoDaFaixa(c, o, f.duracao);
    b.classList.toggle('abaixo', baixa);
    b.disabled = baixa || qtdCabe(c, o, limAtual()) < 1;
    b.title = baixa ? `${c.usa_quantidade ? 'O episódio' : 'Este título'} tem ${textoHoras(f.duracao)}: use a faixa de ${c.opcoes[faixaMinima(c, f.duracao).i].rotulo}` : o.rotulo;
    b.setAttribute('aria-pressed', String(i === f.opcao));
  });
  const rot = $('#f-dur');
  if (rot) { rot.innerHTML = htmlDuracao(); rot.hidden = !rot.innerHTML; }
  $('#f-lim')?.toggleAttribute('hidden', !!f.duracao);
  const env = $('#f-patro .fp-enviar');
  if (env && !env.dataset.nenhuma) env.disabled = !!f.vendoDur;
  $('#f-patro .resumo-total')?.classList.toggle('vendo', !!f.vendoDur);
  atualizarCurto();
}
const htmlDuracao = () => (est.form.vendoDur ? 'Vendo a duração…' : est.form.duracao ? textoDuracao(est.form.duracao) : est.form.semDuracao ? 'Sem duração no catálogo' : '');

// A capa aparece ao lado (PC) e miniatura junto do nome (celular)
function trocarCapa(url) {
  for (const id of ['#f-capa', '#f-capa-mini']) { const im = $(id); if (im) im.src = url; }
  $('#f-capa-mini')?.classList.toggle('tem', !!est.form.capa);
}

// Tipos em que vale buscar título e capa no catálogo (filmes, séries, animes, desenhos).
// Com o filtro ligado, todo tipo (também os criados pelo dono) só aceita título do catálogo, a não ser que o dono libere.
const exigeCatalogo = (c) => {
  if (!c.pede_titulo) return false;
  const filtro = lerFiltro(est.site);
  return !!tipoCatalogo(c) || (!!filtro && filtro.fora_catalogo !== 'permitir');
};
const usaCatalogo = (c) => c.pede_titulo && (exigeCatalogo(c) || !/meme/i.test(c.nome));

// O que dá para escolher na busca: tem de ser do tipo certo e passar na classificação do dono.
// Aqui só mostra; o servidor confere de novo na hora do pedido.
const avaliarTitulo = (tipo) => (r) => {
  const motivo = veredito(lerFiltro(est.site), r.conteudo, r.id, r.midia);
  return { ...r, motivo, ok: !motivo && tipoAceita(tipo, classeTitulo(r)) };
};
const pintarSelo = () => { const s = $('#f-selo'); if (s) s.innerHTML = seloClasse(est.form.conteudo); };

function ligarBuscaCatalogo() {
  const campo = $('#f-titulo');
  const caixa = $('#f-res');
  if (!campo || !caixa) return;
  let timer, ultima = '';
  const fechar = () => { caixa.hidden = true; };
  const escolher = (r) => {
    est.form.titulo = r.titulo; est.form.capa = r.capa;
    campo.value = r.titulo;
    trocarCapa(r.capa);
    fechar();
    est.form.tmdb = r.midia === 'tv' ? r.id : null;
    est.form.catalogo = r.id ? { id: r.id, midia: r.midia } : null;
    est.form.conteudo = r.conteudo || null; pintarSelo();
    marcar('escolheu_titulo', `${est.categoria?.nome ? est.categoria.nome + ': ' : ''}${r.titulo}`);
    est.form.temporadas = [];
    est.form.temporada = 1; est.form.ep = 1;
    carregarDuracao();
    if (est.form.tmdb && est.categoria.usa_quantidade) {
      const id = est.form.tmdb;
      api.buscarTemporadas(id).then((ts) => {
        if (est.form.tmdb !== id) return;
        est.form.temporadas = ts;
        // a pessoa pode já ter mexido na temporada enquanto a lista não chegava
        if (ts.length && !ts.some((t) => t.numero === est.form.temporada)) {
          est.form.temporada = (ts.find((t) => t.numero > 0) || ts[0]).numero; est.form.ep = 1;
          carregarDuracao();
        }
        redesenharEps();
      });
    }
    redesenharEps();
    if (!est.usuario) pedirLoginNoCatalogo(r);
  };
  est.escolherCatalogo = escolher;
  campo.addEventListener('input', () => {
    if (est.form.tmdb) { est.form.tmdb = null; est.form.temporadas = []; redesenharEps(); }
    est.form.capa = ''; est.form.catalogo = null; est.form.conteudo = null; pintarSelo(); carregarDuracao(); est.atualizarEps?.();
    trocarCapa(est.categoria.imagem_url || 'img/categorias/filme.svg');
    clearTimeout(timer);
    const q = campo.value.trim();
    if (q.length < 2) { fechar(); return; }
    timer = setTimeout(async () => {
      ultima = q;
      caixa.hidden = false;
      caixa.innerHTML = '<p class="busca-info">Buscando…</p>';
      const brutos = await api.buscarCatalogo(q);
      if (ultima !== q) return;
      // só o que é deste tipo fica clicável; o resto mostra onde patrocinar
      const tipo = tipoCatalogo(est.categoria);
      const res = brutos.map(avaliarTitulo(tipo)).sort((x, y) => y.ok - x.ok);
      const nomeClasse = { filme: 'Filme', serie: 'Série', anime: 'Anime', desenho: 'Desenho', dorama: 'Dorama' };
      const ondePatrocinar = (r) => {
        const cl = classeTitulo(r);
        const cat = est.categorias.find((c) => tipoCatalogo(c) === cl) || est.categorias.find((c) => tipoCatalogo(c) && tipoAceita(tipoCatalogo(c), cl));
        return `${nomeClasse[cl]} · patrocine em ${cat ? cat.nome : 'outro tipo'}`;
      };
      caixa.innerHTML = res.length
        ? res.map((r, i) => `<button type="button" data-i="${i}" class="${r.motivo ? 'barrado' : r.ok ? '' : 'outro-tipo'}" ${r.ok ? '' : 'disabled'}><img src="${esc(r.capa)}" alt="" loading="lazy"><span><b>${esc(r.titulo)}</b><small>${seloClasse(r.conteudo)}${r.motivo ? esc(r.motivo) : r.ok ? `${esc(nomeClasse[classeTitulo(r)])}${r.ano ? ' · ' + esc(r.ano) : ''}` : esc(ondePatrocinar(r))}</small></span></button>`).join('')
          + '<p class="busca-info">Dados e capas: TMDB. This product uses the TMDB API but is not endorsed or certified by TMDB.</p>'
        : '<p class="busca-info">Nada encontrado. Confira o nome e tente de novo.</p>';
      caixa.querySelectorAll('[data-i]:not([disabled])').forEach((b) => { b.onclick = () => escolher(res[Number(b.dataset.i)]); });
    }, 350);
  });
  campo.addEventListener('keydown', (e) => { if (e.key === 'Escape') fechar(); });
  document.addEventListener('click', (e) => { if (!e.target.closest('.busca-cat')) fechar(); });
}

// limite do pedido: episódios (por pedido) e o tempo que ainda sobra no período
const limAtual = () => {
  const base = limitesHorario(est.site, est.lim?.get(chave(est.dia, est.periodo)));
  const s = situacaoSlot(est.dia, est.periodo);
  return { eps: base.eps, minutos: s.restante, total: s.cap, usado: s.usado };
};
// minutos de cada item (filme ou episódio): duração real do catálogo, senão a da faixa, senão um padrão
const minItem = (o) => minutosPorItem({ duracao: est.form.duracao, opcao: o, tipo: tipoCatalogo(est.categoria) });
// regra das séries para o título escolhido (null enquanto não se sabe o título ou a duração está sendo vista)
const limSerie = () => {
  const f = est.form, c = est.categoria;
  if (!f.catalogo || f.vendoDur) return null;
  return maximoPelaDuracao((min) => limiteSerie(tipoCatalogo(c), min), f.infoDur, f.ep, Number(c.max_quantidade) || 1);
};
// quantos cabem com esta faixa (filme: 1 ou 0, conferido pela duração real quando já se sabe)
function qtdCabe(c, o, lim) {
  if (c.usa_quantidade) {
    const n = maxQtdPermitida(c, { ...o, minutos: minItem(o) }, lim);
    return Math.min(n, limSerie()?.max ?? n);
  }
  return lim.minutos == null || !est.form.duracao || est.form.duracao <= lim.minutos ? 1 : 0;
}
const maxAtual = () => qtdCabe(est.categoria, est.categoria.opcoes[est.form.opcao], limAtual());
const textoSobra = () => { const lim = limAtual(); return lim.minutos != null ? `só sobram ${textoTempo(lim.minutos)} ${NA_PER[est.periodo] || ''}` : ''; };
function textoLimite() {
  const c = est.categoria, lim = limAtual(), n = maxAtual();
  const partes = [];
  if (c.usa_quantidade) partes.push(`Até ${n} ${esc(c.rotulo_quantidade)} neste horário`);
  if (lim.minutos != null) partes.push(`${textoTempo(lim.minutos)} livres`);
  return partes.join(' · ');
}

function htmlEps() {
  const c = est.categoria, f = est.form;
  if (!c.usa_quantidade) return '';
  const temp = f.temporadas.find((t) => t.numero === f.temporada);
  const max = temp?.episodios || 9999;
  return `<div class="fp-eps" id="f-eps">
    <div class="fp-eps-campo"><label class="rotulo" for="f-temp">Temporada</label>
      ${f.temporadas.length
        ? `<select class="campo" id="f-temp">${f.temporadas.map((t) => `<option value="${t.numero}" ${t.numero === f.temporada ? 'selected' : ''}>${t.numero === 0 ? 'Especiais' : `Temp. ${t.numero}`}</option>`).join('')}</select>`
        : `<input class="campo" id="f-temp" type="number" min="0" max="300" inputmode="numeric" value="${f.temporada}">`}</div>
    <div class="fp-eps-campo"><label class="rotulo" for="f-ep">Do episódio</label>
      <div class="contador contador-ep"><button type="button" class="btn-icone" data-e="-1" aria-label="Episódio anterior">${icone('menos')}</button>
        <input id="f-ep" type="number" min="1" max="${max}" inputmode="numeric" value="${f.ep}">
        <button type="button" class="btn-icone" data-e="1" aria-label="Próximo episódio">${icone('mais')}</button></div></div>
    <div class="fp-eps-campo"><span class="rotulo">Quantos</span>
      <div class="contador contador-ep"><button type="button" class="btn-icone" data-q="-1" aria-label="Menos episódios">${icone('menos')}</button>
        <output id="f-qtd">${f.quantidade}</output>
        <button type="button" class="btn-icone" data-q="1" aria-label="Mais episódios">${icone('mais')}</button></div></div>
    <p class="eps-resumo" id="f-eps-resumo">${htmlResumoEps()}</p>
  </div>`;
}
function htmlResumoEps() {
  const f = est.form;
  const temp = f.temporadas.find((t) => t.numero === f.temporada);
  const ate = f.ep + f.quantidade - 1;
  const serie = limSerie()?.max === maxAtual() ? limSerie() : null; // a regra das séries é o que está limitando?
  return `Vamos assistir: <b>${f.temporada ? `T${f.temporada} · ` : ''}EP ${f.ep}${f.quantidade > 1 ? ` ao ${ate}` : ''}</b>`
    + (temp && ate > temp.episodios ? ' <span>(continua na próxima temporada)</span>' : '')
    + `<small>${[temp ? `${temp.numero ? `T${temp.numero}` : 'Especiais'}: ${temp.episodios} episódios` : '', serie ? '' : `máx. ${maxAtual()} neste horário`].filter(Boolean).join(' · ')}</small>`
    + (serie ? `<em class="eps-limite">Máx. ${serie.max} por período: ${esc(serie.motivo)}.</em>` : '');
}

// "Episódio de até 45 min" -> "Até 45 min" (o nome completo fica no título do botão)
const rotuloCurto = (r) => String(r || '').replace(/^epis[óo]dios?\s+(de\s+)?/i, '').replace(/^\p{Ll}/u, (l) => l.toUpperCase());

function htmlFormulario() {
  const c = est.categoria;
  const f = est.form;
  const lim = limAtual();
  const cabe = c.opcoes.map((o) => qtdCabe(c, o, lim) >= 1);
  const baixa = c.opcoes.map((o) => abaixoDaFaixa(c, o, f.duracao));
  if (!cabe[f.opcao]) f.opcao = Math.max(cabe.indexOf(true), 0);
  const nenhuma = !cabe.includes(true);
  f.quantidade = Math.max(1, Math.min(f.quantidade, maxAtual() || 1));
  const opcoes = c.opcoes.length > 1
    ? `<div class="fp-valor"><div class="fp-valor-cab"><span class="rotulo">Duração</span><span class="dica-dur" id="f-dur" ${htmlDuracao() ? '' : 'hidden'}>${htmlDuracao()}</span></div><div class="opcoes">${c.opcoes.map((o, i) => `
        <button type="button" class="opcao${baixa[i] ? ' abaixo' : ''}" data-op="${i}" aria-pressed="${i === f.opcao}" title="${esc(o.rotulo)}" ${cabe[i] && !baixa[i] ? '' : 'disabled'}><span>${esc(rotuloCurto(o.rotulo))}</span><b>${brl(o.valor)}</b></button>`).join('')}</div></div>`
    : '';
  const precoTopo = c.opcoes.length > 1 ? '' : `<span class="fp-preco"><b id="f-preco-un">${brl(precoItem(c, c.opcoes[0], f.duracao, est.categorias))}</b><small id="f-preco-txt">${esc(textoPrecoTopo(c))}</small></span>`;
  const qtd = c.usa_quantidade ? '' : (lim.minutos != null ? `<p class="dica" id="f-lim">Sobram ${textoTempo(lim.minutos)} ${NA_PER[est.periodo] || ''} neste dia: ${textoCabe(lim.minutos, c)}.</p>` : '');
  return `<div class="pd-passo"><h4><span class="n">3</span> Detalhes</h4>
    <div class="form-patro">
      <div class="fp-img"><img id="f-capa" src="${esc(f.capa || c.imagem_url || 'img/categorias/filme.svg')}" alt="">${c.descricao ? `<p>${esc(c.descricao)}</p>` : ''}</div>
      <form class="fp-campos" id="f-patro">
        <div class="fp-topo"><button type="button" class="btn-icone" id="f-voltar" aria-label="Trocar tipo">${icone('voltar')}</button><h4>${esc(c.nome)}</h4>${precoTopo}</div>
        ${opcoes}${qtd}
        ${c.pede_titulo ? `<div><label class="rotulo" for="f-titulo">O que vamos assistir? <span id="f-selo">${seloClasse(f.conteudo)}</span></label>
          <div class="busca-cat">${usaCatalogo(c) ? `<img class="f-mini" id="f-capa-mini" src="${esc(f.capa || c.imagem_url || 'img/categorias/filme.svg')}" alt="">` : ''}<input class="campo" id="f-titulo" maxlength="120" required autocomplete="off" placeholder="${esc(usaCatalogo(c) ? 'Digite o nome para buscar no catálogo' : (c.dica_titulo || 'Nome do título'))}" value="${esc(f.titulo)}">
          ${usaCatalogo(c) ? '<div class="busca-res" id="f-res" hidden></div>' : ''}</div></div>` : ''}
        ${htmlEps()}
        <div><label class="rotulo" for="f-msg">Mensagem (opcional)</label>
          <textarea class="campo" id="f-msg" maxlength="300" placeholder="Escreva algo para a gente">${esc(f.mensagem)}</textarea></div>
        ${htmlSaldoForm()}
        <div class="resumo-total"><div><small>${esc(fmtDia(est.dia, { weekday: 'short', day: 'numeric', month: 'short' }))} · ${nomePeriodo(est.periodo)}</small>Total</div>
          ${htmlTotal()}</div>
        ${nenhuma ? `<p class="aviso-lim">Neste horário ${lim.minutos != null ? `só sobram ${textoTempo(lim.minutos)}` : 'não cabe mais nada'}${lim.eps && c.usa_quantidade ? ` (máx. ${lim.eps} ${esc(c.rotulo_quantidade)})` : ''}. Escolha outro tipo ou outro dia.</p>` : ''}
        <button class="btn btn-primario btn-grande btn-bloco fp-enviar${textoBotaoPatrocinar() !== 'Patrocinar' ? ' com-saldo' : ''}" type="submit" ${nenhuma ? 'disabled data-nenhuma="1"' : f.vendoDur ? 'disabled' : ''}>${textoBotaoPatrocinar()}</button>
        <div class="pagamento-info"><span>${icone('pix')} PIX</span><span>${icone('cartao')} Cartão</span><span>${icone('cadeado')} Pagamento seguro pelo Mercado Pago</span></div>
      </form>
    </div></div>`;
}

function textoPrecoTopo(c) {
  return c.usa_quantidade ? `por ${(c.opcoes[0]?.rotulo || '').replace(/^\p{Lu}/u, (l) => l.toLowerCase())}` : (c.opcoes[0]?.rotulo || '');
}
function atualizarCurto() {
  const tx = $('#f-preco-txt'); if (tx && est.categoria) tx.textContent = textoPrecoTopo(est.categoria);
  const un = $('#f-preco-un');
  if (un) un.textContent = brl(precoItem(est.categoria, est.categoria.opcoes[0], est.form.duracao, est.categorias));
  pintarTotal();
}

function redesenharEps() {
  const el = $('#f-eps');
  if (!el) return;
  el.outerHTML = htmlEps();
  ligarEps();
}
function ligarEps() {
  const el = $('#f-eps');
  if (!el) return;
  const f = est.form;
  const atualizar = () => { $('#f-eps-resumo').innerHTML = htmlResumoEps(); $('#f-qtd').textContent = f.quantidade; pintarTotal(); };
  el.querySelectorAll('[data-q]').forEach((b) => {
    b.onclick = () => { f.quantidade = Math.min(Math.max(f.quantidade + Number(b.dataset.q), 1), Math.max(maxAtual(), 1)); mudou(); };
  });
  // mexeu nos episódios: a duração, a faixa, o preço e o máximo são os dos episódios escolhidos agora
  const mudou = () => { atualizar(); recalcularDuracao(); };
  const maxEp = () => f.temporadas.find((t) => t.numero === f.temporada)?.episodios || 9999;
  $('#f-temp', el).onchange = (e) => { f.temporada = Math.max(0, parseInt(e.target.value, 10) || 0); f.ep = Math.min(f.ep, maxEp()); $('#f-ep', el).max = maxEp(); $('#f-ep', el).value = f.ep; carregarDuracao(); atualizar(); };
  $('#f-ep', el).oninput = (e) => { const v = parseInt(e.target.value, 10); if (v >= 1) { f.ep = Math.min(v, maxEp()); mudou(); } };
  $('#f-ep', el).onblur = (e) => { e.target.value = f.ep; };
  el.querySelectorAll('[data-e]').forEach((b) => {
    b.onclick = () => { f.ep = Math.min(Math.max(f.ep + Number(b.dataset.e), 1), maxEp()); $('#f-ep', el).value = f.ep; mudou(); };
  });
  est.atualizarEps = atualizar;
}

function ligarFormulario() {
  const f = $('#f-patro');
  const c = est.categoria;
  const atualizarTotal = () => { pintarTotal(); };
  $('#f-voltar').onclick = () => { est.categoria = null; renderPainelDia(); };
  f.querySelectorAll('[data-op]').forEach((b) => {
    b.onclick = () => {
      est.form.opcao = Number(b.dataset.op);
      f.querySelectorAll('[data-op]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
      if (c.usa_quantidade) {
        est.form.quantidade = Math.max(1, Math.min(est.form.quantidade, maxAtual() || 1));
        est.atualizarEps?.();
      }
      atualizarTotal();
    };
  });
  $('#f-titulo')?.addEventListener('input', (e) => { est.form.titulo = e.target.value; });
  ligarBuscaCatalogo();
  ligarEps();
  $('#f-msg').addEventListener('input', (e) => { est.form.mensagem = e.target.value; });
  f.onsubmit = (e) => {
    e.preventDefault();
    if (est.dia) marcar('cal_patrocinar', `${diaCurto(est.dia)}${est.periodo ? ' · ' + nomePeriodo(est.periodo).toLowerCase() : ''} · ${c.nome || ''}`);
    if (c.pede_titulo && !est.form.titulo.trim()) { $('#f-titulo').focus(); return; }
    if (exigeCatalogo(c) && !est.form.catalogo) {
      const cx = $('#f-res');
      if (cx) { cx.innerHTML = '<p class="busca-info aviso">Escolha o título na lista do catálogo (digite o nome e toque nele).</p>'; cx.hidden = false; }
      $('#f-titulo').focus();
      return;
    }
    if (est.form.vendoDur) return; // o preço depende da duração, que está chegando
    const o = c.opcoes[est.form.opcao];
    const qtd = c.usa_quantidade ? est.form.quantidade : 1;
    const precisa = minutosPedido({ categoria: c, opcao: o, quantidade: qtd, duracao: est.form.duracao, tipo: tipoCatalogo(c) });
    const lim = limAtual();
    if (lim.minutos != null && precisa > lim.minutos) {
      aviso(`${c.usa_quantidade ? `${qtd} ${c.rotulo_quantidade} dão` : 'Esse título tem'} ${textoTempo(precisa)} e ${textoSobra()} neste dia. Escolha menos ou outro horário.`, 'erro', 8000);
      return;
    }
    patrocinar({
      categoria_id: c.id, opcao: est.form.opcao, quantidade: qtd,
      ...(c.usa_quantidade ? { temporada: est.form.temporada, ep_inicio: est.form.ep } : {}),
      ...(est.form.catalogo ? { catalogo: est.form.catalogo } : {}),
      ...(est.form.duracao ? { duracao: est.form.duracao } : {}),
      titulo: est.form.titulo.trim(), capa_url: est.form.capa || null, mensagem: est.form.mensagem.trim(), data: est.dia, periodo: est.periodo,
    }, {
      titulo: est.form.titulo.trim() || c.nome, imagem: est.form.capa || c.imagem_url,
      detalhe: `${c.nome} · ${c.usa_quantidade ? textoEps({ quantidade: qtd, temporada: est.form.temporada, ep_inicio: est.form.ep }) : o.rotulo} · ${fmtDia(est.dia, { weekday: 'short', day: 'numeric', month: 'short' })}, ${nomePeriodo(est.periodo).toLowerCase()}`,
      valor: totalAtual(),
    });
  };
}

// =====================================================================
//  Pagamento
// =====================================================================
const CHAVE_PENDENTE = 'pedido-pendente';

async function patrocinar(pedido, resumo) {
  if (!est.usuario) {
    sessionStorage.setItem(CHAVE_PENDENTE, JSON.stringify({ pedido, resumo }));
    abrirLogin('Entre para patrocinar. Depois você volta direto para este pedido.');
    return;
  }
  if (!est.perfil?.confirmado) {
    const ok = await abrirCadastro();
    if (!ok) return;
  }
  confirmarPedido(pedido, resumo);
}

function retomarPedidoPendente() {
  const salvo = sessionStorage.getItem(CHAVE_PENDENTE);
  if (!salvo || !est.usuario) return;
  sessionStorage.removeItem(CHAVE_PENDENTE);
  try {
    const { pedido, resumo } = JSON.parse(salvo);
    if (pedido.data) { abrirFolha(est.categorias.find((c) => String(c.id) === String(pedido.categoria_id)) || null); est.dia = pedido.data; est.periodo = pedido.periodo; est.ref = deYmd(pedido.data); renderCalendario(); }
    patrocinar(pedido, resumo);
  } catch { /* pedido inválido: ignora */ }
}

function confirmarPedido(pedido, resumo) {
  const m = abrirModal(`
    <h3>Confirmar patrocínio</h3>
    <p class="sub" id="c-sub">O Mercado Pago abre numa aba nova para você pagar com PIX ou cartão. Esta página fica esperando e confirma sozinha.</p>
    <div class="resumo-pedido"><img src="${esc(resumo.imagem || 'img/categorias/filme.svg')}" alt="">
      <div><b>${esc(resumo.titulo)}</b><small>${esc(resumo.detalhe)}</small></div></div>
    <div class="resumo-total" style="margin-top:14px"><div><small>Patrocinador</small>${esc(est.perfil?.nome || '')}</div><strong>${brl(resumo.valor)}</strong></div>
    <div class="resumo-saldo" id="c-saldo" hidden></div>
    <div class="modal-acoes">
      <button class="btn btn-primario btn-grande" id="c-pagar">Ir para o pagamento</button>
      <div class="pagamento-info"><span>${icone('pix')} PIX</span><span>${icone('cartao')} Cartão</span><span>${icone('cadeado')} Mercado Pago</span></div>
    </div>
    <p class="dica" id="c-reserva" style="text-align:center">O horário fica reservado para você por ${est.site?.minutos_reserva || 30} minutos enquanto paga.</p>`);
  // saldo da pessoa (sobra de trocas): descontado deste pedido
  let usarSaldo = 0;
  (async () => {
    const saldo = api.meuSaldo ? await api.meuSaldo().catch(() => 0) : 0;
    usarSaldo = Math.min(saldo, Number(resumo.valor) || 0);
    if (!(usarSaldo > 0) || !m.isConnected) return;
    const resto = Math.round((resumo.valor - usarSaldo) * 100) / 100;
    const cx = $('#c-saldo', m);
    cx.hidden = false;
    cx.innerHTML = `<span>${icone('estrela')} Seu saldo</span><b>− ${brl(usarSaldo)}</b><span>Você paga</span><strong>${brl(resto)}</strong>`;
    if (resto <= 0) { $('#c-pagar', m).textContent = 'Usar meu saldo e confirmar'; m.querySelector('.pagamento-info')?.setAttribute('hidden', ''); $('#c-sub', m).textContent = 'Seu saldo cobre tudo: não precisa pagar nada. É só confirmar.'; $('#c-reserva', m).hidden = true; }
  })();
  $('#c-pagar', m).onclick = async (e) => {
    const b = e.currentTarget;
    marcar('iniciou_pagamento', `${resumo.titulo} · ${brl(resumo.valor)}`);
    carregando(b, true, 'Preparando pagamento…');
    // A aba nova precisa ser aberta já no clique (senão o navegador bloqueia). Com saldo pagando tudo, não precisa.
    const janela = modoDemo || usarSaldo >= resumo.valor ? null : window.open('', '_blank');
    if (janela) {
      try { janela.document.write('<title>Abrindo o Mercado Pago…</title><body style="background:#0d0b14;color:#eee;font:18px system-ui;display:grid;place-items:center;height:100vh;margin:0">Abrindo o Mercado Pago…</body>'); } catch { /* ignora */ }
    }
    try {
      const r = await api.pagar(pedido);
      if (r.pago) { janela?.close(); patrocinioConfirmado(resumo); return; }
      if (r.url) {
        if (janela) janela.location.href = r.url;
        aguardarPagamento(r, resumo, janela, pedido);
        return;
      }
      janela?.close();
      if (r.demo) checkoutDemo(r, resumo);
    } catch (err) {
      janela?.close();
      aviso(err.message, 'erro', 6000);
      carregando(b, false);
      if (pedido.data) renderCalendario();
    }
  };
}

// Espera o pagamento feito na outra aba: confere sozinho até o Mercado Pago avisar.
function aguardarPagamento(r, resumo, janela, pedido) {
  const m = abrirModal(`
    <div class="aguardando">
      <div class="aguardando-anel" aria-hidden="true"></div>
      <h3>Aguardando o pagamento</h3>
      <p class="sub">Pague na aba do Mercado Pago (PIX ou cartão). Assim que for aprovado, esta página confirma sozinha. Pode deixar ela aberta.</p>
      <div class="resumo-pedido"><img src="${esc(resumo.imagem || 'img/categorias/filme.svg')}" alt="">
        <div><b>${esc(resumo.titulo)}</b><small>${esc(resumo.detalhe)}</small></div><strong>${brl(resumo.valor)}</strong></div>
      <div class="modal-acoes">
        <a class="btn btn-primario" id="a-abrir" href="${esc(r.url)}" target="_blank" rel="noopener">${janela ? 'Abrir o pagamento de novo' : 'Abrir o pagamento'}</a>
        <button class="btn btn-vidro" id="a-fechar">Desistir e liberar o horário</button>
      </div>
      <p class="dica" id="a-status" style="text-align:center">Conferindo…</p>
    </div>`, { aoFechar: () => parar() });
  let ativo = true, timer;
  const limite = Date.now() + (est.site?.minutos_reserva || 30) * 60_000 + 10 * 60_000;
  const parar = () => { ativo = false; clearTimeout(timer); document.removeEventListener('visibilitychange', conferir); };
  const conferir = async () => {
    if (!ativo) return;
    clearTimeout(timer);
    let st = null;
    try { st = await api.statusPatrocinio(r.id); } catch { /* tenta de novo */ }
    if (!ativo) return;
    if (st === 'pago') {
      parar();
      marcar('pagou', `${resumo.titulo} · ${brl(resumo.valor)}`);
      try { janela?.close(); } catch { /* ignora */ }
      fecharModal();
      if (!$('#folha').hidden) fecharFolha();
      abrirModal(`<div class="aprovado"><div class="aprovado-ok" aria-hidden="true">✓</div>
        <h3>Pagamento aprovado! 💜</h3>
        <p class="sub"><b>${esc(resumo.titulo)}</b> está garantido. Obrigado pelo patrocínio!</p>
        <div class="modal-acoes"><button class="btn btn-primario btn-grande js-fechar">Ver na agenda</button></div></div>`);
      est.metas = await api.metas();
      renderOpcoes();
      est.podioUltimo = undefined;
      await Promise.all([renderSemana(), renderPodio()]);
      return;
    }
    if (st === 'cancelado' || st === 'conflito' || Date.now() > limite) {
      parar();
      const s = $('#a-status', m);
      if (s) s.textContent = st === 'conflito'
        ? 'Pagamento recebido, mas o horário já tinha sido ocupado. A gente vai falar com você para remarcar ou devolver.'
        : 'O pagamento não foi concluído. Se pagou agora há pouco, aguarde alguns minutos e recarregue a página.';
      return;
    }
    timer = setTimeout(conferir, 4000);
  };
  $('#a-fechar', m).onclick = async (e) => {
    carregando(e.currentTarget, true, 'Liberando…');
    parar();
    try { janela?.close(); } catch { /* ignora */ }
    await api.cancelarReserva(r.id);
    // se pagou um instante antes de desistir, o pagamento continua valendo
    const st = await api.statusPatrocinio(r.id).catch(() => null);
    fecharModal();
    if (st === 'pago') { aviso('Seu pagamento já tinha sido aprovado. O patrocínio está garantido! 💜', 'ok', 7000); renderSemana(); renderPodio(); }
    else aviso('Tudo bem! O horário foi liberado.', 'ok', 4000);
    if (pedido.data) renderCalendario();
  };
  document.addEventListener('visibilitychange', conferir); // confere na hora em que a pessoa volta para a aba
  $('#a-status', m).textContent = 'Esperando a confirmação do Mercado Pago…';
  timer = setTimeout(conferir, 4000);
}

function checkoutDemo(r, resumo) {
  const m = abrirModal(`
    <div class="checkout-demo">
      <h3>Pagamento (simulação)</h3>
      <p class="sub">No site de verdade, aqui abre o Mercado Pago com o QR Code do PIX ou o formulário do cartão.</p>
      <div class="qr-falso" aria-hidden="true"></div>
      <strong style="font-size:26px;font-family:var(--fonte-titulo)">${brl(r.valor)}</strong>
      <div class="modal-acoes"><button class="btn btn-primario btn-grande" id="d-ok">Simular pagamento aprovado</button>
        <button class="btn btn-vidro js-fechar">Desistir</button></div>
    </div>`);
  $('#d-ok', m).onclick = async (e) => {
    carregando(e.currentTarget, true, 'Confirmando…');
    await api.confirmarDemo(r.id);
    patrocinioConfirmado(resumo);
  };
}
async function patrocinioConfirmado(resumo) {
  marcar('pagou', `${resumo.titulo} · ${brl(resumo.valor)}`);
  fecharModal();
  aviso(`Patrocínio confirmado: ${resumo.titulo}. Obrigado! 💜`, 'ok', 6000);
  if (!$('#folha').hidden) fecharFolha();
  est.metas = await api.metas();
  renderOpcoes();
  est.podioUltimo = undefined;
  await Promise.all([renderSemana(), renderPodio(), renderCalendario(), carregarConta()]);
}

document.addEventListener('click', (e) => {
  if (!e.target.closest('#conta')) { const m = $('#menu-conta'); if (m) m.hidden = true; }
});
ligarCalendario();
// Altura real da tela (no celular, 100vh inclui as barras do navegador e esconde as abas de baixo)
function medirAltura() {
  const h = window.visualViewport?.height || window.innerHeight;
  document.documentElement.style.setProperty('--altura', `${Math.round(h)}px`);
}
medirAltura();
window.addEventListener('resize', medirAltura);
window.visualViewport?.addEventListener('resize', medirAltura);
window.addEventListener('orientationchange', () => setTimeout(medirAltura, 300));

ligarTela();
// Botão Voltar do celular/navegador fecha a camada de cima, igual ao X
ligarVoltar(() => {
  const c = [];
  const tut = document.querySelector('.tut.aberto'); // saindo (sem .aberto) já não conta
  if (!document.body.classList.contains('com-tutorial') && matchMedia('(max-width: 860px)').matches && document.body.dataset.aba && document.body.dataset.aba !== 'opcoes') {
    c.push({ fechar: () => { document.body.dataset.aba = 'opcoes'; } });
  }
  if (!$('#folha').hidden) {
    c.push({ fechar: () => { if (!$('#folha').hidden) fecharFolha(); } });
    if ($('#folha').dataset.passo === 'dia') c.push({ fechar: () => $('#pd-fechar')?.click() });
  }
  if (document.querySelector('.modal-fundo')) c.push({ fechar: () => fecharModal() });
  if (tut) {
    c.push({ fechar: () => {
      const v = tut.querySelector('.tut-voltar');
      (v && !v.hidden ? v : tut.querySelector('.tut-pular:not([hidden])') || tut.querySelector('.tut-prox'))?.click();
    } });
  }
  return c;
});
iniciar().catch((e) => {
  console.error(e);
  aviso('Não foi possível carregar o site agora. Tente recarregar a página.', 'erro', 10000);
});
