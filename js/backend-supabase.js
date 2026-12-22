// Dados vindos do Supabase (site publicado).
import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';

function checar({ data, error }) {
  if (error) throw new Error(error.message || 'Erro ao falar com o servidor.');
  return data;
}

export const DOMINIO_USUARIO = 'usuarios.daniel-sabrina.github.io';
const limparUsuario = (x) => String(x || '').trim().toLowerCase().replace(/^@/, '');
const emailDoLogin = (x) => (String(x).includes('@') ? String(x).trim().toLowerCase() : `${limparUsuario(x)}@${DOMINIO_USUARIO}`);

// mensagens do login em português
function erroConta(e) {
  const m = String(e?.message || '').toLowerCase();
  if (m.includes('invalid login')) return 'Usuário ou senha incorretos.';
  if (m.includes('banned')) return 'Essa conta está bloqueada. Fale com a gente no chat da live.';
  if (m.includes('not confirmed')) return 'Confirme seu e-mail primeiro: abra o link que enviamos para você.';
  if (m.includes('already registered') || m.includes('already been registered')) return 'Esse nome de usuário já existe. Escolha outro.';
  if (m.includes('password') && (m.includes('6') || m.includes('short') || m.includes('weak'))) return 'A senha precisa ter pelo menos 6 caracteres.';
  if (m.includes('invalid') && m.includes('email')) return 'Esse e-mail não parece certo. Confira.';
  if (m.includes('rate') || m.includes('security purposes') || m.includes('too many')) return 'Muitas tentativas. Espere um minuto e tente de novo.';
  if (m.includes('signups not allowed') || m.includes('disabled')) return 'Criar conta com usuário e senha está desligado no momento. Use o Google.';
  if (m.includes('same') && m.includes('password')) return 'A nova senha precisa ser diferente da antiga.';
  return e?.message || 'Não deu certo. Tente de novo.';
}

