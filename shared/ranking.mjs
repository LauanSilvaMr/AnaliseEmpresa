// Ranking of existing snapshots only: never calculate or rewrite a historical result.
export function internalRanking(evaluations) {
  const timestamp = (value) => {
    const result = new Date(value).getTime();
    if (!Number.isFinite(result)) throw Error("INVALID_RANKING_DATE");
    return result;
  };
  const grouped = new Map();
  for (const e of [...evaluations].sort(
    (a, b) =>
      timestamp(b.created_at) - timestamp(a.created_at) ||
      String(b.evaluation_id).localeCompare(String(a.evaluation_id)),
  )) {
    const key = e.startup_id + ":" + e.method_version;
    if (!grouped.has(key)) grouped.set(key, { latest: e, official: null });
    const group = grouped.get(key);
    if (!group.official && e.approved_at) group.official = e;
  }
  const rows = [...grouped.values()].map(({ latest: e, official }) => {
    const result = e.result || {},
      calculable =
        result.complete === true &&
        Number.isFinite(result.final) &&
        result.final >= 0 &&
        result.final <= 100;
    return {
      startupId: e.startup_id,
      name: e.name,
      sector: e.sector,
      city: e.city,
      evaluationId: e.evaluation_id,
      methodVersion: e.method_version,
      score: calculable ? result.final : null,
      pillars: result.notes || null,
      route: ["Converter", "Desenvolver", "Conectar", "Nutrir"].includes(
        result.status,
      )
        ? result.status
        : ["Converter", "Desenvolver", "Conectar", "Nutrir"].includes(
              result.route,
            )
          ? result.route
          : null,
      recommendation: result.route || null,
      resultStatus: !e.evaluation_id ? "NOT_EVALUATED" : e.in_review
        ? "IN_REVIEW"
        : !calculable
          ? "INCOMPLETE"
          : e.published_at
            ? "PUBLISHED"
            : e.approved_at
              ? "OFFICIAL"
              : e.has_pending
                ? "PENDING"
                : "PRELIMINARY",
      approvalAt: e.approved_at || null,
      publicationAt: e.published_at || null,
      hasPending: !!e.has_pending,
      responsible: e.evaluator || null,
      officialEvaluationId: official?.evaluation_id || null,
      officialScore: official?.result?.final ?? null,
      officialSuperseded:
        !!official && official.evaluation_id !== e.evaluation_id,
      position: null,
      createdAt: e.created_at,
    };
  });
  rows.sort(
    (a, b) =>
      a.methodVersion - b.methodVersion ||
      (b.score ?? -1) - (a.score ?? -1) ||
      timestamp(a.createdAt) - timestamp(b.createdAt) ||
      String(a.evaluationId).localeCompare(String(b.evaluationId)),
  );
  const positions = new Map();
  for (const r of rows)
    if (r.score !== null) {
      const n = (positions.get(r.methodVersion) || 0) + 1;
      positions.set(r.methodVersion, n);
      r.position = n;
    }
  return rows;
}
export function captureIndicators({
  started,
  completed,
  converted,
  pending,
  overdue,
}) {
  for (const n of [started, completed, converted, pending, overdue])
    if (!Number.isInteger(n) || n < 0) throw Error("INVALID_METRICS");
  if (completed > started || converted > completed)
    throw Error("INCONSISTENT_FUNNEL");
  return {
    started,
    completed,
    converted,
    pending,
    overdue,
    completionRate: started ? completed / started : null,
    conversionRate: completed ? converted / completed : null,
  };
}

// The report is not a ranking: retain each stored evaluation, and compare
// only consecutive published results of the same company and method version.
export function historicalEvaluations(source){
 const instant=v=>{const ms=new Date(v).getTime();if(!Number.isFinite(ms))throw Error('INVALID_RANKING_DATE');return ms;};
 const sorted=source.filter(e=>e.evaluation_id).sort((a,b)=>instant(a.published_at||a.created_at)-instant(b.published_at||b.created_at)||String(a.evaluation_id).localeCompare(String(b.evaluation_id)));
 const previous=new Map(),history=[];
 for(const e of sorted){
  const row=internalRanking([e])[0];
  row.position=null;row.previousPublishedScore=null;row.scoreDelta=null;row.previousPublishedId=null;
  if(e.published_at&&row.score!==null){
   const key=JSON.stringify([e.startup_id,e.method_version]);
   const prior=previous.get(key);
   if(prior){row.previousPublishedScore=prior.score;row.scoreDelta=row.score-prior.score;row.previousPublishedId=prior.evaluationId;}
   previous.set(key,row);
  }
  history.push(row);
 }
 return history.sort((a,b)=>instant(b.createdAt)-instant(a.createdAt)||String(b.evaluationId).localeCompare(String(a.evaluationId)));
}
