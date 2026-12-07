import { dataHora, num, pct, relativo, setorCidade } from '../utils/formato';
import { Avatar, Barra, Situacao, Trilha } from './ui';

/** Cartão de uma empresa em acompanhamento: nota, situação, metas, tarefas, próxima reunião e documentos. */
export default function CartaoEmpresa({ l, onAbrir }) {
  const { e, resultado: r, resumo: s, situacao } = l;
  return (
    <article className="emp card">
      <header className="emp-h">
        <Avatar nome={e.name} />
        <div className="emp-n">
          <h3>{e.name}</h3>
          <p>{setorCidade(e) || 'Setor não informado'}</p>
        </div>
        <div className="emp-nota" title="Nota DISEC publicada">
          <b>{r?.nota === null || r?.nota === undefined ? '—' : num(r.nota)}</b><small>/100</small>
        </div>
      </header>
      <div className="emp-tags"><Trilha nome={r?.trilha} /><Situacao s={situacao} /></div>
      {s?.planos ? (
        <>
          <div className="emp-meta">
            <div className="emp-ml"><span>{s.plano ? s.plano.title : 'Nenhum plano ativo'}</span><b>{pct(s.progresso)}</b></div>
            <Barra valor={s.progresso} rotulo={`Progresso das metas de ${e.name}`} />
            <small>{s.metas.length ? `${s.metas.length} meta(s) no plano` : s.plano ? 'Plano sem metas' : 'Crie um plano para registrar metas'}</small>
          </div>
          <dl className="emp-dl">
            <div><dt>Tarefas</dt><dd>{s.abertas} aberta(s){s.atrasadas ? <em> · {s.atrasadas} atrasada(s)</em> : ''}</dd></div>
            <div><dt>Próxima reunião</dt><dd>{s.proximaReuniao ? <>{dataHora(s.proximaReuniao.starts_at)} <small>{relativo(s.proximaReuniao.starts_at)}</small></> : 'Nenhuma agendada'}</dd></div>
            <div><dt>Documentos</dt><dd>{s.docsPendentes === null ? 'Sem acesso' : s.docsPendentes ? `${s.docsPendentes} pendente(s)` : 'Nada pendente'}</dd></div>
          </dl>
        </>
      ) : (
        <p className="emp-sem">Sua conta não tem acesso ao plano de acompanhamento desta empresa.</p>
      )}
      <footer className="emp-f">
        <span>Responsável: <b>{e.responsible || e.assignedName || 'não atribuído'}</b></span>
        <button type="button" className="btn" data-abrir={e.id} onClick={() => onAbrir(e.id)} aria-label={`Abrir acompanhamento de ${e.name}`}>Abrir</button>
      </footer>
    </article>
  );
}
