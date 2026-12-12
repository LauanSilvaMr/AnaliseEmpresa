/**
 * Monta a Central de Análises React em /pages/analises.html (#adtis-central-root).
 * O contrato com o sistema (window.Analises, mensagens com a Visão Geral) é instalado antes da
 * primeira renderização, para que live.js já o encontre ao carregar a fila real.
 * Gerado por `npm run build` em src/panels/analises/analises-app.js.
 */
import { createRoot } from 'react-dom/client';
import { CentralAnalises } from './CentralAnalises';
import { instalarContrato } from './store';

instalarContrato();

function montar(): void {
  const alvo = document.getElementById('adtis-central-root');
  if (!alvo || alvo.dataset.reactMontado) return;
  alvo.dataset.reactMontado = 'true';
  createRoot(alvo).render(<CentralAnalises />);
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', montar, { once: true });
else montar();
