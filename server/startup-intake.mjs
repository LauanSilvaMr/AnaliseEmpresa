import process from "node:process";
// Propostas de entrada configuradas por ambiente. Nunca são avaliações ou registros de fase.
const chave = (nome) =>
  nome
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");

export async function listarPreCadastros(
  c,
  origem = process.env.ADTIS_PRE_CADASTROS,
) {
  if (!origem) return [];
  const { rows } = await c.query(
    "SELECT identity.can('superadmin.manage') AS ok",
  );
  if (rows[0]?.ok !== true) return [];
  let lote;
  try {
    lote = JSON.parse(origem);
  } catch {
    return [];
  }
  if (!Array.isArray(lote) || lote.length > 200) return [];
  const unicos = new Map();
  for (const item of lote) {
    if (typeof item?.nome !== "string" || typeof item.solucao !== "string")
      continue;
    const nome = item.nome.trim(),
      solucao = item.solucao.trim(),
      fase = item.fase;
    if (
      !chave(nome) ||
      nome.length > 80 ||
      !solucao ||
      solucao.length > 160 ||
      !Number.isInteger(fase) ||
      fase < 1 ||
      fase > 8
    )
      continue;
    const obs =
      typeof item.obs === "string" && item.obs.length <= 300
        ? item.obs.trim()
        : "";
    if (!unicos.has(chave(nome)))
      unicos.set(chave(nome), { nome, solucao, fase, ...(obs ? { obs } : {}) });
  }
  if (!unicos.size) return [];
  const existentes = await c.query("SELECT name FROM adtis.startup");
  const cadastrados = new Set(existentes.rows.map((s) => chave(s.name)));
  return Array.from(unicos, ([id, proposta]) => ({
    ...proposta,
    encontrado: cadastrados.has(id),
  })).sort((a, b) => a.fase - b.fase || a.nome.localeCompare(b.nome, "pt-BR"));
}
