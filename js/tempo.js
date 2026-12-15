// Tempo disponível de cada período (Manhã, Tarde, Noite).
// O dono define quantas horas tem (por dia/período, ou o padrão da aba Site). Cada pedido gasta tempo
// (filme pela duração real, episódios pela duração × quantidade) e vários patrocinadores dividem o
// mesmo período enquanto houver tempo. Sem tempo definido, vale a regra antiga: um pedido por período.
// Funções puras (testes em testes/tempo.test.mjs). A mesma conta é feita no servidor
// (supabase/functions/criar-pagamento) e o banco confere de novo (gatilho conferir_tempo_horario).

// Duração usada quando o catálogo e a faixa de preço não dizem quanto dura (minutos, por item)
export const PADRAO_MIN = { filme: 120, serie: 45, dorama: 45, anime: 25, desenho: 25 };
export const PADRAO_OUTRO = 30;
// Menos que isso sobrando não conta como "livre"
export const MIN_LIVRE = 10;

// tipo: 'filme' | 'serie' | 'anime' | 'desenho' | 'dorama' | null
export function minutosPorItem({ duracao = null, opcao = null, tipo = null } = {}) {
  if (Number(duracao) > 0) return Math.round(Number(duracao));
  if (Number(opcao?.minutos) > 0) return Math.round(Number(opcao.minutos));
  return PADRAO_MIN[tipo] ?? PADRAO_OUTRO;
}
export function minutosPedido({ categoria, opcao, quantidade = 1, duracao = null, tipo = null }) {
  const qtd = categoria?.usa_quantidade ? Math.max(1, parseInt(quantidade, 10) || 1) : 1;
  return minutosPorItem({ duracao, opcao, tipo }) * qtd;
}

// minutos disponíveis no período (null = sem tempo definido)
export function capacidade(site, disp) {
  const h = Number(disp?.max_horas ?? site?.max_horas_dia);
  return h > 0 ? Math.round(h * 60) : null;
}

// Situação de um período. itens: patrocínios ativos dele (pagos e reservas em andamento).
//  livre:     dá para pedir algo
//  restante:  minutos que sobram (null = sem tempo definido)
export function situacao({ site, disp, itens = [], passado = false }) {
  const usado = itens.reduce((s, x) => s + (Number(x.minutos) || 0), 0);
  const pagos = itens.filter((x) => x.status === 'pago').length;
  // banco ainda sem a coluna "minutos" (migração não rodada): vale a regra antiga, um por período
  const bancoAntigo = itens.some((x) => !('minutos' in x));
  const cap = disp && !bancoAntigo ? capacidade(site, disp) : null;
  const restante = cap == null ? null : Math.max(cap - usado, 0);
  let livre = false;
  if (disp && !passado) livre = cap == null ? itens.length === 0 : restante >= MIN_LIVRE;
  return { cap, usado, restante, livre, pagos, n: itens.length };
}

// Cabe um pedido de `min` minutos? (mesma regra do banco)
export function cabe({ site, disp, itens = [], min }) {
  const s = situacao({ site, disp, itens });
  if (!disp) return false;
  if (s.cap == null) return itens.length === 0;
  return s.usado + min <= s.cap;
}

// "5h", "1h30", "45 min"
export function textoTempo(min) {
  min = Math.max(0, Math.round(Number(min) || 0));
  const h = Math.floor(min / 60), m = min % 60;
  if (!h) return `${m} min`;
  return `${h}h${m ? String(m).padStart(2, '0') : ''}`;
}

// Campos "h" e "min" do painel → horas (número) ou null; e o contrário
export function horasDeCampos(h, m) {
  const hh = Math.max(0, parseInt(h, 10) || 0), mm = Math.max(0, parseInt(m, 10) || 0);
  const tot = hh * 60 + mm;
  return tot > 0 ? Math.round((tot / 60) * 10000) / 10000 : null;
}
export function camposDeHoras(horas) {
  const tot = Math.round((Number(horas) || 0) * 60);
  if (!(tot > 0)) return { h: '', m: '' };
  return { h: String(Math.floor(tot / 60)), m: tot % 60 ? String(tot % 60) : '' };
}
