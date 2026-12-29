import { perguntas } from './triagem-catalogo.mjs';
import { config, STATUS, N2AB, N2ENC } from './triagem-config.mjs';
const porId = Object.fromEntries(perguntas.map((q) => [q.id, q]));
export function b1(v, a, s = 0, ad) {
  if (v == null || v === 8 || a == null || a === 4) return null;
  if (v === 7 || a === 3) return 1;
  if (v === 6 || a === 2) return 2;
  const secundaria = s > 0 && s !== v + 1 && [0, 1].includes(ad);
  return !secundaria && a === 0 ? config.tetoSemSecundaria : config.aderencia[a];
}
function nota(q, a) {
  if (!a?.alt?.length) return null;
  if (q.tipo === 'multi') return Math.max(...a.alt.map((i) => config.pesosOpcoes[q.id][q.opcoes[i].rotulo] ?? 3));
  return q.opcoes[a.alt[0]]?.nota ?? null;
}
export function erro(d, id) {
  const a = d.ans[id],
    q = porId[id];
  if (!a?.st) return 'Informe a situação da resposta.';
  const ev = a.links?.trim() || a.doc?.trim() || a.ev?.some((k) => d.evs?.[k]?.trim());
  if (!a.alt?.length && (['comprovado', 'verificado'].includes(a.st) || (a.st === 'confirmar' && q.tipo !== 'multi')))
    return 'Marque uma alternativa.';
  if (a.st === 'comprovado' && !ev && (nota(q, a) === 1 || !a.just?.trim()))
    return 'Registre a evidência que sustenta a resposta.';
  if (['verificado', 'nao_aplica'].includes(a.st) && !a.just?.trim()) return 'Justifique a resposta.';
  if (a.alt?.some((i) => /^outr[oa]/i.test(q.opcoes[i].rotulo)) && !a.outro?.trim()) return 'Descreva a outra opção.';
  if (id === 'B1.2' && a.alt?.[0] > 0) {
    if (a.alt[0] === d.ans['B1.1']?.alt?.[0] + 1) return 'A vertical secundária deve ser diferente.';
    if (!a.just?.trim()) return 'Justifique a vertical secundária.';
  }
  return '';
}
export function pendencias(d) {
  return perguntas
    .filter((q) => q.id !== 'B1.2' || d.ans[q.id]?.st || d.ans[q.id]?.alt?.length)
    .map((q) => q.id)
    .filter((id) => erro(d, id));
}
export function conferir(d, n) {
  const ans = { ...d.ans };
  for (const [id, r] of Object.entries(n.revisoes ?? {})) {
    if (!Object.hasOwn(porId, id) || !['Confirmada', 'Alterada'].includes(r.estado) || !r.resposta?.trim()) continue;
    const alt = r.estado === 'Alterada' ? r.alt : ans[id]?.alt;
    if (alt?.length)
      ans[id] = {
        ...ans[id],
        alt,
        st: 'verificado',
        just: r.resposta,
        ...(r.estado === 'Alterada' ? { outro: r.resposta } : {}),
        ...(id === 'B1.2' && r.estado === 'Alterada' ? { ad2: r.ad2 } : {}),
      };
  }
  return { ...d, ans };
}
export function quadrante(m, a, c = config.corte) {
  return m >= c ? (a >= c ? 'Converter' : 'Conectar') : a >= c ? 'Desenvolver' : 'Nutrir';
}
export function pontos(d, n = {}) {
  const a = d.ans,
    criterios = {};
  let ganho = 0,
    perda = 0,
    excluido = 0,
    aberto = 0;
  const valida = (id) => !erro(d, id) && ['comprovado', 'verificado', 'confirmar'].includes(a[id].st);
  const vertical = b1(a['B1.1']?.alt?.[0], a['B1.3']?.alt?.[0], a['B1.2']?.alt?.[0], a['B1.2']?.ad2);
  for (const [c, max] of Object.entries(config.pontosPorCriterio)) {
    const r = (criterios[c] = { ganho: 0, possivel: max, aberto: 0 });
    for (const [id, peso] of Object.entries(config.pesosPerguntas)) {
      if (!id.startsWith(c + '.')) continue;
      const ids = id === 'B1.M' ? ['B1.1', 'B1.3'] : [id],
        p = max * peso;
      if (ids.some((k) => a[k]?.st === 'nao_aplica' && !erro(d, k))) {
        excluido += p;
        r.possivel -= p;
        continue;
      }
      const v = ids.every(valida) ? (id === 'B1.M' ? vertical : nota(porId[id], a[id])) : null;
      if (v == null) {
        aberto += p;
        r.aberto += p;
        continue;
      }
      const x = (p * v) / 5;
      ganho += x;
      r.ganho += x;
      perda += p - x;
    }
  }
  const pct = (x, y) => (y > 1e-8 ? (100 * x) / y : 0);
  const cobertura = pct(65 - excluido - aberto, 65 - excluido);
  const esc = (k) => (config.pontosN2[k] * (n.sc?.[k] || 0)) / 5;
  const alinh = esc('B2') + esc('B4'),
    pront = esc('C1') + esc('C2') + esc('C3');
  const pilar = (p, base, extra) => {
    let x = base,
      y = extra;
    for (const [k, v] of Object.entries(criterios))
      if (k.startsWith(p)) {
        x += v.ganho;
        y += v.possivel;
      }
    return pct(x, y);
  };
  const maturidade = pilar('A', 0, 0),
    alinhamento = pilar('B', alinh, 15);
  const preliminar = cobertura + 1e-8 < config.cobertura;
  return {
    criterios,
    vertical,
    ganho,
    perda,
    aberto,
    excluido,
    cobertura,
    preliminar,
    maturidade,
    alinhamento,
    prontidao: pront * 5,
    entrevista: alinh + pront,
    total: ganho + alinh + pront,
    quadrante: preliminar ? null : quadrante(maturidade, alinhamento, n.corte),
  };
}
export function pronta(n) {
  return (
    N2AB.every(([k]) => n.ab[k] === true) &&
    n.concorda === 'sim' &&
    N2ENC.includes(n.enc) &&
    Object.keys(config.pontosN2).every((k) => Number.isInteger(n.sc[k]) && n.sc[k] >= 1 && n.sc[k] <= 5) &&
    Object.values(n.revisoes).every(
      (r) => !['Alterada', 'Confirmada'].includes(r.estado) || (r.resposta?.trim() && (r.estado !== 'Alterada' || r.alt?.length)),
    )
  );
}
export const estados = STATUS.map((s) => s[0]);
