import type { ReactElement } from 'react';
import type { MetodoDisec, PayloadDisec } from '../../../../../shared/disec-method.mjs';
import { CHECK_LABELS, CHECK_STATUS, IP_STATUS, decisionRequirements, hasDecisionPolicy, type CheckId, type DecisionCheck, type DecisionDetails, type TrlDetails } from '../../../../../shared/disec-decision-policy.mjs';

interface Props { method: MetodoDisec; payload: PayloadDisec; onChange: (p: Pick<PayloadDisec,'decision'|'trl'|'finalidade'>) => void; readOnly?: boolean }
const layout = { display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(min(100%,240px),1fr))', gap: 12 };

/** A mesma coleta nas duas fases; a conclusão usa a regra compartilhada com o servidor. */
export function VerificacaoDecisao({method,payload,onChange,readOnly=false}: Props): ReactElement {
  const d=payload.decision ?? {};
  const t=payload.trl;
  const strict=hasDecisionPolicy(method);
  const requirements=decisionRequirements(payload,method);
  const changeDecision=(patch:Partial<DecisionDetails>)=>onChange({decision:{...d,...patch}});
  const changeCheck=(id:CheckId,patch:Partial<DecisionCheck>)=>changeDecision({[id]:{...d[id],...patch}});
  const changeTrl=(patch:Partial<TrlDetails>)=>onChange({trl:{...t,...patch}});
  return <details data-decision-details className="dnote" style={{margin:'12px 0'}}>
    <summary style={{cursor:'pointer',fontWeight:600}}>Condições de avanço, regulação, recursos e TRL {requirements.length>0&&`· ${requirements.filter(r=>r.status==='met').length}/${requirements.length} atendidas`}</summary>
    <p>{strict?'Requisitos de piloto e parceria não podem ser compensados pela média. A ausência de comprovação permite salvar, mas impede concluir a recomendação.':'Registro complementar nesta versão. As regras obrigatórias da proposta 2026.12.3 dependem de calibração e ativação na Governança DISEC.'}</p>
    <label className="fld2">Finalidade da avaliação
      <select aria-label="Finalidade das condições de avanço" disabled={readOnly} value={payload.finalidade??''} onChange={e=>onChange({finalidade:e.target.value as PayloadDisec['finalidade']})}>
        <option value="">Selecione</option><option value="desenvolvimento">Desenvolvimento da empresa</option><option value="piloto">Seleção para piloto</option><option value="parceria">Avanço de parceria</option>
      </select>
    </label>
    <div style={layout}>
      {(Object.entries(CHECK_LABELS) as [CheckId,string][]).map(([id,label])=>{
        const c=d[id]??{}; const req=requirements.find(r=>r.id===id);
        return <fieldset key={id} data-decision-check={id} disabled={readOnly} style={{border:'1px solid #cbd5e1',borderRadius:8,padding:12,minWidth:0}}>
          <legend>{label}</legend>
          {req&&<p role="status">{req.status==='met'?'Atendido':`Pendente: ${req.nextAction}`}</p>}
          {id==='execution'&&<>
            <label className="fld2">Responsável pela execução (função)<input aria-label="Responsável pela execução" maxLength={120} value={d.executionRole??''} onChange={e=>changeDecision({executionRole:e.target.value})}/></label>
            <label className="fld2">Data da entrega assumida<input aria-label="Data da entrega" type="date" value={d.deliveryDate??''} onChange={e=>changeDecision({deliveryDate:e.target.value})}/></label>
          </>}
          {id==='dataProtection'&&<label className="fld2">Envolve dados pessoais?
            <select aria-label="Uso de dados pessoais" value={d.usesPersonalData===true?'sim':d.usesPersonalData===false?'nao':''} onChange={e=>changeDecision({usesPersonalData:e.target.value===''?null:e.target.value==='sim'})}><option value="">A verificar</option><option value="sim">Sim</option><option value="nao">Não</option></select>
          </label>}
          <label className="fld2">Situação<select aria-label={`${label}: situação`} value={c.status??'pending'} onChange={e=>changeCheck(id,{status:e.target.value as DecisionCheck['status']})}>
            {Object.entries(CHECK_STATUS).filter(([v])=>v!=='not_applicable'||['regulatory','dataProtection'].includes(id)).map(([v,l])=><option key={v} value={v}>{l}</option>)}
          </select></label>
          <label className="fld2">Comprovação ou fundamento da dispensa<textarea aria-label={`${label}: evidência`} rows={2} maxLength={2000} value={c.evidence??''} onChange={e=>changeCheck(id,{evidence:e.target.value})}/></label>
          <label className="fld2">Origem da comprovação<select aria-label={`${label}: origem`} value={c.strength??''} onChange={e=>changeCheck(id,{strength:e.target.value as DecisionCheck['strength']})}><option value="">Selecione</option><option value="declarada">Declaração</option><option value="documento">Documento ou teste documentado</option><option value="fonte_oficial">Fonte oficial verificada</option></select></label>
          <label className="fld2">Verificado por (função)<input aria-label={`${label}: verificador`} maxLength={120} value={c.verifiedBy??''} onChange={e=>changeCheck(id,{verifiedBy:e.target.value})}/></label>
          <label className="fld2">Data da verificação<input aria-label={`${label}: data`} type="date" value={c.verifiedOn??''} onChange={e=>changeCheck(id,{verifiedOn:e.target.value})}/></label>
          <label className="fld2">O que falta e como resolver<textarea aria-label={`${label}: próxima ação`} rows={2} maxLength={2000} value={c.nextAction??''} onChange={e=>changeCheck(id,{nextAction:e.target.value})}/></label>
          {id==='funding'&&<small>Documente custo, prazo, recursos disponíveis ou comprometidos e contingência. Recursos próprios também contam.</small>}
        </fieldset>;
      })}
    </div>
    <fieldset disabled={readOnly} style={{marginTop:12}}><legend>Propriedade intelectual · registro separado</legend>
      <p>Pedido ou proteção concedida não atende o requisito regulatório.</p>
      <div style={layout}>
        <label className="fld2">Situação da PI<select aria-label="Situação da propriedade intelectual" value={d.intellectualProperty?.status??'unknown'} onChange={e=>changeDecision({intellectualProperty:{...d.intellectualProperty,status:e.target.value as NonNullable<DecisionDetails['intellectualProperty']>['status']}})}>{Object.entries(IP_STATUS).map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label>
        <label className="fld2">Fonte e observações da PI<textarea aria-label="Evidência de propriedade intelectual" maxLength={2000} value={d.intellectualProperty?.evidence??''} onChange={e=>changeDecision({intellectualProperty:{...d.intellectualProperty,evidence:e.target.value}})}/></label>
      </div>
    </fieldset>
    <details data-trl style={{marginTop:12}}><summary style={{cursor:'pointer',fontWeight:600}}>TRL complementar (opcional) · não altera a nota</summary>
      <p>Avalie uma solução, versão e uso específicos. Registre o nível sustentado pelos testes; TRL não comprova regulação ou benefício clínico. <a href="https://nodis3.gsfc.nasa.gov/displayDir.cfm?Internal_ID=N_PR_7123_001D_&page_name=AppendixE" target="_blank" rel="noreferrer">Referência NASA</a>.</p>
      <div style={layout}>
        {([['solution','Solução'],['version','Versão da solução'],['intendedUse','Uso pretendido'],['evidence','Evidência de testes e desempenho'],['assessedBy','Avaliador TRL (função)'],['nextStep','Próximo avanço e teste necessário']] as const).map(([key,label])=><label key={key} className="fld2">{label}<textarea disabled={readOnly} aria-label={label} rows={2} maxLength={['solution','version','assessedBy'].includes(key)?120:2000} value={t?.[key]??''} onChange={e=>changeTrl({[key]:e.target.value})}/></label>)}
        {([['declaredLevel','TRL declarado'],['supportedLevel','TRL sustentado pelas evidências']] as const).map(([key,label])=><label key={key} className="fld2">{label}<input disabled={readOnly} aria-label={label} type="number" min={1} max={9} step={1} value={t?.[key]??''} onChange={e=>changeTrl({[key]:e.target.value===''?null:e.target.valueAsNumber})}/></label>)}
        <label className="fld2">Ambiente dos testes<select disabled={readOnly} aria-label="Ambiente TRL" value={t?.environment??''} onChange={e=>changeTrl({environment:e.target.value as TrlDetails['environment']})}><option value="">Selecione</option><option value="laboratorio">Laboratório</option><option value="relevante">Relevante para o uso pretendido</option><option value="operacional">Operacional</option></select></label>
        <label className="fld2">Data da avaliação TRL<input disabled={readOnly} aria-label="Data TRL" type="date" value={t?.assessedOn??''} onChange={e=>changeTrl({assessedOn:e.target.value})}/></label>
      </div>
      <button type="button" className="btn" disabled={readOnly} onClick={()=>onChange({trl:{}})}>Limpar registro TRL</button>
    </details>
  </details>;
}
