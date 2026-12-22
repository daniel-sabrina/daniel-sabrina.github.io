// Tutorial "Como funciona": uma mãozinha aponta e a pessoa toca de verdade em cada passo.
// Nada é criado nem cobrado: o tutorial para antes do botão Patrocinar e explica o resto.
// Aparece sozinho só na primeira visita; depois, pelo botão "Como funciona".
const CHAVE = 'tutorial-visto-v1';
const celular = () => matchMedia('(max-width: 860px)').matches;
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const visivel = (el) => { if (!el) return false; const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
const primeiro = (sel) => [...document.querySelectorAll(sel)].find(visivel) || null;

const MAO = `<svg viewBox="0 0 64 64" aria-hidden="true"><path d="M24 30V12a5 5 0 0 1 10 0v15l2-.6a5 5 0 0 1 6 3.4l.2.8 1.6-.4a5 5 0 0 1 6 3.5l.2.9.6-.1a5 5 0 0 1 6 4.9V46c0 9-7 16-16 16h-6.5a14 14 0 0 1-11-5.4L13.6 45.3a5.2 5.2 0 0 1 7.6-7l2.8 2.9z" fill="#fff" stroke="#1b1530" stroke-width="2.6" stroke-linejoin="round"/><path d="M34 27v10M43 31v7M51 35v5" stroke="#1b1530" stroke-width="2.4" stroke-linecap="round"/></svg>`;

// Ilustrações (para o que não dá para tocar de verdade sem criar nada)
const ILU = {
  calendario: `<div class="tu-cal">
      <div class="tu-sem">${['S', 'T', 'Q', 'Q', 'S', 'S', 'D'].map((d) => `<i>${d}</i>`).join('')}</div>
      <div class="tu-grade">${[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14].map((n) => {
        const cls = [2, 4, 9].includes(n) ? 'oc' : [3, 5, 8, 10, 12].includes(n) ? 'li' : '';
        return `<b class="${cls}${n >= 8 ? ' na' : ''}" ${n === 10 ? 'data-mao' : ''}>${n}</b>`;
      }).join('')}</div>
      <div class="tu-faixa">${[0, 1, 1, 0, 1, 0, 0].map((c, i) => (c ? `<span class="c c${i}"></span>` : '<span></span>')).join('')}</div>
      <div class="tu-leg"><span><i class="li"></i>Livre</span><span><i class="oc"></i>Patrocinado</span></div></div>`,
  periodo: `<div class="tu-per">
      <span class="x">Manhã<small>Indisponível</small></span>
      <span class="oc">Tarde<small>Patrocinado</small></span>
      <span class="li" data-mao>Noite<small>Livre</small></span></div>`,
  quantidade: `<div class="tu-qtd">
      <div class="tu-busca"><span class="capa"></span><span><b>Frieren</b><small>Anime · temporada 1</small></span></div>
      <div class="tu-linha"><span>Episódios</span><span class="tu-passo"><i>−</i><b>3</b><i data-mao>+</i></span></div>
      <div class="tu-total"><span>Total</span><b>R$ 15,00</b></div></div>`,
  cadastro: `<div class="tu-cad">
      <span class="tu-google" data-mao><i>G</i> Entrar com Google</span>
      <div class="tu-perfil"><span class="foto"></span><span><b>Seu nome</b><small>e sua foto no pódio</small></span></div></div>`,
  pagamento: `<div class="tu-pag">
      <span class="pix" data-mao><b>PIX</b><small>na hora</small></span>
      <span><b>Cartão</b><small>crédito ou débito</small></span>
      <p>Pagamento seguro pelo Mercado Pago</p></div>`,
};

// g = ganchos do site: { abrirFolha(catId), fecharFolha(), voltarCalendario(), abrirMetas(), fecharModal() }
function criarPassos(g, ctx) {
  const noCal = () => primeiro('#cal-corpo .cm-dia.tem-livre:not(.inativo), #cal-corpo .slot.livre');
  const folhaAberta = () => !document.querySelector('#folha')?.hidden;
  const passoFolha = () => document.querySelector('#folha')?.dataset.passo;
  return [
    { titulo: 'Bem-vindo! 👋', texto: 'Aqui você escolhe o que o Daniel e a Sabrina assistem ao vivo. Vamos fazer juntos: é só tocar onde a mãozinha mostrar. Nada é cobrado.' },
    {
      aba: 'opcoes', acao: true, titulo: '1. Escolha o tipo',
      texto: 'Filme, série, anime, desenho… Cada cartão mostra o preço inicial. <b>Toque no cartão</b> para continuar.',
      preparar: () => { g.fecharModal(); g.fecharFolha(); ctx.semDia = false; },
      alvo: () => primeiro('.opcoes-grade .opc[aria-label*="Anime" i]') || primeiro('.opcoes-grade .opc:not(.opc-meta)'),
      aoTocar: (el) => { ctx.cat = el.dataset.cat; },
    },
    {
      acao: true, titulo: '2. Escolha um dia livre',
      texto: 'Dias em <b class="tu-verde">verde</b> têm horário livre; os <b class="tu-roxo">roxos</b> já foram patrocinados. Embaixo do mês aparecem as capas de cada dia. <b>Toque num dia livre.</b>',
      preparar: async () => {
        if (!folhaAberta()) { g.abrirFolha(ctx.cat); await espera(500); }
        if (passoFolha() === 'dia') { g.voltarCalendario(); await espera(400); }
      },
      alvo: noCal,
      // sem dia livre na tela: mostra um calendário de exemplo
      semAlvo: () => { ctx.semDia = true; return 'calendario'; },
    },
    {
      acao: true, titulo: '3. Escolha o período',
      texto: 'Manhã, tarde ou noite: <b>toque num período livre</b> desse dia.',
      pular: () => !ctx.semDia && !!document.querySelector('#painel-dia .periodo.escolhido'),
      alvo: () => (ctx.semDia ? false : primeiro('#painel-dia .periodo.livre')),
      semAlvo: () => 'periodo',
    },
    {
      titulo: '4. O que assistir e quanto custa',
      texto: 'Digite o nome e a capa aparece sozinha. Escolha quantos episódios (ou a duração do filme) e o total aparece na hora.',
      alvo: () => (ctx.semDia ? false : primeiro('#painel-dia .resumo-total')),
      semAlvo: () => 'quantidade',
    },
    {
      titulo: '5. Toque em Patrocinar',
      texto: 'Com tudo escolhido, é só tocar em <b>Patrocinar</b>. Aqui no tutorial a gente não toca, para não criar nada de verdade.',
      pular: () => ctx.semDia,
      alvo: () => primeiro('#painel-dia .fp-enviar'),
      semAlvo: () => null,
    },
    { ilustra: 'cadastro', titulo: '6. Entre com sua conta', texto: 'Entre com o Google e coloque seu nome e foto. É assim que você aparece na agenda e no pódio.' },
    { ilustra: 'pagamento', titulo: '7. Pague por PIX ou cartão', texto: 'O pagamento é pelo Mercado Pago. Assim que for aprovado, o seu horário fica reservado com a sua capa.' },
    {
      aba: 'inicio', titulo: 'Agenda da semana', texto: 'Aqui aparece o que vai passar nesta semana, com a capa e quem patrocinou. Toque num item para ver tudo daquele dia.',
      preparar: () => { g.fecharModal(); g.fecharFolha(); },
      alvo: () => (celular() && primeiro('#lista-semana > li:first-child')) || primeiro('.bloco-agenda'),
    },
    {
      aba: 'podio', titulo: 'Pódio do mês', texto: 'Cada patrocínio conta no mês do dia da live. Quem mais patrocinar sobe no pódio, com foto e o que patrocinou.',
      alvo: () => (celular() && primeiro('#podio-palco')) || primeiro('.bloco-podio'),
    },
    {
      aba: 'opcoes', acao: true, titulo: 'Metas coletivas',
      texto: 'Quer ajudar sem escolher um dia? <b>Toque nas metas</b> para ver todas.',
      preparar: () => g.fecharModal(),
      alvo: () => primeiro('.opc-meta'),
      semAlvo: () => null,
    },
    {
      titulo: 'Todas as metas',
      texto: 'Cada meta mostra quanto falta, quem já apoiou e o botão <b>Contribuir</b>, com qualquer valor. Quando completar, a gente assiste.',
      preparar: async () => { if (document.querySelector('.opc-meta') && !document.querySelector('.modal-metas')) { g.abrirMetas(); await espera(600); } },
      pular: () => !document.querySelector('.opc-meta'),
      alvo: () => primeiro('.modal-metas .mt-card'),
      semAlvo: () => null,
    },
    {
      titulo: 'Pronto! 🎉', texto: 'Se quiser ver de novo, é só tocar em <b>Como funciona</b>.',
      preparar: () => g.fecharModal(),
      alvo: () => primeiro('#btn-como'),
    },
  ];
}

let ativo = null;

export function jaViu() { try { return !!localStorage.getItem(CHAVE); } catch { return true; } }

export function abrirTutorial({ ganchos, aoTerminar = null } = {}) {
  if (ativo) return;
  const g = { abrirFolha() {}, fecharFolha() {}, voltarCalendario() {}, abrirMetas() {}, fecharModal() {}, ...ganchos };
  const ctx = { cat: null, semDia: false };
  const lista = criarPassos(g, ctx);
  const abaAntes = document.body.dataset.aba;
  const raiz = document.createElement('div');
  raiz.className = 'tut';
  raiz.setAttribute('role', 'dialog');
  raiz.setAttribute('aria-modal', 'true');
  raiz.setAttribute('aria-label', 'Como funciona');
  raiz.innerHTML = `<div class="tut-foco"></div>
    <div class="tut-bloq" data-b="t"></div><div class="tut-bloq" data-b="b"></div><div class="tut-bloq" data-b="l"></div><div class="tut-bloq" data-b="r"></div>
    <div class="tut-balao" tabindex="-1"><div class="tut-ilustra"></div><h3></h3><p></p>
      <div class="tut-pe"><div class="tut-pontos">${lista.map(() => '<i></i>').join('')}</div>
        <div class="tut-botoes"><button class="tut-pular" type="button">Pular</button><button class="btn btn-vidro btn-mini tut-voltar" type="button">Voltar</button><button class="btn btn-primario btn-mini tut-prox" type="button">Próximo</button></div></div></div>
    <div class="tut-mao">${MAO}<span class="tut-onda"></span><span class="tut-dica">Toque aqui para continuar</span></div>`;
  document.body.appendChild(raiz);
  document.body.classList.add('com-tutorial');
  const $ = (s) => raiz.querySelector(s);
  let i = 0, toque = null, relogio = null, vez = 0, alvo = null, ilustra = null, ultimo = '';

  function fechar(concluiu) {
    vez++;
    clearInterval(toque); clearInterval(relogio);
    removeEventListener('resize', posicionar);
    removeEventListener('scroll', posicionar, true);
    removeEventListener('keydown', teclas, true);
    document.removeEventListener('click', aoClicar, true);
    raiz.classList.remove('aberto');
    setTimeout(() => raiz.remove(), 250);
    document.body.classList.remove('com-tutorial');
    g.fecharModal(); g.fecharFolha();
    if (abaAntes) document.body.dataset.aba = abaAntes;
    try { localStorage.setItem(CHAVE, '1'); } catch { /* ignora */ }
    ativo = null;
    aoTerminar?.(concluiu ? 'concluiu' : `pulou no passo ${i + 1}`);
    document.querySelector('#btn-como')?.focus?.();
  }

  // posição de tudo (roda também ao rolar, mudar o tamanho e a cada instante, porque as janelas animam)
  function posicionar() {
    const p = lista[i];
    const foco = $('.tut-foco'), balao = $('.tut-balao');
    const W = innerWidth, H = innerHeight, m = 10;
    // o site redesenha (o calendário, por exemplo): acha o alvo de novo
    if (alvo && !document.contains(alvo) && !raiz.classList.contains('trocando')) { alvo = p.alvo?.() || null; if (alvo) moverMao(); }
    const el = alvo && document.contains(alvo) ? alvo : null;
    const r = el?.getBoundingClientRect();
    const chave = r ? [r.left, r.top, r.width, r.height, W, H, i, balao.offsetHeight].map(Math.round).join() : `c${W}x${H}x${i}x${balao.offsetHeight}`;
    if (chave === ultimo) return;
    ultimo = chave;
    const bloq = (k, s) => Object.assign(raiz.querySelector(`[data-b="${k}"]`).style, s);
    if (r) {
      const pad = 6, L = r.left - pad, T = r.top - pad, R = r.right + pad, B = r.bottom + pad;
      Object.assign(foco.style, { left: `${L}px`, top: `${T}px`, width: `${R - L}px`, height: `${B - T}px`, opacity: 1 });
      raiz.classList.add('com-foco');
      // passo de tocar: o buraco deixa o toque passar; nos outros, tudo fica bloqueado
      if (p.acao) {
        bloq('t', { left: 0, top: 0, width: '100%', height: `${Math.max(0, T)}px` });
        bloq('b', { left: 0, top: `${B}px`, width: '100%', height: `${Math.max(0, H - B)}px` });
        bloq('l', { left: 0, top: `${T}px`, width: `${Math.max(0, L)}px`, height: `${B - T}px` });
        bloq('r', { left: `${R}px`, top: `${T}px`, width: `${Math.max(0, W - R)}px`, height: `${B - T}px` });
      } else {
        bloq('t', { left: 0, top: 0, width: '100%', height: '100%' });
        ['b', 'l', 'r'].forEach((k) => bloq(k, { width: 0, height: 0 }));
      }
      const bw = Math.min(380, W - m * 2);
      balao.style.width = `${bw}px`;
      const bh = balao.offsetHeight;
      const embaixo = H - r.bottom, emcima = r.top;
      let top, left = Math.max(m, Math.min(W - bw - m, r.left + r.width / 2 - bw / 2));
      if (embaixo >= bh + 24) top = r.bottom + 16;
      else if (emcima >= bh + 24) top = r.top - bh - 16;
      else if (W - r.right >= bw + 28 || r.left >= bw + 28) {
        // sem espaço em cima nem embaixo: ao lado do destaque
        left = W - r.right >= bw + 28 ? r.right + 16 : r.left - bw - 16;
        top = Math.max(m, Math.min(H - bh - m, r.top + r.height / 2 - bh / 2));
      } else top = embaixo >= emcima ? H - bh - m : m;
      Object.assign(balao.style, { left: `${left}px`, top: `${top}px` });
    } else {
      foco.style.opacity = 0;
      raiz.classList.remove('com-foco');
      bloq('t', { left: 0, top: 0, width: '100%', height: '100%' });
      ['b', 'l', 'r'].forEach((k) => bloq(k, { width: 0, height: 0 }));
      const bw = Math.min(ilustra ? 400 : 380, W - m * 2);
      balao.style.width = `${bw}px`;
      const bh = balao.offsetHeight;
      Object.assign(balao.style, { left: `${(W - bw) / 2}px`, top: `${Math.max(m, (H - bh) / 2)}px` });
    }
    moverMao();
  }

  function pontoDaMao() {
    if (ilustra) return $('.tut-ilustra [data-mao]');
    return lista[i].acao && alvo && document.contains(alvo) ? alvo : null;
  }
  function moverMao() {
    const mao = $('.tut-mao');
    const el = pontoDaMao();
    if (!el) { mao.classList.remove('visivel'); return; }
    const r = el.getBoundingClientRect();
    const x = r.left + r.width * (ilustra ? 0.5 : 0.62), y = r.top + r.height * (ilustra ? 0.55 : 0.6);
    mao.classList.add('visivel');
    mao.classList.toggle('dica-esq', x > innerWidth - 190);
    mao.style.transform = `translate(${x - 18}px, ${y - 4}px)`;
  }
  function clicarMao() {
    const mao = $('.tut-mao');
    if (!mao.classList.contains('visivel')) return;
    mao.classList.remove('clica'); void mao.offsetWidth; mao.classList.add('clica');
    const el = pontoDaMao();
    if (el && ilustra) { el.classList.remove('tocado'); void el.offsetWidth; el.classList.add('tocado'); }
  }
  // tocou fora: uma dica leve, sem travar nada
  function dica() {
    const mao = $('.tut-mao');
    if (raiz.classList.contains('interativo') && mao.classList.contains('visivel')) {
      mao.classList.remove('mostra-dica'); void mao.offsetWidth; mao.classList.add('mostra-dica'); clicarMao();
    } else { const b = $('.tut-prox'); b.classList.remove('pulsa'); void b.offsetWidth; b.classList.add('pulsa'); }
  }

  async function mostrar(n, dir = 1) {
    const minha = ++vez;
    if (n < 0) n = 0;
    if (n >= lista.length) { fechar(true); return; }
    i = n;
    const p = lista[i];
    clearInterval(toque);
    $('.tut-mao').classList.remove('visivel', 'mostra-dica');
    raiz.classList.add('trocando');
    if (p.aba && celular()) document.body.dataset.aba = p.aba;
    try { await p.preparar?.(); } catch { /* segue */ }
    if (minha !== vez) return;
    if (p.pular?.()) { mostrar(i + dir, dir); return; }
    // espera o alvo aparecer (janelas abrindo, calendário carregando)
    alvo = null; ilustra = p.ilustra || null;
    if (p.alvo) {
      // false = já se sabe que não há alvo (não precisa esperar)
      for (let t = 0; t < 30 && !alvo; t++) { alvo = p.alvo(); if (alvo === false) { alvo = null; break; } if (!alvo) await espera(120); if (minha !== vez) return; }
      if (!alvo && p.semAlvo) {
        const alt = p.semAlvo();
        if (alt) ilustra = alt;
        else { mostrar(i + dir, dir); return; }
      }
    }
    raiz.classList.remove('trocando');
    alvo?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
    const interativo = !!(p.acao && alvo);
    $('.tut-ilustra').innerHTML = ilustra ? ILU[ilustra] : '';
    $('.tut-ilustra').hidden = !ilustra;
    $('h3').textContent = p.titulo;
    $('p').innerHTML = interativo ? p.texto : p.texto.replace(/<b>([Tt]oque[^<]*)<\/b>/, '$1');
    raiz.classList.toggle('interativo', interativo);
    raiz.querySelectorAll('.tut-pontos i').forEach((b, k) => b.classList.toggle('ativo', k === i));
    $('.tut-voltar').hidden = i === 0;
    $('.tut-prox').hidden = interativo;
    $('.tut-prox').textContent = i === lista.length - 1 ? 'Começar' : i === 0 ? 'Vamos lá' : 'Próximo';
    $('.tut-pular').hidden = i === lista.length - 1;
    $('.tut-balao').classList.remove('entra'); void $('.tut-balao').offsetWidth; $('.tut-balao').classList.add('entra');
    ultimo = '';
    posicionar();
    setTimeout(clicarMao, 650); toque = setInterval(clicarMao, 2200);
    const focar = interativo ? ($('.tut-voltar').hidden ? $('.tut-pular') : $('.tut-voltar')) : $('.tut-prox');
    focar.focus({ preventScroll: true });
  }

  // o toque de verdade no alvo leva ao próximo passo (o site faz o que sempre faz)
  function aoClicar(e) {
    if (raiz.contains(e.target)) return;
    const p = lista[i];
    if (raiz.classList.contains('interativo') && alvo && alvo.contains(e.target)) {
      raiz.classList.remove('interativo');
      p.aoTocar?.(alvo);
      setTimeout(() => mostrar(i + 1, 1), 60);
    }
  }

  function teclas(e) {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); fechar(false); }
    else if (e.key === 'ArrowRight' && !raiz.classList.contains('interativo')) { e.preventDefault(); mostrar(i + 1, 1); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); mostrar(i - 1, -1); }
  }

  $('.tut-pular').onclick = () => fechar(false);
  $('.tut-voltar').onclick = () => mostrar(i - 1, -1);
  $('.tut-prox').onclick = () => mostrar(i + 1, 1);
  raiz.querySelectorAll('.tut-bloq').forEach((b) => b.addEventListener('click', dica));
  addEventListener('resize', posicionar);
  addEventListener('scroll', posicionar, true);
  addEventListener('keydown', teclas, true);
  document.addEventListener('click', aoClicar, true);
  relogio = setInterval(posicionar, 250);
  ativo = raiz;
  mostrar(0);
  setTimeout(() => raiz.classList.add('aberto'), 20);
}
