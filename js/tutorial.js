// Tutorial "Como funciona": uma mãozinha mostra, passo a passo, como patrocinar.
// Aparece sozinho só na primeira visita; depois, pelo botão "Como funciona".
const CHAVE = 'tutorial-visto-v1';
const celular = () => matchMedia('(max-width: 860px)').matches;

const MAO = `<svg viewBox="0 0 64 64" aria-hidden="true"><path d="M24 30V12a5 5 0 0 1 10 0v15l2-.6a5 5 0 0 1 6 3.4l.2.8 1.6-.4a5 5 0 0 1 6 3.5l.2.9.6-.1a5 5 0 0 1 6 4.9V46c0 9-7 16-16 16h-6.5a14 14 0 0 1-11-5.4L13.6 45.3a5.2 5.2 0 0 1 7.6-7l2.8 2.9z" fill="#fff" stroke="#1b1530" stroke-width="2.6" stroke-linejoin="round"/><path d="M34 27v10M43 31v7M51 35v5" stroke="#1b1530" stroke-width="2.4" stroke-linecap="round"/></svg>`;

// Pequenas ilustrações (cópias simplificadas das telas de dentro da janela de patrocínio)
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

function passos() {
  return [
    { titulo: 'Bem-vindo! 👋', texto: 'Aqui você escolhe o que o Daniel e a Sabrina assistem ao vivo. Em menos de um minuto a gente te mostra como funciona.' },
    { aba: 'opcoes', alvo: '.opcoes-grade .opc:not(.opc-meta)', clicar: true, titulo: '1. Escolha o tipo',
      texto: 'Filme, série, anime, desenho… Cada cartão mostra o preço inicial. Toque no tipo que você quer patrocinar.' },
    { ilustra: 'calendario', titulo: '2. Escolha um dia livre',
      texto: 'Abre o calendário. Dias em <b class="tu-verde">verde</b> têm horário livre; os <b class="tu-roxo">roxos</b> já foram patrocinados. Embaixo do mês aparecem as capas da semana, cada uma no seu dia; toque num dia de outra semana para ver as capas dela.' },
    { ilustra: 'periodo', titulo: '3. Escolha o período',
      texto: 'Manhã, tarde ou noite: escolha um período <b class="tu-verde">livre</b> daquele dia.' },
    { ilustra: 'quantidade', titulo: '4. O que assistir e quanto custa',
      texto: 'Digite o nome e a capa aparece sozinha. Escolha quantos episódios (ou a duração do filme) e o total aparece na hora.' },
    { ilustra: 'cadastro', titulo: '5. Entre com sua conta',
      texto: 'Entre com o Google e coloque seu nome e foto. É assim que você aparece na agenda e no pódio.' },
    { ilustra: 'pagamento', titulo: '6. Pague por PIX ou cartão',
      texto: 'O pagamento é pelo Mercado Pago. Assim que for aprovado, o seu horário fica reservado com a sua capa.' },
    { aba: 'inicio', alvo: '.bloco-agenda', alvoCel: '#lista-semana > li:first-child', titulo: 'Agenda da semana',
      texto: 'Aqui aparece o que vai passar nesta semana, com a capa e quem patrocinou.' },
    { aba: 'podio', alvo: '.bloco-podio', alvoCel: '#podio-palco', titulo: 'Pódio do mês',
      texto: 'Quem mais patrocinar no mês sobe no pódio, com foto e o que patrocinou.' },
    { aba: 'opcoes', alvo: '.opc-meta', clicar: true, titulo: 'Metas coletivas',
      texto: 'Quer ajudar sem escolher um dia? Toque nas metas para ver todas: quanto falta, quem já apoiou e o botão <b>Contribuir</b>, com qualquer valor. Quando completar, a gente assiste.' },
    { alvo: '#btn-como', clicar: true, titulo: 'Pronto! 🎉',
      texto: 'Se quiser ver de novo, é só tocar em <b>Como funciona</b>.' },
  ].filter((p) => !p.alvo || document.querySelector(p.alvo));
}

let ativo = null;
const alvoDe = (p) => (celular() && p.alvoCel && document.querySelector(p.alvoCel)) || (p.alvo ? document.querySelector(p.alvo) : null);

export function jaViu() { try { return !!localStorage.getItem(CHAVE); } catch { return true; } }

