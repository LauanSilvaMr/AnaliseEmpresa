/**
 * GUIA DE LEITURA — server/evaluation-metrics.mjs
 * Função: Agregação dos resultados legados salvos para gráficos e relatórios.
 * Efeitos: Consulta análises de empresas ativas e transforma resultados existentes em indicadores.
 * Manutenção: Agrupamentos e períodos. Não inventar séries históricas nem apresentar estes indicadores
 *   como consolidação DISEC completa.
 * Mapa completo e limites: docs/GUIA-DO-CODIGO.md.
 */
const names = [
  "Técnica",
  "Infraestrutura e produção",
  "Comercial e mercado",
  "Financeira e negócios",
];
const bands = ["Madura", "Estruturada", "Em desenvolvimento", "Inicial"];
// Resume resultados recebidos; ausência de observações gera estado sem dados, sem criar pontuações
// fictícias.
export function summarizeEvaluations(rows, months = 6) {
  const valid = rows.filter(
    (r) =>
      Number(r.score_count) ===
        (r.expected_count ?? r.result?.denominator ?? 33) &&
      r.result &&
      Number.isInteger(r.result.index) &&
      r.result.index >= 0 &&
      r.result.index <= 100,
  );
  const average = (values) =>
    values.length
      ? Math.round(values.reduce((n, v) => n + v, 0) / values.length)
      : null;
  return {
    source: "saved-analysis-results",
    months,
    count: valid.length,
    average: average(valid.map((r) => r.result.index)),
    openFlags: valid.reduce((n, r) => n + Number(r.open_flags || 0), 0),
    flagged: valid.filter((r) => Number(r.open_flags) > 0).length,
    updatedAt: valid.length
      ? valid
          .map((r) => new Date(r.updated_at).toISOString())
          .sort()
          .at(-1)
      : null,
    points: valid
      .map((r) => ({
        analysisId: r.id,
        startupId: r.startup_id,
        name: r.name,
        index: r.result.index,
        state: r.state,
        criteriaVersion:
          r.criteria_version ?? r.result.rules?.criteriaVersion ?? "demo-1.0",
        criteriaCount: r.expected_count ?? r.result.denominator ?? 33,
        updatedAt: new Date(r.updated_at).toISOString(),
      }))
      .sort(
        (a, b) =>
          b.updatedAt.localeCompare(a.updatedAt) ||
          a.analysisId.localeCompare(b.analysisId),
      ),
    bands: bands.map((name) => {
      const count = valid.filter((r) => r.result.maturity === name).length;
      return {
        name,
        count,
        percent: valid.length ? Math.round((count / valid.length) * 100) : 0,
      };
    }),
    dimensions: names.map((name, i) => {
      const values = valid
        .map((r) => r.result.dimensions?.[i]?.index)
        .filter((v) => Number.isFinite(v) && v >= 0 && v <= 100);
      return { name, index: average(values), count: values.length };
    }),
  };
}
// Consulta somente empresas ativas com resultados existentes dentro do período; arquivadas e excluídas
// ficam fora.
export async function evaluationMetrics(client, months) {
  // Latest saved result per active analysis; never synthesize a historical score series.
  const rows = (
    await client.query(
      `SELECT jsonb_array_length(cc.items) AS expected_count,a.criteria_version,a.id,a.startup_id,s.name,a.state,a.result,a.updated_at,
 (SELECT count(*)::int FROM score x WHERE x.analysis_id=a.id) AS score_count,
 (SELECT count(*)::int FROM red_flag f WHERE f.analysis_id=a.id AND NOT f.resolved) AS open_flags
 FROM analysis a JOIN startup s ON s.id=a.startup_id JOIN criteria_catalog cc ON cc.version=a.criteria_version
 WHERE s.archived_at IS NULL AND a.state IN ('EM_AUDITORIA','EM_REVISAO','CONCLUIDA','PUBLICADA')
 AND a.result IS NOT NULL AND a.updated_at>=date_trunc('month',now())-make_interval(months=>($1::int-1))`,
      [months],
    )
  ).rows;
  return summarizeEvaluations(rows, months);
}
