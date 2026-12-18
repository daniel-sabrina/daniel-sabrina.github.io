// Função de servidor: troca o título de um patrocínio já pago, por quem patrocinou.
// Confere tudo aqui (nunca confia no navegador):
//  * a pessoa logada é a dona do patrocínio, que está pago e tem dia marcado;
//  * as trocas estão ligadas e ainda está no prazo (até o fim do dia anterior, menos as horas que o dono definiu);
//  * o título novo é do mesmo tipo (Filmes só filme, Animes só anime…) e vem do catálogo;
//  * a classificação e o conteúdo do título novo são aceitos pelo dono (painel → Classificação);
//  * o preço do título novo cabe no que foi pago mais o saldo da pessoa;
//    a sobra vira saldo; se custar mais, a diferença sai do saldo (o banco confere de novo, com trava);
//  * a quantidade de episódios cabe no máximo do período (o dono define no painel).
// Com { acao: 'tirar' }: tira o patrocínio da agenda (no mesmo prazo) e o valor todo volta como saldo,
// para a pessoa patrocinar outro dia. O período fica livre para outra pessoa.
// Segredos usados: TMDB_KEY (e os padrões do Supabase).
import { createClient } from 'npm:@supabase/supabase-js@2';
import { conferirPedido, infoDuracao, temporadaPedida } from '../_shared/conteudo.js';
import { duracaoEscolhida } from '../_shared/duracao.js';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const resposta = (corpo: unknown, status = 200) =>
  new Response(JSON.stringify(corpo), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

const PADRAO_MIN: Record<string, number> = { filme: 120, serie: 45, dorama: 45, anime: 25, desenho: 25 };
const NOMES: Record<string, string> = { filme: 'Filmes', serie: 'Séries', anime: 'Animes', desenho: 'Desenhos', dorama: 'Doramas' };
const brl = (v: number) => `R$ ${v.toFixed(2).replace('.', ',')}`;
const centavos = (v: number) => Math.round(v * 100) / 100;
const texto = (v: unknown, max: number) => String(v ?? '').trim().slice(0, max);

function tipoCatalogo(nome: string) {
  const n = String(nome || '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  if (/filme/.test(n)) return 'filme';
  if (/anime/.test(n)) return 'anime';
  if (/desenho/.test(n)) return 'desenho';
  if (/dorama/.test(n)) return 'dorama';
  if (/serie/.test(n)) return 'serie';
  return null;
}

// classe do título (filme, série, anime, desenho, dorama)
function classeCatalogo(d: any, tv: boolean): string | null {
  if (!d) return tv ? null : 'filme';
  let classe: string = 'filme';
  if (tv) {
    if (!(d.genres || []).some((g: any) => g.id === 16)) {
      const asia = (d.origin_country || []).some((p: string) => ['KR', 'JP', 'CN', 'TW', 'HK', 'TH'].includes(p)) || ['ko', 'ja', 'zh', 'th', 'cn'].includes(d.original_language);
      classe = asia ? 'dorama' : 'serie';
    } else classe = (d.origin_country || []).includes('JP') || d.original_language === 'ja' ? 'anime' : 'desenho';
  }
  return classe;
}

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

// meia-noite (horário de Brasília) do dia da live, menos as horas de antecedência
function prazoDaTroca(data: string, horasAntes: number) {
  return new Date(Date.parse(`${data}T00:00:00-03:00`) - Math.max(0, horasAntes) * 3600_000);
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return resposta({ erro: 'Use POST.' }, 405);
  try {
    const url = Deno.env.get('SUPABASE_URL')!;
    const comoUsuario = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, {
      global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
    });
    const { data: { user } } = await comoUsuario.auth.getUser();
    if (!user) return resposta({ erro: 'Entre com sua conta para trocar o título.' }, 401);

    const db = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
    const pedido = await req.json().catch(() => ({}));
    const { data: site } = await db.from('site').select('*').eq('id', 1).single();
    if (site?.troca_ativa === false) return resposta({ erro: 'As trocas de título estão desligadas no momento.' }, 403);

    const { data: p } = await db.from('patrocinios').select('*').eq('id', String(pedido.id ?? '')).maybeSingle();
    if (!p || p.user_id !== user.id) return resposta({ erro: 'Só quem patrocinou pode trocar o título.' }, 403);
    if (p.status !== 'pago' || !p.data || !p.periodo) return resposta({ erro: 'Só dá para trocar um patrocínio pago com dia marcado.' }, 400);
    if (Date.now() >= prazoDaTroca(p.data, Number(site?.troca_horas_antes) || 0).getTime()) {
      return resposta({ erro: 'O prazo para trocar já acabou: a troca vale só até o dia anterior à live.' }, 400);
    }

    // ---------- tirar da agenda: o valor vira saldo ----------
    if (pedido.acao === 'tirar') {
      const valor = centavos(Number(p.valor) || 0);
      const usado = centavos(Number(p.saldo_usado) || 0);
      const { data: tirado, error: erroTirar } = await db.from('patrocinios').update({ status: 'cancelado' })
        .eq('id', p.id).eq('status', 'pago').select('id');
      if (erroTirar) return resposta({ erro: 'Não foi possível tirar da agenda: ' + erroTirar.message }, 500);
      if (!tirado?.length) return resposta({ erro: 'Esse patrocínio acabou de mudar. Abra de novo.' }, 409);
      // o saldo que ele usava volta sozinho (patrocínio cancelado não conta); o resto (pago em dinheiro) vira crédito
      const credito = centavos(valor - usado);
      if (credito > 0) {
        const { error: erroCred } = await db.from('saldo_creditos').insert({
          user_id: user.id, valor: credito, patrocinio_id: p.id,
          motivo: `Tirou da agenda: ${p.titulo || ''} (${p.data} ${p.periodo})`.slice(0, 200),
        });
        if (erroCred) {
          await db.from('patrocinios').update({ status: 'pago' }).eq('id', p.id).eq('status', 'cancelado');
          return resposta({ erro: 'Não foi possível tirar da agenda agora. Tente de novo.' }, 500);
        }
      }
      await db.from('trocas_patrocinio').insert({
        patrocinio_id: p.id, user_id: user.id,
        de_titulo: p.titulo, de_capa: p.capa_url, de_valor: valor, de_minutos: p.minutos, de_quantidade: p.quantidade, de_opcao: p.opcao_rotulo,
        para_titulo: null, para_valor: 0, credito: valor,
      });
      const { data: saldoNovo } = await db.rpc('saldo_de', { p_user: user.id });
      return resposta({ ok: true, tirado: true, devolvido: valor, saldo: Number(saldoNovo) || 0 });
    }

    const { data: cat } = await db.from('categorias').select('*').eq('id', p.categoria_id).maybeSingle();
    if (!cat) return resposta({ erro: 'Esse tipo de patrocínio não existe mais.' }, 400);
    const tipo = tipoCatalogo(cat.nome);
    if (!pedido.catalogo?.id) return resposta({ erro: 'Escolha o título novo na lista do catálogo.' }, 400);
    const midia = pedido.catalogo.midia === 'tv' ? 'tv' : 'movie';
    const temporada = temporadaPedida(pedido.temporada ?? null);
    const quantidade = cat.usa_quantidade
      ? Math.min(Math.max(parseInt(pedido.quantidade, 10) || 1, 1), Number(cat.max_quantidade) || 1) : 1;
    const conferido = await conferirPedido(site, pedido.catalogo, midia === 'tv' ? temporada : null) as any;
    if (conferido.erro) return resposta({ erro: conferido.erro }, conferido.status);
    const doCatalogo = conferido.d;
    // o mais longo dos episódios escolhidos define faixa e limite; a soma, os minutos (mesma conta do site e do pagamento)
    const infoDur: any = await infoDuracao(doCatalogo, midia, temporada);
    const escolhida = midia === 'tv' && infoDur ? duracaoEscolhida(infoDur, pedido.ep_inicio, quantidade) : null;
    const info: { classe: string | null; minutos: number | null } = { classe: classeCatalogo(doCatalogo, midia === 'tv'), minutos: infoDur?.filme ?? escolhida?.maior ?? null };
    if (tipo && info.classe && info.classe !== tipo) {
      return resposta({ erro: `Esse título é do tipo ${NOMES[info.classe]}. A troca é só por outro do tipo ${NOMES[tipo]}.` }, 400);
    }

    // faixa de preço do título novo: a mais barata que comporta a duração dele
    const opcoes: any[] = Array.isArray(cat.opcoes) ? cat.opcoes : [];
    const faixas = opcoes.map((o, i) => ({ o, i, m: Number(o.minutos) || 0 })).filter((x) => x.m > 0).sort((a, b) => a.m - b.m);
    let opcao = opcoes.find((o) => String(o.rotulo) === String(p.opcao_rotulo)) || opcoes[0];
    if (info.minutos && faixas.length) opcao = (faixas.find((x) => info.minutos! <= x.m) || faixas[faixas.length - 1]).o;
    if (!opcao) return resposta({ erro: 'Esse tipo não tem preço definido.' }, 400);

    if (cat.usa_quantidade) {
      const { data: disp } = await db.from('disponibilidade').select('max_eps').eq('data', p.data).eq('periodo', p.periodo).maybeSingle();
      const maxEps = Number(disp?.max_eps ?? site?.max_eps_dia) || null;
      if (maxEps && quantidade > maxEps) return resposta({ erro: `Neste período cabem no máximo ${maxEps} ${cat.rotulo_quantidade}.` }, 400);
      const limSerie = limiteSerie(tipo, info.minutos);
      if (limSerie && quantidade > limSerie.max) return resposta({ erro: `No máximo ${limSerie.max} por período: ${limSerie.motivo}.` }, 400);
    }
    const novoValor = centavos(await precoUnitario(db, cat, opcao, info.minutos) * quantidade);
    const pago = Number(p.valor);
    // custa mais que o pago: a diferença sai do saldo da pessoa (créditos de trocas)
    const falta = centavos(Math.max(0, novoValor - pago));
    if (falta > 0) {
      const { data: saldoBruto, error: erroSaldo } = await db.rpc('saldo_de', { p_user: user.id });
      const saldo = erroSaldo ? 0 : centavos(Math.max(0, Number(saldoBruto) || 0));
      if (falta > saldo + 0.001) {
        return resposta({ erro: `Esse título custa ${brl(novoValor)}. Você pagou ${brl(pago)}${saldo > 0 ? ` e tem ${brl(saldo)} de saldo` : ''}: faltam ${brl(centavos(falta - saldo))}. Escolha um título mais curto${cat.usa_quantidade ? ' ou menos episódios' : ''}.` }, 400);
      }
    }
    const porItem = info.minutos || Number(opcao.minutos) || PADRAO_MIN[tipo ?? ''] || 30;
    const minutos = escolhida?.total ?? Math.round(porItem * quantidade);
    // nome e capa são os do catálogo: não dá para mandar um título liberado com o nome de outro
    const titulo = texto(doCatalogo?.title || doCatalogo?.name || pedido.titulo, 120);
    if (!titulo) return resposta({ erro: 'Diga o título novo.' }, 400);

    // sobra: vira saldo. Se a pessoa tinha usado saldo neste patrocínio, devolve primeiro por aí.
    const diferenca = centavos(pago - novoValor);
    const usado = Number(p.saldo_usado) || 0;
    const reduzir = centavos(Math.max(0, usado - novoValor));
    // credito negativo no histórico = saldo usado para cobrir a diferença
    const credito = falta > 0 ? -falta : centavos(diferenca - reduzir);

    const campos: Record<string, unknown> = {
      titulo, quantidade, minutos, valor: novoValor, opcao_rotulo: String(opcao.rotulo ?? ''),
      capa_url: doCatalogo?.poster_path ? `https://image.tmdb.org/t/p/w342${doCatalogo.poster_path}` : /^https:\/\/image\.tmdb\.org\/t\/p\/w\d+\/[\w-]+\.(jpg|png)$/.test(String(pedido.capa_url ?? '')) ? pedido.capa_url : null,
      temporada: cat.usa_quantidade && Number.isInteger(Number(pedido.temporada)) && Number(pedido.temporada) >= 0 && Number(pedido.temporada) <= 300 ? Number(pedido.temporada) : null,
      ep_inicio: cat.usa_quantidade && Number.isInteger(Number(pedido.ep_inicio)) && Number(pedido.ep_inicio) >= 1 && Number(pedido.ep_inicio) <= 10000 ? Number(pedido.ep_inicio) : null,
    };
    if (falta > 0) campos.saldo_usado = centavos(usado + falta);
    else if (reduzir > 0) campos.saldo_usado = centavos(usado - reduzir);

    // só grava o catálogo se o banco já tem as colunas (migração da classificação)
    if ('catalogo_id' in p) Object.assign(campos, { catalogo_id: doCatalogo?.id ?? null, catalogo_midia: doCatalogo ? midia : null, classificacao: conferido.conteudo?.classe ?? null });

    const { error } = await db.from('patrocinios').update(campos).eq('id', p.id).eq('status', 'pago');
    if (error) {
      if (/SALDO_INSUFICIENTE/.test(error.message)) return resposta({ erro: 'Seu saldo mudou agora há pouco. Abra a troca de novo.' }, 409);
      return resposta({ erro: 'Não foi possível trocar: ' + error.message }, 500);
    }
    await db.from('trocas_patrocinio').insert({
      patrocinio_id: p.id, user_id: user.id,
      de_titulo: p.titulo, de_capa: p.capa_url, de_valor: pago, de_minutos: p.minutos, de_quantidade: p.quantidade, de_opcao: p.opcao_rotulo,
      para_titulo: titulo, para_capa: campos.capa_url, para_valor: novoValor, para_minutos: minutos, para_quantidade: quantidade, para_opcao: campos.opcao_rotulo,
      credito,
    });
    if (credito > 0) {
      await db.from('saldo_creditos').insert({ user_id: user.id, valor: credito, patrocinio_id: p.id, motivo: `Troca: ${p.titulo} → ${titulo}`.slice(0, 200) });
    }
    const { data: saldo } = await db.rpc('saldo_de', { p_user: user.id });
    return resposta({ ok: true, credito: Math.max(0, credito), usou_saldo: falta, saldo: Number(saldo) || 0, valor: novoValor, minutos });
  } catch (e) {
    console.error(e);
    return resposta({ erro: 'Erro inesperado. Tente de novo.' }, 500);
  }
});
