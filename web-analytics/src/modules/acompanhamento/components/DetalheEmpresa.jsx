import { useEffect, useRef } from 'react';
import { DOCUMENTO, META, REUNIAO, TAREFA, linhaDoTempo, progressoMeta } from '../utils/dados';
import { data, dataHora, num, pct, relativo, setorCidade } from '../utils/formato';
import { Avatar, Barra, Situacao, Trilha, Vazio } from './ui';

const PILARES = [['maturidade', 'Maturidade', '#14574B'], ['alinhamento', 'Alinhamento', '#0B73A8'], ['prontidao', 'Prontidão', '#7C3AED']];
const COR_TAREFA = { OPEN: '#64748B', DOING: '#0B73A8', WAITING_EVIDENCE: '#D97706', REVIEW: '#7C3AED', DONE: '#2F9B83', CANCELLED: '#94A3B8' };
const COR_DOC = { REQUESTED: '#D97706', SENT: '#0B73A8', REVIEWING: '#7C3AED', APPROVED: '#2F9B83', REJECTED: '#E5484D', CORRECTION: '#E5484D', UNLINKED: '#94A3B8' };
const SITUACAO_AVAL = { PUBLISHED: 'Publicada', OFFICIAL: 'Aprovada', PRELIMINARY: 'Concluída', IN_REVIEW: 'Em revisão', INCOMPLETE: 'Rascunho', PENDING: 'Pendente', NOT_EVALUATED: 'Sem avaliação' };
const Estado = ({ rotulo, cor }) => <span className="est" style={{ '--c': cor }}>{rotulo}</span>;

/**
 * Página de uma empresa em acompanhamento: resultado DISEC, plano e metas, tarefas, reuniões, documentos e
 * linha do tempo. Só leitura; as operações continuam na gestão completa (link no topo).
 */
