/** Ícones SVG do layout aprovado da Central de Análises. */
const base = { fill: 'none', stroke: 'currentColor', strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, 'aria-hidden': true };

export const IconeCheck = () => (
  <svg width="11" height="11" viewBox="0 0 24 24" {...base} stroke="var(--cor-superficie)" strokeWidth="4"><path d="M5 12l5 5 9-10" /></svg>
);
export const IconeCadeado = () => (
  <svg width="13" height="13" viewBox="0 0 24 24" {...base} strokeWidth="2.2"><rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V8a4 4 0 018 0v3" /></svg>
);
export const IconeRelogio = () => (
  <svg width="13" height="13" viewBox="0 0 24 24" {...base} strokeWidth="2.2"><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>
);
export const IconeMais = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="2" /><circle cx="12" cy="12" r="2" /><circle cx="19" cy="12" r="2" /></svg>
);
export const IconeBusca = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" {...base} strokeWidth="2"><circle cx="11" cy="11" r="7" /><path d="M21 21l-5-5" /></svg>
);
export const IconeAlerta = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" {...base} strokeWidth="2.2"><path d="M12 3l10 18H2z" /><path d="M12 10v5M12 18h.01" /></svg>
);
export const IconeBloqueio = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" {...base} strokeWidth="2.2"><circle cx="12" cy="12" r="9" /><path d="M5.6 5.6l12.8 12.8" /></svg>
);
export const IconeCadeadoGrande = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" {...base} strokeWidth="2.2"><rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V8a4 4 0 018 0v3" /></svg>
);
export const IconePessoaMais = ({ tamanho = 15 }: { tamanho?: number }) => (
  <svg width={tamanho} height={tamanho} viewBox="0 0 24 24" {...base} strokeWidth="2.2"><circle cx="9" cy="8" r="4" /><path d="M2 21c0-4 3-6 7-6s7 2 7 6M19 8v6M16 11h6" /></svg>
);
export const IconeFechar = () => (
  <svg width="13" height="13" viewBox="0 0 24 24" {...base} strokeWidth="2.6"><path d="M6 6l12 12M18 6L6 18" /></svg>
);
export const IconeEscudo = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" {...base} strokeWidth="2.2"><path d="M12 3l8 3v6c0 4.5-3.2 7.8-8 9-4.8-1.2-8-4.5-8-9V6z" /><path d="M9 12l2 2 4-4" /></svg>
);
export const IconeSeta = () => (
  <svg width="12" height="12" viewBox="0 0 24 24" {...base} strokeWidth="2.6"><path d="M6 9l6 6 6-6" /></svg>
);
