/**
 * Concordância entre analistas (item 2.6, versão 2026.12.2). Regra escrita, sem IA nem modelo estatístico.
 *
 * O Superadmin sorteia, por trimestre, uma amostra de avaliações DISEC concluídas para uma segunda avaliação
 * ÀS CEGAS: o segundo analista não vê as notas do primeiro. O relatório compara as duas notas por critério
 * (diferença média absoluta, concordância exata) e aponta os critérios com mais divergência.
 * O relatório serve só para melhorar âncoras e treinamento: NÃO muda nenhuma nota publicada.
 */
export const CONCORDANCIA_VERSAO = "2026.12.2";
export const AMOSTRA_MAXIMA = 50;

/** Trimestre civil de uma data: "2026-T4". */
export function trimestreDe(data = new Date()) {
  const d = new Date(data);
  return `${d.getUTCFullYear()}-T${Math.floor(d.getUTCMonth() / 3) + 1}`;
}

// Gerador determinístico (mulberry32) a partir de uma semente em texto: o sorteio é reproduzível e auditável.
function gerador(semente) {
  let h = 1779033703 ^ String(semente).length;
  for (const ch of String(semente)) h = Math.imul(h ^ ch.charCodeAt(0), 3432918353), (h = (h << 13) | (h >>> 19));
  let a = h >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Sorteia `tamanho` itens distintos de `ids` (embaralhamento de Fisher–Yates com semente). */
export function sortearAmostra(ids, tamanho, semente) {
  const lista = [...new Set(ids)].sort();
  const n = Math.max(0, Math.min(Number(tamanho) || 0, lista.length, AMOSTRA_MAXIMA));
  const r = gerador(semente);
  for (let i = lista.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [lista[i], lista[j]] = [lista[j], lista[i]];
  }
  return lista.slice(0, n);
}

/**
 * Distribui os itens sorteados entre os segundos analistas, em rodízio, sem dar a ninguém a própria avaliação.
 * `itens`: [{ evaluationId, evaluator }]. Devolve [{ evaluationId, reviewer }] (itens sem revisor possível ficam fora).
 */
export function distribuirRevisores(itens, revisores) {
  const out = [];
  let k = 0;
  for (const it of itens) {
    for (let t = 0; t < revisores.length; t++) {
      const r = revisores[(k + t) % revisores.length];
      if (r !== it.evaluator) {
        out.push({ evaluationId: it.evaluationId, reviewer: r });
        k = (k + t + 1) % revisores.length;
        break;
      }
    }
  }
  return out;
}

const arred = (v) => Math.round(v * 100) / 100;

/**
 * Relatório de concordância. `pares`: [{ primeira: { criterionId: nota|null }, segunda: { criterionId: nota|null } }].
 * Critério em branco em qualquer das duas não entra no par. Diferença média = média de |primeira − segunda|.
 */
export function relatorioConcordancia(pares, method, { maisDivergentes = 3 } = {}) {
  const criterios = method.criteria.map((c) => {
    const difs = [];
    for (const p of pares) {
      const a = p?.primeira?.[c.id], b = p?.segunda?.[c.id];
      if (typeof a === "number" && typeof b === "number") difs.push(Math.abs(a - b));
    }
    return {
      id: c.id,
      code: c.code,
      name: c.name,
      n: difs.length,
      diferencaMedia: difs.length ? arred(difs.reduce((s, d) => s + d, 0) / difs.length) : null,
      concordanciaExata: difs.length ? arred(difs.filter((d) => d === 0).length / difs.length) : null,
      maiorDiferenca: difs.length ? Math.max(...difs) : null,
    };
  });
  const comDados = criterios.filter((c) => c.n > 0);
  const todas = comDados.reduce((s, c) => s + c.diferencaMedia * c.n, 0);
  const total = comDados.reduce((s, c) => s + c.n, 0);
  return {
    versao: CONCORDANCIA_VERSAO,
    pares: pares.length,
    diferencaMediaGeral: total ? arred(todas / total) : null,
    criterios,
    maisDivergentes: [...comDados]
      .filter((c) => c.diferencaMedia > 0)
      .sort((a, b) => b.diferencaMedia - a.diferencaMedia || a.code.localeCompare(b.code))
      .slice(0, maisDivergentes)
      .map((c) => c.code),
  };
}
