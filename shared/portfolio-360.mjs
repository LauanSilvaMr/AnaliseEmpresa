/** Read-only presentation adapter. It never creates companies, evaluations or grades. */
const plain = value => String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('pt-BR');

export function buildPortfolio(items = []) {
  const seen = new Set();
  const rows = [];
  for (const item of Array.isArray(items) ? items : []) {
    if (!item || typeof item.id !== 'string' || !item.id.trim() || seen.has(item.id)) continue;
    seen.add(item.id);
    const approved = item.disecApproved;
    rows.push({
      id: item.id,
      name: String(item.name || 'Empresa sem nome'),
      sector: String(item.sector || 'Setor não informado'),
      state: item.state == null ? null : String(item.state),
      city: item.city == null ? null : String(item.city),
      responsible: item.responsible == null ? null : String(item.responsible),
      approvedReference: Boolean(approved?.evaluationId),
      methodVersion: approved?.evaluationId && approved.methodVersion != null && Number.isInteger(Number(approved.methodVersion)) && Number(approved.methodVersion) > 0 ? Number(approved.methodVersion) : null,
      score: approved?.evaluationId && approved.result?.final != null && Number.isFinite(Number(approved.result.final)) ? Number(approved.result.final) : null,
      route: approved?.evaluationId && typeof approved.result?.route === 'string' && approved.result.route.trim() ? approved.result.route : null,
    });
  }
  rows.sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
  const approvedReferences = rows.filter(item => item.approvedReference).length;
  return {
    rows,
    summary: { total: rows.length, approvedReferences, withoutApprovedReference: rows.length - approvedReferences },
  };
}

export function filterPortfolio(rows, term = '') {
  const query = plain(term).trim();
  return !query ? rows : rows.filter(item => plain(item.name).includes(query) || plain(item.sector).includes(query) || plain(item.city).includes(query));
}

export function selectPortfolioCompany(rows, preferredId) {
  return rows.some(item => item.id === preferredId) ? preferredId : (rows[0]?.id || null);
}
