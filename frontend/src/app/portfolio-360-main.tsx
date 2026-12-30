import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '../styles/portfolio-360-v3.css';
import { Portfolio360App } from '../features/portfolio/Portfolio360App';

const rootEl = document.getElementById('adtis-v3-360-root');
if (rootEl) {
  createRoot(rootEl).render(
    <StrictMode>
      <Portfolio360App />
    </StrictMode>,
  );
}
