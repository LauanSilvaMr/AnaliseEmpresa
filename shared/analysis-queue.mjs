/** Data-only adapter for the new Central de Análises layout.
 * No approval, maturity or access permission is computed here.
 */
const plain = value => String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('pt-BR');
const approvedScore = item => {
  const value=item?.disecApproved?.result?.final;
  return value == null || !Number.isFinite(Number(value)) ? null : Number(value);
};
export function prepareAnalysisQueue(items=[], {query="",state="",onlyUnassigned=false}={}) {
  const raw=Array.isArray(items)?items:[];
  const rows=raw.filter(item=>item&&typeof item.id==='string'&&item.id.length>0).map(item=>({
    ...item,
    id:item.id,
    name:String(item.name || 'Empresa sem nome'),
    sector:String(item.sector || 'Setor não informado'),
    responsible:item.responsible || null,
    score:approvedScore(item),
    methodVersion:Number.isInteger(Number(item.disecApproved?.methodVersion))&&Number(item.disecApproved?.methodVersion)>0 ? Number(item.disecApproved.methodVersion) : null,
  }));
  const needle=plain(query).trim();
  const visible=rows.filter(item=>(!needle||[item.name,item.sector,item.responsible].some(v=>plain(v).includes(needle)))&&(!state||item.state===state)&&(!onlyUnassigned||!item.responsible));
  visible.sort((a,b)=>a.name.localeCompare(b.name,'pt-BR'));
  return {
    total:rows.length,
    items:visible,
    summary:{
      inTriage:rows.filter(item=>item.state==='EM_TRIAGEM').length,
      inAudit:rows.filter(item=>item.state==='EM_AUDITORIA').length,
      inReview:rows.filter(item=>item.state==='EM_REVISAO').length,
      unassigned:rows.filter(item=>!item.responsible).length,
      published:rows.filter(item=>item.disecApproved?.publishedAt).length,
    }
  };
}
