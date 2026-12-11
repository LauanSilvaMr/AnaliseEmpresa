/**
 * Seções de captação no layout do modelo: funil "Empresas no sistema", "Por trilha" e a
 * Central "Inteligência de Captação". Valores vêm da analítica, das oportunidades e da
 * pontuação do servidor; sem dado no servidor, o parâmetro aparece zerado ou com "—".
 */
import { useMemo, useState, type CSSProperties } from 'react';
import { ChildAnalyticsReport } from '../ChildAnalyticsReport';
import type { ContextoDiag } from './contexto';
import { Banner, Vazio } from './Graficos';
import {
  FATORES, TRILHAS, TR_C, TR_REGRA, VERT_C, VERT_S, buscaLinha, normalizar, percEtapas,
  type Linha, type Trilha,
} from './dadosCaptacao';
import { ELEG_TXT, FSYM, GRUPOS_CAP, GRUPO_CAP_IDX, ORDEM_FILTROS, REGRAS_VERSAO, type Situacao } from './regrasElegibilidade';
import { MaturidadePill } from './PlanoLead';
import { GtsBtn, fstyle } from './Elegibilidade';
import { chaveDiag, ha, num, pct, progressoDiag, telefone } from './formato';

/* ---------- peças visuais do modelo ---------- */
export const VTag = ({ v }: { v?: string | null }) => (
  <span className="vtag" style={{ background: v && VERT_C[v] ? VERT_C[v] : '#8593A6' }}>{v ? VERT_S[v] ?? v : 'Sem vertical'}</span>
);
export const TrPill = ({ t }: { t: Trilha | null }) => (
  <span className="trl" style={{ background: t ? TR_C[t] : '#8593A6' }}>{t ?? 'Sem trilha'}</span>
);
export const Seg5 = ({ etapa, cor }: { etapa: number; cor: string }) => (
  <div className="seg5" style={{ '--c': cor } as CSSProperties}>{[1, 2, 3, 4, 5].map((k) => <i key={k} className={k <= etapa ? 'on' : ''} />)}</div>
);
export const contato = (l: Linha) => [l.p?.email, telefone(l.p?.telefone)].filter(Boolean).join(' · ');

const chipTr = (t: string) => ({ '--tc': (TR_C as Record<string, string>)[t] ?? '#0E3A34' } as CSSProperties);

