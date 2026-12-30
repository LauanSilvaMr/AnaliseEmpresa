/** Formatação para exibição (pt-BR). */
export const iniciais = (nome) => String(nome || '').split(/[\s—]+/).filter(Boolean).slice(0, 2).map((x) => x[0]).join('').toUpperCase() || '?';
export const num = (v, casas = 1) => (v == null || !Number.isFinite(v) ? '—' : v.toLocaleString('pt-BR', { maximumFractionDigits: casas }));
export const setorCidade = (d) => [d.setor, d.cidade].filter(Boolean).join(' · ') || '—';
export const hora = (d) => d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
