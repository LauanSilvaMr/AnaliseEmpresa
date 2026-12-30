import { useState, type ReactElement } from 'react';
import type { MetodoDisec } from '../../../../shared/disec-method.mjs';
import { metodoVersao2026123 } from '../../../../shared/disec-metodo-2026-12-3.mjs';
import { calibrationError, type Calibration } from '../../../../shared/disec-decision-policy.mjs';
import type { Method } from './types';

interface Props { base:Method;version:number;editable:boolean;activate:(config:MetodoDisec,reason:string,password:string)=>Promise<void> }

/** Proposta isolada da régua ativa, disponível antes da calibração sem alterar a carteira. */
export function MethodologyProposal({base,version,editable,activate}:Props):ReactElement {
  const [proposal,setProposal]=useState<MetodoDisec|null>(null);
  const [reason,setReason]=useState('');const [password,setPassword]=useState('');
  const [busy,setBusy]=useState(false);const [message,setMessage]=useState('');
  const c=proposal?.calibration??{status:'pending'};
  const error=proposal?calibrationError(proposal):null;
  const update=(patch:Partial<Calibration>)=>setProposal(p=>p?{...p,calibration:{...p.calibration,...patch} as Calibration}:p);
  const download=()=>{
    if(!proposal)return;
    const url=URL.createObjectURL(new Blob([JSON.stringify({baseVersion:version,config:proposal,reason:reason.trim()||'Proposta 2026.12.3 para calibração com casos reais.'},null,2)],{type:'application/json'}));
    const a=document.createElement('a');a.href=url;a.download='adtis-metodologia-2026.12.3-proposta.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  };
  return <section className="card" data-methodology-proposal style={{margin:'16px 0',padding:20}}>
    <h3>Melhorias da metodologia · evidências e condições de avanço</h3>
    <p>13 critérios e mesmos pesos. Regulação separada da PI, recursos para a entrega, requisitos críticos de piloto/parceria e TRL complementar.</p>
    <p>A preparação permite calibrar a proposta e não altera avaliações existentes. A ativação exige casos reais e revisão por dois avaliadores independentes.</p>
    {editable&&<button type="button" className="pr" disabled={busy} onClick={()=>{setProposal(metodoVersao2026123(base as unknown as MetodoDisec));setMessage('Proposta preparada. Baixe a configuração e aplique aos casos reais antes de registrar a calibração.');}}>Preparar melhorias 2026.12.3 para calibração</button>}
    {proposal&&<div data-method-calibration style={{marginTop:16}}>
      <h4>{proposal.name} · proposta sobre a versão {version}</h4>
      <p>Cobertura mínima 70% · revisão 55–65 · validade 12 meses · escala 1–5. A1/A4/A5 com nota 4–5 exigem comprovação documental. Nenhuma pendência crítica pode ser compensada pela média para piloto/parceria.</p>
      <details><summary>O que muda nos critérios</summary><ul>{proposal.criteria.filter(x=>['regulatory','capital'].includes(x.id)).map(x=><li key={x.id}><b>{x.code} · {x.name}:</b> {x.guidance}</li>)}</ul></details>
      <fieldset disabled={busy||!editable} style={{marginTop:12,border:'1px solid #cbd5e1',borderRadius:8,padding:16}}>
        <legend>Registro da calibração de campo</legend>
        <p>Testes de software não contam como casos reais. O relatório deve permitir conferir casos, divergências, tempo e decisões alteradas.</p>
        <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(min(100%,240px),1fr))',gap:12}}>
          {([['caseCount','Casos reais avaliados',10,15],['reviewerCount','Avaliadores independentes',2,20],['averageExtraMinutes','Tempo adicional médio (minutos)',0,30]] as const).map(([key,label,min,max])=><label key={key} style={{display:'grid',gap:4}}>{label}<input aria-label={label} type="number" min={min} max={max} step={key==='averageExtraMinutes'?'any':1} value={c[key]??''} onChange={e=>update({[key]:e.target.value===''?undefined:e.target.valueAsNumber})}/></label>)}
          <label style={{display:'grid',gap:4}}>Relatório da calibração<textarea aria-label="Relatório da calibração" rows={3} maxLength={4000} value={c.report??''} onChange={e=>update({report:e.target.value})}/></label>
          <label style={{display:'grid',gap:4}}>Data da revisão<input aria-label="Data da revisão da calibração" type="date" value={c.reviewedOn??''} onChange={e=>update({reviewedOn:e.target.value})}/></label>
        </div>
        <label style={{display:'flex',alignItems:'center',justifyContent:'flex-start',gap:8,marginTop:12}}><input style={{width:18,height:18,flex:'0 0 18px',margin:0}} type="checkbox" checked={c.independent===true} onChange={e=>update({independent:e.target.checked})}/><span>Avaliações realizadas de forma independente</span></label>
        <label style={{display:'flex',alignItems:'center',justifyContent:'flex-start',gap:8,marginTop:8}}><input style={{width:18,height:18,flex:'0 0 18px',margin:0}} type="checkbox" checked={c.status==='reviewed'} onChange={e=>update({status:e.target.checked?'reviewed':'pending'})}/><span>Calibração concluída e revisada pela equipe</span></label>
      </fieldset>
      <p role="status">{error??'Registro preenchido. Confira o relatório antes de ativar.'}</p>
      <form onSubmit={async e=>{
        e.preventDefault();if(error||busy||!proposal||!editable)return;
        setBusy(true);setMessage('Ativando nova versão…');
        try{await activate(proposal,reason.trim(),password);setMessage('Nova versão ativada para avaliações novas.');setProposal(null);}
        catch(e){setMessage((e as Error).message);}finally{setPassword('');setBusy(false);}
      }}>
        <div style={{display:'grid',gap:8}}>
          <label style={{display:'grid',gap:4}}>Justificativa da ativação<textarea aria-label="Justificativa da nova metodologia" minLength={10} maxLength={2000} required value={reason} onChange={e=>setReason(e.target.value)}/></label>
          <label style={{display:'grid',gap:4}}>Confirme sua senha<input aria-label="Senha para ativar a nova metodologia" type="password" autoComplete="current-password" required value={password} onChange={e=>setPassword(e.target.value)}/></label>
        </div>
        <div style={{display:'flex',gap:8,flexWrap:'wrap',marginTop:12}}>
          <button type="button" disabled={busy} onClick={download}>Baixar proposta para calibração</button>
          <button type="submit" className="pr" disabled={busy||!!error||!editable}>Ativar nova versão</button>
        </div>
      </form>
    </div>}
    <p role="status">{message}</p>
  </section>;
}
