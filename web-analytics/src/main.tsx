import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
// Estilos do editor de metodologia legado (classes .method-editor*), usados pela Inspeção Técnica.
import '../../frontend/src/admin/methodology-editor.css';
import './modules/global/painel/painel.css';

createRoot(document.getElementById('root')!).render(<App />);
