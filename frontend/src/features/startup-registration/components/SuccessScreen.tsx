/** Tela de sucesso, centralizada nos dois eixos. */
import { useEffect, useRef } from 'react';

export function SuccessScreen({ nome, onAnother }: { nome: string; onAnother: () => void }) {
  const btn = useRef<HTMLButtonElement>(null);
  useEffect(() => btn.current?.focus(), []);
  return (
    <section className="done on" id="done" role="status" aria-live="polite">
      <div className="ckc" aria-hidden="true">✓</div>
      <h3 id="dn">{nome} foi criada</h3>
      <p>Ela já aparece no Dash Empresas.</p>
      <button ref={btn} type="button" className="bt pm" onClick={onAnother}>Adicionar outra startup</button>
    </section>
  );
}
