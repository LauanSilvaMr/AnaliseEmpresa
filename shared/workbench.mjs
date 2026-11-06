/**
 * GUIA DE LEITURA — shared/workbench.mjs
 * Função: Filtros e progresso das telas de critérios e fila de triagem.
 * Efeitos: Deriva listas a partir dos dados recebidos; não modifica notas ou registros.
 * Manutenção: Opções de busca e filtro; preservar a diferença entre nota zero e ausência de informação.
 * Mapa completo e limites: docs/GUIA-DO-CODIGO.md.
 */
export const foldText = (v) =>
  String(v ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("pt-BR");
export function criterionRows(
  catalog,
  scores,
  dimension,
  query = "",
  status = "all",
) {
  const byId = new Map(scores.map((s) => [s.criterion, s]));
  return catalog
    .filter((c) => c.dimension === dimension)
    .filter((c) => {
      const s = byId.get(c.criterion) || { value: 0, evidence: "" };
      const has = !!s.evidence.trim();
      return (
        foldText(`C${c.criterion} ${c.name} ${c.description}`).includes(
          foldText(query),
        ) &&
        (status === "all" ||
          (status === "missing-evidence" && s.value > 0 && !has) ||
          (status === "with-evidence" && has) ||
          (status === "zero" && s.value === 0))
      );
    });
}
export function criterionProgress(catalog, scores) {
  const byId = new Map(scores.map((s) => [s.criterion, s]));
  return [0, 1, 2, 3].map((d) => {
    const entries = catalog
      .filter((c) => c.dimension === d)
      .map((c) => byId.get(c.criterion) || { value: 0, evidence: "" });
    return {
      count: entries.length,
      withEvidence: entries.filter((s) => s.evidence.trim()).length,
      missingEvidence: entries.filter((s) => s.value > 0 && !s.evidence.trim())
        .length,
    };
  });
}
export function triageRows(items, query = "", status = "", priority = "") {
  const order = { ALTA: 0, MEDIA: 1, BAIXA: 2 };
  return items
    .filter(
      (s) =>
        s.state === "EM_TRIAGEM" &&
        foldText(`${s.name} ${s.sector} ${s.city}`).includes(foldText(query)) &&
        (!status || (s.triageSummary?.status || "PENDENCIAS") === status) &&
        (!priority || (s.triageSummary?.priority || "MEDIA") === priority),
    )
    .sort(
      (a, b) =>
        (order[a.triageSummary?.priority] ?? 1) -
          (order[b.triageSummary?.priority] ?? 1) ||
        a.name.localeCompare(b.name, "pt-BR"),
    );
}