/* ---------- Empresas no sistema · funil de encaminhamento (Visão analítica) ---------- */
export function GtsSecao({ c }: { c: ContextoDiag }) {
  const L = c.linhas, conc = L.filter((l) => l.concluido);
  const etapas: Array<[string, number, string]> = [
    ['Inscrições no formulário', L.length, '#0E3A34'],
    ['Formulário concluído', conc.length, '#0284C7'],
    ['Potencialmente elegíveis', conc.filter((l) => l.av.sit !== 'NAO').length, '#D97706'],
    ['Elegíveis e aptas a encaminhar', conc.filter((l) => l.av.sit === 'ELEG').length, '#059669'],
    ['Encaminhadas ao sistema', L.filter((l) => l.estado === 'CONVERTED').length, '#7C3AED'],
  ];
  const base = etapas[0][1];
  const grupos = GRUPOS_CAP.map((g) => ({ g, v: L.filter((l) => l.av.grupo === g.k).length })).filter((x) => x.v);
  const fila = L.filter((l) => l.av.grupo === 'g1').sort((a, b) => (b.p?.lead_score ?? -1) - (a.p?.lead_score ?? -1));
  const noSistema = L.filter((l) => l.estado === 'CONVERTED').sort((a, b) => Date.parse(b.d.atualizado_em) - Date.parse(a.d.atualizado_em));
  return (
    <>
      <Banner
        titulo="Empresas no sistema"
        sub="Do formulário até o cadastro de empresas: veja quantas inscrições viraram empresas elegíveis e encaminhe daqui as que estão prontas. Cada envio leva o cadastro e o diagnóstico para a Central de Análise."
        pilulas={[[base, 'inscrições'], [fila.length, 'prontas para encaminhar'], [noSistema.length, 'já no sistema']]}
      />
      <section className="card" aria-label="Inteligência de captação e empresas no sistema">
        <div className="between">
          <div><h2>Inteligência de Captação · funil de encaminhamento</h2><p className="sub">Dados da Central de Captação para os filtros atuais. Cada empresa é encaminhada com confirmação e fica registrada na Central de Análise.</p></div>
          <button type="button" className="btn-lead big" onClick={() => c.irPara('leads')}>Ver todos os leads →</button>
        </div>
        <div className="gf">
          {etapas.map(([rotulo, v, cor], i) => (
            <div className="gf-row" key={rotulo}>
              <div className="gf-l"><i style={{ background: cor }} /><b>{rotulo}</b></div>
              <div className="gf-t"><div className="gf-b" style={{ width: `${Math.max(base ? (v / base) * 100 : 0, v ? 3 : 0)}%`, background: cor }} /></div>
              <div className="gf-n"><b>{num(v)}</b><span>{i ? `${pct(v, etapas[i - 1][1])}% da etapa anterior` : '100%'}</span></div>
            </div>
          ))}
        </div>
        <div className="gg-chips">
          {grupos.map(({ g, v }) => <span key={g.k} className="gg-c" style={{ '--c': g.c } as CSSProperties}><i />{g.l} <b>{v}</b></span>)}
        </div>
        <div className="gts2">
          <div className="gts-col">
            <h3>Prontas para encaminhar <span className="gts-n">{fila.length}</span></h3>
            <p className="sub">Concluídas e elegíveis nos três filtros, da maior para a menor pontuação.</p>
            {fila.length ? fila.map((l) => (
              <div className="gq-row" key={chaveDiag(l.d)}>
                <div className="gq-o"><button type="button" className="linkbtn dgn" onClick={() => c.abrirLead(l.d)}>{l.nome}</button><span>{contato(l) || l.d.setor || '—'}</span></div>
                {l.trilha ? <TrPill t={l.trilha} /> : <span className="mut">—</span>}
                <div className="gq-a"><GtsBtn c={c} l={l} /></div>
              </div>
            )) : <div className="empty">Nenhuma empresa pronta para encaminhar com estes filtros.</div>}
          </div>
          <div className="gts-col">
            <h3>Empresas no sistema <span className="gts-n g">{noSistema.length}</span></h3>
            <p className="sub">Empresas já criadas na Central de Análise a partir do diagnóstico.</p>
            {noSistema.length ? (
              <>
                <div className="gd-h"><span>EMPRESA</span><span>SETOR</span><span>TRILHA</span><span>ATUALIZAÇÃO</span></div>
                {noSistema.map((l) => (
                  <div className="gd-r" key={chaveDiag(l.d)}>
                    <div className="gq-o"><button type="button" className="linkbtn dgn" onClick={() => c.abrirLead(l.d)}>{l.nome}</button><span>{l.p?.email || '—'}</span></div>
                    <span>{l.d.setor || '—'}</span>
                    {l.trilha ? <TrPill t={l.trilha} /> : <span className="mut">—</span>}
                    <div className="gd-w"><b>{ha(l.d.atualizado_em)}</b></div>
                  </div>
                ))}
              </>
            ) : <div className="empty">Nenhuma empresa no sistema ainda. Encaminhe uma da fila ao lado.</div>}
          </div>
        </div>
      </section>
    </>
  );
}

