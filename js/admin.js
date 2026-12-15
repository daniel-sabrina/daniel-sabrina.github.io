// Painel do dono: dias liberados, patrocínios, tipos e preços, metas e dados do site.
import { api, modoDemo } from './api.js?v=mxojvcop';
import {
  PERIODOS, nomePeriodo, DIAS_CURTOS, MESES, brl, esc, ymd, deYmd, somaDias, inicioSemana, hoje,
  fmtDiaCurto, fotoOu, icone, ICONE_GOOGLE, reduzirImagem, aviso, abrirModal, fecharModal, carregando, textoHoras, textoEps,
  ORIGENS, nomeOrigem, iconeOrigem,
} from './util.js?v=mxojvcop';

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
  document.querySelector('.abas-painel').onclick = (e) => {
    const b = e.target.closest('[data-aba]');
    if (!b) return;
    est.aba = b.dataset.aba;
    document.querySelectorAll('.abas-painel button').forEach((x) => x.setAttribute('aria-selected', String(x === b)));
    abrirAba();
  };
  abrirAba();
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
  const fn = { dias: abaDias, patrocinios: abaPatrocinios, tipos: abaTipos, metas: abaMetas, acessos: abaAcessos, site: abaSite }[est.aba];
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
  const oc = new Map(ag.map((x) => [`${x.data}|${x.periodo}`, x]));
  const h = hoje();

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
        if (o) return `<button class="pt ocup" disabled title="${esc(o.titulo || 'Reservado')}${o.patrocinador_nome ? ' · ' + esc(o.patrocinador_nome) : ''}">${p.nome[0]}</button>`;
        const l = lims.get(k);
        const temLim = l && (l.max_eps || l.max_horas);
        return `<button class="pt ${on.has(k) ? 'on' : ''} ${temLim ? 'lim' : ''}" data-dia="${d}" data-per="${p.id}" ${passado ? 'disabled' : ''} title="${p.nome}: ${on.has(k) ? 'liberado' : 'bloqueado'}${temLim ? ` · limite: ${[l.max_eps ? l.max_eps + ' ep' : '', l.max_horas ? textoHoras(Math.round(l.max_horas * 60)) : ''].filter(Boolean).join(', ')}` : ''}">${p.nome[0]}</button>`;
      }).join('')}</div></div>`;
  }

  $('#aba').innerHTML = `
    <div class="aba-cab"><div><h2>Dias liberados</h2>
      <p class="sub">Toque em M (manhã), T (tarde) ou N (noite) para liberar ou bloquear. Toque no <b>número do dia</b> para liberar e definir limite de episódios e horas daquele dia.</p></div>
      <div class="cal-nav"><button class="btn-icone" id="d-ant">${icone('esquerda')}</button>
        <strong>${MESES[m.getMonth()]} ${m.getFullYear()}</strong>
        <button class="btn-icone" id="d-prox">${icone('direita')}</button></div></div>
    <div class="cartao" style="padding:14px"><div class="dias-grade">${grade}</div>
      <div class="legenda"><span><i class="ponto livre"></i> Liberado</span><span><i class="ponto limite"></i> Com limite</span><span><i class="ponto ocupado"></i> Já patrocinado</span><span><i class="ponto bloqueado"></i> Bloqueado</span></div></div>
    <div class="cartao massa">
      <strong>Em massa, neste mês:</strong>
      <div class="grupo">${DIAS_CURTOS.map((d, i) => `<label class="chk"><input type="checkbox" name="ds" value="${(i + 1) % 7}" ${i < 5 ? 'checked' : ''}>${d}</label>`).join('')}</div>
      <div class="grupo">${PERIODOS.map((p) => `<label class="chk"><input type="checkbox" name="pr" value="${p.id}" ${p.id === 'noite' ? 'checked' : ''}>${p.nome}</label>`).join('')}</div>
      <div class="grupo lim-massa"><label>Máx. episódios <input class="campo" id="m-eps" type="number" min="1" placeholder="sem limite"></label>
        <label>Máx. horas <input class="campo" id="m-horas" type="number" min="0.5" step="0.5" placeholder="sem limite"></label></div>
      <div class="grupo"><button class="btn btn-primario btn-mini" id="m-lib">Liberar</button><button class="btn btn-vidro btn-mini" id="m-blo">Bloquear</button></div>
    </div>`;

  $('#d-ant').onclick = () => { est.mes = new Date(m.getFullYear(), m.getMonth() - 1, 1); abaDias(); };
  $('#d-prox').onclick = () => { est.mes = new Date(m.getFullYear(), m.getMonth() + 1, 1); abaDias(); };
  $('.dias-grade').onclick = async (e) => {
    const b = e.target.closest('button[data-dia]');
    if (!b || b.disabled) return;
    const d = b.dataset.dia;
    if (b.dataset.per) {
      await api.definirDisponibilidade([{ data: d, periodo: b.dataset.per }], !b.classList.contains('on'));
    } else {
      editarDia(d, on, lims, oc);
      return;
    }
    abaDias();
  };
  const emMassa = async (liberar) => {
    const dows = [...document.querySelectorAll('input[name=ds]:checked')].map((x) => Number(x.value));
    const pers = [...document.querySelectorAll('input[name=pr]:checked')].map((x) => x.value);
    const limitesMassa = { max_eps: Number($('#m-eps').value) || null, max_horas: Number($('#m-horas').value) || null };
    const lista = [];
    for (let d = new Date(m.getFullYear(), m.getMonth(), 1); d.getMonth() === m.getMonth(); d = somaDias(d, 1)) {
      const s = ymd(d);
      if (s < h || !dows.includes(d.getDay())) continue;
      pers.forEach((p) => { if (!oc.has(`${s}|${p}`)) lista.push({ data: s, periodo: p, ...(liberar && (limitesMassa.max_eps || limitesMassa.max_horas) ? limitesMassa : {}) }); });
    }
    if (!lista.length) { aviso('Nada para mudar com essa seleção.', 'erro'); return; }
    await api.definirDisponibilidade(lista, liberar);
    aviso(`${lista.length} horário(s) ${liberar ? 'liberado(s)' : 'bloqueado(s)'}.`);
    abaDias();
  };
  $('#m-lib').onclick = () => emMassa(true);
  $('#m-blo').onclick = () => emMassa(false);
}

// Um dia: liberar/bloquear cada período e definir o limite de episódios e de horas.
function editarDia(d, on, lims, oc) {
  const pad = [est.site?.max_eps_dia ? `${est.site.max_eps_dia} ep` : '', est.site?.max_horas_dia ? textoHoras(Math.round(est.site.max_horas_dia * 60)) : ''].filter(Boolean).join(' / ');
  const m = abrirModal(`
    <h3>${esc(fmtDiaCurto(d))}</h3>
    <p class="sub">Libere os períodos e, se quiser, limite quantos episódios ou quantas horas cabem.
      Em branco = vale o padrão de todos os dias (aba Site)${pad ? `: <b>${pad}</b>` : ': sem limite'}.</p>
    <form id="fd" class="dia-ed">
      <div class="dia-ed-cab"><span></span><span>Liberado</span><span>Máx. episódios</span><span>Máx. horas</span></div>
      ${PERIODOS.map((p) => {
        const k = `${d}|${p.id}`;
        const l = lims.get(k) || {};
        const o = oc.get(k);
        return `<div class="dia-ed-linha"><b>${p.nome}</b>
          ${o ? `<span class="dica">Já patrocinado</span>` : `<label class="chk"><input type="checkbox" name="on-${p.id}" ${on.has(k) ? 'checked' : ''}></label>`}
          <input class="campo" name="eps-${p.id}" type="number" min="1" value="${l.max_eps ?? ''}" placeholder="padrão">
          <input class="campo" name="horas-${p.id}" type="number" min="0.5" step="0.5" value="${l.max_horas ?? ''}" placeholder="padrão"></div>`;
      }).join('')}
      <p class="dica">Ex.: 3 episódios, ou 2 horas (um filme de 2h30 não aparece; anime de 25 min cabe 4).</p>
      <div class="modal-acoes"><button class="btn btn-primario btn-grande" type="submit">Salvar o dia</button></div>
    </form>`);
  $('#fd', m).onsubmit = async (e) => {
    e.preventDefault();
    const v = new FormData(e.target);
    const liberar = [], bloquear = [];
    for (const p of PERIODOS) {
      const k = `${d}|${p.id}`;
      const lim = { max_eps: Number(v.get(`eps-${p.id}`)) || null, max_horas: Number(v.get(`horas-${p.id}`)) || null };
      if (oc.has(k)) { if (on.has(k)) liberar.push({ data: d, periodo: p.id, ...lim }); continue; }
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
  const lista = await api.patrocinios({ status: est.filtro || null });
  $('#aba').innerHTML = `
    <div class="aba-cab"><div><h2>Patrocínios</h2>
      <p class="sub">Confira, troque a capa (busca no TMDB), ajuste ou lance um patrocínio recebido por fora (ex.: incentive.gg).</p></div>
      <div class="linha-botoes">
        <select class="campo" id="p-filtro" style="width:auto">
          <option value="">Todos</option>${Object.entries(NOMES_STATUS).map(([k, v]) => `<option value="${k}" ${est.filtro === k ? 'selected' : ''}>${v}</option>`).join('')}
        </select>
        <button class="btn btn-primario" id="p-novo">${icone('mais')} Lançar manual</button></div></div>
    <div class="lista-adm">${lista.length ? lista.map((p) => {
      const nome = p.perfil?.nome || p.nome_livre || '—';
      return `<div class="cartao linha-patro">
        <img class="c" src="${esc(p.capa_url || 'img/categorias/filme.svg')}" alt="">
        <div style="min-width:0"><h4>${esc(p.titulo || p.categoria_nome || '')}</h4>
          <div class="meta-l">${esc(p.categoria_nome || '')}${textoEps(p) ? ` · ${esc(textoEps(p))}` : ''} · ${brl(p.valor)} · por <b>${esc(nome)}</b></div>
          <div class="meta-l">${p.data ? `${fmtDiaCurto(p.data)} · ${nomePeriodo(p.periodo)}` : 'Meta coletiva'}${p.metodo ? ` · ${esc(p.metodo)}` : ''}${p.mp_payment_id ? ` · MP #${esc(p.mp_payment_id)}` : ''}</div>
          ${p.mensagem ? `<div class="msg">“${esc(p.mensagem)}”</div>` : ''}</div>
        <div class="acoes"><span class="status ${p.status}">${NOMES_STATUS[p.status] || p.status}</span>
          <button class="btn btn-vidro btn-mini" data-ed="${esc(p.id)}">Editar</button></div></div>`;
    }).join('') : '<div class="vazio">Nenhum patrocínio por aqui.</div>'}</div>`;

  $('#p-filtro').onchange = (e) => { est.filtro = e.target.value; abaPatrocinios(); };
  $('#p-novo').onclick = () => editarPatrocinio(null);
  $('.lista-adm').onclick = (e) => {
    const id = e.target.closest('[data-ed]')?.dataset.ed;
    if (id) editarPatrocinio(lista.find((x) => String(x.id) === id));
  };
}

function editarPatrocinio(p) {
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
      ${manual ? `<div class="inteiro patro-ed">
        <img id="fp-foto-img" src="${esc(fotoOu(p.foto_livre, p.nome_livre || '?'))}" alt="">
        <div><span class="rotulo">Nome do patrocinador</span><input class="campo" name="nome_livre" required maxlength="40" value="${esc(p.nome_livre || '')}"></div>
        <div class="linha-botoes"><button type="button" class="btn btn-vidro" id="fp-foto">${icone('camera')} ${p.foto_livre ? 'Trocar foto' : 'Escolher foto'}</button>
          <button type="button" class="btn btn-vidro" id="fp-foto-tirar" ${p.foto_livre ? '' : 'hidden'}>${icone('lixo')} Tirar foto</button></div>
        ${novo ? '' : `<label class="chk inteiro"><input type="checkbox" name="foto_todos" checked> Usar esta foto em todos os patrocínios com esse nome</label>
        <div class="ligar-conta inteiro"><div><b>A pessoa já entrou no site com o Google?</b><small>Ligue à conta dela para não virar duas pessoas no pódio.</small></div>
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
      Object.assign(reg, { titulo: v.titulo || null, data: v.data || null, periodo: v.periodo,
        temporada: v.temporada === '' ? null : Number(v.temporada), ep_inicio: Number(v.ep_inicio) || null });
      if (!novo && v.quantidade_ed) reg.quantidade = Math.max(1, Number(v.quantidade_ed) || 1);
      if (novo) {
        const c = est.categorias.find((x) => String(x.id) === v.categoria_id);
        Object.assign(reg, { categoria_id: c.id, categoria_nome: c.nome, quantidade: Number(v.quantidade) || 1 });
      }
    }
    if (manual) Object.assign(reg, { nome_livre: v.nome_livre.trim(), foto_livre: fotoLivre });
    if (novo) reg.pago_em = v.status === 'pago' ? new Date().toISOString() : null;
    else if (v.status === 'pago' && !p.pago_em) reg.pago_em = new Date().toISOString();
    const b = e.submitter;
    carregando(b, true, 'Salvando…');
    try {
      await api.salvarPatrocinio(reg);
      // mesma foto nos outros lançamentos com esse nome (pódio, agenda, vitrine)
      if (manual && !novo && v.foto_todos) await api.fotoPatrocinadorLivre(reg.nome_livre, fotoLivre);
      fecharModal(); aviso('Salvo!'); abaPatrocinios();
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
  return itens.map((x) => ({ titulo: x.titulo, ano: x.ano, capa: x.capa }));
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
    <p class="sub">Escolha quem é essa pessoa entre as contas que já entraram no site. Todos os patrocínios lançados à mão com o nome "${esc(nome)}" passam a ser dessa conta: no pódio vira uma pessoa só, com a foto do Google, e eles aparecem em "Meus patrocínios" dela.</p>
    <input class="campo" id="lc-busca" placeholder="Buscar pelo nome…" value="${esc(nome)}">
    <ul class="lista-contas" id="lc-lista"></ul>
    <p class="sub" style="margin-top:10px">Não achou? A pessoa precisa entrar no site uma vez com o Google (só entrar, não precisa pagar).</p>`);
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

async function abaTipos() {
  est.categorias = await api.categorias({ todas: true });
  $('#aba').innerHTML = `
    <div class="aba-cab"><div><h2>Tipos e preços</h2><p class="sub">Cada tipo tem sua imagem, sua tabela de preços e, se quiser, escolha de quantidade (episódios).</p></div>
      <button class="btn btn-primario" id="t-novo">${icone('mais')} Novo tipo</button></div>
    <div class="lista-adm" id="t-lista"></div>`;
  const lista = $('#t-lista');
  est.categorias.forEach((c) => lista.append(editorTipo(c)));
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
      <label class="op-campo"><small>min</small><input class="campo" data-m="${i}" type="number" min="1" value="${o.minutos ?? ''}" placeholder="duração" title="Duração máxima em minutos (para o limite de horas)"></label>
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
    <div class="lista-adm" id="mt-lista"></div>`;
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
async function abaAcessos() {
  est.acPeriodo = est.acPeriodo || 30;
  const dias = est.acPeriodo;
  const inicio = new Date(); inicio.setHours(0, 0, 0, 0); inicio.setDate(inicio.getDate() - (dias - 1));
  const lista = await api.acessos(inicio.toISOString());

  const pessoas = new Set(lista.map((a) => a.visitante || Math.random())).size;
  const celular = lista.filter((a) => a.dispositivo === 'celular').length;
  const porOrigem = new Map();
  lista.forEach((a) => {
    const o = porOrigem.get(a.origem) || { origem: a.origem, dominio: a.dominio || ORIGENS[a.origem]?.dominio || '', total: 0, pessoas: new Set() };
    o.total++; o.pessoas.add(a.visitante); porOrigem.set(a.origem, o);
  });
  const origens = [...porOrigem.values()].sort((a, b) => b.total - a.total);
  const maior = origens[0]?.total || 1;

  // acessos por dia
  const porDia = new Map();
  for (let i = 0; i < dias; i++) porDia.set(ymd(somaDias(inicio, i)), 0);
  lista.forEach((a) => { const d = ymd(new Date(a.criado_em)); if (porDia.has(d)) porDia.set(d, porDia.get(d) + 1); });
  const maxDia = Math.max(1, ...porDia.values());

  const iconeDe = (o) => o.origem === 'direto'
    ? `<span class="ac-ico ac-ico-letra">${icone('link')}</span>`
    : o.dominio
      ? `<img class="ac-ico" src="${esc(iconeOrigem(o.dominio))}" alt="" loading="lazy" onerror="this.replaceWith(Object.assign(document.createElement('span'),{className:'ac-ico ac-ico-letra',textContent:'${esc(nomeOrigem(o.origem).charAt(0))}'}))">`
      : `<span class="ac-ico ac-ico-letra">${esc(nomeOrigem(o.origem).charAt(0))}</span>`;

  const base = location.origin + location.pathname.replace(/admin\.html$/, '');
  $('#aba').innerHTML = `
    <div class="aba-cab"><div><h2>Acessos</h2><p class="sub">De onde vêm as pessoas que abrem o site. Use os links com rastreio abaixo em cada lugar que você divulga.</p></div>
      <div class="ac-periodo" role="group">${[[1, 'Hoje'], [7, '7 dias'], [30, '30 dias'], [90, '90 dias']].map(([n, t]) => `<button class="btn btn-vidro ${n === dias ? 'ativo' : ''}" data-dias="${n}">${t}</button>`).join('')}</div></div>

    <div class="ac-resumo">
      <div class="cartao ac-num"><span>Acessos</span><b>${lista.length}</b></div>
      <div class="cartao ac-num"><span>Pessoas</span><b>${pessoas}</b></div>
      <div class="cartao ac-num"><span>Pelo celular</span><b>${lista.length ? Math.round((celular / lista.length) * 100) : 0}%</b></div>
    </div>

    <div class="ac-grade">
      <div class="cartao">
        <h3 class="ac-tit">Por origem</h3>
        ${origens.length ? `<ul class="ac-origens">${origens.map((o) => `<li>
          ${iconeDe(o)}
          <div class="ac-o-info"><div class="ac-o-linha"><b>${esc(nomeOrigem(o.origem))}</b><span>${o.total} · ${Math.round((o.total / lista.length) * 100)}%</span></div>
            <div class="ac-barra"><i style="width:${Math.max(3, (o.total / maior) * 100)}%"></i></div>
            <small>${o.pessoas.size} ${o.pessoas.size === 1 ? 'pessoa' : 'pessoas'}${o.dominio && o.origem !== o.dominio ? ` · ${esc(o.dominio)}` : ''}</small></div>
        </li>`).join('')}</ul>` : '<p class="sub">Nenhum acesso nesse período ainda.</p>'}
      </div>
      <div class="cartao">
        <h3 class="ac-tit">Por dia</h3>
        <div class="ac-dias" style="--n:${dias}">${[...porDia].map(([d, n]) => `<div class="ac-dia" title="${esc(fmtDiaCurto(d))}: ${n}"><i style="height:${(n / maxDia) * 100}%"></i></div>`).join('')}</div>
        <div class="ac-dias-rot"><span>${esc(fmtDiaCurto(ymd(inicio)))}</span><span>Hoje</span></div>

        <h3 class="ac-tit" style="margin-top:22px">Criar link com rastreio</h3>
        <p class="sub">Escolha onde vai colocar o link. Cada acesso por ele aparece com o nome e o ícone do lugar.</p>
        <div class="ac-chips">${Object.entries(ORIGENS).filter(([k]) => k !== 'direto' && k !== 'google').map(([k, o]) => `<button class="ac-chip" data-origem="${k}"><img src="${esc(iconeOrigem(o.dominio))}" alt="">${esc(o.nome)}</button>`).join('')}</div>
        <div class="linha-botoes ac-gerar"><input class="campo" id="ac-nome" maxlength="40" placeholder="ou digite um nome (ex.: grupo-familia)"></div>
        <div class="ac-link" id="ac-link" hidden><code id="ac-url"></code><button class="btn btn-primario" id="ac-copiar">${icone('copiar')} Copiar</button></div>
      </div>
    </div>`;

  $('#aba').querySelectorAll('[data-dias]').forEach((b) => { b.onclick = () => { est.acPeriodo = Number(b.dataset.dias); abaAcessos(); }; });
  const mostrarLink = (nome) => {
    const limpo = String(nome || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9._-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
    $('#ac-link').hidden = !limpo;
    $('#ac-url').textContent = `${base}?de=${limpo}`;
    $('#aba').querySelectorAll('.ac-chip').forEach((c) => c.classList.toggle('ativo', c.dataset.origem === limpo));
  };
  $('#aba').querySelectorAll('.ac-chip').forEach((c) => { c.onclick = () => { $('#ac-nome').value = ''; mostrarLink(c.dataset.origem); }; });
  $('#ac-nome').oninput = (e) => mostrarLink(e.target.value);
  $('#ac-copiar').onclick = async (e) => {
    const t = $('#ac-url').textContent;
    try { await navigator.clipboard.writeText(t); } catch { const r = document.createRange(); r.selectNode($('#ac-url')); getSelection().removeAllRanges(); getSelection().addRange(r); document.execCommand('copy'); }
    e.currentTarget.innerHTML = `${icone('check')} Copiado!`;
    setTimeout(() => { if (e.target.isConnected) $('#ac-copiar').innerHTML = `${icone('copiar')} Copiar`; }, 1800);
  };
}

async function abaSite() {
  const s = est.site = await api.site();
  let avatar = s.avatar_url;
  $('#aba').innerHTML = `
    <div class="aba-cab"><div><h2>Dados do site</h2><p class="sub">Nome, foto (logo D&amp;S), textos do topo e limites padrão de todos os dias.</p></div></div>
    <form class="cartao editor" id="fs">
      <div class="editor-img foto-edicao" style="align-items:center">
        <img src="${esc(fotoOu(avatar, s.nome))}" alt="" style="width:140px;height:140px;aspect-ratio:1;border-radius:50%">
        <button type="button" class="btn btn-vidro btn-mini" data-img>${icone('camera')} Trocar foto</button></div>
      <div class="editor-campos">
        <div class="inteiro"><span class="rotulo">Nome do canal</span><input class="campo" name="nome" required maxlength="60" value="${esc(s.nome)}"></div>
        <div class="inteiro"><span class="rotulo">Descrição</span><textarea class="campo" name="descricao" maxlength="200">${esc(s.descricao || '')}</textarea></div>
        <div class="inteiro"><span class="rotulo">Link da Twitch (ou outro canal)</span><input class="campo" name="twitch_url" type="url" value="${esc(s.twitch_url || '')}" placeholder="https://www.twitch.tv/seu_canal"></div>
        <div><span class="rotulo">Minutos de reserva enquanto a pessoa paga</span><input class="campo" name="minutos_reserva" type="number" min="5" max="120" value="${s.minutos_reserva}"></div>
        <div><span class="rotulo">Máx. episódios por sessão (todos os dias)</span><input class="campo" name="max_eps_dia" type="number" min="1" value="${s.max_eps_dia ?? ''}" placeholder="sem limite"></div>
        <div><span class="rotulo">Máx. horas por sessão (todos os dias)</span><input class="campo" name="max_horas_dia" type="number" min="0.5" step="0.5" value="${s.max_horas_dia ?? ''}" placeholder="sem limite"></div>
        <div style="align-self:end"><label class="chk"><input type="checkbox" name="mostrar_valores_podio" ${s.mostrar_valores_podio ? 'checked' : ''}> Mostrar valores no pódio</label></div>
      </div>
      <div class="editor-rodape"><button class="btn btn-primario" type="submit">Salvar</button></div>
    </form>
    ${modoDemo ? `<div class="cartao" style="margin-top:18px;padding:20px"><h3 style="font-size:19px;margin-bottom:6px">Demonstração</h3>
      <p class="sub" style="margin-bottom:12px">Apaga os dados de teste deste navegador e volta aos exemplos.</p>
      <button class="btn btn-perigo" id="demo-zerar">Recomeçar a demonstração</button></div>` : ''}`;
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
        max_eps_dia: Number(v.get('max_eps_dia')) || null, max_horas_dia: Number(v.get('max_horas_dia')) || null,
      });
      aviso('Dados do site salvos!');
    } catch (err) { aviso(err.message, 'erro'); }
    carregando(b, false);
  };
  $('#demo-zerar')?.addEventListener('click', () => api.reiniciarDemo());
}

iniciar().catch((e) => { console.error(e); aviso('Não foi possível carregar o painel: ' + e.message, 'erro', 10000); });
