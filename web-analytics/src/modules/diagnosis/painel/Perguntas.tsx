/** Aba "Perguntas": catálogo oficial do formulário no PostgreSQL (questionnaire.manage), no layout do modelo. */
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import type { ContextoDiag } from './contexto';
import { DIMENSOES, ETAPAS, dataHora, lerJson, type PerguntaCatalogo, type VersaoCatalogo } from './formato';

const OPCOES_PADRAO: [string, string][] = [['Opção 1', 'Executar ação recomendada 1.'], ['Opção 2', 'Executar ação recomendada 2.']];

export function Perguntas({ c, aoMudarFormulario }: { c: ContextoDiag; aoMudarFormulario: (ativas: number) => void }) {
  const [lista, setLista] = useState<PerguntaCatalogo[]>([]);
  const [versoes, setVersoes] = useState<VersaoCatalogo[]>([]);
  const [arquivadas, setArquivadas] = useState(false);
  const [editando, setEditando] = useState<PerguntaCatalogo | null>(null);
  const [etapa, setEtapa] = useState<2 | 3 | 4>(2);
  const [dim, setDim] = useState<0 | 1 | 2 | 3 | 4>(0);
  const [tipo, setTipo] = useState<'sn' | 'ck'>('sn');
  const [texto, setTexto] = useState('');
  const [acaoNao, setAcaoNao] = useState('');
  const [tiposAlvo, setTiposAlvo] = useState('');
  const [setoresAlvo, setSetoresAlvo] = useState('');
  const [opcoes, setOpcoes] = useState<[string, string][]>(OPCOES_PADRAO);
  const [salvando, setSalvando] = useState(false);
  const [aviso, setAviso] = useState<{ texto: string; erro: boolean } | null>(null);
  const [erroTexto, setErroTexto] = useState<string | null>(null);
  const [confirmarReset, setConfirmarReset] = useState(false);

  const carregar = useCallback(async () => {
    try {
      const [res, ver] = await Promise.all([
        c.api('/api/analytics/child-questions?includeInactive=1'),
        c.api('/api/analytics/child-questions/versions?limit=15'),
      ]);
      const d: any = await lerJson(res);
      const v: any = await lerJson(ver);
      if (res.ok) setLista(Array.isArray(d?.items) ? d.items : []);
      if (ver.ok) setVersoes(Array.isArray(v?.items) ? v.items : []);
      if (!res.ok) setAviso({ texto: d?.message || 'Não foi possível consultar as perguntas.', erro: true });
    } catch { setAviso({ texto: 'Não foi possível consultar perguntas e versões.', erro: true }); }
  }, [c.api]);
  useEffect(() => { void carregar(); }, [carregar]);

  const ordenadas = [...lista].sort((a, b) => a.sort_order - b.sort_order);
  const ativas = ordenadas.filter((q) => q.active);
  const visiveis = ordenadas.filter((q) => arquivadas || q.active);
  const limpar = () => {
    setEditando(null); setEtapa(2); setDim(0); setTipo('sn'); setTexto(''); setAcaoNao(''); setTiposAlvo(''); setSetoresAlvo(''); setOpcoes(OPCOES_PADRAO); setErroTexto(null);
  };
  const editar = (q: PerguntaCatalogo) => {
    setEditando(q); setEtapa(q.stage); setDim(q.dimension_index); setTipo(q.kind); setTexto(q.prompt); setAcaoNao(q.action_no);
    setTiposAlvo((q.target_types || []).join(', ')); setSetoresAlvo((q.target_sectors || []).join(', '));
    setOpcoes(q.options.length ? q.options.map((p) => [...p] as [string, string]) : [['Opção 1', 'Executar ação recomendada 1.']]);
    setAviso(null); setErroTexto(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };
  const depois = async (msg: string) => {
    setAviso({ texto: msg, erro: false });
    await carregar();
  };
  useEffect(() => { aoMudarFormulario(ativas.length); }, [lista]);
  const executar = async (fn: () => Promise<void>) => {
    setSalvando(true);
    try { await fn(); } catch { setAviso({ texto: 'Falha de rede ao atualizar o catálogo.', erro: true }); } finally { setSalvando(false); }
  };

  const salvar = (e: FormEvent) => {
    e.preventDefault();
    if (texto.trim().length < 3) { setErroTexto('Informe o enunciado (mínimo 3 caracteres).'); return; }
    setErroTexto(null);
    void executar(async () => {
      setAviso(null);
      const payload = {
        sort_order: editando ? editando.sort_order : ativas.length + 1, stage: etapa, dimension_index: dim, kind: tipo, prompt: texto.trim(),
        action_no: tipo === 'sn' ? acaoNao.trim() : '', options: tipo === 'ck' ? opcoes.filter((o) => o[0].trim()) : [],
        target_types: tiposAlvo, target_sectors: setoresAlvo,
      };
      const url = editando ? `/api/analytics/child-questions/${encodeURIComponent(editando.question_id)}` : '/api/analytics/child-questions';
      const res = await c.api(url, { method: editando ? 'PUT' : 'POST', body: JSON.stringify(payload) });
      const d: any = await lerJson(res);
      if (!res.ok) { setAviso({ texto: d?.message || 'Não foi possível salvar a pergunta.', erro: true }); return; }
      const msg = editando ? 'Pergunta atualizada no PostgreSQL ✓' : 'Nova pergunta criada no PostgreSQL ✓';
      limpar();
      await depois(msg);
    });
  };
  const alternar = (q: PerguntaCatalogo) => void executar(async () => {
    const url = `/api/analytics/child-questions/${encodeURIComponent(q.question_id)}`;
    const res = q.active ? await c.api(url, { method: 'DELETE' }) : await c.api(url, { method: 'PUT', body: JSON.stringify({ active: true }) });
    if (res.ok) await depois(q.active ? 'Pergunta arquivada ✓' : 'Pergunta reativada ✓');
    else setAviso({ texto: 'Não foi possível alterar a pergunta.', erro: true });
  });
  const duplicar = (q: PerguntaCatalogo) => void executar(async () => {
    const res = await c.api('/api/analytics/child-questions', {
      method: 'POST',
      body: JSON.stringify({ sort_order: q.sort_order + 1, stage: q.stage, dimension_index: q.dimension_index, kind: q.kind, prompt: `${q.prompt} (cópia)`.slice(0, 350), action_no: q.action_no, options: q.options }),
    });
    if (res.ok) await depois('Pergunta duplicada com sucesso ✓');
    else setAviso({ texto: 'Não foi possível duplicar a pergunta.', erro: true });
  });
  const mover = (q: PerguntaCatalogo, delta: -1 | 1) => {
    const irmas = visiveis.filter((x) => x.stage === q.stage);
    const troca = irmas[irmas.findIndex((x) => x.question_id === q.question_id) + delta];
    if (!troca) return;
    void executar(async () => {
      const a = troca.sort_order === q.sort_order ? q.sort_order + delta : troca.sort_order;
      await Promise.all([
        c.api(`/api/analytics/child-questions/${encodeURIComponent(q.question_id)}`, { method: 'PUT', body: JSON.stringify({ sort_order: Math.max(1, a) }) }),
        c.api(`/api/analytics/child-questions/${encodeURIComponent(troca.question_id)}`, { method: 'PUT', body: JSON.stringify({ sort_order: Math.max(1, q.sort_order) }) }),
      ]);
      await carregar();
    });
  };
  const restaurar = () => void executar(async () => {
    setConfirmarReset(false);
    const res = await c.api('/api/analytics/child-questions/reset', { method: 'POST' });
    if (res.ok) { limpar(); await depois('16 perguntas oficiais restauradas no PostgreSQL ✓'); }
    else setAviso({ texto: 'Não foi possível restaurar o catálogo oficial.', erro: true });
  });

  const nSn = ativas.filter((q) => q.kind === 'sn').length;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {aviso && <div className={`notice ${aviso.erro ? 'err' : 'ok'}`} role="status">{aviso.texto}</div>}
      <div className="pq">
        <section className="card" aria-label="Formulário de pergunta">
          <div className="between">
            <div><h2>{editando ? `Editar pergunta #${editando.sort_order}` : 'Nova pergunta'}</h2><p className="sub">Cada alteração gera uma nova versão do catálogo.</p></div>
            {editando && <button type="button" className="btn ghost sm" onClick={limpar}>Cancelar</button>}
          </div>
          <form onSubmit={salvar} style={{ display: 'flex', flexDirection: 'column', gap: 12 }} noValidate>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3,minmax(0,1fr))', gap: 10 }}>
              <label className="f">Etapa<select className="in" value={etapa} onChange={(e) => setEtapa(Number(e.target.value) as 2 | 3 | 4)}>{[2, 3, 4].map((k) => <option key={k} value={k}>Etapa {k}</option>)}</select></label>
              <label className="f">Tipo<select className="in" value={tipo} onChange={(e) => setTipo(e.target.value as 'sn' | 'ck')}><option value="sn">Sim / Não</option><option value="ck">Múltipla escolha</option></select></label>
              <label className="f">Dimensão<select className="in" value={dim} onChange={(e) => setDim(Number(e.target.value) as 0 | 1 | 2 | 3 | 4)}>{DIMENSOES.map((d, i) => <option key={d.n} value={i}>{d.n.split(' ')[0]}</option>)}</select></label>
            </div>
            <label className="f">Enunciado
              <textarea className={`in${erroTexto ? ' err' : ''}`} rows={3} maxLength={350} value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Ex.: A organização acompanha indicadores mensais de satisfação?" />
              {erroTexto && <span className="ferr">{erroTexto}</span>}
            </label>
            {tipo === 'sn' ? (
              <label className="f">Ação recomendada (se responder Não)<textarea className="in" rows={2} value={acaoNao} onChange={(e) => setAcaoNao(e.target.value)} placeholder="Ex.: Defina uma pesquisa mensal simples de satisfação." /></label>
            ) : (
              <fieldset style={{ margin: 0, border: '1px solid var(--line)', borderRadius: 10, padding: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
                <legend style={{ fontSize: 12, fontWeight: 600, color: 'var(--muted)', padding: '0 4px' }}>Opções e ação se não marcada</legend>
                {opcoes.map((o, i) => (
                  <div key={i} style={{ display: 'grid', gridTemplateColumns: 'minmax(0,2fr) minmax(0,3fr) 32px', gap: 6 }}>
                    <input className="in" aria-label={`Opção ${i + 1}`} placeholder={`Opção ${i + 1}`} value={o[0]} onChange={(e) => setOpcoes(opcoes.map((x, j) => (j === i ? [e.target.value, x[1]] : x)))} />
                    <input className="in" aria-label={`Ação da opção ${i + 1}`} placeholder="Ação recomendada" value={o[1]} onChange={(e) => setOpcoes(opcoes.map((x, j) => (j === i ? [x[0], e.target.value] : x)))} />
                    <button type="button" className="btn danger sm" style={{ height: 36 }} aria-label="Remover opção" disabled={opcoes.length <= 1} onClick={() => setOpcoes(opcoes.filter((_, j) => j !== i))}>×</button>
                  </div>
                ))}
                <button type="button" className="btn sm" style={{ alignSelf: 'flex-start' }} onClick={() => setOpcoes([...opcoes, [`Opção ${opcoes.length + 1}`, '']])}>+ Opção</button>
              </fieldset>
            )}
            <div className="g2">
              <label className="f">Tipos alvo (opcional)<input className="in" value={tiposAlvo} onChange={(e) => setTiposAlvo(e.target.value)} placeholder="Startup, ONG ou OSC" /></label>
              <label className="f">Setores alvo (opcional)<input className="in" value={setoresAlvo} onChange={(e) => setSetoresAlvo(e.target.value)} placeholder="Tecnologia, Saúde" /></label>
            </div>
            <div className="between" style={{ borderTop: '1px solid var(--line)', paddingTop: 14 }}>
              {!confirmarReset
                ? <button type="button" className="btn danger" disabled={salvando} onClick={() => setConfirmarReset(true)}>Restaurar 16 padrão</button>
                : <span className="row" style={{ gap: 6 }}><button type="button" className="btn danger fill sm" onClick={restaurar}>Confirmar restauração</button><button type="button" className="btn sm" onClick={() => setConfirmarReset(false)}>Cancelar</button></span>}
              <button className="btn pri" type="submit" disabled={salvando}>{editando ? 'Salvar alterações' : 'Criar pergunta'}</button>
            </div>
          </form>
          <div style={{ background: 'var(--soft)', borderRadius: 10, padding: '12px 14px', display: 'flex', flexDirection: 'column', gap: 8 }}>
            <span style={{ fontSize: 11, fontWeight: 700, letterSpacing: '.06em', color: 'var(--muted)' }}>HISTÓRICO DE VERSÕES</span>
            {versoes.length ? versoes.slice(0, 6).map((v) => (
              <div key={v.version_id}><div style={{ fontSize: 13, fontWeight: 600 }}>v{v.version_number} · {v.change_summary}</div><div style={{ fontSize: 12, color: 'var(--muted)' }}>{v.actor_email} · {dataHora(v.created_at)}</div></div>
            )) : <div style={{ fontSize: 12, color: 'var(--muted)' }}>Nenhuma versão registrada.</div>}
          </div>
        </section>

        <section className="card" aria-label="Catálogo">
          <div className="between">
            <div><h2>Catálogo de perguntas</h2><p className="sub">{ativas.length} ativas · {nSn} Sim/Não · {ativas.length - nSn} múltipla escolha{lista.length - ativas.length ? ` · ${lista.length - ativas.length} arquivada(s)` : ''}</p></div>
            <label className="row" style={{ fontSize: 13, color: 'var(--muted)' }}><input type="checkbox" checked={arquivadas} onChange={(e) => setArquivadas(e.target.checked)} style={{ width: 16, height: 16, accentColor: '#14574B' }} />Mostrar arquivadas</label>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            {DIMENSOES.map((d, i) => {
              const n = ativas.filter((q) => q.dimension_index === i).length;
              return <div key={d.n} style={{ flex: Math.max(n, 0.3), display: 'flex', flexDirection: 'column', gap: 4, minWidth: 0 }}><span style={{ height: 8, borderRadius: 3, background: d.c }} /><span style={{ fontSize: 11, color: 'var(--muted)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{d.n.split(' ')[0]} {n}</span></div>;
            })}
          </div>
          {[2, 3, 4].map((s) => {
            const qs = visiveis.filter((q) => q.stage === s);
            return (
              <div key={s}>
                <div className="row" style={{ paddingBottom: 8, borderBottom: '1px solid var(--line)' }}><h3>Etapa {s} · {ETAPAS[s - 1]}</h3><span style={{ fontSize: 12, color: 'var(--muted)' }}>{qs.length} perguntas</span></div>
                {qs.length ? qs.map((q, i) => {
                  const dm = DIMENSOES[q.dimension_index];
                  return (
                    <div className={`qr${q.active ? '' : ' arch'}`} key={q.question_id}>
                      <div style={{ display: 'flex', gap: 12, minWidth: 0 }}>
                        <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--muted)', minWidth: 26, paddingTop: 2 }}>#{q.sort_order}</span>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 6, minWidth: 0 }}>
                          <span style={{ fontWeight: 600 }}>{q.prompt}</span>
                          <div className="row" style={{ gap: 6 }}>
                            <span className="tag" style={{ background: dm?.bg, color: dm?.fg }}>{dm?.n}</span>
                            <span className="tag" style={{ background: '#F1F5F3', color: '#60756F' }}>{q.kind === 'ck' ? `Múltipla escolha (${q.options.length})` : 'Sim / Não'}</span>
                            {!q.active && <span className="tag" style={{ background: '#FBEEEE', color: '#A34444' }}>Arquivada</span>}
                          </div>
                        </div>
                      </div>
                      <div className="row" style={{ gap: 4, justifyContent: 'flex-end' }}>
                        <button type="button" className="btn sm" aria-label={`Mover pergunta ${q.sort_order} para cima`} disabled={salvando || i === 0} onClick={() => mover(q, -1)}>↑</button>
                        <button type="button" className="btn sm" aria-label={`Mover pergunta ${q.sort_order} para baixo`} disabled={salvando || i === qs.length - 1} onClick={() => mover(q, 1)}>↓</button>
                        <button type="button" className="btn ghost sm" disabled={salvando} onClick={() => duplicar(q)}>Duplicar</button>
                        <button type="button" className="btn sm" disabled={salvando} onClick={() => editar(q)}>Editar</button>
                        <button type="button" className="btn ghost sm" style={{ color: q.active ? 'var(--red-ink)' : 'var(--g700)' }} disabled={salvando} onClick={() => alternar(q)}>{q.active ? 'Arquivar' : 'Reativar'}</button>
                      </div>
                    </div>
                  );
                }) : <div className="empty" style={{ marginTop: 8 }}>Nenhuma pergunta nesta etapa.</div>}
              </div>
            );
          })}
        </section>
      </div>
    </div>
  );
}
