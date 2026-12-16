/** Cálculos da aba Panorama, só sobre as empresas publicadas no ranking. */
import { TRILHAS } from './dados';

const MESES = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
export const media = (vs) => (vs.length ? vs.reduce((a, b) => a + b, 0) / vs.length : null);

/**
 * Média ao fim de cada mês (últimos `meses`) das notas publicadas até então, pela data de publicação.
 * Meses anteriores à primeira publicação ficam de fora (sem valor inventado).
 */
export function serieMensal(pub, valor, meses = 6, hoje = new Date()) {
  const pontos = Array.from({ length: meses }, (_, k) => {
    const d = new Date(hoje.getFullYear(), hoje.getMonth() - (meses - 1 - k), 1);
    const fim = new Date(d.getFullYear(), d.getMonth() + 1, 1).getTime();
    const vs = pub.filter((x) => { const t = Date.parse(x.publicadoEm || ''); return Number.isFinite(t) && t < fim; })
      .map(valor).filter((v) => v != null);
    return { rotulo: MESES[d.getMonth()], v: media(vs) };
  });
  const i = pontos.findIndex((p) => p.v != null);
  const ok = i < 0 ? [] : pontos.slice(i);
  return { labels: ok.map((p) => p.rotulo), values: ok.map((p) => p.v) };
}

export const FAIXAS = [[0, 50], [50, 60], [60, 70], [70, 80], [80, 90], [90, 101]];
export const rotuloFaixa = ([a, b]) => `${a}–${Math.min(b - 1, 100)}`;
export const porFaixa = (pub) => FAIXAS.map(([a, b]) => pub.filter((d) => d.nota >= a && d.nota < b).length);

export const porTrilha = (pub) => TRILHAS.map((t) => pub.filter((d) => d.trilha === t).length);

/** Nota média por setor, do maior para o menor. */
export function porSetor(pub) {
  const g = new Map();
  for (const d of pub) { const k = d.setor || 'Sem setor'; g.set(k, [...(g.get(k) || []), d.nota]); }
  return [...g].map(([k, v]) => [k, media(v)]).sort((a, b) => b[1] - a[1]);
}