export function abrirTutorial({ aoTerminar = null } = {}) {
  if (ativo) return;
  const lista = passos();
  const abaAntes = document.body.dataset.aba;
  const raiz = document.createElement('div');
  raiz.className = 'tut';
  raiz.setAttribute('role', 'dialog');
  raiz.setAttribute('aria-modal', 'true');
  raiz.setAttribute('aria-label', 'Como funciona');
  raiz.innerHTML = `<div class="tut-tampa"></div><div class="tut-foco"></div>
    <div class="tut-balao" tabindex="-1"><div class="tut-ilustra"></div><h3></h3><p></p>
      <div class="tut-pe"><div class="tut-pontos">${lista.map(() => '<i></i>').join('')}</div>
        <div class="tut-botoes"><button class="tut-pular" type="button">Pular</button><button class="btn btn-vidro btn-mini tut-voltar" type="button">Voltar</button><button class="btn btn-primario btn-mini tut-prox" type="button">Próximo</button></div></div></div>
    <div class="tut-mao">${MAO}<span class="tut-onda"></span></div>`;
  document.body.appendChild(raiz);
  document.body.classList.add('com-tutorial');
  const $ = (s) => raiz.querySelector(s);
  let i = 0, toque = null;

  const fechar = (concluiu) => {
    clearInterval(toque);
    removeEventListener('resize', posicionar);
    removeEventListener('keydown', teclas, true);
    raiz.classList.remove('aberto');
    setTimeout(() => raiz.remove(), 250);
    document.body.classList.remove('com-tutorial');
    if (abaAntes) document.body.dataset.aba = abaAntes;
    try { localStorage.setItem(CHAVE, '1'); } catch { /* ignora */ }
    ativo = null;
    aoTerminar?.(concluiu ? 'concluiu' : `pulou no passo ${i + 1}`);
    document.querySelector('#btn-como')?.focus?.();
  };

  function alvoAtual() {
    const p = lista[i];
    if (p.ilustra) return $('.tut-ilustra [data-mao]');
    return alvoDe(p);
  }

  function posicionar() {
    const p = lista[i];
    const el = alvoDe(p);
    const foco = $('.tut-foco'), balao = $('.tut-balao');
    const W = innerWidth, H = innerHeight, m = 10;
    if (el) {
      const r = el.getBoundingClientRect();
      const pad = 6;
      Object.assign(foco.style, { left: `${r.left - pad}px`, top: `${r.top - pad}px`, width: `${r.width + pad * 2}px`, height: `${r.height + pad * 2}px`, opacity: 1 });
      raiz.classList.add('com-foco');
      // balão: embaixo ou em cima do destaque, o que tiver mais espaço
      const bw = Math.min(380, W - m * 2);
      balao.style.width = `${bw}px`;
      const bh = balao.offsetHeight;
      const embaixo = H - r.bottom, emcima = r.top;
      let top = embaixo >= bh + 24 || embaixo >= emcima ? r.bottom + 16 : r.top - bh - 16;
      if (top + bh > H - m || top < m) top = Math.max(m, Math.min(H - bh - m, embaixo >= emcima ? H - bh - m : m));
      let left = r.left + r.width / 2 - bw / 2;
      left = Math.max(m, Math.min(W - bw - m, left));
      Object.assign(balao.style, { left: `${left}px`, top: `${top}px` });
    } else {
      foco.style.opacity = 0;
      raiz.classList.remove('com-foco');
      const bw = Math.min(p.ilustra ? 400 : 380, W - m * 2);
      balao.style.width = `${bw}px`;
      const bh = balao.offsetHeight;
      Object.assign(balao.style, { left: `${(W - bw) / 2}px`, top: `${Math.max(m, (H - bh) / 2)}px` });
    }
    moverMao();
  }

  function moverMao() {
    const mao = $('.tut-mao');
    const el = alvoAtual();
    const p = lista[i];
    if (!el || (!p.ilustra && !p.clicar)) { mao.classList.remove('visivel'); return; }
    const r = el.getBoundingClientRect();
    const x = r.left + r.width * (p.ilustra ? 0.5 : 0.62), y = r.top + r.height * (p.ilustra ? 0.55 : 0.6);
    mao.classList.add('visivel');
    mao.style.transform = `translate(${x - 18}px, ${y - 4}px)`;
  }

  function clicarMao() {
    const mao = $('.tut-mao');
    if (!mao.classList.contains('visivel')) return;
    mao.classList.remove('clica'); void mao.offsetWidth; mao.classList.add('clica');
    const el = alvoAtual();
    if (el && lista[i].ilustra) { el.classList.remove('tocado'); void el.offsetWidth; el.classList.add('tocado'); }
  }

  function mostrar(n) {
    i = Math.max(0, Math.min(lista.length - 1, n));
    const p = lista[i];
    if (p.aba && celular()) document.body.dataset.aba = p.aba;
    const el = alvoDe(p);
    el?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
    $('.tut-ilustra').innerHTML = p.ilustra ? ILU[p.ilustra] : '';
    $('.tut-ilustra').hidden = !p.ilustra;
    $('h3').textContent = p.titulo;
    $('p').innerHTML = p.texto;
    raiz.querySelectorAll('.tut-pontos i').forEach((b, k) => b.classList.toggle('ativo', k === i));
    $('.tut-voltar').hidden = i === 0;
    $('.tut-prox').textContent = i === lista.length - 1 ? 'Começar' : i === 0 ? 'Mostrar' : 'Próximo';
    $('.tut-pular').hidden = i === lista.length - 1;
    $('.tut-balao').classList.remove('entra'); void $('.tut-balao').offsetWidth; $('.tut-balao').classList.add('entra');
    posicionar();
    clearInterval(toque); setTimeout(clicarMao, 650); toque = setInterval(clicarMao, 2200);
    $('.tut-prox').focus({ preventScroll: true });
  }

  function teclas(e) {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); fechar(false); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); i < lista.length - 1 ? mostrar(i + 1) : fechar(true); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); mostrar(i - 1); }
  }

  $('.tut-pular').onclick = () => fechar(false);
  $('.tut-voltar').onclick = () => mostrar(i - 1);
  $('.tut-prox').onclick = () => (i < lista.length - 1 ? mostrar(i + 1) : fechar(true));
  addEventListener('resize', posicionar);
  addEventListener('keydown', teclas, true);
  ativo = raiz;
  mostrar(0);
  setTimeout(() => raiz.classList.add('aberto'), 20);
}
