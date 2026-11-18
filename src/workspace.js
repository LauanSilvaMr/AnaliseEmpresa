/**
 * GUIA DE LEITURA — src/workspace.js
 * Função: Validação das preferências e filtragem das listas da interface.
 * Efeitos: Deriva ranking e pendências sem modificar a fonte dos registros.
 * Manutenção: Filtros, ordenação e limites de preferências locais; não substituir autorização do
 *   servidor por filtro visual.
 * Mapa completo e limites: docs/GUIA-DO-CODIGO.md.
 */
// Presentation preferences only. Never store analysis content, evidence or tokens here.
import { approvedScore, disecDimensionNames } from "./data.js";
export const defaultFilters = Object.freeze({
  risk: "all",
  dimension: "overall",
  minimum: 0,
  since: "",
  order: "ranking",
  favoritesOnly: false,
});
export function validFilters(value) {
  const v = value && typeof value === "object" ? value : {};
  return {
    risk: ["all", "clear", "flagged"].includes(v.risk) ? v.risk : "all",
    dimension: [
      "overall",
      "0",
      "1",
      "2",
      "3",
      ...Object.keys(disecDimensionNames),
    ].includes(v.dimension)
      ? v.dimension
      : "overall",
    minimum: Number.isFinite(Number(v.minimum))
      ? Math.min(100, Math.max(0, Number(v.minimum)))
      : 0,
    since:
      typeof v.since === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v.since)
        ? v.since
        : "",
    order: ["ranking", "name", "recent", "dimension"].includes(v.order)
      ? v.order
      : "ranking",
    favoritesOnly: v.favoritesOnly === true,
  };
}
export function refineRanking(items, value, favorites = []) {
  const f = validFilters(value);
  // Display filters only: indices and dimension values always arrive from API/build fixtures.
  const score = (s) => {
    if (f.dimension === "overall") return approvedScore(s) ?? s.index;
    if (Object.hasOwn(disecDimensionNames, f.dimension))
      return approvedScore(s) === null
        ? null
        : s.disecApproved.result.notes?.[f.dimension];
    return s.dimensions?.[Number(f.dimension)];
  };
  const date = (s) => s.disecApproved?.approvedAt?.slice(0, 10) || s.date || "";
  return items
    .filter(
      (s) =>
        (approvedScore(s) !== null || s.state === "PUBLICADA") &&
        (!f.favoritesOnly || favorites.includes(s.id)) &&
        (f.risk === "all" ||
          (f.risk === "clear" ? s.flags === 0 : s.flags > 0)) &&
        Number.isFinite(score(s)) &&
        score(s) >= f.minimum &&
        (!f.since || date(s) >= f.since),
    )
    .sort((a, b) =>
      f.order === "name"
        ? a.name.localeCompare(b.name, "pt-BR")
        : f.order === "recent"
          ? date(b).localeCompare(date(a))
          : f.order === "dimension"
            ? score(b) - score(a)
            : (approvedScore(b) ?? b.index) - (approvedScore(a) ?? a.index),
    );
}
export function readPreference(key, fallback, validate, storage) {
  try {
    return validate(JSON.parse(storage.getItem(key))) || fallback;
  } catch {
    return fallback;
  }
}
export const validFavorites = (v) =>
  Array.isArray(v)
    ? [
        ...new Set(v.filter((x) => typeof x === "string" && x.length < 128)),
      ].slice(0, 100)
    : [];
export function pendingStartups(items) {
  const priority = { EM_REVISAO: 0, EM_AUDITORIA: 1, EM_TRIAGEM: 2 };
  return items
    .filter((s) => Object.hasOwn(priority, s.state))
    .sort(
      (a, b) =>
        priority[a.state] - priority[b.state] || a.date.localeCompare(b.date),
    );
}
