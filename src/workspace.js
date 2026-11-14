/**
 * GUIA DE LEITURA — src/workspace.js
 * Função: Validação das preferências e filtragem das listas da interface.
 * Efeitos: Deriva ranking e pendências sem modificar a fonte dos registros.
 * Manutenção: Filtros, ordenação e limites de preferências locais; não substituir autorização do
 *   servidor por filtro visual.
 * Mapa completo e limites: docs/GUIA-DO-CODIGO.md.
 */
// Presentation preferences only. Never store analysis content, evidence or tokens here.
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
    dimension: ["overall", "0", "1", "2", "3"].includes(v.dimension)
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
export function refineRanking(items, value, favorites = [], { administrative = false } = {}) {
  const f = validFilters(value);
  // Display filters only: indices and dimension values always arrive from API/build fixtures.
  const score = (s) =>
    f.dimension === "overall" ? s.index : s.dimensions?.[Number(f.dimension)];
  return items
    .filter(
      (s) =>
        (administrative || s.state === "PUBLICADA") &&
        (!f.favoritesOnly || favorites.includes(s.id)) &&
        (f.risk === "all" ||
          (f.risk === "clear" ? s.flags === 0 : s.flags > 0)) &&
        (Number.isFinite(score(s)) ? score(s) >= f.minimum : administrative && f.minimum === 0 && f.dimension === "overall") &&
        (!f.since || s.date >= f.since),
    )
    .sort((a, b) =>
      f.order === "name"
        ? a.name.localeCompare(b.name, "pt-BR")
        : f.order === "recent"
          ? b.date.localeCompare(a.date)
          : f.order === "dimension"
            ? score(b) - score(a)
            : 0,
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
