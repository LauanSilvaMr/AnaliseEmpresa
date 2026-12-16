import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { HomologationApp } from './HomologationApp';
import '../styles/homologation.css';

const mountNode = document.getElementById('adtis-v3-root');
if (!mountNode) {
  throw new Error('Elemento de montagem #adtis-v3-root não encontrado.');
}

createRoot(mountNode).render(
  <StrictMode>
    <HomologationApp />
  </StrictMode>,
);