export default function DetalheEmpresa({ l, timeline, evolucao, onVoltar }) {
  const { e, resultado: r, resumo: s, situacao } = l;
  const titulo = useRef(null);
  useEffect(() => { titulo.current?.focus(); }, [e.id]);
  const tarefas = [...(s?.tarefas || [])].sort((a, b) => Number(a.state === 'DONE' || a.state === 'CANCELLED') - Number(b.state === 'DONE' || b.state === 'CANCELLED') || Date.parse(a.due_at || '9999') - Date.parse(b.due_at || '9999'));
  const reunioes = [...(s?.reunioes || [])].sort((a, b) => Date.parse(b.starts_at) - Date.parse(a.starts_at));
  // undefined = carregando; null = sem acesso/erro (mostra só o que os planos já trazem, se houver).
  const eventos = timeline === undefined ? undefined : (timeline === null && !s?.planos) ? null : linhaDoTempo(timeline, s?.planos).slice(0, 12);
  const gestao = '/pages/acompanhamento-360.html#empresa/' + encodeURIComponent('CAD-' + e.id);
  return (
    <div className="det">
      <div className="det-bar">
        <button type="button" className="voltar" onClick={onVoltar}>‹ Voltar para empresas</button>
        <span className="lnks">
          <a className="lnk" href={'/#dash-geral?empresa=' + encodeURIComponent(e.id)} target="_top">Perfil da empresa ↗</a>
          {e.analysisId && <a className="lnk" href={'/#central-analise?empresa=' + encodeURIComponent(e.id)} target="_top">Análise na Central ↗</a>}
          <a className="lnk" href={gestao} target="_top">Gestão completa do acompanhamento ↗</a>
        </span>
      </div>

      <section className="det-h card">
        <Avatar nome={e.name} grande />
        <div className="det-n">
          <h2 ref={titulo} tabIndex={-1}>{e.name}</h2>
          <p>{setorCidade(e) || 'Setor não informado'} · Responsável: {e.responsible || e.assignedName || 'não atribuído'}</p>
          <div className="emp-tags"><Trilha nome={r?.trilha} /><Situacao s={situacao} />{r?.publicadoEm && <span className="muted">Resultado publicado em {data(r.publicadoEm)}</span>}</div>
        </div>
        <div className="det-nota">
          <b>{r?.nota === null || r?.nota === undefined ? '—' : num(r.nota)}</b><small>nota DISEC</small>
        </div>
        <div className="det-pil">
          {PILARES.map(([k, rot, cor]) => (
            <div key={k}>
              <span>{rot}<b>{r?.pilares[k] === null || r?.pilares[k] === undefined ? '—' : num(r.pilares[k])}</b></span>
              <Barra valor={r?.pilares[k] === null || r?.pilares[k] === undefined ? null : r.pilares[k] / 100} cor={cor} rotulo={`${rot} de ${e.name}`} />
            </div>
          ))}
        </div>
      </section>

      {!s?.planos ? (
        <section className="card pad"><Vazio titulo="Sem acesso ao plano de acompanhamento">Sua conta não tem permissão para ler planos, tarefas e reuniões desta empresa.</Vazio></section>
      ) : (
        <div className="det-grid">
          <section className="card pad plano" aria-labelledby="ac-plano">
            <h3 id="ac-plano" className="sec-t">Plano de desenvolvimento</h3>
            {s.plano ? (
              <>
                <p className="pl-t">{s.plano.title}</p>
                {(s.plano.objectives || s.plano.reason) && <p className="muted">{s.plano.objectives || s.plano.reason}</p>}
                <div className="pl-info">
                  {s.plano.route && <span>Trilha do plano: <b>{s.plano.route}</b></span>}
                  <span>Próxima avaliação: <b>{data(s.plano.next_evaluation_at)}</b></span>
                  <span>Progresso das metas: <b>{pct(s.progresso)}</b></span>
                </div>
                <h4 className="sub-h">Metas</h4>
                {s.metas.length ? (
                  <ul className="metas">
                    {s.metas.map((g) => {
                      const p = progressoMeta(g);
                      return (
                        <li key={g.id}>
                          <div className="mt-l"><span>{g.title}</span><b>{pct(p)}</b></div>
                          <Barra valor={p} rotulo={`Progresso da meta ${g.title}`} cor={g.state === 'COMPLETED' ? '#2F9B83' : '#14574B'} />
                          <small>{g.indicator ? `${g.indicator}: ` : ''}{g.current_value ?? '—'} de {g.target ?? '—'} {g.unit || ''} · {META[g.state] || g.state}{g.due_at ? ` · prazo ${data(g.due_at)}` : ''}</small>
                        </li>
                      );
                    })}
                  </ul>
                ) : <Vazio titulo="Nenhuma meta registrada">As metas do plano aparecem aqui com o progresso de cada uma.</Vazio>}
              </>
            ) : <Vazio titulo="Nenhum plano ativo">Crie o plano de desenvolvimento na gestão completa do acompanhamento.</Vazio>}
          </section>

          <section className="card pad" aria-labelledby="ac-tarefas">
            <h3 id="ac-tarefas" className="sec-t">Tarefas <em>{s.abertas} aberta(s){s.atrasadas ? ` · ${s.atrasadas} atrasada(s)` : ''}</em></h3>
            {tarefas.length ? (
              <ul className="itens">
                {tarefas.slice(0, 10).map((t) => {
                  const atrasada = t.overdue === true && t.state !== 'DONE' && t.state !== 'CANCELLED';
                  return (
                    <li key={t.id} className={atrasada ? 'atr' : ''}>
                      <div><b>{t.title}</b><small>{t.due_at ? `Prazo ${data(t.due_at)}${atrasada ? ' · atrasada' : ''}` : 'Sem prazo'}</small></div>
                      <Estado rotulo={TAREFA[t.state] || t.state} cor={atrasada ? '#E5484D' : COR_TAREFA[t.state]} />
                    </li>
                  );
                })}
              </ul>
            ) : <Vazio titulo="Nenhuma tarefa registrada" />}
            {tarefas.length > 10 && <p className="muted mais">+ {tarefas.length - 10} tarefa(s) na gestão completa</p>}
          </section>

          <section className="card pad" aria-labelledby="ac-reunioes">
            <h3 id="ac-reunioes" className="sec-t">Reuniões e mentorias</h3>
            {reunioes.length ? (
              <ul className="itens">
                {reunioes.slice(0, 6).map((m) => (
                  <li key={m.id}>
                    <div><b>{m.title}</b><small>{dataHora(m.starts_at)} · {relativo(m.starts_at)}{m.mentor_name ? ` · ${m.mentor_name}` : ''}</small></div>
                    <Estado rotulo={REUNIAO[m.state] || m.state} cor={m.state === 'COMPLETED' ? '#2F9B83' : m.state === 'CANCELLED' ? '#94A3B8' : '#7C3AED'} />
                  </li>
                ))}
              </ul>
            ) : <Vazio titulo="Nenhuma reunião registrada" />}
          </section>

          <section className="card pad" aria-labelledby="ac-docs">
            <h3 id="ac-docs" className="sec-t">Documentos</h3>
            {s.documentos === null ? <Vazio titulo="Sem acesso aos documentos" /> : s.documentos.length ? (
              <ul className="itens">
                {s.documentos.slice(0, 8).map((d) => (
                  <li key={d.id}>
                    <div><b>{d.title}</b><small>Solicitado em {data(d.created_at)}{d.due_at ? ` · prazo ${data(d.due_at)}` : ''}</small></div>
                    <Estado rotulo={DOCUMENTO[d.state] || d.state} cor={COR_DOC[d.state]} />
                  </li>
                ))}
              </ul>
            ) : <Vazio titulo="Nenhum documento solicitado" />}
          </section>

          <section className="card pad tempo" aria-labelledby="ac-evolucao">
            <h3 id="ac-evolucao" className="sec-t">Evolução entre avaliações <em>variação só entre avaliações da mesma versão da metodologia</em></h3>
            {evolucao === undefined ? <p className="muted" role="status">Carregando avaliações…</p>
              : evolucao === null ? <Vazio titulo="Histórico de avaliações indisponível">Sua conta não tem acesso aos relatórios DISEC desta empresa.</Vazio>
                : evolucao.length ? (
                  <table className="evo">
                    <thead><tr><th scope="col">Avaliação</th><th scope="col">Metodologia</th><th scope="col">Situação</th><th scope="col">Nota</th><th scope="col">Variação</th></tr></thead>
                    <tbody>
                      {[...evolucao].reverse().map((a) => (
                        <tr key={a.evaluationId}>
                          <td>{data(a.publicationAt || a.approvalAt || a.createdAt)}</td>
                          <td>v{a.methodVersion}</td>
                          <td>{SITUACAO_AVAL[a.resultStatus] || a.resultStatus}</td>
                          <td><b>{a.score === null || a.score === undefined ? '—' : num(a.score)}</b>{a.route ? <small> · {a.route}</small> : null}</td>
                          <td>{a.scoreDelta === null || a.scoreDelta === undefined ? <span className="muted">{a.resultStatus === 'PUBLISHED' ? 'primeira desta versão' : '—'}</span> : <b className={a.scoreDelta >= 0 ? 'up' : 'down'}>{a.scoreDelta >= 0 ? '▲ +' : '▼ '}{num(a.scoreDelta)}</b>}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                ) : <Vazio titulo="Nenhuma avaliação registrada" />}
          </section>

          <section className="card pad tempo" aria-labelledby="ac-tempo">
            <h3 id="ac-tempo" className="sec-t">Linha do tempo</h3>
            {eventos === undefined ? <p className="muted" role="status">Carregando histórico…</p>
              : eventos === null ? <Vazio titulo="Histórico indisponível" />
                : eventos.length ? (
                  <ol className="tl">
                    {eventos.map((x) => (
                      <li key={x.id}><time dateTime={x.em}>{data(x.em)}</time><div><b>{x.titulo}{x.estado ? ` · ${x.estado}` : ''}</b>{x.detalhe && <small>{x.detalhe}</small>}</div></li>
                    ))}
                  </ol>
                ) : <Vazio titulo="Nenhum evento registrado" />}
          </section>
        </div>
      )}
    </div>
  );
}
