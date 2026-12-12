import { validadeDaAvaliacao } from "./disec-validade.mjs";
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

// Official current company ranking: retain one published snapshot per company,
// including during a new evaluation. Preliminary results remain administrative only.
const stamp = value => {
  const n = new Date(value).getTime();
  if (!Number.isFinite(n)) throw Error("INVALID_RANKING_DATE");
  return n;
};
const fractionalMicros = value => Number((String(value).match(/:\d\d\.(\d+)/)?.[1]??'').padEnd(6,'0').slice(3,6));
const compareTime = (a,b) => stamp(a)-stamp(b) || fractionalMicros(a)-fractionalMicros(b);
const tie = (a,b) => String(a.evaluation_id ?? "").localeCompare(String(b.evaluation_id ?? ""));
const eligibleRelease = e => e.evaluation_id && e.published_at && e.approved_at &&
  e.result?.complete === true && Number.isFinite(e.result.final) &&
  e.result.final >= 0 && e.result.final <= 100;
const releaseOrder = (a,b) => compareTime(a.published_at,b.published_at) ||
  compareTime(a.created_at,b.created_at) || tie(a,b);
const rankOrder = (a,b) => (b.score ?? -1)-(a.score ?? -1) ||
  compareTime(a.createdAt,b.createdAt) ||
  String(a.evaluationId ?? a.startupId).localeCompare(String(b.evaluationId ?? b.startupId));

// `now` e `officialEvidence` (Map startupId → [{fonte, em}]) alimentam só a validade (2.5); a nota não muda.
export function publishedCompanyRanking(source, { now = Date.now(), officialEvidence = new Map() } = {}) {
  const groups = new Map();
  for (const e of source) {
    if (!groups.has(e.startup_id)) groups.set(e.startup_id, []);
    groups.get(e.startup_id).push(e);
  }
  const rows = [];
  for (const evaluations of groups.values()) {
    const ordered = [...evaluations].sort((a,b) => compareTime(b.created_at,a.created_at) || tie(b,a));
    const latest = ordered[0];
    const releases = ordered.filter(eligibleRelease).sort((a,b) => releaseOrder(b,a));
    const published = releases[0];
    const current = internalRanking([latest])[0];
    const row = published ? internalRanking([published])[0] : current;
    if (published) {
      row.resultStatus = "PUBLISHED";
    } else {
      // No official note or classification may be inferred from a draft or approval alone.
      Object.assign(row, {score:null, pillars:null, route:null, recommendation:null,
        officialEvaluationId:null, officialScore:null, officialSuperseded:false});
      if (row.resultStatus === "PUBLISHED") row.resultStatus = "INCOMPLETE";
      row.publicationAt = null;
    }
    const previous = published && releases.slice(1).find(e => e.method_version === published.method_version);
    row.previousPublishedScore = previous?.result.final ?? null;
    row.scoreDelta = previous ? row.score - previous.result.final : null;
    // 2.5 · Validade da trilha publicada: "a reavaliar" depois de validityMonths (versões que têm o campo).
    row.validity = published
      ? validadeDaAvaliacao({ publicadaEm: published.published_at, validityMonths: published.result?.validityMonths, agora: now, evidenciasOficiais: officialEvidence.get(published.startup_id) || [] })
      : null;
    row.currentEvaluationId = latest.evaluation_id ?? null;
    row.currentEvaluationStatus = current.resultStatus;
    row.position = null;
    rows.push(row);
  }
  rows.sort((a,b) =>
    Number(b.resultStatus === "PUBLISHED")-Number(a.resultStatus === "PUBLISHED") ||
    (a.methodVersion ?? Infinity)-(b.methodVersion ?? Infinity) ||
    rankOrder(a,b));
  const positions = new Map();
  for (const row of rows) {
    if (row.resultStatus !== "PUBLISHED") continue;
    const next = (positions.get(row.methodVersion) ?? 0)+1;
    positions.set(row.methodVersion,next);
    row.position=next;
  }
  return rows;
}

// Reconstruct the ranking from releases retained in the caller's current portfolio.
export function publishedPositionHistory(source, startupId) {
  const releases = source.filter(eligibleRelease).sort(releaseOrder);
  const positions = [];
  const current = new Map();
  let position;
  for (let first=0; first<releases.length;) {
    const date = releases[first].published_at;
    const replacements = new Map();
    do {
      const release = releases[first++];
      if (!replacements.has(release.startup_id)) {
        replacements.set(release.startup_id,current.get(release.startup_id));
      }
      current.set(release.startup_id, {
        evaluationId:release.evaluation_id,
        methodVersion:release.method_version,
        createdAt:release.created_at,
        score:release.result.final,
      });
    } while (first<releases.length && compareTime(releases[first].published_at,date)===0);
    const target = current.get(startupId);
    if (!target) continue;
    const outranks = row => Number(Boolean(row) && row.methodVersion===target.methodVersion && rankOrder(row,target)<0);
    if (replacements.has(startupId)) {
      position = 1;
      for (const row of current.values()) position += outranks(row);
    } else {
      for (const [id,previous] of replacements) position += outranks(current.get(id))-outranks(previous);
    }
    const previous = positions.at(-1);
    if (previous?.evaluationId!==target.evaluationId || previous.position!==position) {
      const {evaluationId,methodVersion,score} = target;
      positions.push({date,evaluationId,methodVersion,score,position});
    }
  }
  return positions.reverse();
}
