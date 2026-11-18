import { transaction } from "./repository.mjs";
import { insist } from "./domain.mjs";

export function buildInternalRanking(rows) {
  const items = rows.map((row) => {
    const evaluation = row.evaluation;
    const value = evaluation?.result?.final;
    const score =
      evaluation?.result?.complete === true &&
      Number.isFinite(value) &&
      value >= 0 &&
      value <= 100
        ? value
        : null;
    const approved = evaluation?.approved === true && score !== null;
    return {
      id: row.id,
      name: row.name,
      sector: row.sector,
      city: row.city,
      state: row.state || "EM_TRIAGEM",
      score,
      position: null,
      methodVersion: evaluation?.methodVersion ?? null,
      source: evaluation
        ? "DISEC"
        : row.legacyIndex != null
          ? "LEGACY_SAVED"
          : "NONE",
      legacyIndex: row.legacyIndex ?? null,
      status: approved
        ? "PUBLICADO"
        : row.flags > 0
          ? "PENDENCIA"
          : row.state === "EM_REVISAO"
            ? "EM_REVISAO"
            : score !== null
              ? "PRELIMINAR"
              : "INCOMPLETO",
      route: evaluation?.result?.status ?? null,
      approved,
      flags: row.flags || 0,
      assignedTo: row.assignedTo || null,
      evaluationId: evaluation?.id ?? null,
    };
  });
  const groups = new Map();
  for (const item of items) {
    if (item.score === null) continue;
    const group = String(item.methodVersion);
    if (!groups.has(group)) groups.set(group, []);
    groups.get(group).push(item);
  }
  for (const values of groups.values()) {
    values.sort(
      (a, b) =>
        b.score - a.score ||
        a.name.localeCompare(b.name, "pt-BR") ||
        a.id.localeCompare(b.id),
    );
    values.forEach((item, index) => {
      item.position = index + 1;
    });
  }
  return items.sort(
    (a, b) =>
      Number(a.position === null) - Number(b.position === null) ||
      String(a.methodVersion).localeCompare(String(b.methodVersion)) ||
      (a.position ?? 0) - (b.position ?? 0) ||
      a.name.localeCompare(b.name, "pt-BR"),
  );
}

export async function internalRanking(actor, search = new URLSearchParams()) {
  insist(
    actor &&
      (actor.permissions?.includes("*") ||
        actor.permissions?.includes("ranking.read")),
    403,
    "FORBIDDEN",
    "Seu perfil não permite consultar o ranking interno.",
  );
  return transaction(actor, async (client) => {
    const result = await client.query(
      "SELECT v2_internal_ranking() AS summary",
    );
    const rows = result.rows.map((row) => row.summary);
    let items = buildInternalRanking(
      rows.map((row) => ({
        id: row.id,
        name: row.name,
        sector: row.sector,
        city: row.city,
        state: row.state || row.payload?.state,
        assignedTo: row.assigned_to,
        flags: row.flags,
        legacyIndex: row.legacy_result?.index ?? row.payload?.index,
        evaluation: row.evaluation_id
          ? {
              id: row.evaluation_id,
              methodVersion: row.method_version,
              result: row.evaluation_result,
              approved: row.approved,
            }
          : null,
      })),
    );
    const query = (search.get("q") || "").toLocaleLowerCase("pt-BR");
    if (query)
      items = items.filter((i) =>
        `${i.name} ${i.sector} ${i.city}`
          .toLocaleLowerCase("pt-BR")
          .includes(query),
      );
    for (const key of [
      "status",
      "sector",
      "methodVersion",
      "assignedTo",
      "route",
    ]) {
      const value = search.get(key);
      if (value) items = items.filter((i) => String(i[key]) === value);
    }
    return {
      items,
      source: "internal-saved-evaluations",
      positionsGroupedBy: "methodVersion",
    };
  });
}
