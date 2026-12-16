/** The existing API accepts calendar dates in America/Fortaleza, inclusive fim. */
export function childPeriodQuery(period, now = new Date()) {
  const today = new Date(now.getTime() - 3 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const days = period === '30d' ? 30 : period === '7d' ? 7 : 1;
  const start = new Date(Date.parse(today + 'T12:00:00Z') - (days - 1) * 86400000).toISOString().slice(0, 10);
  return new URLSearchParams({ inicio: start, fim: today });
}
