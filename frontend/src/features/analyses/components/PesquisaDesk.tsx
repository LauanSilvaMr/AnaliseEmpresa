import type { ReactElement } from 'react';
import type { CriterioDisec, NotaCriterio } from '../../../../../shared/disec-method.mjs';
import { deskResearchRecord } from '../../../../../shared/disec-desk-research.mjs';

/** Registrar ausência de informação é encaminhamento, não evidência nem nota baixa. */
export function PesquisaDesk({criterion,score,change,readOnly=false}:{criterion:CriterioDisec;score:NotaCriterio|undefined;change:(p:Partial<NotaCriterio>)=>void;readOnly?:boolean}):ReactElement|null {
  if(criterion.id==='vertical')return null;
  const research=score?.value==null?score?.deskResearch:undefined;
  const mark=(status:'not_found'|'confirm_n2')=>change({value:null,filledBy:'analyst',deskResearch:deskResearchRecord(criterion.id,status,score?.deskResearch)});
  return <div data-desk-research={criterion.id} style={{display:'grid',gap:8,margin:'10px 0',padding:12,background:'#f1f5f9',borderRadius:8}}>
    <b>Sem informação suficiente nesta pesquisa?</b>
    <div style={{display:'flex',flexWrap:'wrap',gap:8}}>
      <button type="button" className="btn" disabled={readOnly} aria-pressed={research?.status==='not_found'} onClick={()=>mark('not_found')}>Não localizado na pesquisa</button>
      <button type="button" className="btn" disabled={readOnly} aria-pressed={research?.status==='confirm_n2'} onClick={()=>mark('confirm_n2')}>Confirmar na N2</button>
    </div>
    {research&&<label style={{display:'grid',gap:4}}>Limitação da pesquisa e o que confirmar
      <textarea aria-label={`Pesquisa N1 · ${criterion.code}`} rows={2} maxLength={1000} disabled={readOnly} value={research.note} onChange={e=>change({deskResearch:{...research,note:e.target.value}})}/>
    </label>}
    <small>O critério fica sem nota. A pergunta segue para a entrevista; não é necessário obter resposta da startup na N1.</small>
  </div>;
}
