const areas = new Set(['methods','audit','health','integrations','caixas','institution','reports','filho']);
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const filterKeys = new Set(['q','method','status','route','mode','since','until']);
// Link selection is presentation only; the API still authorizes every query.
export function parseAdminHash(hash) {
  const [route, search=''] = String(hash ?? '').split('?');
  if (route !== '#administracao' && route !== '#administracao-disec') return null;
  const params = new URLSearchParams(search);
  const companies = params.getAll('empresa');
  const companyId = companies.length === 1 && uuid.test(companies[0]) ? companies[0].toLowerCase() : null;
  const requested = params.getAll('area');
  const area = requested.length === 1 && areas.has(requested[0]) ? requested[0] : 'methods';
  return {area: companyId ? 'reports' : area, companyId};
}
export function adminReportQuery(filters, companyId) {
  const query = new URLSearchParams();
  if (typeof companyId === 'string' && uuid.test(companyId)) query.set('ids', companyId.toLowerCase());
  for (const [key,value] of Object.entries(filters)) {
    if (filterKeys.has(key) && typeof value === 'string' && value) query.set(key, value);
  }
  return query.toString();
}
