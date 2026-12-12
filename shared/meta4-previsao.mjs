/**
 * Mapa de lacunas por vertical e previsão da Meta 4 (item 4.3). Conta simples e explicada, sem modelo
 * estatístico: o ritmo é a média de admissões por semana nas últimas 8 semanas.
 *
 * As metas (total de março e por vertical) não estão no código: vêm da configuração. Sem meta configurada,
 * o quadro mostra só as contagens e a previsão diz que falta a meta.
 */
export const PREVISAO_VERSAO = "2026.12.1";
export const JANELA_SEMANAS = 8;
export const VERTICAIS = Object.freeze(["V1", "V2", "V3", "V4", "V5", "V6"]);

const inteiro = (v) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Math.floor(Number(v)) : 0);

/** Semanas inteiras de `hoje` até `prazo` (AAAA-MM-DD); 0 se o prazo passou. */
export function semanasAte(hoje, prazo) {
  const ms = Date.parse(prazo + "T23:59:59Z") - new Date(hoje).getTime();
  return ms > 0 ? Math.floor(ms / (7 * 86400000)) : 0;
}

/**
 * Previsão: `admissoesPorSemana` (as mais recentes no fim; usa as últimas 8), `admitidas` até hoje,
 * `meta` total e `semanasRestantes`. Opcional `funil`: `[{ etapa, emAndamento, taxaAteAdmissao }]` com a
 * taxa histórica (0–1) de quem está na etapa chegar à admissão, para mostrar quanto do funil atual vira
 * admissão.
 */
export function previsaoMeta4({ admissoesPorSemana = [], admitidas = 0, meta = null, semanasRestantes = 0, funil = [] }) {
  const janela = admissoesPorSemana.slice(-JANELA_SEMANAS).map(inteiro);
  const ritmo = janela.length ? janela.reduce((a, b) => a + b, 0) / janela.length : 0;
  const semanas = inteiro(semanasRestantes);
  const chegam = Math.floor(ritmo * semanas + 1e-9);
  const doFunil = funil.map((f) => ({
    etapa: f.etapa,
    emAndamento: inteiro(f.emAndamento),
    taxaAteAdmissao: Math.min(1, Math.max(0, Number(f.taxaAteAdmissao) || 0)),
  })).map((f) => ({ ...f, esperadas: Math.floor(f.emAndamento * f.taxaAteAdmissao + 1e-9) }));
  const metaValida = Number.isInteger(meta) && meta > 0 ? meta : null;
  const faltam = metaValida === null ? null : Math.max(0, metaValida - inteiro(admitidas));
  const atinge = faltam === null ? null : chegam >= faltam;
  const ritmoTxt = ritmo.toLocaleString("pt-BR", { maximumFractionDigits: 1 });
  const explicacao = [
    `Ritmo: média de ${ritmoTxt} admissão(ões) por semana nas últimas ${janela.length || JANELA_SEMANAS} semanas.`,
    `Em ${semanas} semana(s) até o prazo, no ritmo atual chegam ${chegam}.`,
    faltam === null ? "Meta da Meta 4 não configurada." : `Faltam ${faltam} admissão(ões) para a meta de ${metaValida}; ${atinge ? "no ritmo atual a meta é atingida" : `no ritmo atual faltariam ${faltam - chegam}`}.`,
  ];
  if (doFunil.length)
    explicacao.push(`Do funil atual, pela taxa histórica de passagem: ${doFunil.map((f) => `${f.esperadas} de ${f.emAndamento} em ${f.etapa}`).join("; ")}.`);
  return { versao: PREVISAO_VERSAO, ritmo, semanas, chegam, faltam, meta: metaValida, atinge, funil: doFunil, explicacao };
}

/**
 * Quadro por vertical e etapa: `linhas` `[{ vertical, etapa, n }]`, `metas` `{ V1: n, ... }` (opcional).
 * Destaca verticais com 0 ou 1 candidata.
 */
export function mapaLacunas(linhas, metas = {}) {
  const etapas = [...new Set(linhas.map((l) => l.etapa))];
  return VERTICAIS.map((vertical) => {
    const porEtapa = Object.fromEntries(etapas.map((e) => [e, linhas.filter((l) => l.vertical === vertical && l.etapa === e).reduce((a, l) => a + inteiro(l.n), 0)]));
    const total = Object.values(porEtapa).reduce((a, b) => a + b, 0);
    const meta = Number.isInteger(metas[vertical]) && metas[vertical] > 0 ? metas[vertical] : null;
    return { vertical, porEtapa, total, meta, falta: meta === null ? null : Math.max(0, meta - total), destaque: total <= 1 };
  });
}
