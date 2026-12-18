// Duração dos episódios escolhidos: a MESMA conta no site e no servidor, para o preço mostrado ser o cobrado.
// js/duracao.js e supabase/functions/_shared/duracao.js são cópias idênticas (testes/duracao.test.mjs confere).
//
// info = { episodios: { 1: 44, 2: 43 }, mediana: 43, serie: 44 }
//   episodios: minutos de cada episódio da temporada; mediana: da temporada; serie: da série toda.
// Para cada episódio vale: o tempo dele; se faltar, a mediana da temporada; se faltar, a da série.
// O último episódio exibido nunca representa a série (o final costuma ser bem mais longo).

/** Mediana dos valores maiores que zero, ou null. */
export function mediana(lista) {
  const v = (lista || []).map(Number).filter((n) => n > 0).sort((a, b) => a - b);
  if (!v.length) return null;
  const meio = Math.floor(v.length / 2);
  return Math.round(v.length % 2 ? v[meio] : (v[meio - 1] + v[meio]) / 2);
}

/** Monta o info com os episódios de uma temporada do TMDB e a duração típica da série. */
export function infoTemporada(episodios, serie = null) {
  const porEp = {};
  for (const e of episodios || []) if (Number(e?.runtime) > 0 && Number(e?.episode_number) > 0) porEp[e.episode_number] = Math.round(Number(e.runtime));
  return { episodios: porEp, mediana: mediana(Object.values(porEp)), serie: Number(serie) > 0 ? Math.round(Number(serie)) : null };
}

/**
 * Duração de `quantidade` episódios a partir do `inicio`.
 * maior: o mais longo deles (define a faixa de preço e o limite); total: a soma (duração do patrocínio).
 * null = sem nenhuma duração no catálogo.
 */
export function duracaoEscolhida(info, inicio = 1, quantidade = 1) {
  const ini = Math.max(1, parseInt(inicio, 10) || 1), qtd = Math.max(1, parseInt(quantidade, 10) || 1);
  const reserva = Number(info?.mediana) || Number(info?.serie) || 0;
  const lista = Array.from({ length: qtd }, (_, i) => Number(info?.episodios?.[ini + i]) || reserva);
  if (lista.some((m) => !(m > 0))) return null;
  return { maior: Math.max(...lista), total: lista.reduce((a, b) => a + b, 0), iguais: lista.every((m) => m === lista[0]) };
}

/**
 * Quantos episódios cabem a partir do `inicio`, pela regra `limite(minutos)` → { max, motivo } ou null.
 * Testa quantidade por quantidade, porque o mais longo muda conforme entram mais episódios.
 * null = a duração não limita (cabem os `teto`).
 */
export function maximoPelaDuracao(limite, info, inicio, teto) {
  let motivo = '';
  for (let n = Math.max(1, Number(teto) || 1); n >= 1; n--) {
    const l = limite(duracaoEscolhida(info, inicio, n)?.maior ?? null);
    // quem limita pode ser o episódio que viria depois dos que couberam
    if (!l || l.max >= n) return motivo ? { max: n, motivo: l?.motivo === motivo ? motivo : `o seguinte é ${motivo}` } : null;
    motivo = l.motivo;
  }
  return { max: 1, motivo };
}