/* ---------- Diagnósticos registrados · Por trilha ---------- */
export function PorTrilha({ c }: { c: ContextoDiag }) {
  const [filtro, setFiltro] = useState<string>('');
  const [ordem, setOrdem] = useState('nota');
  const linhas = c.linhas;
  const cnt = (t: string) => linhas.filter((l) => (t === 'sem' ? !l.trilha : l.trilha === t)).length;
  const nn = (v?: number | null) => (typeof v === 'number' ? v : -1);
  const cmp = (x: Linha, y: Linha) => ordem === 'recente' ? Date.parse(y.d.atualizado_em) - Date.parse(x.d.atualizado_em)
    : ordem === 'diag' ? nn(y.p?.percentual) - nn(x.p?.percentual) : nn(y.p?.lead_score) - nn(x.p?.lead_score) || Date.parse(y.d.atualizado_em) - Date.parse(x.d.atualizado_em);
  const grupos: Array<[string, string, string]> = [
    ...TRILHAS.map((t) => [t, TR_REGRA[t], TR_C[t]] as [string, string, string]),
    ['sem', 'Formulário → encaminhamento → N1. A trilha aguarda o alinhamento.', '#6B7A90'],
  ];
  const linha = (l: Linha) => {
    const p = l.p, b = p?.score_breakdown;
    return (
      <div className="dgr" key={chaveDiag(l.d)}>
        <div className="c-org">
          <button type="button" className="linkbtn dgn" onClick={() => c.abrirLead(l.d)}>{l.nome}</button>
          <span>{[l.d.setor, p?.cidade].filter(Boolean).join(' · ') || 'Setor não informado'}</span>
          {contato(l) && <span>{contato(l)}</span>}
        </div>
        <div className="c-v">{p ? <VTag v={l.av.F.F1.vertical} /> : <span className="mut">—</span>}</div>
        <div className="c-d">{l.concluido && p ? <><b>{p.percentual}%</b><MaturidadePill nivel={l.nivel} /><div className="mbar"><i style={{ width: `${p.percentual}%` }} /></div></>
          : <span className="mut">{l.concluido ? 'Concluído' : `Na etapa ${progressoDiag(l.d.etapa).atual} · ${progressoDiag(l.d.etapa).nomeAtual}`}</span>}</div>
        <div className="c-n">
          <b className={`nbig${p ? '' : ' off'}`}>{p ? p.lead_score : '—'}</b>
          <div className="mp2">{FATORES.map((f) => <span key={f.k} title={`${f.n} (máx. ${f.max})`}><i style={{ color: f.c }}>{f.s}</i> <b>{b ? b[f.k] : '—'}</b></span>)}</div>
        </div>
        <div className="c-p">{p ? <span className="tag" style={p.priority === 'ALTA' ? { background: '#EAF4EF', color: '#14574B' } : p.priority === 'MEDIA' ? { background: '#FBF5E9', color: '#926321' } : { background: '#F1F5F3', color: '#60756F' }}>{p.priority === 'MEDIA' ? 'MÉDIA' : p.priority}</span> : <span className="mut">—</span>}</div>
        <div className="c-u"><b>{ha(l.d.atualizado_em)}</b><span>{l.concluido ? 'Concluído' : 'Em preenchimento'}</span></div>
        <div className="c-a">
          <GtsBtn c={c} l={l} />
          <button type="button" className="btn-lead" onClick={() => c.abrirLead(l.d)}>Abrir lead</button>
        </div>
      </div>
    );
  };
  const blocos = grupos.filter(([k]) => !filtro || filtro === k).map(([k, regra, cor]) => {
    const L = linhas.filter((l) => (k === 'sem' ? !l.trilha : l.trilha === k)).sort(cmp);
    if (!L.length) return null;
    return (
      <div className="dgb" key={k}>
        <div className="dgg" style={{ background: cor }}><b>{k === 'sem' ? 'Sem trilha' : k}</b><span className="dgg-n">{L.length} {L.length === 1 ? 'empresa' : 'empresas'}</span><span className="dgg-r">{regra}</span></div>
        {L.map(linha)}
      </div>
    );
  });
  return (
    <>
      <Banner
        titulo="Diagnósticos registrados"
        sub="O resultado de cada diagnóstico com a pontuação do servidor e a trilha da empresa. Abra o lead para ver o perfil, o resultado completo e por que ela é, ou não, encaminhável."
        pilulas={TRILHAS.map((t) => [cnt(t), t] as [number, string])}
      />
      <section className="card" aria-label="Diagnósticos registrados">
        <div className="between">
          <div><h2>Por trilha</h2><p className="sub">A maturidade vem do formulário antes do encaminhamento. Depois, o alinhamento da N1 define a trilha. A pontuação de captação ajuda a organizar os contatos.</p></div>
          <button type="button" className="btn-lead big" onClick={() => c.irPara('leads')}>Ver todos os leads →</button>
        </div>
        <div className="row" style={{ justifyContent: 'space-between', gap: 12 }}>
          <div className="row" style={{ gap: 8 }}>
            <button type="button" className="chipb" aria-pressed={filtro === ''} onClick={() => setFiltro('')}>Todas <b>{linhas.length}</b></button>
            {TRILHAS.map((t) => <button type="button" key={t} className="chipb" data-tr="1" style={chipTr(t)} aria-pressed={filtro === t} onClick={() => setFiltro(filtro === t ? '' : t)}>{t} <b>{cnt(t)}</b></button>)}
            <button type="button" className="chipb" aria-pressed={filtro === 'sem'} onClick={() => setFiltro(filtro === 'sem' ? '' : 'sem')}>Sem trilha <b>{cnt('sem')}</b></button>
          </div>
          <label className="row" style={{ gap: 8, fontSize: 14, color: 'var(--muted)' }}>Ordenar por
            <select className="in" aria-label="Ordenar diagnósticos" value={ordem} onChange={(e) => setOrdem(e.target.value)}>
              <option value="nota">Maior pontuação de captação</option>
              <option value="diag">Maior resultado do diagnóstico</option>
              <option value="recente">Atualização mais recente</option>
            </select>
          </label>
        </div>
        <div className="dgw"><div className="dgin">
          <div className="dgh"><span>EMPRESA</span><span>VERTICAL</span><span>MATURIDADE DO FORMULÁRIO</span>
            <span>PONTUAÇÃO <em>· {FATORES.map((f) => <span key={f.k}><b style={{ color: f.c }}>{f.s}</b> {f.n} </span>)}</em></span>
            <span>PRIORIDADE</span><span>ATUALIZAÇÃO</span><span /></div>
          {blocos.some(Boolean) ? blocos : <div className="empty">Nenhum diagnóstico com estes filtros.</div>}
        </div></div>
        {c.maisDiagnosticos && <button type="button" className="btn" style={{ alignSelf: 'center' }} onClick={c.maisDiagnosticos}>Carregar mais diagnósticos</button>}
      </section>
    </>
  );
}

