// Funções de apoio usadas pelo site e pelo painel.

export const PERIODOS = [
  { id: 'manha', nome: 'Manhã', icone: 'sol' },
  { id: 'tarde', nome: 'Tarde', icone: 'tarde' },
  { id: 'noite', nome: 'Noite', icone: 'lua' },
];
export const nomePeriodo = (id) => PERIODOS.find((p) => p.id === id)?.nome ?? id;

export const DIAS_CURTOS = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'];
export const MESES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho',
  'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];

export const brl = (v) => Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function ymd(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
export function deYmd(s) {
  const [a, m, d] = s.split('-').map(Number);
  return new Date(a, m - 1, d);
}
export function somaDias(d, n) {
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  x.setDate(x.getDate() + n);
  return x;
}
/** Segunda-feira da semana de `d`. */
export function inicioSemana(d) {
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  return somaDias(x, -((x.getDay() + 6) % 7));
}
export const hoje = () => ymd(new Date());

export function fmtDia(s, opcoes = { weekday: 'long', day: 'numeric', month: 'long' }) {
  const t = deYmd(s).toLocaleDateString('pt-BR', opcoes);
  return t.charAt(0).toUpperCase() + t.slice(1);
}
export function fmtDiaCurto(s) {
  const d = deYmd(s);
  return `${DIAS_CURTOS[(d.getDay() + 6) % 7]} ${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export function iniciais(nome) {
  const p = String(nome || '?').trim().split(/\s+/);
  return ((p[0]?.[0] ?? '?') + (p.length > 1 ? p[p.length - 1][0] : '')).toUpperCase();
}

/** Avatar com iniciais, para quem ainda não tem foto. */
export function avatarPadrao(nome) {
  let h = 0;
  for (const c of String(nome || '')) h = (h * 31 + c.charCodeAt(0)) % 360;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="hsl(${h},75%,58%)"/><stop offset="1" stop-color="hsl(${(h + 60) % 360},80%,42%)"/></linearGradient></defs><rect width="96" height="96" fill="url(#g)"/><text x="48" y="60" font-family="Outfit,Arial,sans-serif" font-size="38" font-weight="700" fill="#fff" text-anchor="middle">${esc(iniciais(nome))}</text></svg>`;
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
}
export const fotoOu = (url, nome) => url || avatarPadrao(nome);

const ICONES = {
  olho: '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  olhoFechado: '<path d="M3 3l18 18"/><path d="M10.6 5.1A10.8 10.8 0 0 1 12 5c6.4 0 10 7 10 7a17.6 17.6 0 0 1-3.2 4.1M6.6 6.6A17.3 17.3 0 0 0 2 12s3.6 7 10 7a10.4 10.4 0 0 0 5.4-1.5"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/>',
  sol: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  tarde: '<path d="M17 18a5 5 0 0 0-10 0"/><path d="M12 2v7M4.2 10.2l1.4 1.4M1 18h2M21 18h2M18.4 11.6l1.4-1.4M23 22H1M8 6l4-4 4 4"/>',
  lua: '<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/>',
  calendario: '<rect x="3" y="4" width="18" height="18" rx="3"/><path d="M16 2v4M8 2v4M3 10h18"/>',
  esquerda: '<path d="M15 18l-6-6 6-6"/>',
  direita: '<path d="M9 18l6-6-6-6"/>',
  voltar: '<path d="M19 12H5M12 19l-7-7 7-7"/>',
  fechar: '<path d="M18 6L6 18M6 6l12 12"/>',
  coroa: '<path d="M2 18l2-11 5 5 3-8 3 8 5-5 2 11z" fill="currentColor"/><path d="M4 21h16"/>',
  trofeu: '<path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0z"/><path d="M17 5h3a3 3 0 0 1-3 4M7 5H4a3 3 0 0 0 3 4"/>',
  alvo: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>',
  play: '<path d="M6 4l14 8-14 8z" fill="currentColor"/>',
  usuario: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  sair: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/>',
  engrenagem: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
  lista: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
  camera: '<path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/>',
  cadeado: '<rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
  mais: '<path d="M12 5v14M5 12h14"/>',
  menos: '<path d="M5 12h14"/>',
  lixo: '<path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6"/>',
  busca: '<circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/>',
  check: '<path d="M20 6L9 17l-5-5"/>',
  coracao: '<path d="M12 20.5s-7.5-4.6-9.6-9.4A5.3 5.3 0 0 1 12 5.6a5.3 5.3 0 0 1 9.6 5.5c-2.1 4.8-9.6 9.4-9.6 9.4z" fill="currentColor"/>',
  link: '<path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7"/><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/>',
  celular: '<rect x="6" y="2" width="12" height="20" rx="2.5"/><path d="M11 18h2"/>',
  pc: '<rect x="2" y="4" width="20" height="13" rx="2"/><path d="M8 21h8M12 17v4"/>',
  relogio: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  copiar: '<rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
  estrela: '<path d="M12 2l3.1 6.3 6.9 1-5 4.9 1.2 6.8L12 17.8 5.8 21l1.2-6.8-5-4.9 6.9-1z" fill="currentColor"/>',
  pix: '<path d="M12 2.5l4 4-4 4-4-4zM12 13.5l4 4-4 4-4-4zM2.5 12l4-4 4 4-4 4zM13.5 12l4-4 4 4-4 4z"/>',
  cartao: '<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M2 10h20"/>',
  imagem: '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="M21 15l-5-5L5 21"/>',
};
export function icone(nome, classe = '') {
  return `<svg class="ico ${classe}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONES[nome] ?? ''}</svg>`;
}

export const ICONE_GOOGLE = `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path fill="#EA4335" d="M12 10.2v3.9h5.5c-.2 1.3-1.6 3.8-5.5 3.8-3.3 0-6-2.7-6-6.1s2.7-6.1 6-6.1c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.8 3.2 14.6 2.2 12 2.2 6.6 2.2 2.2 6.6 2.2 12s4.4 9.8 9.8 9.8c5.7 0 9.4-4 9.4-9.6 0-.6-.1-1.1-.2-1.6H12z"/></svg>`;

/** Reduz uma imagem enviada (foto de perfil, capa) antes de subir. */
export async function reduzirImagem(arquivo, maximo = 512, qualidade = 0.86) {
  const url = URL.createObjectURL(arquivo);
  try {
    const img = await new Promise((ok, falha) => {
      const i = new Image();
      i.onload = () => ok(i);
      i.onerror = () => falha(new Error('Não consegui abrir essa imagem.'));
      i.src = url;
    });
    const escala = Math.min(1, maximo / Math.max(img.width, img.height));
    const c = document.createElement('canvas');
    c.width = Math.round(img.width * escala);
    c.height = Math.round(img.height * escala);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    return await new Promise((ok) => c.toBlob(ok, 'image/jpeg', qualidade));
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function blobParaDataUrl(blob) {
  return new Promise((ok) => {
    const r = new FileReader();
    r.onload = () => ok(r.result);
    r.readAsDataURL(blob);
  });
}

// ---------- Avisos rápidos ----------
export function aviso(msg, tipo = 'ok', ms = 4200) {
  let caixa = document.getElementById('avisos');
  if (!caixa) {
    caixa = document.createElement('div');
    caixa.id = 'avisos';
    caixa.setAttribute('aria-live', 'polite');
    document.body.append(caixa);
  }
  const el = document.createElement('div');
  el.className = `aviso aviso-${tipo}`;
  el.textContent = msg;
  caixa.append(el);
  setTimeout(() => el.classList.add('saindo'), ms);
  setTimeout(() => el.remove(), ms + 400);
}

// ---------- Janela (modal) ----------
let aoFecharModal = null;
export function abrirModal(html, { classe = '', aoFechar = null } = {}) {
  fecharModal();
  const fundo = document.createElement('div');
  fundo.className = 'modal-fundo';
  fundo.innerHTML = `<div class="modal ${classe}" role="dialog" aria-modal="true">
    <button class="modal-x js-fechar" aria-label="Fechar">${icone('fechar')}</button>${html}</div>`;
  fundo.addEventListener('mousedown', (e) => { if (e.target === fundo) fecharModal(); });
  fundo.addEventListener('click', (e) => { if (e.target.closest('.js-fechar')) fecharModal(); });
  document.body.append(fundo);
  document.body.classList.add('com-modal');
  aoFecharModal = aoFechar;
  setTimeout(() => fundo.classList.add('aberto'), 10);
  setTimeout(() => fundo.querySelector('input:not([type=file]), textarea, button:not(.modal-x)')?.focus(), 60);
  return fundo.querySelector('.modal');
}
export function fecharModal() {
  const f = document.querySelector('.modal-fundo');
  if (!f) return;
  f.remove();
  document.body.classList.remove('com-modal');
  const cb = aoFecharModal;
  aoFecharModal = null;
  cb?.();
}
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') fecharModal(); });

export function carregando(botao, sim, texto = 'Aguarde…') {
  if (!botao) return;
  if (sim) {
    botao.dataset.textoOriginal = botao.innerHTML;
    botao.disabled = true;
    botao.innerHTML = `<span class="girando"></span> ${texto}`;
  } else {
    botao.disabled = false;
    if (botao.dataset.textoOriginal) botao.innerHTML = botao.dataset.textoOriginal;
  }
}

// ---------- Limite de episódios do período ----------
// Vale o limite do dia/período; se não tiver, o padrão do site; se não tiver, sem limite.
// (Não há mais tempo por período: minutos é sempre null.)
export function limitesHorario(site, disp) {
  const eps = Number(disp?.max_eps ?? site?.max_eps_dia) || null;
  return { eps, minutos: null };
}
// Quantos (episódios/sessões) dessa faixa de preço cabem no horário. 0 = não cabe.
export function maxQtdPermitida(c, o, lim) {
  let m = c.usa_quantidade ? (Number(c.max_quantidade) || 1) : 1;
  if (c.usa_quantidade && lim.eps) m = Math.min(m, lim.eps);
  if (lim.minutos && Number(o?.minutos) > 0) m = Math.min(m, Math.floor(lim.minutos / Number(o.minutos)));
  return Math.max(m, 0);
}
export function textoHoras(min) {
  const h = Math.floor(min / 60), m = min % 60;
  return h ? `${h}h${m ? String(m).padStart(2, '0') : ''}` : `${m} min`;
}

// "T1 · EP 5–7" (ou "3 episódios" quando não informaram o episódio)
export function textoEps(o) {
  const q = Number(o?.quantidade) || 1;
  const a = Number(o?.ep_inicio) || 0;
  if (a) return `${o.temporada ? `T${o.temporada} · ` : ''}EP ${a}${q > 1 ? `–${a + q - 1}` : ''}`;
  return q > 1 ? `${q} episódios` : '';
}

// "Temporada 1 · 52 episódios", "Série completa · 153 episódios" (metas)
export function textoMeta(m) {
  const n = Number(m?.episodios) || 0;
  if (!n) return '';
  const parte = m.temporada != null ? (m.temporada ? `Temporada ${m.temporada}` : 'Especiais') : (m.midia === 'tv' ? 'Série completa' : '');
  return `${parte ? parte + ' · ' : ''}${n} episódio${n > 1 ? 's' : ''}`;
}

// Forma curta para cartões pequenos: "T1 · 153 eps"
export function textoMetaCurto(m) {
  const n = Number(m?.episodios) || 0;
  if (!n) return '';
  const parte = m.temporada != null ? (m.temporada ? `T${m.temporada}` : 'Especiais') : '';
  return `${parte ? parte + ' · ' : ''}${n} eps`;
}

// ---------- O que cada tipo aceita do catálogo ----------
// Filmes: só filmes. Doramas: séries asiáticas com atores. Séries: as outras séries com atores.
// Animes: animações japonesas. Desenhos: as outras animações.
export function tipoCatalogo(c) {
  const n = String(c?.nome || '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  if (/filme/.test(n)) return 'filme';
  if (/anime/.test(n)) return 'anime';
  if (/desenho/.test(n)) return 'desenho';
  if (/dorama/.test(n)) return 'dorama';
  if (/serie/.test(n)) return 'serie';
  return null;
}
export function classeTitulo(r) {
  if (r?.midia === 'movie') return 'filme';
  if (!(r?.generos || []).includes(16)) {
    const asia = (r?.pais || []).some((p) => ['KR', 'JP', 'CN', 'TW', 'TH', 'HK'].includes(p)) || ['ko', 'ja', 'zh', 'th', 'cn'].includes(r?.idioma);
    return asia ? 'dorama' : 'serie';
  }
  return (r.pais || []).includes('JP') || r.idioma === 'ja' ? 'anime' : 'desenho';
}
export function tipoAceita(tipo, classe) {
  if (!tipo) return true;
  return tipo === classe;
}

// ---------- Desenho curto: episódio com menos de N min custa X% do preço do Anime ----------
// Fica no tipo Desenhos (categorias.regra_curto = { ate_min: 15, pct: 50 }), editável em "Tipos e preços".
// A mesma conta é feita no servidor (criar-pagamento e trocar-patrocinio).
export function regraCurto(c) {
  if (tipoCatalogo(c) !== 'desenho') return null;
  const ate = Number(c?.regra_curto?.ate_min), pct = Number(c?.regra_curto?.pct);
  return ate > 0 && pct > 0 ? { ate, pct } : null;
}
// preço por episódio do Anime (o primeiro tipo Animes ativo, primeira faixa)
export function precoAnime(cats = []) {
  const a = cats.find((x) => tipoCatalogo(x) === 'anime' && x.ativo !== false);
  const v = Number(a?.opcoes?.[0]?.valor);
  return v > 0 ? v : null;
}
// preço do episódio curto (ou null se o tipo não tem a regra)
export function precoCurto(c, cats = []) {
  const r = regraCurto(c), base = precoAnime(cats);
  return r && base ? Math.round(base * r.pct) / 100 : null;
}
// é episódio curto? (duração do catálogo conhecida e menor que o limite)
export function ehCurto(c, dur) {
  const r = regraCurto(c);
  return !!r && Number(dur) > 0 && Number(dur) < r.ate;
}
// preço de um item (filme ou episódio) já com a regra do desenho curto
export function precoItem(c, o, dur, cats = []) {
  const p = precoCurto(c, cats);
  if (p != null && ehCurto(c, dur)) return p;
  return Number(o?.valor) || 0;
}

// ---------- Origem dos acessos (de onde a pessoa veio) ----------
// nome da origem → domínio (para mostrar o ícone) e nome bonito
export const ORIGENS = {
  cinefy: { dominio: 'cinefy.gg', nome: 'Cinefy', cor: '#a855f7' },
  instagram: { dominio: 'instagram.com', nome: 'Instagram', cor: '#e1306c' },
  whatsapp: { dominio: 'whatsapp.com', nome: 'WhatsApp', cor: '#25d366' },
  youtube: { dominio: 'youtube.com', nome: 'YouTube', cor: '#ff3b3b' },
  twitch: { dominio: 'twitch.tv', nome: 'Twitch', cor: '#9146ff' },
  tiktok: { dominio: 'tiktok.com', nome: 'TikTok', cor: '#22d3ee' },
  facebook: { dominio: 'facebook.com', nome: 'Facebook', cor: '#1877f2' },
  kick: { dominio: 'kick.com', nome: 'Kick', cor: '#53fc18' },
  discord: { dominio: 'discord.com', nome: 'Discord', cor: '#5865f2' },
  x: { dominio: 'x.com', nome: 'X (Twitter)', cor: '#e5e7eb' },
  google: { dominio: 'google.com', nome: 'Google', cor: '#4285f4' },
  telegram: { dominio: 'telegram.org', nome: 'Telegram', cor: '#29a9eb' },
  direto: { dominio: '', nome: 'Direto (link digitado ou salvo)', cor: '#94a3b8' },
};
// domínio de quem mandou a pessoa → nome da origem
const POR_DOMINIO = [
  [/(^|\.)cinefy\.gg$/, 'cinefy'], [/(^|\.)instagram\.com$/, 'instagram'], [/(^|\.)(whatsapp\.com|wa\.me)$/, 'whatsapp'],
  [/(^|\.)(youtube\.com|youtu\.be)$/, 'youtube'], [/(^|\.)twitch\.tv$/, 'twitch'], [/(^|\.)tiktok\.com$/, 'tiktok'],
  [/(^|\.)(facebook\.com|fb\.com|messenger\.com)$/, 'facebook'], [/(^|\.)kick\.com$/, 'kick'], [/(^|\.)discord(app)?\.com$/, 'discord'],
  [/(^|\.)(x\.com|twitter\.com|t\.co)$/, 'x'], [/(^|\.)google\.[a-z.]+$/, 'google'], [/(^|\.)(t\.me|telegram\.org)$/, 'telegram'],
];
export function origemDoAcesso(url = location.href, referrer = document.referrer) {
  const u = new URL(url);
  const param = ['de', 'origem', 'utm_source', 'ref'].map((k) => u.searchParams.get(k)).find(Boolean);
  let host = '';
  try { host = referrer ? new URL(referrer).hostname.replace(/^www\.|^m\.|^l\./, '') : ''; } catch { host = ''; }
  if (host === u.hostname) host = '';
  let origem = param ? param.toLowerCase().replace(/[^a-z0-9._-]/g, '').slice(0, 40) : '';
  if (!origem && host) origem = (POR_DOMINIO.find(([re]) => re.test(host)) || [null, host])[1];
  if (!origem) origem = 'direto';
  const dominio = ORIGENS[origem]?.dominio || (POR_DOMINIO.some(([re]) => re.test(host)) ? '' : host) || (origem.includes('.') ? origem : '');
  return { origem, dominio };
}
export const nomeOrigem = (o) => ORIGENS[o]?.nome || (o.charAt(0).toUpperCase() + o.slice(1));
export const iconeOrigem = (dominio) => (dominio ? `https://www.google.com/s2/favicons?domain=${encodeURIComponent(dominio)}&sz=64` : '');
