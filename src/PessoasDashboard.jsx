import React,{useEffect,useMemo,useState} from 'react';
import {ArrowRight,CheckCircle2,ClipboardList,Clock3,FileText,KeyRound,MailPlus,RefreshCw,Search,ShieldCheck,UserRoundCheck,Users,UserX} from 'lucide-react';
import {api} from './api.js';
import AccessManager from './AccessManager.jsx';
import RegistrationReview from './RegistrationReview.jsx';
import {peopleSummary} from '../shared/people-projection.mjs';

const sections=[
 ['people','Pessoas e convites',Users,'account.read'],
 ['invites','Novo convite',MailPlus,'invitation.create'],
 ['grants','Editar permissões',KeyRound,'role.grant'],
 ['requests','Solicitações de acesso',ClipboardList,'superadmin.manage'],
 ['teams','Equipes e vínculos',UserRoundCheck,'team.manage'],
 ['audit','Histórico e auditoria',ShieldCheck,'audit.read'],
];
const statusOf=item=>item.activationPending?'Aguardando aprovação':item.active?'Ativa':item.state==='SUSPENDED'?'Suspensa':item.state==='DISABLED'?'Desativada':'Sem acesso ativo';
const stamp=value=>{const d=new Date(value||'');return Number.isNaN(d.getTime())?'Não informado':d.toLocaleDateString('pt-BR');};
export default function PessoasDashboard({session,onRefresh}) {
 const [tab,setTab]=useState('people');
 const [records,setRecords]=useState({accounts:[],invitations:[],teams:[]});
 const [error,setError]=useState('');
 const [loading,setLoading]=useState(false);
 const [query,setQuery]=useState('');
 const [revision,setRevision]=useState(0);
 const [focusName,setFocusName]=useState('');
 const rights=useMemo(()=>new Set((session.capabilities||[]).filter(c=>c.context==='INTERNAL').map(c=>c.action)),[session.capabilities]);
 const tabs=sections.filter(([id, , ,permission])=>id==='grants' ? ['role.grant','account.status','account.sessions.revoke'].some(right=>rights.has(right)) : rights.has(permission));
 const view=tabs.some(([id])=>id===tab)?tab:tabs[0]?.[0];
 const can=key=>rights.has(key);
 useEffect(()=>{
   let active=true;
   setError('');
   setLoading(true);
   const queries=[
     [can('account.read'),'accounts','/identity/accounts?limit=100'],
     [can('invitation.create'),'invitations','/identity/invitations'],
     [can('team.manage'),'teams','/identity/teams'],
   ].filter(([ok])=>ok);
   Promise.allSettled(queries.map(async([,key,url])=>({key,items:(await api(url)).items||[]}))).then(results=>{
     if(!active)return;
     const next={accounts:[],invitations:[],teams:[]};
     for(const r of results)if(r.status==='fulfilled')next[r.value.key]=r.value.items;
     setRecords(next);
     const bad=results.find(r=>r.status==='rejected');
     if(bad)setError(bad.reason?.message||'Não foi possível carregar todos os recursos autorizados.');
   }).finally(()=>{if(active)setLoading(false);});
   return ()=>{active=false;};
 },[revision,session.authorizationVersion,rights]);
 const summary=peopleSummary(records.accounts,records.invitations);
 const found=records.accounts.filter(u=>[u.name,u.login,u.teams?.map(t=>t.name).join(' ')].some(v=>String(v||'').toLocaleLowerCase('pt-BR').includes(query.toLocaleLowerCase('pt-BR'))));
 const manage=['invites','grants','teams','audit'].includes(view);
 return <section className="adtis-pessoas" aria-label="Gestão de Pessoas">
   <header className="adtis-pessoas-heading"><div><span>GOVERNANÇA DE ACESSOS</span><h2>Pessoas, convites e permissões</h2><p>Convites, permissões, equipes e solicitações em um único fluxo. Contas pendentes continuam sem acesso.</p></div>
     <button className="button secondary" type="button" onClick={()=>setRevision(v=>v+1)} disabled={loading}><RefreshCw size={17}/> Atualizar</button></header>
   {error&&<p className="adtis-pessoas-error" role="alert">{error}</p>}
   <div className="adtis-pessoas-stats">
     {[
       ['Contas na consulta',summary.accounts,Users,'Até 100 registros acessíveis'],
       ['Contas ativas',summary.active,CheckCircle2,'Acesso liberado'],
       ['Aguardando aprovação',summary.pending,Clock3,'Sem acesso à plataforma'],
       ['Convites em aberto',summary.invitationsPending,MailPlus,'Ainda não consumidos'],
     ].map(([label,value,Icon,description])=><article key={label}><span><Icon size={18}/>{label}</span><strong>{value}</strong><small>{description}</small></article>)}
   </div>
   <nav className="adtis-pessoas-tabs" role="tablist" aria-label="Áreas da gestão de pessoas">
     {tabs.map(([id,label,Icon])=><button type="button" key={id} role="tab" aria-selected={view===id} className={view===id?'active':''} onClick={()=>{setFocusName('');setTab(id);}}><Icon size={16}/>{label}</button>)}
   </nav>
   {loading&&<p role="status" className="adtis-pessoas-note">Consultando identidade e acessos autorizados...</p>}
   {view==='people'&&<div className="adtis-pessoas-card">
     <div className="adtis-pessoas-card-head"><div><h3>Pessoas e convites</h3><p>Contas vinculadas ao ambiente e situação de acesso confirmada pelo servidor.</p></div>{can('invitation.create')&&<button type="button" className="button primary" onClick={()=>setTab('invites')}><MailPlus size={16}/> Novo convite</button>}</div>
     <div className="adtis-pessoas-search"><Search size={18}/><input value={query} onChange={e=>setQuery(e.target.value)} aria-label="Pesquisar pessoas e convites" placeholder="Buscar nome, e-mail ou equipe..."/><span>{found.length} pessoa(s)</span></div>
     <div className="adtis-pessoas-table"><table><thead><tr><th>Nome e identificação</th><th>Situação de acesso</th><th>Equipe</th><th>Última entrada</th><th>Gerenciamento</th></tr></thead><tbody>
      {found.map(u=><tr key={u.id}><td><strong>{u.name}</strong><small>{u.login||u.id}</small></td>
        <td><span className={'adtis-pessoas-tag '+(u.activationPending?'pending':u.active?'active':'disabled')}>{statusOf(u)}</span></td><td>{u.teams?.map(t=>t.name).join(', ')||'Não definida'}</td><td>{stamp(u.lastAccessAt)}</td>
        <td>{(can('account.status')||can('role.grant'))?<button className="adtis-pessoas-edit" onClick={()=>{setFocusName(u.name);setTab('grants');}}>Administrar <ArrowRight size={16}/></button>:<span>Somente leitura</span>}</td>
      </tr>)}</tbody></table></div>
     {!found.length&&<p className="adtis-pessoas-note">{query?'Nenhuma pessoa corresponde aos filtros.':'Nenhuma conta autorizada para este perfil.'}</p>}
     {records.invitations.length>0&&<div className="adtis-pessoas-invites"><h4>Convites e ativações</h4><div>{records.invitations.slice(0,12).map(i=><div key={i.id}><span><strong>{i.template?.fullName||i.login}</strong><small>{i.login}</small></span><span className={'adtis-pessoas-tag '+(i.consumed_at?'active':'pending')}>{i.consumed_at?'Consumido':i.revoked_at?'Revogado':Date.parse(i.expires_at)<Date.now()?'Expirado':'Pendente'}</span></div>)}</div></div>}
   </div>}
   {view==='requests'&&<div className="adtis-pessoas-card"><div className="adtis-pessoas-card-head"><div><h3>Solicitações de acesso</h3><p>Aprovação de cadastro não libera permissões. Faça a concessão posteriormente.</p></div></div><RegistrationReview session={session} onChange={async()=>{setRevision(v=>v+1);await onRefresh?.();}}/></div>}
   {manage&&<div className="adtis-pessoas-card adtis-pessoas-manage">
     <div className="adtis-pessoas-card-head"><div><h3>{sections.find(x=>x[0]===view)?.[1]}</h3><p>{focusName?'Localize '+focusName+' abaixo para aplicar a administração autorizada.':'Operações completas preservadas, incluindo reautenticação, grupos, escopos e auditoria.'}</p></div></div>
     <AccessManager key={session.authorizationVersion} session={session} onRefresh={async()=>{setRevision(v=>v+1);await onRefresh?.();}}/>
   </div>}
 </section>;
}
