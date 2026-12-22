// MODO DEMONSTRAÇÃO: dados de exemplo guardados no navegador (localStorage).
// Serve para ver e testar o site sem Supabase nem Mercado Pago configurados.
import { ymd, somaDias, inicioSemana, avatarPadrao, esc, blobParaDataUrl, precoItem, limitesHorario, limiteSerie } from './util.js?v=mxysosfe';
import { minutosPedido } from './tempo.js?v=mxysosfe';
import { duracaoEscolhida, infoTemporada } from './duracao.js?v=mxysosfe';
import { FILTRO_PADRAO, lerFiltro, veredito } from './conteudo.js?v=mxysosfe';

const CHAVE = 'patrocinios-demo-v1';
const espera = (ms = 120) => new Promise((r) => setTimeout(r, ms));
const novoId = () => (crypto.randomUUID ? crypto.randomUUID() : String(Date.now() + Math.random()));
const copia = (x) => JSON.parse(JSON.stringify(x));

/** Capa de exemplo (pôster com o título escrito). */
function capaExemplo(titulo, matiz) {
  const linhas = [];
  let atual = '';
  for (const p of titulo.split(' ')) {
    if ((atual + ' ' + p).trim().length > 13) { if (atual) linhas.push(atual); atual = p; } else atual = (atual + ' ' + p).trim();
  }
  if (atual) linhas.push(atual);
  const y0 = 330 - (linhas.length - 1) * 22;
  const texto = linhas.slice(0, 4).map((l, i) =>
    `<text x="24" y="${y0 + i * 44}" font-family="Outfit,Arial,sans-serif" font-size="38" font-weight="800" fill="#fff">${esc(l)}</text>`).join('');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 450"><defs>
<linearGradient id="a" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="hsl(${matiz},70%,38%)"/><stop offset="1" stop-color="hsl(${(matiz + 50) % 360},80%,12%)"/></linearGradient>
<radialGradient id="b" cx=".75" cy=".2" r=".7"><stop offset="0" stop-color="hsl(${(matiz + 20) % 360},100%,70%)" stop-opacity=".75"/><stop offset="1" stop-color="#000" stop-opacity="0"/></radialGradient>
<linearGradient id="c" x1="0" y1="0" x2="0" y2="1"><stop offset=".45" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".75"/></linearGradient></defs>
<rect width="300" height="450" fill="url(#a)"/><rect width="300" height="450" fill="url(#b)"/>
<circle cx="230" cy="120" r="70" fill="none" stroke="#fff" stroke-opacity=".18" stroke-width="2"/>
<circle cx="230" cy="120" r="110" fill="none" stroke="#fff" stroke-opacity=".08" stroke-width="2"/>
<rect width="300" height="450" fill="url(#c)"/>${texto}
<rect x="24" y="400" width="60" height="4" rx="2" fill="#fff" opacity=".7"/></svg>`;
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
}

function semente() {
  const hojeD = new Date();
  const seg = inicioSemana(hojeD);
  const d = (n) => ymd(somaDias(seg, n));
  const agora = Date.now();
  const iniMes = new Date(hojeD.getFullYear(), hojeD.getMonth(), 1);

  const pessoas = [
    ['u1', 'Lucas Martins'], ['u2', 'Bia Souza'], ['u3', 'Rafa Gamer'],
    ['u4', 'Ju Andrade'], ['u5', 'Pedro Henrique'], ['u6', 'Carol Teixeira'],
  ].map(([id, nome]) => ({ id, nome, foto_url: avatarPadrao(nome), confirmado: true }));

  const categorias = [
    { nome: 'Filmes', descricao: 'O preço depende da duração do filme.', imagem_url: 'img/categorias/filme.svg',
      opcoes: [{ rotulo: 'Até 2h', valor: 30, minutos: 120 }, { rotulo: 'De 2h a 2h30', valor: 35, minutos: 150 }, { rotulo: 'De 2h30 a 3h', valor: 40, minutos: 180 }, { rotulo: '3h ou mais', valor: 45, minutos: 240 }],
      usa_quantidade: false, rotulo_quantidade: 'filmes', max_quantidade: 1, dica_titulo: 'Nome do filme' },
    { nome: 'Séries', descricao: 'Preço por episódio. Escolha quantos episódios quer patrocinar.', imagem_url: 'img/categorias/serie.svg',
      opcoes: [{ rotulo: 'Episódio de até 45 min', valor: 15, minutos: 45 }, { rotulo: 'Episódio acima de 45 min', valor: 20, minutos: 60 }],
      usa_quantidade: true, rotulo_quantidade: 'episódios', max_quantidade: 6, dica_titulo: 'Nome da série e temporada' },
    { nome: 'Animes', descricao: 'R$ 5 por episódio de 25 min. Episódio duplo conta como 2, triplo como 3.', imagem_url: 'img/categorias/anime.svg',
      opcoes: [{ rotulo: 'Episódio de até 25 min', valor: 5, minutos: 25 }],
      usa_quantidade: true, rotulo_quantidade: 'episódios', max_quantidade: 12, dica_titulo: 'Nome do anime e a partir de qual episódio' },
    { nome: 'Desenhos', descricao: 'Preço por episódio de desenho.', imagem_url: 'img/categorias/desenho.svg',
      opcoes: [{ rotulo: 'Episódio de até 25 min', valor: 5, minutos: 25 }],
      usa_quantidade: true, rotulo_quantidade: 'episódios', max_quantidade: 12, dica_titulo: 'Nome do desenho' },
    { nome: 'Memes', descricao: 'Um bloco de vídeos e memes escolhidos por você.', imagem_url: 'img/categorias/memes.svg',
      opcoes: [{ rotulo: 'Bloco de 30 min', valor: 10, minutos: 30 }],
      usa_quantidade: false, rotulo_quantidade: 'blocos', max_quantidade: 1, dica_titulo: 'Tema ou link da playlist' },
  ].map((c, i) => ({ id: 'c' + (i + 1), pede_titulo: true, ativo: true, ordem: i + 1, ...c }));
  const cat = Object.fromEntries(categorias.map((c) => [c.nome, c]));

  const metas = [{
    id: 'm1', titulo: 'Dragon Ball (clássico)', descricao: 'Total: 153 episódios. Quando a meta fechar, a gente assiste tudo ao vivo!',
    imagem_url: 'img/meta.svg', valor_meta: 700, valor_minimo: 1, ativo: true, ordem: 1, criado_em: new Date().toISOString(),
  }, {
    id: 'm2', titulo: 'Maratona de terror de Halloween', descricao: '5 filmes de terror numa noite só, escolhidos pela galera.',
    imagem_url: 'img/categorias/filme.svg', valor_meta: 200, valor_minimo: 5, ativo: true, ordem: 2, criado_em: new Date().toISOString(),
  }];

  // Disponibilidade: do início do mês até ~75 dias à frente
  const disponibilidade = [];
  for (let x = new Date(iniMes); x <= somaDias(hojeD, 75); x = somaDias(x, 1)) {
    const dow = x.getDay(); // 0 = domingo
    const dia = ymd(x);
    if (dow === 3 && x > somaDias(seg, 6)) continue; // quartas de folga (fora desta semana)
    if (x.getDate() % 11 === 0) continue;             // alguns dias bloqueados
    // segunda, sexta e sábado: noite com no máximo 4 episódios
    disponibilidade.push({ data: dia, periodo: 'noite', ...([1, 5, 6].includes(dow) ? { max_eps: 4 } : {}) });
    if (dow === 0 || dow === 6 || dow === 3) disponibilidade.push({ data: dia, periodo: 'tarde' });
    if (dow === 6) disponibilidade.push({ data: dia, periodo: 'manha' });
  }

  const pago = (dias) => new Date(agora - dias * 86400000).toISOString();
  const P = (user_id, c, opc, qtd, titulo, data, periodo, matiz, quando = 1) => {
    const o = c.opcoes[opc];
    return { id: novoId(), user_id, categoria_id: c.id, categoria_nome: c.nome, opcao_rotulo: o.rotulo, quantidade: qtd,
      valor: o.valor * qtd, titulo, capa_url: capaExemplo(titulo, matiz), mensagem: null, data, periodo,
      status: 'pago', criado_em: pago(quando), pago_em: pago(quando) };
  };
  const patrocinios = [
    P('u1', cat.Filmes, 0, 1, 'Interestelar', d(0), 'noite', 220),
    P('u2', cat.Animes, 0, 4, 'Frieren ep. 5 a 8', d(1), 'noite', 280),
    P('u3', cat['Séries'], 0, 2, 'The Office T3 ep. 1 e 2', d(2), 'tarde', 30),
    P('u4', cat.Desenhos, 0, 3, 'Hora de Aventura', d(3), 'noite', 160),
    P('u5', cat.Filmes, 2, 1, 'Duna: Parte Dois', d(4), 'noite', 35),
    P('u6', cat.Memes, 0, 1, 'Memes de gatos', d(5), 'tarde', 320),
    P('u1', cat.Filmes, 1, 1, 'O Senhor dos Anéis', d(5), 'noite', 120),
    P('u3', cat.Animes, 0, 2, 'Frieren ep. 9 e 10', d(5), 'noite', 300),
    P('u2', cat['Séries'], 1, 3, 'Breaking Bad T1', d(9), 'noite', 90),
  ];
  // Patrocínios mais antigos deste mês (contam para o pódio)
  const antigos = [['u1', 45], ['u3', 40], ['u2', 15], ['u5', 30], ['u1', 30], ['u6', 10]];
  antigos.forEach(([u, v], i) => {
    const quando = Math.min(hojeD.getDate() - 1, i + 2);
    if (quando < 1) return;
    patrocinios.push({ id: novoId(), user_id: u, categoria_id: 'c1', categoria_nome: 'Filmes', opcao_rotulo: '', quantidade: 1,
      valor: v, titulo: 'Sessão anterior', capa_url: null, mensagem: null, data: ymd(somaDias(hojeD, -quando)), periodo: i % 2 ? 'tarde' : 'noite',
      status: 'pago', criado_em: pago(quando), pago_em: pago(quando) });
  });
  [['u2', 50], ['u4', 20], ['u1', 100], ['u6', 30], ['u3', 36]].forEach(([u, v], i) => {
    patrocinios.push({ id: novoId(), user_id: u, meta_id: 'm1', categoria_nome: 'Meta coletiva', valor: v, quantidade: 1,
      titulo: 'Dragon Ball (clássico)', status: 'pago', criado_em: pago(i + 1), pago_em: pago(i + 1) });
  });
  patrocinios.push({ id: novoId(), user_id: 'u5', meta_id: 'm2', categoria_nome: 'Meta coletiva', valor: 60, quantidade: 1,
    titulo: 'Maratona de terror', status: 'pago', criado_em: pago(3), pago_em: pago(3) });
  // Um horário reservado (aguardando pagamento)
  patrocinios.push({ id: novoId(), user_id: 'u4', categoria_id: 'c3', categoria_nome: 'Animes', valor: 10, quantidade: 2,
    titulo: 'Reservado', data: d(6), periodo: 'noite', status: 'pendente', criado_em: new Date(agora + 20 * 3600000).toISOString() });

  return {
    site: { id: 1, nome: 'Daniel e Sabrina', descricao: 'Filmes, séries, animes e desenhos ao vivo, escolhidos por vocês.',
      avatar_url: null, twitch_url: 'https://www.twitch.tv/', mostrar_valores_podio: false, minutos_reserva: 30 },
    perfis: pessoas, categorias, metas, disponibilidade, patrocinios,
    usuario: null,
  };
}

// catálogo de mentira do modo demonstração (dur = minutos do filme ou de um episódio)
const cont = (classe, extra = {}) => ({ classe, aprox: false, nudez: false, terror: false, ...extra });
// duração como o servidor responde: por episódio da temporada (item.eps) ou igual para todos (item.dur)
const infoDemo = (item, temporada) => {
  if (!item) return null;
  if (item.midia === 'movie') return item.dur ? { filme: item.dur } : null;
  if (!item.eps) return item.dur ? { episodios: {}, mediana: item.dur, serie: item.dur } : null;
  return infoTemporada((item.eps[temporada ?? 1] || []).map((runtime, i) => ({ episode_number: i + 1, runtime })), item.dur);
};
const duracaoDemo = (item, pedido, qtd) => {
  const info = infoDemo(item, pedido.temporada);
  if (info?.filme) return { maior: info.filme, total: info.filme };
  return info ? duracaoEscolhida(info, pedido.ep_inicio, qtd) : null;
};
const CATALOGO_DEMO = [
  { id: 9001, midia: 'movie', titulo: 'Interestelar', ano: '2014', m: 220, dur: 169, conteudo: cont(10) },
  { id: 9002, midia: 'movie', titulo: 'Duna: Parte Dois', ano: '2024', m: 35, dur: 166, conteudo: cont(14) },
  { id: 9003, midia: 'movie', titulo: 'O Senhor dos Anéis', ano: '2001', m: 120, dur: 178, conteudo: cont(12) },
  { id: 9007, midia: 'movie', titulo: 'Toy Story', ano: '1995', m: 200, dur: 81, conteudo: cont(0) },
  { id: 9008, midia: 'movie', titulo: 'Up: Altas Aventuras', ano: '2009', m: 20, dur: 96, conteudo: cont(0) },
  { id: 9004, midia: 'tv', titulo: 'Frieren', ano: '2023', m: 280, dur: 24, generos: [16], pais: ['JP'], idioma: 'ja', conteudo: cont(14) },
  { id: 9009, midia: 'tv', titulo: 'Spy x Family', ano: '2022', m: 330, dur: 24, generos: [16], pais: ['JP'], idioma: 'ja', conteudo: cont(12) },
  { id: 9005, midia: 'tv', titulo: 'Hora de Aventura', ano: '2010', m: 160, dur: 11, generos: [16], pais: ['US'], idioma: 'en', conteudo: cont(0) },
  { id: 9006, midia: 'tv', titulo: 'Breaking Bad', ano: '2008', m: 90, dur: 47, pais: ['US'], idioma: 'en', conteudo: cont(16) },
  // exemplos para ver a classificação e o filtro de conteúdo
  { id: 9040, midia: 'movie', titulo: 'Terror comum de exemplo', ano: '2013', m: 10, dur: 112, conteudo: cont(16) },
  { id: 9041, midia: 'movie', titulo: 'Terror muito pesado de exemplo', ano: '2016', m: 0, dur: 90, conteudo: cont(16, { terror: true }) },
  { id: 9042, midia: 'movie', titulo: 'Filme com nudez de exemplo', ano: '2013', m: 320, dur: 110, conteudo: cont(16, { nudez: true }) },
  { id: 9043, midia: 'movie', titulo: 'Filme 18 anos de exemplo', ano: '2019', m: 260, dur: 118, conteudo: cont(18) },
  { id: 9044, midia: 'movie', titulo: 'Filme sem classificação de exemplo', ano: '2021', m: 150, dur: 95, conteudo: cont(null) },
  { id: 9045, midia: 'movie', titulo: 'Filme aproximado de exemplo', ano: '2021', m: 190, dur: 99, conteudo: cont(12, { aprox: true }) },
  { id: 9046, midia: 'tv', titulo: 'Série 18 anos de exemplo', ano: '2010', m: 350, dur: 45, pais: ['US'], idioma: 'en', conteudo: cont(18) },
  // episódios de durações diferentes: estreia e final longos, um sem duração
  { id: 9050, midia: 'tv', titulo: 'Série de final longo de exemplo', ano: '2010', m: 15, dur: 43, pais: ['US'], idioma: 'en', conteudo: cont(14), eps: { 1: [67, 45, 44, 43, 43, 65], 2: [44, 43, 42, null, 64, 43], 3: [] } },
  { id: 9051, midia: 'tv', titulo: 'Dorama curto de exemplo', ano: '2017', m: 75, dur: 15, pais: ['KR'], idioma: 'ko', conteudo: cont(12), eps: { 1: [15, 14, 15, 16, 15, 15, 14, 38] } },
  // exemplos para ver o limite de episódios das séries e dos doramas
  ...[25, 26, 60, 61, null].map((dur, i) => ({ id: 9030 + i, midia: 'tv', titulo: dur ? `Dorama de exemplo ${dur} min` : 'Dorama de exemplo sem duração', ano: '2024', m: 60 + i * 60, dur, pais: ['KR'], idioma: 'ko' })),
  ...[25, 26, 60, 61, null].map((dur, i) => ({ id: 9020 + i, midia: 'tv', titulo: dur ? `Série de exemplo ${dur} min` : 'Série de exemplo sem duração', ano: '2024', m: 40 + i * 60, dur, pais: ['US'], idioma: 'en' })),
];

export function criar() {
  let bd;
  try { bd = JSON.parse(localStorage.getItem(CHAVE)); } catch { bd = null; }
  if (!bd) bd = semente();
  // demonstrações antigas: trocas de título ligadas, até o fim do dia anterior
  bd.site.troca_ativa ??= true;
  // regra do desenho curto saiu: desenho paga o preço normal por episódio
  bd.categorias.forEach((c) => { delete c.regra_curto; });
  bd.site.troca_horas_antes ??= 0;
  bd.site.filtro_conteudo ??= { ...FILTRO_PADRAO };
  const salvar = () => localStorage.setItem(CHAVE, JSON.stringify(bd));
  salvar();
  const ouvintes = [];
  const avisar = () => ouvintes.forEach((cb) => cb(bd.usuario));
  const perfilDe = (id) => bd.perfis.find((p) => p.id === id);
  // igual ao servidor: o dono (no demo, quem está logado) e a lista "não registrar" não são gravados
  const ignoradoDemo = (vis) => {
    const fora = new Set([bd.usuario?.id, ...(bd.excluidos || []).map((e) => e.user_id)].filter(Boolean));
    if (bd.usuario && fora.has(bd.usuario.id)) return true;
    if (!vis) return false;
    if ((bd.excluidos || []).some((e) => e.visitante && vis.startsWith(e.visitante))) return true;
    return (bd.acessos || []).some((a) => a.visitante === vis && fora.has(a.user_id));
  };
  const tipoDe = (c) => { const n = String(c?.nome || '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase(); return /filme/.test(n) ? 'filme' : /anime/.test(n) ? 'anime' : /desenho/.test(n) ? 'desenho' : /dorama/.test(n) ? 'dorama' : /serie/.test(n) ? 'serie' : null; };
  // minutos de um patrocínio (os de exemplo não têm: usa a faixa de preço × quantidade)
  const minutosDe = (p) => {
    if (Number(p.minutos) > 0) return Number(p.minutos);
    const c = bd.categorias.find((x) => x.id === p.categoria_id);
    const o = c?.opcoes.find((x) => x.rotulo === p.opcao_rotulo);
    return (Number(o?.minutos) || 60) * Math.max(1, Number(p.quantidade) || 1);
  };
  const saldoDe = (u) => Math.max(0, Math.round(((bd.creditos || []).filter((c) => c.user_id === u).reduce((t, c) => t + c.valor, 0)
    - bd.patrocinios.filter((p) => p.user_id === u && p.saldo_usado > 0 && (['pago', 'conflito'].includes(p.status) || ativo(p))).reduce((t, p) => t + p.saldo_usado, 0)) * 100) / 100);
  // até a meia-noite (horário de Brasília) do dia da live, menos as horas do dono
  const prazoTroca = (data) => Date.parse(`${data}T00:00:00-03:00`) - (Number(bd.site.troca_horas_antes) || 0) * 3600000;
  const ativo = (p) => p.status === 'pago' ||
    (p.status === 'pendente' && new Date(p.criado_em) > new Date(Date.now() - bd.site.minutos_reserva * 60000));

  const api = {
    demo: true,
    reiniciarDemo() { localStorage.removeItem(CHAVE); location.reload(); },

    async site() { await espera(); return copia(bd.site); },
    async categorias({ todas = false } = {}) {
      await espera();
      return copia(bd.categorias.filter((c) => todas || c.ativo).sort((a, b) => a.ordem - b.ordem));
    },
    async metas({ todas = false } = {}) {
      await espera();
      return copia(bd.metas.filter((m) => todas || m.ativo).sort((a, b) => a.ordem - b.ordem).map((m) => {
        const pagos = bd.patrocinios.filter((p) => p.meta_id === m.id && p.status === 'pago');
        return { ...m, arrecadado: pagos.reduce((s, p) => s + p.valor, 0), apoiadores: new Set(pagos.map((p) => p.user_id || p.nome_livre)).size };
      }));
    },
    async apoiadoresMetas() {
      await espera(60);
      const soma = new Map();
      for (const p of bd.patrocinios) {
        if (p.status !== 'pago' || !p.meta_id) continue;
        const k = p.meta_id + '|' + (p.user_id || 'livre:' + String(p.nome_livre || '').toLowerCase());
        const pf = perfilDe(p.user_id);
        const a = soma.get(k) || { meta_id: p.meta_id, nome: pf?.nome ?? p.nome_livre, foto_url: pf?.foto_url ?? p.foto_livre, total: 0 };
        a.total += Number(p.valor); soma.set(k, a);
      }
      const lista = [...soma.values()].sort((x, y) => String(x.meta_id).localeCompare(String(y.meta_id)) || y.total - x.total);
      const ordem = {};
      return copia(lista.map((x) => ({ ...x, total: bd.site.mostrar_valores_podio ? x.total : null, ordem: (ordem[x.meta_id] = (ordem[x.meta_id] || 0) + 1) })));
    },
    async agenda(de, ate) {
      await espera();
      return copia(bd.patrocinios.filter((p) => p.data && p.data >= de && p.data <= ate && ativo(p)).map((p) => {
        const pf = perfilDe(p.user_id);
        const c = bd.categorias.find((x) => x.id === p.categoria_id);
        const pg = p.status === 'pago';
        return { id: p.id, data: p.data, periodo: p.periodo, titulo: p.titulo, capa_url: p.capa_url, quantidade: p.quantidade,
          opcao_rotulo: p.opcao_rotulo, categoria_nome: p.categoria_nome, categoria_imagem: c?.imagem_url, status: p.status,
          patrocinador_nome: pg ? (pf?.nome ?? p.nome_livre) : null, patrocinador_foto: pg ? (pf?.foto_url ?? p.foto_livre) : null,
          temporada: p.temporada ?? null, ep_inicio: p.ep_inicio ?? null, minutos: minutosDe(p), classificacao: p.classificacao ?? null };
      }).sort((a, b) => a.data.localeCompare(b.data)));
    },
    async disponibilidade(de, ate) {
      await espera(60);
      return copia(bd.disponibilidade.filter((x) => x.data >= de && x.data <= ate));
    },
    // último dia da agenda com patrocínio pago (até onde o pódio deixa avançar)
    async ultimoDiaPago() {
      return bd.patrocinios.filter((p) => p.status === 'pago' && p.data).map((p) => p.data).sort().pop() || null;
    },
    async podio(mes = null) {
      await espera();
      const ref = mes ? new Date(mes + 'T12:00') : new Date();
      const soma = new Map();
      for (const p of bd.patrocinios) {
        if (p.status !== 'pago') continue;
        // mês da live (dia marcado); meta, sem dia: mês do pagamento
        const q = p.data ? new Date(p.data + 'T12:00') : new Date(p.pago_em || p.criado_em);
        if (q.getFullYear() !== ref.getFullYear() || q.getMonth() !== ref.getMonth()) continue;
        const chave = p.user_id || 'livre:' + (p.nome_livre || '').toLowerCase();
        const pf = perfilDe(p.user_id);
        const atual = soma.get(chave) || { nome: pf?.nome ?? p.nome_livre, foto_url: pf?.foto_url ?? p.foto_livre, total: 0, minutos: 0, quando: '' };
        atual.total += Number(p.valor);
        atual.minutos += p.meta_id ? 0 : (Number(p.minutos) || Math.max(1, Number(p.quantidade) || 1) * (/filme/i.test(p.categoria_nome || '') ? 120 : /anime|desenho/i.test(p.categoria_nome || '') ? 25 : /s.rie|dorama/i.test(p.categoria_nome || '') ? 45 : 30));
        const qd = p.pago_em || p.criado_em || ''; if (qd > atual.quando) atual.quando = qd;
        soma.set(chave, atual);
      }
      return [...soma.values()].sort((a, b) => b.total - a.total || String(a.quando).localeCompare(String(b.quando))).slice(0, 100)
        .map((x, i) => ({ ...x, posicao: i + 1, total: bd.site.mostrar_valores_podio ? x.total : null }));
    },

    async usuario() { return bd.usuario; },
    aoMudarLogin(cb) { ouvintes.push(cb); },
    async entrar() {
      await espera(400);
      bd.usuario = { id: 'voce', email: 'voce@exemplo.com' };
      if (!perfilDe('voce')) bd.perfis.push({ id: 'voce', nome: 'Visitante de Teste', foto_url: null, confirmado: false, criado_em: new Date().toISOString() });
      salvar(); avisar();
    },
    // conta com e-mail e senha (na demonstração fica só neste navegador)
    async entrarSenha(login, senha) {
      await espera(400);
      const c = (bd.contas || []).find((x) => x.usuario === login.trim().toLowerCase().replace(/^@/, ''));
      if (!c || c.senha !== senha) throw new Error('Usuário ou senha incorretos. (Na demonstração, crie uma conta primeiro.)');
      if ((bd.bloqueados || []).includes(c.id)) throw new Error('Essa conta está bloqueada.');
      bd.usuario = { id: c.id, email: c.email }; salvar(); avisar();
      return bd.usuario;
    },
    async criarConta({ usuario, senha }) {
      await espera(500);
      const u = usuario.trim().toLowerCase().replace(/^@/, '');
      if (senha.length < 6) throw new Error('A senha precisa ter pelo menos 6 caracteres.');
      bd.contas = bd.contas || [];
      if (bd.contas.some((x) => x.usuario === u)) throw new Error('Esse nome de usuário já existe. Escolha outro.');
      const id = 'conta-' + Date.now();
      bd.contas.push({ id, usuario: u, senha });
      bd.perfis.push({ id, nome: u, foto_url: null, confirmado: false, criado_em: new Date().toISOString() });
      bd.usuario = { id, email: null }; salvar(); avisar();
      return { entrou: true };
    },
    async sair() { bd.usuario = null; salvar(); avisar(); },
    async perfil() { return bd.usuario ? copia(perfilDe(bd.usuario.id)) : null; },
    async salvarPerfil({ nome, foto }) {
      await espera(300);
      const pf = perfilDe(bd.usuario.id);
      pf.nome = nome.trim().slice(0, 40);
      pf.confirmado = true;
      if (foto) pf.foto_url = await blobParaDataUrl(foto);
      salvar();
      return copia(pf);
    },
    async souDono() { return !!bd.usuario; },
    async meusPatrocinios() {
      return copia(bd.patrocinios.filter((p) => p.user_id === bd.usuario?.id && ['pago', 'conflito'].includes(p.status))
        .sort((a, b) => b.criado_em.localeCompare(a.criado_em)));
    },

    // catálogo de mentira (no site de verdade é o TMDB), só para dar para testar a escolha
    async buscarCatalogo(q) {
      await espera(250);
      const lista = CATALOGO_DEMO;
      const n = (x) => x.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
      return lista.filter((x) => n(x.titulo).includes(n(q))).map(({ m, dur, eps, ...x }) => ({ conteudo: null, ...x, capa: capaExemplo(x.titulo, m) }));
    },
    async buscarDuracao(id, midia, temporada) { await espera(150); return infoDemo(CATALOGO_DEMO.find((x) => x.id === Number(id)), temporada); },
    async conferirTitulos(lista) { return lista.map((x) => ({ ...x, conteudo: CATALOGO_DEMO.find((c) => c.id === Number(x.id))?.conteudo || null })); },
    async buscarTemporadas(id) {
      const eps = CATALOGO_DEMO.find((x) => x.id === Number(id))?.eps || {};
      return Object.entries(eps).map(([n, l]) => ({ numero: Number(n), nome: `Temporada ${n}`, episodios: l.length || 6 }));
    },
    async statusPatrocinio() { return 'pendente'; },
    // ---------- Saldo e troca de título (no site de verdade: função trocar-patrocinio) ----------
    async meuSaldo() { return bd.usuario ? saldoDe(bd.usuario.id) : 0; },
    async saldosContas() {
      const ids = [...new Set((bd.creditos || []).map((c) => c.user_id))];
      return ids.map((u) => ({ user_id: u, saldo: saldoDe(u), creditos: (bd.creditos || []).filter((c) => c.user_id === u).reduce((t, c) => t + c.valor, 0) }));
    },
    async trocasPatrocinios() { return copia([...(bd.trocas || [])].sort((a, b) => b.criado_em.localeCompare(a.criado_em))); },
    async trocarPatrocinio(pedido) {
      await espera(500);
      if (!bd.usuario) throw new Error('Entre com sua conta para trocar o título.');
      if (bd.site.troca_ativa === false) throw new Error('As trocas de título estão desligadas no momento.');
      const p = bd.patrocinios.find((x) => x.id === pedido.id);
      if (!p || p.user_id !== bd.usuario.id) throw new Error('Só quem patrocinou pode trocar o título.');
      if (p.status !== 'pago' || !p.data) throw new Error('Só dá para trocar um patrocínio pago com dia marcado.');
      if (Date.now() >= prazoTroca(p.data)) throw new Error('O prazo para trocar já acabou: a troca vale só até o dia anterior à live.');
      if (pedido.acao === 'tirar') {
        const valor = Math.round((Number(p.valor) || 0) * 100) / 100;
        const credito = Math.round((valor - (Number(p.saldo_usado) || 0)) * 100) / 100;
        p.status = 'cancelado';
        bd.creditos = bd.creditos || [];
        if (credito > 0) bd.creditos.push({ id: Date.now(), user_id: p.user_id, valor: credito, patrocinio_id: p.id, motivo: 'Tirou da agenda', criado_em: new Date().toISOString() });
        bd.trocas = bd.trocas || [];
        bd.trocas.push({ id: Date.now() + 1, patrocinio_id: p.id, user_id: p.user_id, criado_em: new Date().toISOString(),
          de_titulo: p.titulo, de_capa: p.capa_url, de_valor: valor, de_minutos: minutosDe(p), de_quantidade: p.quantidade, de_opcao: p.opcao_rotulo,
          para_titulo: null, para_valor: 0, credito: valor });
        salvar();
        return { ok: true, tirado: true, devolvido: valor, saldo: saldoDe(p.user_id) };
      }
      const c = bd.categorias.find((x) => x.id === p.categoria_id);
      const tipo = tipoDe(c);
      const item = CATALOGO_DEMO.find((x) => x.id === Number(pedido.catalogo?.id));
      if (!item) throw new Error('Escolha o título novo na lista do catálogo.');
      const barrado = veredito(lerFiltro(bd.site), item.conteudo, item.id, item.midia);
      if (barrado) throw new Error(`${barrado}. Escolha outro título.`);
      const classe = item.midia === 'movie' ? 'filme' : (item.generos || []).includes(16) ? ((item.pais || []).includes('JP') ? 'anime' : 'desenho') : (item.pais || []).includes('KR') ? 'dorama' : 'serie';
      const NOMES = { filme: 'Filmes', serie: 'Séries', anime: 'Animes', desenho: 'Desenhos', dorama: 'Doramas' };
      if (tipo && classe !== tipo) throw new Error(`Esse título é do tipo ${NOMES[classe]}. A troca é só por outro do tipo ${NOMES[tipo]}.`);
      const qtd = c.usa_quantidade ? Math.min(Math.max(+pedido.quantidade || 1, 1), c.max_quantidade) : 1;
      const dur = duracaoDemo(item, pedido, qtd);
      const faixas = c.opcoes.filter((o) => Number(o.minutos) > 0).sort((a, b) => a.minutos - b.minutos);
      let o = c.opcoes.find((x) => x.rotulo === p.opcao_rotulo) || c.opcoes[0];
      if (dur && faixas.length) o = faixas.find((x) => dur.maior <= x.minutos) || faixas[faixas.length - 1];
      const dispT = bd.disponibilidade.find((x) => x.data === p.data && x.periodo === p.periodo);
      const maxEpsT = limitesHorario(bd.site, dispT).eps;
      const limT = limiteSerie(tipo, dur?.maior);
      if (c.usa_quantidade && limT && qtd > limT.max) throw new Error(`No máximo ${limT.max} por período: ${limT.motivo}.`);
      if (c.usa_quantidade && maxEpsT && qtd > maxEpsT) throw new Error(`Neste período cabem no máximo ${maxEpsT} ${c.rotulo_quantidade}.`);
      const novo = Math.round(precoItem(c, o) * qtd * 100) / 100;
      const brl = (v) => `R$ ${v.toFixed(2).replace('.', ',')}`;
      // custa mais que o pago? a diferença sai do saldo da pessoa, se der
      const falta = Math.max(0, Math.round((novo - p.valor) * 100) / 100);
      const saldoAgora = saldoDe(p.user_id);
      if (falta > saldoAgora + 0.001) throw new Error(`Esse título custa ${brl(novo)}. Você pagou ${brl(p.valor)}${saldoAgora > 0 ? ` e tem ${brl(saldoAgora)} de saldo` : ''}: faltam ${brl(Math.round((falta - saldoAgora) * 100) / 100)}. Escolha um título mais curto${c.usa_quantidade ? ' ou menos episódios' : ''}.`);
      const minutos = dur?.total ?? Math.round((o.minutos || 30) * qtd);
      const usado = Number(p.saldo_usado) || 0;
      const dif = Math.round((p.valor - novo) * 100) / 100;
      const reduzir = Math.max(0, usado - novo);
      const credito = falta > 0 ? -falta : Math.round((dif - reduzir) * 100) / 100;
      bd.trocas = bd.trocas || [];
      bd.trocas.push({ id: Date.now(), patrocinio_id: p.id, user_id: p.user_id, criado_em: new Date().toISOString(),
        de_titulo: p.titulo, de_capa: p.capa_url, de_valor: p.valor, de_minutos: minutosDe(p), de_quantidade: p.quantidade, de_opcao: p.opcao_rotulo,
        para_titulo: item.titulo, para_capa: capaExemplo(item.titulo, item.m), para_valor: novo, para_minutos: minutos, para_quantidade: qtd, para_opcao: o.rotulo, credito });
      Object.assign(p, { catalogo_id: item.id, catalogo_midia: item.midia, classificacao: item.conteudo?.classe ?? null, titulo: item.titulo, capa_url: capaExemplo(item.titulo, item.m), opcao_rotulo: o.rotulo, quantidade: qtd, valor: novo, minutos,
        temporada: c.usa_quantidade ? (pedido.temporada ?? null) : null, ep_inicio: c.usa_quantidade ? (pedido.ep_inicio ?? null) : null });
      if (falta > 0) p.saldo_usado = Math.round((usado + falta) * 100) / 100;
      else if (reduzir > 0) p.saldo_usado = usado - reduzir;
      if (credito > 0) { bd.creditos = bd.creditos || []; bd.creditos.push({ id: Date.now(), user_id: p.user_id, valor: credito, patrocinio_id: p.id, criado_em: new Date().toISOString() }); }
      salvar();
      return { ok: true, credito: Math.max(0, credito), usou_saldo: falta, saldo: saldoDe(p.user_id), valor: novo, minutos };
    },
    async cancelarReserva() {},

    async pagar(pedido) {
      await espera(500);
      if (!bd.usuario) throw new Error('Entre com sua conta para patrocinar.');
      let reg;
      if (pedido.meta_id) {
        const m = bd.metas.find((x) => x.id === pedido.meta_id);
        const valor = Math.round(Number(pedido.valor) * 100) / 100;
        if (!(valor >= m.valor_minimo)) throw new Error(`O valor mínimo é R$ ${m.valor_minimo}.`);
        reg = { meta_id: m.id, categoria_nome: 'Meta coletiva', titulo: m.titulo, capa_url: m.imagem_url, valor, quantidade: 1 };
      } else {
        const c = bd.categorias.find((x) => x.id === pedido.categoria_id);
        const o = c.opcoes[pedido.opcao];
        const qtd = c.usa_quantidade ? Math.min(Math.max(+pedido.quantidade || 1, 1), c.max_quantidade) : 1;
        if (!bd.disponibilidade.some((x) => x.data === pedido.data && x.periodo === pedido.periodo)) throw new Error('Esse horário não está liberado.');
        // mesma regra do banco: um patrocínio por período
        bd.patrocinios.forEach((p) => { if (p.data === pedido.data && p.periodo === pedido.periodo && p.status === 'pendente' && p.user_id === bd.usuario.id) p.status = 'cancelado'; });
        const disp = bd.disponibilidade.find((x) => x.data === pedido.data && x.periodo === pedido.periodo);
        const itens = bd.patrocinios.filter((p) => p.data === pedido.data && p.periodo === pedido.periodo && ativo(p)).map((p) => ({ ...p, minutos: minutosDe(p) }));
        const item = CATALOGO_DEMO.find((x) => x.id === Number(pedido.catalogo?.id));
        const dur = duracaoDemo(item, pedido, qtd);
        const minutos = dur?.total ?? minutosPedido({ categoria: c, opcao: o, quantidade: qtd, tipo: tipoDe(c) });
        if (itens.length) throw new Error('Alguém acabou de reservar esse horário. Escolha outro.');
        const maxEps = limitesHorario(bd.site, disp).eps;
        if (c.usa_quantidade && maxEps && qtd > maxEps) throw new Error(`Neste horário cabem no máximo ${maxEps} ${c.rotulo_quantidade}.`);
        if (!item && c.pede_titulo && lerFiltro(bd.site).fora_catalogo !== 'permitir') throw new Error('Escolha o título na lista do catálogo. Vídeos de fora dela não são aceitos.');
        const barrado = item && veredito(lerFiltro(bd.site), item.conteudo, item.id, item.midia);
        if (barrado) throw new Error(`${barrado}. Escolha outro título.`);
        const limS = limiteSerie(tipoDe(c), dur?.maior);
        const faixasP = c.opcoes.map((x) => Number(x.minutos) || 0).filter((x) => x > 0).sort((x, y) => x - y);
        const exigida = dur && faixasP.length > 1 ? faixasP.find((x) => dur.maior <= x) ?? faixasP[faixasP.length - 1] : 0;
        if (exigida && o.minutos < exigida) throw new Error('Esse título é mais longo que a faixa escolhida. Escolha a faixa da duração dele.');
        if (c.usa_quantidade && limS && qtd > limS.max) throw new Error(`No máximo ${limS.max} por período: ${limS.motivo}.`);
        pedido.minutos = minutos;
        const unit = precoItem(c, o, pedido.duracao, bd.categorias.filter((x) => x.ativo !== false));
        const titulo = (item?.titulo || pedido.titulo || c.nome).slice(0, 120);
        reg = { categoria_id: c.id, categoria_nome: c.nome, opcao_rotulo: o.rotulo, quantidade: qtd, valor: Math.round(unit * qtd * 100) / 100,
          titulo, capa_url: capaExemplo(titulo, Math.floor(Math.random() * 360)), data: pedido.data, periodo: pedido.periodo,
          temporada: c.usa_quantidade ? (pedido.temporada ?? null) : null, ep_inicio: c.usa_quantidade ? (pedido.ep_inicio ?? null) : null, minutos: pedido.minutos,
          catalogo_id: item?.id ?? null, catalogo_midia: item?.midia ?? null, classificacao: item?.conteudo?.classe ?? null };
      }
      const p = { id: novoId(), user_id: bd.usuario.id, mensagem: pedido.mensagem || null, status: 'pendente', criado_em: new Date().toISOString(), ...reg };
      const usar = pedido.usar_saldo === false ? 0 : Math.min(saldoDe(bd.usuario.id), p.valor);
      if (usar > 0) p.saldo_usado = Math.round(usar * 100) / 100;
      if (usar > 0 && usar >= p.valor) Object.assign(p, { status: 'pago', pago_em: new Date().toISOString(), metodo: 'saldo' });
      bd.patrocinios.push(p);
      salvar();
      if (p.status === 'pago') return { id: p.id, pago: true, saldo_usado: p.saldo_usado };
      return { id: p.id, demo: true, valor: p.valor - (p.saldo_usado || 0), saldo_usado: p.saldo_usado || 0, descricao: p.titulo };
    },
    async confirmarDemo(id) {
      await espera(700);
      const p = bd.patrocinios.find((x) => x.id === id);
      p.status = 'pago'; p.pago_em = new Date().toISOString(); p.metodo = 'pix';
      salvar();
    },

    async salvarSite(campos) { Object.assign(bd.site, campos); salvar(); return copia(bd.site); },
    async salvarCategoria(c) {
      if (c.id) Object.assign(bd.categorias.find((x) => x.id === c.id), c);
      else { c = { ...c, id: novoId() }; bd.categorias.push(c); }
      salvar(); return copia(c);
    },
    async excluirCategoria(id) { bd.categorias = bd.categorias.filter((x) => x.id !== id); salvar(); },
    async salvarMeta(m) {
      const { arrecadado, apoiadores, ...campos } = m;
      if (campos.id) Object.assign(bd.metas.find((x) => x.id === campos.id), campos);
      else bd.metas.push({ ...campos, id: novoId(), criado_em: new Date().toISOString() });
      salvar();
    },
    async excluirMeta(id) { bd.metas = bd.metas.filter((x) => x.id !== id); salvar(); },
    async definirDisponibilidade(lista, liberar) {
      for (const it of lista) {
        const i = bd.disponibilidade.findIndex((x) => x.data === it.data && x.periodo === it.periodo);
        if (liberar && i < 0) bd.disponibilidade.push({ ...it });
        else if (liberar && ('max_eps' in it || 'max_horas' in it)) Object.assign(bd.disponibilidade[i], it);
        if (!liberar && i >= 0) bd.disponibilidade.splice(i, 1);
      }
      salvar();
    },
    async patrocinios({ status = null } = {}) {
      await espera();
      return copia(bd.patrocinios.filter((p) => !status || p.status === status)
        .sort((a, b) => b.criado_em.localeCompare(a.criado_em))
        .map((p) => ({ ...p, perfil: perfilDe(p.user_id) ? { nome: perfilDe(p.user_id).nome, foto_url: perfilDe(p.user_id).foto_url } : null })));
    },
    async registrarAcesso(a) {
      bd.acessos = bd.acessos || [];
      if (ignoradoDemo(a.visitante)) return null;
      const agora = new Date().toISOString();
      const ja = bd.acessos.find((x) => x.visitante === a.visitante && Date.now() - new Date(x.ultimo_em || x.criado_em) < 30 * 60000);
      if (ja) { ja.ultimo_em = agora; ja.user_id = ja.user_id || bd.usuario?.id || null; salvar(); return { id: ja.id, base: ja.duracao_seg || 0 }; }
      const id = Date.now();
      bd.acessos.unshift({ ...a, id, criado_em: agora, ultimo_em: agora, duracao_seg: 0, user_id: bd.usuario?.id || null });
      salvar();
      return { id, base: 0 };
    },
    duracaoAcesso(id, visitante, seg, secao) {
      const x = (bd.acessos || []).find((y) => y.id === id && y.visitante === visitante);
      if (x && ignoradoDemo(visitante)) { x.user_id = x.user_id || bd.usuario?.id || null; salvar(); return; }
      if (x) {
        x.duracao_seg = Math.max(x.duracao_seg || 0, Math.min(Math.round(seg), 21600)); x.ultimo_em = new Date().toISOString();
        if (secao) x.secao_atual = String(secao).slice(0, 60);
        if (!x.user_id && bd.usuario) x.user_id = bd.usuario.id;
        salvar();
      }
    },
    async acessosAgora() {
      return copia((bd.acessos || []).filter((x) => x.ultimo_em && Date.now() - new Date(x.ultimo_em) < 90e3));
    },
    async perfisPorId(ids) {
      return copia(bd.perfis.filter((p) => ids.includes(p.id)).map((p) => ({ criado_em: p.criado_em || '2026-12-01T12:00:00Z', ...p })));
    },
    async historicoPessoa(userId) {
      await espera();
      const acessos = (bd.acessos || []).filter((x) => x.user_id === userId);
      const ids = acessos.map((a) => a.id);
      return copia({ acessos, eventos: (bd.eventos || []).filter((e) => ids.includes(e.acesso_id)), patrocinios: bd.patrocinios.filter((p) => p.user_id === userId) });
    },
    eventoAcesso(id, visitante, tipo, detalhe) {
      const ac = (bd.acessos || []).find((y) => y.id === id && y.visitante === visitante);
      if (!ac) return;
      if (!ac.user_id && bd.usuario) ac.user_id = bd.usuario.id;
      if (ignoradoDemo(visitante)) { salvar(); return; }
      bd.eventos = bd.eventos || [];
      bd.eventos.push({ acesso_id: id, criado_em: new Date().toISOString(), tipo, detalhe: String(detalhe || '').slice(0, 60) || null });
      salvar();
    },
    async eventosAcessos(desde) {
      return copia((bd.eventos || []).filter((x) => x.criado_em >= desde));
    },
    async acessos(desde) {
      await espera();
      return copia((bd.acessos || []).filter((x) => x.criado_em >= desde));
    },
    // quem não entra nas contas de Acessos (o dono nunca entra)
    async idsDonos() { return bd.usuario ? [bd.usuario.id] : []; },
    async exclusoes() { return copia(bd.excluidos || []); },
    async excluirDeAcessos(x) {
      bd.excluidos = bd.excluidos || [];
      const ja = bd.excluidos.find((e) => (x.user_id && e.user_id === x.user_id) || (x.visitante && e.visitante === x.visitante));
      if (ja) return copia(ja);
      const novo = { id: Date.now(), criado_em: new Date().toISOString(), user_id: x.user_id || null, visitante: x.visitante || null, nome: x.nome || null };
      bd.excluidos.push(novo); salvar(); return copia(novo);
    },
    async tirarExclusao(id) { bd.excluidos = (bd.excluidos || []).filter((e) => e.id !== id); salvar(); },
    async primeirasVisitas(visitantes) {
      const m = {};
      [...(bd.acessos || [])].sort((a, b) => a.criado_em.localeCompare(b.criado_em)).forEach((x) => { if (visitantes.includes(x.visitante) && !m[x.visitante]) m[x.visitante] = x.criado_em; });
      return m;
    },
    async contas() {
      await espera();
      return copia([...bd.perfis].sort((a, b) => a.nome.localeCompare(b.nome)));
    },
    async ligarConta(nome, userId) {
      const lista = bd.patrocinios.filter((x) => !x.user_id && String(x.nome_livre || '').toLowerCase() === nome.toLowerCase());
      lista.forEach((x) => { x.user_id = userId; });
      salvar();
      return copia(lista.map((x) => ({ id: x.id })));
    },
    async fotoPatrocinadorLivre(nome, foto) {
      bd.patrocinios.filter((x) => !x.user_id && String(x.nome_livre || '').toLowerCase() === nome.toLowerCase()).forEach((x) => { x.foto_livre = foto || null; });
      salvar();
    },
    async salvarPatrocinio(p) {
      const { perfil, ...campos } = p;
      if (campos.status === 'pago' && campos.data && bd.patrocinios.some((x) => x.id !== campos.id && x.status === 'pago' && x.data === campos.data && x.periodo === campos.periodo)) {
        throw new Error('Já existe um patrocínio pago nesse dia e período.');
      }
      if (campos.id) Object.assign(bd.patrocinios.find((x) => x.id === campos.id), campos);
      else bd.patrocinios.push({ ...campos, id: novoId(), criado_em: new Date().toISOString() });
      salvar();
    },
    async excluirPatrocinio(id) { bd.patrocinios = bd.patrocinios.filter((x) => x.id !== id); salvar(); },
    async enviarImagem(blob) { return blobParaDataUrl(blob); },
    async adminContas(acao, d = {}) {
      await espera(250);
      bd.contas = bd.contas || []; bd.bloqueados = bd.bloqueados || [];
      if (acao === 'listar') {
        const soma = new Map();
        bd.patrocinios.filter((p) => p.status === 'pago' && p.user_id).forEach((p) => { const x = soma.get(p.user_id) || { n: 0, total: 0 }; x.n++; x.total += Number(p.valor) || 0; soma.set(p.user_id, x); });
        return { contas: bd.perfis.map((p) => {
          const c = bd.contas.find((x) => x.id === p.id);
          const s = soma.get(p.id) || { n: 0, total: 0 };
          return { id: p.id, tipo: c ? 'usuario' : 'google', usuario: c?.usuario || null, email: c ? null : `${(p.nome || 'pessoa').split(' ')[0].toLowerCase()}@gmail.com`,
            nome: p.nome, foto_url: p.foto_url, confirmado: !!p.confirmado, criado_em: p.criado_em || '2026-12-01T12:00:00Z', ultimo_login: null,
            bloqueado: bd.bloqueados.includes(p.id), dono: p.id === bd.usuario?.id, patrocinios: s.n, total: s.total };
        }).sort((a, b) => String(b.criado_em).localeCompare(String(a.criado_em))) };
      }
      const p = perfilDe(d.id); if (!p) throw new Error('Conta não encontrada.');
      const c = bd.contas.find((x) => x.id === d.id);
      if (acao === 'perfil') { if (typeof d.nome === 'string') p.nome = d.nome.trim().slice(0, 40); if ('foto_url' in d) p.foto_url = d.foto_url || null; if (d.confirmado) p.confirmado = true; }
      else if (acao === 'senha') { if (!c) throw new Error('Essa conta entra pelo Google.'); if (String(d.senha).length < 6) throw new Error('A senha precisa ter pelo menos 6 caracteres.'); c.senha = d.senha; }
      else if (acao === 'usuario') { if (!c) throw new Error('Essa conta entra pelo Google: não tem nome de usuário.'); const u = String(d.usuario).trim().toLowerCase(); if (!/^[a-z0-9_.]{3,20}$/.test(u)) throw new Error('O nome de usuário precisa ter de 3 a 20 letras ou números (pode _ e ponto).'); if (bd.contas.some((x) => x.usuario === u && x.id !== c.id)) throw new Error('Esse nome de usuário já existe.'); c.usuario = u; }
      else if (acao === 'bloquear') { bd.bloqueados = bd.bloqueados.filter((x) => x !== d.id); if (d.bloquear) bd.bloqueados.push(d.id); }
      salvar();
      return { ok: true };
    },
  };
  return api;
}
