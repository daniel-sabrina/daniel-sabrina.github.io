// Botão Voltar do aparelho/navegador: fecha a camada de cima (janela, folha,
// tutorial, aba...), uma por vez, igual ao X. Com nada aberto, sai do site.
//
// Como funciona: cada camada aberta tem uma entrada no histórico
// (history.state.camada = 1, 2, 3...). Quem abre ou fecha a camada não precisa
// saber disso: a página é observada e o histórico é acertado sozinho.
//  - abriu algo  → pushState (uma entrada por camada);
//  - fechou pelo X, Esc ou tocando fora → volta no histórico em silêncio, para
//    não sobrar "volta fantasma";
//  - apertou Voltar → fecha só a camada de cima.
//
// camadas(): lista de baixo para cima; cada item = { fechar() }.
export function ligarVoltar(camadas) {
  let empilhadas = 0;   // entradas nossas no histórico até a atual
  let ignorar = 0;      // voltas que nós mesmos pedimos (não fecham nada)
  let agendado = false;

  const nivel = () => Number(history.state?.camada) || 0;
  const estado = (n) => ({ ...(history.state || {}), camada: n });

  function acertar() {
    agendado = false;
    if (ignorar > 0) return;
    const abertas = camadas().length;
    if (abertas > empilhadas) {
      while (empilhadas < abertas) history.pushState(estado(++empilhadas), '');
    } else if (abertas < empilhadas) {
      const k = empilhadas - abertas;
      empilhadas = abertas;
      ignorar++;
      history.go(-k);
    }
  }
  const agendar = () => { if (!agendado) { agendado = true; setTimeout(acertar, 0); } };

  addEventListener('popstate', () => {
    const n = nivel();
    if (ignorar > 0) { ignorar--; empilhadas = n; agendar(); return; }
    const lista = camadas();
    empilhadas = n;
    // fecha de cima para baixo até sobrar só o que essa entrada do histórico tem
    for (let i = lista.length - 1; i >= n; i--) {
      try { lista[i].fechar(); } catch { /* nunca trava o Voltar */ }
    }
    agendar();
  });

  // recarregou com camadas "penduradas" no histórico: volta para a base em silêncio
  const inicial = nivel();
  if (inicial > 0) { ignorar++; history.go(-inicial); }

  new MutationObserver(agendar).observe(document.body, {
    subtree: true, childList: true, attributes: true,
    attributeFilter: ['hidden', 'class', 'data-passo', 'data-aba', 'aria-selected'],
  });
  addEventListener('resize', agendar);
  agendar();
  return agendar;
}
