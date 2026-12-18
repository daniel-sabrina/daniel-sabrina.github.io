// Função de servidor: confere o pedido, calcula o preço (nunca confia no valor
// que vem do navegador), reserva o horário e cria o pagamento no Mercado Pago.
// Segredos usados (configure com `supabase secrets set`): MP_ACCESS_TOKEN, SITE_URL.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { conferirPedido, conferirTexto, infoDuracao, lerFiltro, temporadaPedida } from '../_shared/conteudo.js';
import { duracaoEscolhida } from '../_shared/duracao.js';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const resposta = (corpo: unknown, status = 200) =>
  new Response(JSON.stringify(corpo), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

const PERIODOS = ['manha', 'tarde', 'noite'];
// Duração usada quando o catálogo e a faixa de preço não dizem (minutos por item) — igual a js/tempo.js
const PADRAO_MIN: Record<string, number> = { filme: 120, serie: 45, dorama: 45, anime: 25, desenho: 25 };
const NOME_PERIODO: Record<string, string> = { manha: 'manhã', tarde: 'tarde', noite: 'noite' };

function hojeSaoPaulo(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
}
const texto = (v: unknown, max: number) => String(v ?? '').trim().slice(0, max);
const centavos = (v: number) => Math.round(v * 100) / 100;

// Séries e doramas: episódio de mais de 25 min = no máximo 2 por período; mais de 1h = 1; até 25 min = só o máximo do painel.
// Sem duração no catálogo: 2. (Mesma regra de js/util.js limiteSerie.)
function limiteSerie(tipo: string | null, min: number | null): { max: number; motivo: string } | null {
  if (tipo !== 'serie' && tipo !== 'dorama') return null;
  const m = Number(min) || 0;
  if (!m) return { max: 2, motivo: 'título sem duração no catálogo' };
  if (m > 60) return { max: 1, motivo: 'episódio de mais de 1h' };
  if (m > 25) return { max: 2, motivo: 'episódio de mais de 25 min' };
  return null;
}

// Preço de um item: o valor da faixa (sem desconto por duração)
async function precoUnitario(_db: any, _cat: any, opcao: any, _minutos: number | null): Promise<number> {
  return Number(opcao?.valor) || 0;
}

// O que cada tipo aceita (igual ao site): Filmes só filmes, Séries só séries com atores,
// Animes e Desenhos só animações.
function tipoCatalogo(nome: string) {
  const n = String(nome || '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  if (/filme/.test(n)) return 'filme';
  if (/anime/.test(n)) return 'anime';
  if (/desenho/.test(n)) return 'desenho';
  if (/dorama/.test(n)) return 'dorama';
  if (/serie/.test(n)) return 'serie';
  return null;
}
function tipoAceita(tipo: string | null, classe: string) {
  if (!tipo) return true;
  return tipo === classe;
}

// Classe do título no TMDB (filme, série, anime ou desenho); null se não der para saber
function classeCatalogo(d: any, midia: string): string | null {
  if (midia === 'movie') return 'filme';
  if (!d) return null;
  if (!(d.genres || []).some((g: any) => g.id === 16)) {
    const asia = (d.origin_country || []).some((p: string) => ['KR', 'JP', 'CN', 'TW', 'TH', 'HK'].includes(p)) || ['ko', 'ja', 'zh', 'th', 'cn'].includes(d.original_language);
    return asia ? 'dorama' : 'serie';
  }
  return (d.origin_country || []).includes('JP') || d.original_language === 'ja' ? 'anime' : 'desenho';
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return resposta({ erro: 'Use POST.' }, 405);

  try {
    const url = Deno.env.get('SUPABASE_URL')!;
    const chaveServidor = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const chaveAnon = Deno.env.get('SUPABASE_ANON_KEY')!;
    const tokenMP = Deno.env.get('MP_ACCESS_TOKEN');
    const siteUrl = (Deno.env.get('SITE_URL') ?? '').replace(/\/+$/, '');
    if (!tokenMP || !siteUrl) return resposta({ erro: 'O pagamento ainda não foi configurado pelo dono do site.' }, 500);

    // Quem está pedindo?
    const comoUsuario = createClient(url, chaveAnon, {
      global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
    });
    const { data: { user } } = await comoUsuario.auth.getUser();
    if (!user) return resposta({ erro: 'Entre com sua conta para patrocinar.' }, 401);

    const db = createClient(url, chaveServidor);
    const pedido = await req.json().catch(() => ({}));
    const { data: site } = await db.from('site').select('*').eq('id', 1).single();
    const minutosReserva = Number(site?.minutos_reserva ?? 30);

    let registro: Record<string, unknown>;
    let descricao: string;

    if (pedido.meta_id) {
      // ----- Apoio a uma meta coletiva -----
      const { data: meta } = await db.from('metas').select('*')
        .eq('id', pedido.meta_id).eq('ativo', true).maybeSingle();
      if (!meta) return resposta({ erro: 'Essa meta não está mais aberta.' }, 400);
      const valor = centavos(Number(pedido.valor));
      const minimo = Number(meta.valor_minimo ?? 1);
      if (!Number.isFinite(valor) || valor < minimo) {
        return resposta({ erro: `O valor mínimo é R$ ${minimo.toFixed(2).replace('.', ',')}.` }, 400);
      }
      if (valor > 5000) return resposta({ erro: 'Valor acima do limite.' }, 400);
      registro = {
        user_id: user.id, meta_id: meta.id, categoria_nome: 'Meta coletiva',
        titulo: meta.titulo, capa_url: meta.imagem_url, valor,
        mensagem: texto(pedido.mensagem, 300) || null,
      };
      descricao = `Meta: ${meta.titulo}`;
    } else {
      // ----- Patrocínio de um horário -----
      const { data: cat } = await db.from('categorias').select('*')
        .eq('id', pedido.categoria_id).eq('ativo', true).maybeSingle();
      if (!cat) return resposta({ erro: 'Esse tipo de patrocínio não está disponível.' }, 400);
      const opcoes = Array.isArray(cat.opcoes) ? cat.opcoes : [];
      const opcao = opcoes[Number(pedido.opcao)];
      if (!opcao) return resposta({ erro: 'Escolha uma opção de preço.' }, 400);
      const quantidade = cat.usa_quantidade
        ? Math.min(Math.max(parseInt(pedido.quantidade, 10) || 1, 1), Number(cat.max_quantidade) || 1)
        : 1;

      // Tipos do catálogo: o título tem de vir da lista e ser do tipo certo
      const tipo = tipoCatalogo(cat.nome);
      if (tipo && cat.pede_titulo) {
        if (!pedido.catalogo?.id) return resposta({ erro: 'Escolha o título na lista do catálogo.' }, 400);
      }
      // Classificação e conteúdo: conferidos aqui, com os dados do TMDB (o navegador não decide nada)
      const midia = pedido.catalogo?.midia === 'tv' ? 'tv' : 'movie';
      const temporada = temporadaPedida(pedido.temporada ?? null);
      let doCatalogo: any = null, conteudo: any = null;
      if (pedido.catalogo?.id) {
        const c = await conferirPedido(site, pedido.catalogo, midia === 'tv' ? temporada : null) as any;
        if (c.erro) return resposta({ erro: c.erro }, c.status);
        doCatalogo = c.d; conteudo = c.conteudo;
      } else if (cat.pede_titulo) {
        // tipo criado pelo dono (ex.: Memes, Vídeos): sem catálogo não há como conferir. Só passa se o dono deixou
        // (painel → Classificação), e aí fica marcado no painel como não conferido.
        const filtro = lerFiltro(site);
        if (filtro && filtro.fora_catalogo !== 'permitir') return resposta({ erro: 'Escolha o título na lista do catálogo. Vídeos de fora dela não são aceitos.' }, 400);
        // mesmo liberado, barra o nome exato de um título proibido
        const motivo = await conferirTexto(site, texto(pedido.titulo, 120));
        if (motivo) return resposta({ erro: `${motivo}. Escolha outro título.` }, 400);
      }
      if (tipo && cat.pede_titulo) {
        const classe = classeCatalogo(doCatalogo, midia);
        if (classe && !tipoAceita(tipo, classe)) {
          const nomes: Record<string, string> = { filme: 'Filmes', serie: 'Séries', anime: 'Animes', desenho: 'Desenhos', dorama: 'Doramas' };
          return resposta({ erro: `Esse título é do tipo ${nomes[classe]}. Patrocine na opção ${nomes[classe]}.` }, 400);
        }
      }

      // Duração real no catálogo: o filme, ou os episódios escolhidos (o mais longo define faixa e limite; a soma, os minutos)
      const infoDur: any = await infoDuracao(doCatalogo, midia, temporada);
      const escolhida = midia === 'tv' && infoDur ? duracaoEscolhida(infoDur, pedido.ep_inicio, quantidade) : null;
      const duracaoReal: number | null = infoDur?.filme ?? escolhida?.maior ?? null;

      // Preço: faixa × quantidade
      const valor = centavos(await precoUnitario(db, cat, opcao, duracaoReal) * quantidade);
      if (!(valor > 0)) return resposta({ erro: 'Preço inválido.' }, 400);

      // Título do catálogo: a faixa de preço não pode ser menor que a duração real
      if (pedido.catalogo && opcoes.filter((o: any) => Number(o.minutos) > 0).length > 1) {
        const min = duracaoReal;
        const faixas = opcoes.map((o: any) => Number(o.minutos) || 0).filter((m: number) => m > 0).sort((x: number, y: number) => x - y);
        const exigida = min ? (faixas.find((m: number) => min <= m) ?? faixas[faixas.length - 1]) : 0;
        if (exigida && Number(opcao.minutos) > 0 && Number(opcao.minutos) < exigida) {
          return resposta({ erro: 'Esse título é mais longo que a faixa escolhida. Escolha a faixa da duração dele.' }, 400);
        }
      }

      const data = String(pedido.data ?? '');
      const periodo = String(pedido.periodo ?? '');
      if (!/^\d{4}-\d{2}-\d{2}$/.test(data) || !PERIODOS.includes(periodo)) {
        return resposta({ erro: 'Escolha um dia e um período.' }, 400);
      }
      if (data < hojeSaoPaulo()) return resposta({ erro: 'Esse dia já passou.' }, 400);

      const { data: livre } = await db.from('disponibilidade').select('*')
        .eq('data', data).eq('periodo', periodo).maybeSingle();
      if (!livre) return resposta({ erro: 'Esse horário não está liberado.' }, 409);

      // Máximo de episódios do período (do dia, ou o padrão do site). Não há mais tempo por período.
      const maxEps = Number(livre.max_eps ?? site?.max_eps_dia) || null;
      if (cat.usa_quantidade && maxEps && quantidade > maxEps) {
        return resposta({ erro: `Neste horário cabem no máximo ${maxEps} ${cat.rotulo_quantidade}.` }, 400);
      }
      const limSerie = limiteSerie(tipo, duracaoReal);
      if (cat.usa_quantidade && limSerie && quantidade > limSerie.max) {
        return resposta({ erro: `No máximo ${limSerie.max} por período: ${limSerie.motivo}.` }, 400);
      }
      // Duração do pedido (só para mostrar): duração real (catálogo), senão a da faixa de preço, senão um padrão
      const porItem = duracaoReal || Number(opcao.minutos) || PADRAO_MIN[tipo ?? ''] || 30;
      const minutos = escolhida?.total ?? Math.round(porItem * quantidade);

      // Cancela reservas antigas da própria pessoa neste horário e confere se o período está livre (um por período)
      await db.from('patrocinios').update({ status: 'cancelado' })
        .eq('data', data).eq('periodo', periodo).eq('status', 'pendente').eq('user_id', user.id);
      const limite = new Date(Date.now() - minutosReserva * 60_000).toISOString();
      const { data: ativos } = await db.from('patrocinios').select('id')
        .eq('data', data).eq('periodo', periodo)
        .or(`status.eq.pago,and(status.eq.pendente,criado_em.gt."${limite}")`);
      if (ativos && ativos.length) return resposta({ erro: 'Alguém acabou de reservar esse horário. Escolha outro.' }, 409);

      // nome e capa são os do catálogo: não dá para mandar um título liberado com o nome de outro
      const titulo = texto(doCatalogo?.title || doCatalogo?.name || (cat.pede_titulo ? pedido.titulo : ''), 120);
      if (cat.pede_titulo && !titulo) return resposta({ erro: 'Diga o que vamos assistir.' }, 400);

      registro = {
        user_id: user.id, categoria_id: cat.id, categoria_nome: cat.nome,
        opcao_rotulo: String(opcao.rotulo ?? ''), quantidade, valor,
        temporada: cat.usa_quantidade && Number.isInteger(Number(pedido.temporada)) && Number(pedido.temporada) >= 0 && Number(pedido.temporada) <= 300 ? Number(pedido.temporada) : null,
        ep_inicio: cat.usa_quantidade && Number.isInteger(Number(pedido.ep_inicio)) && Number(pedido.ep_inicio) >= 1 && Number(pedido.ep_inicio) <= 10000 ? Number(pedido.ep_inicio) : null,
        titulo: titulo || cat.nome, mensagem: texto(pedido.mensagem, 300) || null,
        capa_url: doCatalogo?.poster_path ? `https://image.tmdb.org/t/p/w342${doCatalogo.poster_path}` : /^https:\/\/image\.tmdb\.org\/t\/p\/w\d+\/[\w-]+\.(jpg|png)$/.test(String(pedido.capa_url ?? '')) ? pedido.capa_url : null,
        data, periodo, minutos,
        ...(doCatalogo ? { catalogo_id: doCatalogo.id, catalogo_midia: midia, classificacao: conteudo?.classe ?? null } : {}),
      };
      const [a, m, d] = data.split('-');
      const eps = registro.ep_inicio ? ` T${registro.temporada ?? 1} EP ${registro.ep_inicio}${quantidade > 1 ? `-${Number(registro.ep_inicio) + quantidade - 1}` : ''}` : '';
      descricao = `${cat.nome}: ${titulo || cat.nome}${eps} (${d}/${m}/${a}, ${NOME_PERIODO[periodo]})`;
    }

    // Saldo da pessoa (sobra de trocas): desconta deste pedido. O banco confere de novo, com trava.
    let saldoUsado = 0;
    if (pedido.usar_saldo !== false) {
      const { data: saldo, error: erroSaldo } = await db.rpc('saldo_de', { p_user: user.id });
      if (!erroSaldo) saldoUsado = centavos(Math.min(Math.max(Number(saldo) || 0, 0), Number(registro.valor)));
    }
    if (saldoUsado > 0) {
      registro.saldo_usado = saldoUsado;
      // saldo paga tudo: já fica pago, sem Mercado Pago
      if (saldoUsado >= Number(registro.valor)) Object.assign(registro, { status: 'pago', pago_em: new Date().toISOString(), metodo: 'saldo' });
    }

    let { data: criado, error: erroInsert } = await db.from('patrocinios').insert(registro).select('id').single();
    if (erroInsert && /catalogo_|classificacao/.test(erroInsert.message) && /column/i.test(erroInsert.message)) {
      // banco ainda sem as colunas do catálogo (migração da classificação não rodada)
      for (const k of ['catalogo_id', 'catalogo_midia', 'classificacao']) delete registro[k];
      ({ data: criado, error: erroInsert } = await db.from('patrocinios').insert(registro).select('id').single());
    }
    if (erroInsert && /minutos/.test(erroInsert.message) && /column/i.test(erroInsert.message)) {
      // banco ainda sem a coluna "minutos" (migração não rodada): reserva do jeito antigo
      const { minutos: _m, ...semMinutos } = registro;
      ({ data: criado, error: erroInsert } = await db.from('patrocinios').insert(semMinutos).select('id').single());
    }
    if (erroInsert) {
      // o banco confere de novo, com trava (dois pedidos ao mesmo tempo no mesmo período)
      if (/TEMPO_ESGOTADO|HORARIO_OCUPADO/.test(erroInsert.message)) return resposta({ erro: 'Alguém acabou de reservar esse horário. Escolha outro.' }, 409);
      if (/SALDO_INSUFICIENTE/.test(erroInsert.message)) return resposta({ erro: 'Seu saldo mudou agora há pouco. Abra o pedido de novo.' }, 409);
      return resposta({ erro: 'Não foi possível reservar: ' + erroInsert.message }, 500);
    }

    if (registro.status === 'pago') return resposta({ id: criado.id, pago: true, saldo_usado: saldoUsado });

    // ----- Mercado Pago: Checkout Pro (PIX e cartão) -----
    const expira = new Date(Date.now() + minutosReserva * 60_000).toISOString();
    const preferencia = {
      items: [{
        id: criado.id, title: descricao.slice(0, 250), quantity: 1,
        unit_price: centavos(Number(registro.valor) - saldoUsado), currency_id: 'BRL',
      }],
      payer: { email: user.email },
      external_reference: criado.id,
      notification_url: `${url}/functions/v1/mp-webhook`,
      back_urls: {
        success: `${siteUrl}/?pagamento=sucesso`,
        pending: `${siteUrl}/?pagamento=pendente`,
        failure: `${siteUrl}/?pagamento=falha`,
      },
      auto_return: 'approved',
      payment_methods: { excluded_payment_types: [{ id: 'ticket' }], installments: 1 },
      statement_descriptor: 'PATROCINIO LIVE',
      expires: true,
      expiration_date_to: expira,
    };
    const r = await fetch('https://api.mercadopago.com/checkout/preferences', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${tokenMP}`,
        'Content-Type': 'application/json',
        'X-Idempotency-Key': criado.id,
      },
      body: JSON.stringify(preferencia),
    });
    const pref = await r.json().catch(() => ({}));
    if (!r.ok || !pref.init_point) {
      await db.from('patrocinios').update({ status: 'cancelado' }).eq('id', criado.id);
      console.error('Mercado Pago recusou a preferência', r.status, pref);
      return resposta({ erro: 'O Mercado Pago não aceitou o pedido agora. Tente de novo em instantes.' }, 502);
    }
    await db.from('patrocinios').update({ mp_preference_id: pref.id }).eq('id', criado.id);

    return resposta({ id: criado.id, url: pref.init_point, saldo_usado: saldoUsado });
  } catch (e) {
    console.error(e);
    return resposta({ erro: 'Erro inesperado. Tente de novo.' }, 500);
  }
});
