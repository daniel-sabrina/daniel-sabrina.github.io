// Classificação e filtro de conteúdo no navegador: só mostra. Quem decide é o servidor (supabase/functions/_shared/conteudo.js).
export const FILTRO_PADRAO = { proibidas: [18], nudez: true, terror: true, sem_classificacao: 'permitir', fora_catalogo: 'proibir', excecoes: [] };
export const CLASSES = [0, 6, 10, 12, 14, 16, 18];

/** Sem a coluna no banco (SQL ainda não rodado) o filtro fica desligado. */
export const lerFiltro = (site) => (!site || site.filtro_conteudo === undefined ? null : { ...FILTRO_PADRAO, ...(site.filtro_conteudo || {}) });

// ===== igual em supabase/functions/_shared/conteudo.js =====
export const NOME_CLASSE = (n) => (n == null ? 'Sem classificação' : n === 0 ? 'Livre' : `${n} anos`);

/** Motivo do bloqueio (texto para a pessoa) ou null se pode. Exceções do dono valem mais que tudo. */
export function veredito(filtro, conteudo, id, midia) {
  if (!filtro) return null;
  const ex = (filtro.excecoes || []).find((e) => Number(e.id) === Number(id) && e.midia === midia);
  if (ex?.modo === 'permitir') return null;
  if (ex?.modo === 'proibir') return 'Este título não é aceito na live';
  if (!conteudo) return null;
  if (conteudo.classe != null && (filtro.proibidas || []).map(Number).includes(conteudo.classe)) {
    return conteudo.classe === 0 ? 'Classificação livre não é aceita na live' : `Classificação ${conteudo.classe} não é aceita na live`;
  }
  if (filtro.nudez && conteudo.nudez) return 'Nudez ou sexo não é aceito na live';
  if (filtro.terror && conteudo.terror) return 'Terror muito pesado não é aceito na live';
  if (conteudo.classe == null && filtro.sem_classificacao === 'proibir') return 'Título sem classificação não é aceito na live';
  return null;
}
// ===== fim =====

/** Selo da classificação, com a cor oficial de cada faixa. Vazio se o catálogo não informou nada. */
export function seloClasse(conteudo) {
  if (!conteudo) return '';
  const n = conteudo.classe;
  const nome = NOME_CLASSE(n) + (conteudo.aprox ? ' (aproximada, pela classificação dos EUA)' : '');
  return `<i class="selo-cl cl-${n ?? 'x'}" title="Classificação: ${nome}" aria-label="Classificação: ${nome}">${n == null ? '?' : n === 0 ? 'L' : n}</i>`;
}