/* ---------- Aba "Inteligência de Captação": Central de empresas registradas ---------- */
type Visao = 'central' | 'encam' | 'relatorio';
const CHIPS_ELEG: Array<[Situacao | '', string]> = [['', 'Todas'], ['ELEG', 'Elegíveis'], ['AVAL', 'Em validação'], ['REVISAO', 'Revisão'], ['PREENCH', 'Em preenchimento'], ['NAO', 'Não elegíveis']];

export function CentralCaptacao({ c }: { c: ContextoDiag }) {
  const [visao, setVisao] = useState<Visao>('central');
  const [elig, setElig] = useState<Situacao | ''>('');
  const [busca, setBusca] = useState('');
  const [ordem, setOrdem] = useState('auto');
  const [conc, setConc] = useState('');
  const [setor, setSetor] = useState('');
  const [vert, setVert] = useState('');
  const [pend, setPend] = useState('');
  const [ult, setUlt] = useState('');
  const [mais, setMais] = useState(false);
  const L = c.linhas;
  const cnt = (f: (l: Linha) => boolean) => L.filter(f).length;
  const empresas = new Set(L.map((l) => normalizar(l.nome))).size;
  const concluidos = cnt((l) => l.concluido);
  const eleg = cnt((l) => l.av.sit === 'ELEG');
  const encaminhadas = cnt((l) => l.estado === 'CONVERTED');
  const setores = useMemo(() => [...new Set(L.map((l) => l.d.setor).filter(Boolean) as string[])].sort((a, b) => a.localeCompare(b, 'pt-BR')), [L]);
  const q = normalizar(busca).trim(), agora = Date.now();
  const lim = ult === '24h' ? 864e5 : ult === '7d' ? 7 * 864e5 : 0;
  const lista = L.filter((l) => (visao === 'encam') === (l.estado === 'CONVERTED'))
    .filter((l) => {
      const todosOk = ORDEM_FILTROS.every((k) => l.av.F[k].st === 'Aprovado');
      return (!elig || l.av.sit === elig) && (!q || buscaLinha(l).includes(q)) && (!setor || l.d.setor === setor)
        && (!conc || (conc === 'sim' ? l.concluido : !l.concluido)) && (!vert || l.av.F.F1.vertical === vert)
        && (!pend || (pend === 'com' ? !todosOk : todosOk)) && (!lim || agora - Date.parse(l.d.atualizado_em) <= lim);
    })
    .sort((a, b) => ordem === 'nome' ? a.nome.localeCompare(b.nome, 'pt-BR') : ordem === 'recente' ? Date.parse(b.d.atualizado_em) - Date.parse(a.d.atualizado_em)
      : ordem === 'conclusao' ? (b.p?.percentual ?? -1) - (a.p?.percentual ?? -1) || percEtapas(b.d) - percEtapas(a.d)
      : (GRUPO_CAP_IDX[a.av.grupo] - GRUPO_CAP_IDX[b.av.grupo]) || ((b.p?.percentual ?? -1) - (a.p?.percentual ?? -1)) || Date.parse(b.d.atualizado_em) - Date.parse(a.d.atualizado_em));
  const centrais = L.filter((l) => l.estado !== 'CONVERTED');
  const limpar = () => { setElig(''); setBusca(''); setConc(''); setSetor(''); setVert(''); setPend(''); setUlt(''); };

  const linha = (l: Linha) => {
    const g = GRUPOS_CAP[GRUPO_CAP_IDX[l.av.grupo]], pc = percEtapas(l.d), e = ELEG_TXT[l.av.sit];
    const feitas = l.concluido ? 5 : Math.max(0, l.d.etapa - 1);
    const porque = l.av.sit === 'ELEG' ? `Aprovada nos 3 filtros${l.concluido ? '' : ', falta concluir'}` : l.av.motivos[0] ?? e[0];
    return (
      <div className="crow" key={chaveDiag(l.d)} style={{ '--g': g.c } as CSSProperties}>
        <div className="c-id"><strong>{l.nome}</strong><span>{l.d.setor || 'Setor não informado'}{l.av.F.F1.vertical ? <> · <b className="tag" style={{ padding: '0 6px' }}>{VERT_S[l.av.F.F1.vertical] ?? l.av.F.F1.vertical}</b></> : null}</span></div>
        <div className="c-prog">
          <div className="between"><span>{feitas} de 5 etapas</span><strong>{pc}%</strong></div>
          <div className="track" style={{ height: 6 }}><div className="fill" style={{ width: `${pc}%`, background: pc === 100 ? '#059669' : '#D97706' }} /></div>
          <span className="mut">{l.concluido ? 'Formulário concluído' : progressoDiag(l.d.etapa).texto} · {ha(l.d.atualizado_em)}</span>
        </div>
        <div className="c-filt">
          {ORDEM_FILTROS.map((k) => { const f = l.av.F[k]; return <span key={k} title={`${k} · ${f.nome}: ${f.st}. ${f.just}`} style={fstyle(f.st)}>{k} {FSYM[f.st]}</span>; })}
        </div>
        <div className="c-st">
          <span className="tag" style={{ background: e[1], color: e[2] }}>{e[0]}</span>
          {l.estado === 'CONVERTED' && <span className="tag" style={{ background: '#EAF4EF', color: '#14574B' }}>Encaminhada</span>}
        </div>
        <div className="c-act">
          <button type="button" className="btn sm" onClick={() => c.abrirElegibilidade(l.d)}>Ver por que</button>
          <span className="why">{porque}</span>
        </div>
      </div>
    );
  };

  const corpo: React.ReactElement[] = [];
  let anterior: string | null = null;
  for (const l of lista) {
    const k = l.av.grupo;
    if (ordem === 'auto' && visao === 'central' && k !== anterior) {
      const g = GRUPOS_CAP[GRUPO_CAP_IDX[k]];
      corpo.push(<div className="ghd" key={`g-${k}`}><i style={{ background: g.c }} /><strong>{g.l}</strong><span>{lista.filter((x) => x.av.grupo === k).length}</span></div>);
      anterior = k;
    }
    corpo.push(linha(l));
  }
  const kp = (rotulo: string, v: number, sub: string, cor: string) => <div className="ck" style={{ '--k': cor } as CSSProperties}><span className="l">{rotulo}</span><strong>{v}</strong><span className="s">{sub}</span></div>;
  const aba = (v: Visao, rotulo: string) => (
    <button type="button" role="tab" className="chipb" aria-selected={visao === v} aria-pressed={visao === v} onClick={() => setVisao(v)}>{rotulo}</button>
  );
  const sel = (rotulo: string, valor: string, set: (v: string) => void, opcoes: Array<[string, string]>, todos: string) => (
    <label className="f">{rotulo}<select className="in" value={valor} onChange={(e) => set(e.target.value)}><option value="">{todos}</option>{opcoes.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select></label>
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div className="cap-top"><div>
        <h2 style={{ fontSize: 19, margin: 0 }}>Inteligência de Captação</h2>
        <p className="sub">Todas as empresas do formulário, inclusive as não elegíveis. Aqui você vê por que cada empresa é, ou não, elegível. O encaminhamento ao sistema é feito na Visão analítica e funil. Regras {REGRAS_VERSAO}.</p>
      </div></div>
      <div className="cks">
        {kp('Empresas registradas', empresas, `${L.length} inscrições`, '#0E3A34')}
        {kp('Formulários concluídos', concluidos, `${pct(concluidos, L.length)}% das inscrições (÷ ${L.length})`, '#059669')}
        {kp('Elegíveis', eleg, `${pct(eleg, empresas)}% das empresas (÷ ${empresas})`, '#2f9b83')}
        {kp('Elegíveis aguardando', cnt((l) => l.av.sit === 'ELEG' && !l.concluido), 'concluir o formulário', '#0284C7')}
        {kp('Aptas a encaminhar', cnt((l) => l.av.grupo === 'g1'), 'concluídas e elegíveis', '#14574b')}
        {kp('Encaminhadas', encaminhadas, eleg ? `${pct(encaminhadas, eleg)}% dos elegíveis (÷ ${eleg})` : 'sem elegíveis', '#7C3AED')}
      </div>
      <section className="card" style={{ padding: '12px 14px', gap: 10 }}>
        <div className="row" style={{ justifyContent: 'space-between', gap: 10 }}>
          <div className="row" role="tablist" aria-label="Visões da captação" style={{ gap: 6 }}>
            {aba('central', `Central · ${centrais.length}`)}
            {aba('encam', `Encaminhadas · ${encaminhadas}`)}
            {aba('relatorio', 'Inteligência analítica e histórico')}
          </div>
          {visao !== 'relatorio' && (
            <div className="row" style={{ gap: 8 }}>
              <input type="search" className="in" style={{ width: 360, maxWidth: '100%' }} placeholder="Buscar empresa, e-mail ou responsável" aria-label="Buscar empresa" value={busca} onChange={(e) => setBusca(e.target.value)} />
              <select className="in" style={{ height: 34 }} aria-label="Ordenação" value={ordem} onChange={(e) => setOrdem(e.target.value)}>
                <option value="auto">Ordem automática</option><option value="recente">Mais recente</option><option value="conclusao">Maior conclusão</option><option value="nome">Nome</option>
              </select>
              <button type="button" className="btn sm" aria-expanded={mais} onClick={() => setMais(!mais)}>{mais ? 'Menos filtros' : 'Mais filtros'}</button>
              <button type="button" className="btn sm" onClick={limpar}>Limpar</button>
            </div>
          )}
        </div>
        {visao === 'central' && (
          <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
            {CHIPS_ELEG.map(([k, rotulo]) => (
              <button type="button" key={k || 'todas'} className="chipb" aria-pressed={elig === k} onClick={() => setElig(k)}>{rotulo} <b>{k ? centrais.filter((l) => l.av.sit === k).length : centrais.length}</b></button>
            ))}
          </div>
        )}
        {mais && visao !== 'relatorio' && (
          <div className="cap-filters">
            {sel('Conclusão', conc, setConc, [['sim', 'Concluído'], ['nao', 'Em andamento']], 'Todas')}
            {sel('Segmento', setor, setSetor, setores.map((x) => [x, x]), 'Todos')}
            {sel('Vertical', vert, setVert, Object.entries(VERT_S), 'Todas')}
            {sel('Pendências', pend, setPend, [['com', 'Com pendências'], ['sem', 'Sem pendências']], 'Todas')}
            {sel('Última atividade', ult, setUlt, [['24h', 'Últimas 24 h'], ['7d', 'Últimos 7 dias']], 'Qualquer')}
          </div>
        )}
      </section>
      {visao === 'relatorio' ? (
        <section className="card"><ChildAnalyticsReport session={c.session} /></section>
      ) : (
        <section className="clist" aria-label="Central de empresas registradas">
          {lista.length ? corpo : <Vazio>Nenhuma empresa com estes filtros. <button type="button" className="btn sm" onClick={limpar}>Limpar filtros</button></Vazio>}
          {c.maisDiagnosticos && <button type="button" className="btn" style={{ alignSelf: 'center' }} onClick={c.maisDiagnosticos}>Carregar mais diagnósticos</button>}
        </section>
      )}
    </div>
  );
}
