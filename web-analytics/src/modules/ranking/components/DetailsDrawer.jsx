/**
 * Painel "Detalhes": abre à direita sobre fundo escuro, só com o cabeçalho verde (× no canto) e o corpo
 * vazio, pronto para receber `children`. Fecha com ×, clique fora ou ESC. Ao abrir, o foco vai para o
 * painel; ao fechar, volta para o elemento que abriu.
 */
import { useEffect, useRef } from 'react';

export default function DetailsDrawer({ open, onClose, titulo = 'Detalhes da empresa', origem, children }) {
  const painel = useRef(null);
  const voltar = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    voltar.current = origem || document.activeElement;
    painel.current?.focus();
    const tecla = (e) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', tecla);
    return () => {
      document.removeEventListener('keydown', tecla);
      const el = voltar.current;
      if (el && el.isConnected && typeof el.focus === 'function') el.focus();
    };
  }, [open, onClose, origem]);

  return (
    <>
      <div className={`ov ${open ? 'on' : ''}`} onClick={onClose} aria-hidden="true" />
      <aside ref={painel} className={`dr ${open ? 'on' : ''}`} role="dialog" aria-modal="true" aria-label={titulo}
        aria-hidden={!open} inert={!open} tabIndex={-1}>
        <div className="dh" style={{ minHeight: 96 }}>
          <button type="button" className="x" aria-label="Fechar" onClick={onClose}>×</button>
        </div>
        <div className="db">{children}</div>
      </aside>
    </>
  );
}
