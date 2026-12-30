/**
 * Monta a Visão Geral React dentro do shell ADTIS.
 * O shell (x-dc) continua dono da barra lateral e da barra de busca; esta raiz ocupa o resto de #visao-geral.
 * Gerado por `npm run build` em src/shell/overview-app.js.
 *
 * O runtime x-dc substitui o DOM do template ao renderizar, então a montagem espera o shell
 * (window.adtisShellReady, de bootstrap.js) e volta a montar se o nó raiz for trocado depois.
 */
import { createRoot, type Root } from 'react-dom/client';
import { OverviewPage } from './OverviewPage';

declare global {
  interface Window {
    adtisShellReady?: Promise<boolean>;
  }
}

const ID_RAIZ = 'adtis-overview-root';
let atual: { alvo: HTMLElement; raiz: Root } | null = null;

function montar(): void {
  const alvo = document.getElementById(ID_RAIZ);
  if (!alvo || alvo === atual?.alvo) return;
  atual?.raiz.unmount();
  const raiz = createRoot(alvo);
  raiz.render(<OverviewPage />);
  atual = { alvo, raiz };
}

function iniciar(): void {
  montar();
  new MutationObserver(montar).observe(document.body, { childList: true, subtree: true });
}

if (window.adtisShellReady) window.adtisShellReady.then(iniciar, iniciar);
else window.addEventListener('adtis:shell-mounted', iniciar, { once: true });