export function criar(cfg) {
  const sb = createClient(cfg.supabaseUrl, cfg.supabaseAnonKey);
  let usuarioAtual = null;
  // chamada que continua mesmo se a pessoa fechar ou sair da página (keepalive)
  // (vai com o login da pessoa, se ela estiver com a conta do Google, para a visita ficar ligada ao perfil)
  let tokenAtual = null;
  sb.auth.onAuthStateChange((_ev, sessao) => { tokenAtual = sessao?.access_token || null; });
  const rpcSaindo = (fn, corpo) => fetch(`${cfg.supabaseUrl}/rest/v1/rpc/${fn}`, {
    method: 'POST', keepalive: true,
    headers: { apikey: cfg.supabaseAnonKey, Authorization: `Bearer ${tokenAtual || cfg.supabaseAnonKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(corpo),
  }).catch(() => {});

  const api = {
    demo: false,

    // ---------- Público ----------
    async site() {
      return checar(await sb.from('site').select('*').eq('id', 1).single());
    },
    async categorias({ todas = false } = {}) {
      let q = sb.from('categorias').select('*').order('ordem').order('nome');
      if (!todas) q = q.eq('ativo', true);
      return checar(await q);
    },
    async metas({ todas = false } = {}) {
      let q = sb.from('metas_publicas').select('*').order('ordem').order('criado_em');
      if (!todas) q = q.eq('ativo', true);
      return checar(await q);
    },
    async agenda(de, ate) {
      return checar(await sb.from('agenda_publica').select('*').gte('data', de).lte('data', ate)
        .order('data'));
    },
    async disponibilidade(de, ate) {
      return checar(await sb.from('disponibilidade').select('*').gte('data', de).lte('data', ate));
    },
    // quem apoiou cada meta; null se a função ainda não existir no banco
    async apoiadoresMetas() {
      const { data, error } = await sb.rpc('apoiadores_metas');
      return error ? null : data;
    },
    // último dia da agenda com patrocínio pago (até onde o pódio deixa avançar)
    async ultimoDiaPago() {
      const { data } = await sb.from('agenda_publica').select('data').eq('status', 'pago').order('data', { ascending: false }).limit(1);
      return data?.[0]?.data || null;
    },
    async podio(mes = null) {
      return checar(await sb.rpc('podio', { p_mes: mes }));
    },

    // ---------- Conta ----------
    async usuario() {
      const { data } = await sb.auth.getSession();
      usuarioAtual = data.session?.user ?? null;
      return usuarioAtual;
    },
    aoMudarLogin(cb) {
      sb.auth.onAuthStateChange((_ev, sessao) => {
        const novo = sessao?.user ?? null;
        if (novo?.id !== usuarioAtual?.id) { usuarioAtual = novo; cb(novo); }
      });
    },
    async entrar() {
      const volta = location.href.split('#')[0].split('?')[0];
      checar(await sb.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: volta } }));
    },
    // ---------- Conta com e-mail e senha (fica registrada no Supabase, igual à do Google) ----------
    // o nome de usuário vira um "e-mail" interno (ninguém recebe nada nele): assim não precisa de e-mail de verdade
    async entrarSenha(login, senha) {
      const r = await sb.auth.signInWithPassword({ email: emailDoLogin(login), password: senha });
      if (r.error) throw new Error(erroConta(r.error));
      usuarioAtual = r.data.user;
      return r.data.user;
    },
    async criarConta({ usuario, senha }) {
      const u = limparUsuario(usuario);
      const r = await sb.auth.signUp({ email: emailDoLogin(u), password: senha, options: { data: { name: u, usuario: u } } });
      if (r.error) throw new Error(erroConta(r.error));
      // já existe: o Supabase devolve um usuário sem identidades
      if (r.data.user && !r.data.user.identities?.length) throw new Error('Esse nome de usuário já existe. Escolha outro.');
      if (!r.data.session) throw new Error('A conta foi criada, mas o site ainda pede confirmação por e-mail. Avise o Daniel para desligar isso.');
      if (r.data.session) usuarioAtual = r.data.user;
      return { entrou: !!r.data.session };
    },
    async sair() {
      await sb.auth.signOut();
    },
    async perfil() {
      if (!usuarioAtual) return null;
      return checar(await sb.from('perfis').select('*').eq('id', usuarioAtual.id).maybeSingle());
    },
    async salvarPerfil({ nome, foto }) {
      if (!usuarioAtual) throw new Error('Entre com sua conta primeiro.');
      const campos = { nome: nome.trim().slice(0, 40), confirmado: true };
      if (foto) {
        const caminho = `${usuarioAtual.id}/${Date.now()}.jpg`;
        checar(await sb.storage.from('avatares').upload(caminho, foto, { contentType: 'image/jpeg' }));
        campos.foto_url = sb.storage.from('avatares').getPublicUrl(caminho).data.publicUrl;
      }
      return checar(await sb.from('perfis').update(campos).eq('id', usuarioAtual.id).select().single());
    },
    async souDono() {
      if (!usuarioAtual) return false;
      return !!checar(await sb.rpc('sou_dono'));
    },
    async meusPatrocinios() {
      if (!usuarioAtual) return [];
      return checar(await sb.from('patrocinios').select('*').eq('user_id', usuarioAtual.id)
        .in('status', ['pago', 'conflito']).order('criado_em', { ascending: false }).limit(50));
    },

    // ---------- Catálogo (TMDB pela função do servidor) ----------
    async buscarCatalogo(q) {
      const { data, error } = await sb.functions.invoke('buscar-catalogo', { body: { q } });
      if (error || data?.erro) return [];
      return data.resultados || [];
    },

    // classificação de títulos já conhecidos (painel). null = a função ainda não foi publicada ou não respondeu
    async conferirTitulos(lista) {
      const { data, error } = await sb.functions.invoke('buscar-catalogo', { body: { conferir: lista } });
      return error || !data?.conteudos ? null : data.conteudos;
    },

    async buscarTemporadas(id) {
      const { data, error } = await sb.functions.invoke('buscar-catalogo', { body: { temporadas: id } });
      if (error || data?.erro) return [];
      return data.temporadas || [];
    },

    // filme: { filme: minutos }; série: minutos de cada episódio da temporada (ver duracao.js). null = sem dados
    async buscarDuracao(id, midia, temporada = null) {
      const { data, error } = await sb.functions.invoke('buscar-catalogo', { body: { duracao: { id, midia, temporada } } });
      if (error || data?.erro) return null;
      if (midia !== 'tv') return data.minutos ? { filme: data.minutos } : null;
      if (data.episodios) return { episodios: data.episodios, mediana: data.mediana, serie: data.serie };
      return data.minutos ? { episodios: {}, mediana: null, serie: data.minutos } : null; // função antiga ainda publicada
    },

    // ---------- Saldo e troca de título ----------
    async meuSaldo() {
      if (!usuarioAtual) return 0;
      const { data, error } = await sb.rpc('meu_saldo');
      return error ? 0 : Number(data) || 0;
    },
    // só o dono: saldo de cada pessoa ([] se o SQL ainda não foi rodado)
    async saldosContas() {
      const { data, error } = await sb.rpc('saldos_contas');
      return error ? [] : data;
    },
    // histórico de trocas (null se o SQL ainda não foi rodado)
    async trocasPatrocinios() {
      const r = await sb.from('trocas_patrocinio').select('*').order('criado_em', { ascending: false }).limit(300);
      return r.error ? null : r.data;
    },
    async trocarPatrocinio(pedido) {
      const { data, error } = await sb.functions.invoke('trocar-patrocinio', { body: pedido });
      if (error) {
        let msg = error.message;
        try { msg = (await error.context.json()).erro || msg; } catch { /* sem corpo */ }
        if (/failed to send|not found|404/i.test(msg)) msg = 'A troca de título ainda não foi ligada no servidor.';
        throw new Error(msg);
      }
      if (data?.erro) throw new Error(data.erro);
      return data;
    },

    // ---------- Contas (só o dono, pela função do servidor) ----------
    async adminContas(acao, dados = {}) {
      const { data, error } = await sb.functions.invoke('admin-contas', { body: { acao, ...dados } });
      if (error) {
        let msg = error.message;
        try { msg = (await error.context.json()).erro || msg; } catch { /* sem corpo */ }
        if (/failed to send|not found|404/i.test(msg)) msg = 'A função "admin-contas" ainda não foi publicada no Supabase.';
        throw new Error(msg);
      }
      if (data?.erro) throw new Error(data.erro);
      return data;
    },

    // ---------- Pagamento ----------
    async cancelarReserva(id) {
      await sb.functions.invoke('cancelar-reserva', { body: { id } }).catch(() => {});
    },
    async statusPatrocinio(id) {
      const { data } = await sb.from('patrocinios').select('status').eq('id', id).maybeSingle();
      return data?.status || null;
    },
    async pagar(pedido) {
      const { data, error } = await sb.functions.invoke('criar-pagamento', { body: pedido });
      if (error) {
        let msg = error.message;
        try { msg = (await error.context.json()).erro || msg; } catch { /* sem corpo */ }
        throw new Error(msg);
      }
      if (data?.erro) throw new Error(data.erro);
      return data; // { id, url }
    },

    // ---------- Painel do dono ----------
    async salvarSite(campos) {
      return checar(await sb.from('site').update(campos).eq('id', 1).select().single());
    },
    async salvarCategoria(c) {
      const { id, ...campos } = c;
      if (id) return checar(await sb.from('categorias').update(campos).eq('id', id).select().single());
      return checar(await sb.from('categorias').insert(campos).select().single());
    },
    async excluirCategoria(id) {
      checar(await sb.from('categorias').delete().eq('id', id));
    },
    async salvarMeta(m) {
      const { id, arrecadado, apoiadores, criado_em, ...campos } = m;
      if (id) return checar(await sb.from('metas').update(campos).eq('id', id).select().single());
      return checar(await sb.from('metas').insert(campos).select().single());
    },
    async excluirMeta(id) {
      checar(await sb.from('metas').delete().eq('id', id));
    },
    async definirDisponibilidade(lista, liberar) {
      if (!lista.length) return;
      if (liberar) {
        const comLimite = lista.some((x) => 'max_eps' in x || 'max_horas' in x);
        checar(await sb.from('disponibilidade').upsert(lista, { onConflict: 'data,periodo', ignoreDuplicates: !comLimite }));
      } else {
        // um pedido por período (com todas as datas), em vez de um por horário
        const porPeriodo = new Map();
        lista.forEach(({ data, periodo }) => { if (!porPeriodo.has(periodo)) porPeriodo.set(periodo, []); porPeriodo.get(periodo).push(data); });
        for (const [periodo, datas] of porPeriodo) checar(await sb.from('disponibilidade').delete().eq('periodo', periodo).in('data', datas));
      }
    },
    async patrocinios({ status = null } = {}) {
      let q = sb.from('patrocinios').select('*').order('criado_em', { ascending: false }).limit(300);
      if (status) q = q.eq('status', status);
      const lista = checar(await q);
      const ids = [...new Set(lista.map((p) => p.user_id).filter(Boolean))];
      const perfis = ids.length ? checar(await sb.from('perfis').select('id, nome, foto_url').in('id', ids)) : [];
      const porId = new Map(perfis.map((x) => [x.id, x]));
      return lista.map((p) => ({ ...p, perfil: porId.get(p.user_id) || null }));
    },
    async salvarPatrocinio(p) {
      const { id, perfil, ...campos } = p;
      if (id) return checar(await sb.from('patrocinios').update(campos).eq('id', id).select().single());
      return checar(await sb.from('patrocinios').insert(campos).select().single());
    },
    async fotoPatrocinadorLivre(nome, foto) {
      // ilike sem curingas: escapa % _ e \ do nome
      const padrao = nome.replace(/[%_\\]/g, (c) => '\\' + c);
      checar(await sb.from('patrocinios').update({ foto_livre: foto || null }).is('user_id', null).ilike('nome_livre', padrao));
    },
    async contas() {
      return checar(await sb.from('perfis').select('id, nome, foto_url').order('nome'));
    },
    // liga todos os lançamentos à mão com esse nome à conta do Google da pessoa (vira a mesma pessoa no pódio)
    async ligarConta(nome, userId) {
      const padrao = nome.replace(/[%_\\]/g, (c) => '\\' + c);
      return checar(await sb.from('patrocinios').update({ user_id: userId }).is('user_id', null).ilike('nome_livre', padrao).select('id'));
    },
    async registrarAcesso(a) {
      const { data } = await sb.rpc('registrar_acesso', { p_origem: a.origem, p_dominio: a.dominio, p_dispositivo: a.dispositivo, p_visitante: a.visitante });
      return data && typeof data === 'object' ? data : null; // { id, base }
    },
    // tempo com o site aberto; ao sair da página vai com keepalive para não se perder
    duracaoAcesso(id, visitante, seg, secao) {
      return rpcSaindo('duracao_acesso', { p_id: id, p_visitante: visitante, p_seg: Math.round(seg), ...(secao ? { p_secao: secao } : {}) });
    },
    // por onde a pessoa andou (seção vista ou ação), ligado à visita
    eventoAcesso(id, visitante, tipo, detalhe) {
      return rpcSaindo('registrar_evento', { p_id: id, p_visitante: visitante, p_tipo: tipo, p_detalhe: detalhe || '' });
    },
    async eventosAcessos(desde) {
      const r = await sb.from('acessos_eventos').select('acesso_id, criado_em, tipo, detalhe').gte('criado_em', desde).order('criado_em').limit(50000);
      return r.error ? [] : r.data;
    },
    async acessos(desde) {
      const q = (cols) => sb.from('acessos').select(cols).gte('criado_em', desde).order('criado_em', { ascending: false }).limit(20000);
      const r = await q('id, criado_em, ultimo_em, duracao_seg, secao_atual, user_id, origem, dominio, dispositivo, visitante');
      return checar(r.error ? await q('id, criado_em, origem, dominio, dispositivo, visitante') : r);
    },
    // quem está com o site aberto agora (avisou nos últimos 90 s)
    async acessosAgora() {
      const r = await sb.from('acessos').select('id, criado_em, ultimo_em, duracao_seg, secao_atual, user_id, origem, dominio, dispositivo, visitante')
        .gte('ultimo_em', new Date(Date.now() - 90e3).toISOString()).order('criado_em', { ascending: false }).limit(200);
      return r.error ? [] : r.data;
    },
    // quem não entra nas contas de Acessos: os donos e a lista "não registrar"
    async idsDonos() {
      const r = await sb.from('admins').select('user_id');
      const ids = r.error ? [] : r.data.map((x) => x.user_id);
      return usuarioAtual && !ids.includes(usuarioAtual.id) ? [...ids, usuarioAtual.id] : ids;
    },
    // null quando a tabela ainda não existe (falta rodar o SQL)
    async exclusoes() {
      const r = await sb.from('acessos_excluidos').select('id, criado_em, user_id, visitante, nome').order('criado_em', { ascending: false });
      return r.error ? null : r.data;
    },
    async excluirDeAcessos(x) {
      const linha = { user_id: x.user_id || null, visitante: x.visitante || null, nome: x.nome ? String(x.nome).slice(0, 80) : null };
      const r = await sb.from('acessos_excluidos').insert(linha).select().single();
      if (r.error && r.error.code === '23505') return linha; // já estava na lista
      return checar(r);
    },
    async tirarExclusao(id) {
      checar(await sb.from('acessos_excluidos').delete().eq('id', id));
    },
    async perfisPorId(ids) {
      if (!ids.length) return [];
      return checar(await sb.from('perfis').select('id, nome, foto_url, criado_em').in('id', ids.slice(0, 500)));
    },
    // tudo de uma pessoa com conta: visitas, passos e patrocínios
    async historicoPessoa(userId) {
      const [ac, pt] = await Promise.all([
        sb.from('acessos').select('id, criado_em, ultimo_em, duracao_seg, origem, dominio, dispositivo').eq('user_id', userId).order('criado_em', { ascending: false }).limit(100),
        sb.from('patrocinios').select('id, criado_em, titulo, valor, status, data, periodo, quantidade, categoria_id, meta_id').eq('user_id', userId).order('criado_em', { ascending: false }).limit(100),
      ]);
      const acessos = checar(ac);
      const ev = acessos.length ? await sb.from('acessos_eventos').select('acesso_id, criado_em, tipo, detalhe').in('acesso_id', acessos.map((a) => a.id)).order('criado_em').limit(5000) : { data: [] };
      return { acessos, eventos: ev.error ? [] : ev.data, patrocinios: checar(pt) };
    },
    // a primeira vez que cada pessoa apareceu (para saber quem é nova e quem voltou)
    async primeirasVisitas(visitantes) {
      if (!visitantes.length) return {};
      const r = checar(await sb.from('acessos').select('visitante, criado_em').in('visitante', visitantes.slice(0, 400)).order('criado_em').limit(20000));
      const m = {}; r.forEach((x) => { if (!m[x.visitante]) m[x.visitante] = x.criado_em; });
      return m;
    },
    async excluirPatrocinio(id) {
      checar(await sb.from('patrocinios').delete().eq('id', id));
    },
    async enviarImagem(blob, pasta = 'geral') {
      const caminho = `${pasta}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.jpg`;
      checar(await sb.storage.from('imagens').upload(caminho, blob, { contentType: 'image/jpeg' }));
      return sb.storage.from('imagens').getPublicUrl(caminho).data.publicUrl;
    },
  };
  return api;
}
