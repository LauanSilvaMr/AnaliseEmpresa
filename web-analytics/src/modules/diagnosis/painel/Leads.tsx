/** Abas "Leads" e "Empresas no sistema" no layout do modelo, com dados reais do Sistema Filho. */
import { useState, type CSSProperties } from 'react';
import type { ContextoDiag } from './contexto';
import { TrPill, VTag, Seg5, contato } from './Captacao';
import { FATORES, TRILHAS, TR_C, buscaLinha, normalizar, type Linha, type Sistema } from './dadosCaptacao';
import { GtsBtn } from './Elegibilidade';
import { chaveDiag, dataHora, ha, iniciais, pct, progressoDiag, telefone } from './formato';
import { NIVEIS_MATURIDADE } from '../../../../../shared/diagnostico-plano.mjs';
import { MaturidadePill, TrilhaProvavel } from './PlanoLead';
import { ApagarLead, BotaoApagarLead, podeApagarLead } from './ApagarLead';

const kp = (rotulo: string, v: string | number, sub: string, cor: string) => (
  <div className="ck" style={{ '--k': cor } as CSSProperties}><span className="l">{rotulo}</span><strong>{v}</strong><span className="s">{sub}</span></div>
);
const chipTr = (t: string) => ({ '--tc': (TR_C as Record<string, string>)[t] ?? '#0E3A34' } as CSSProperties);
const mediaPct = (L: Linha[]) => { const v = L.map((l) => l.p?.percentual).filter((x): x is number => typeof x === 'number'); return v.length ? `${Math.round(v.reduce((a, b) => a + b, 0) / v.length)}%` : '—'; };

function SistemaChip({ s }: { s: Sistema }) {
  if (s === 'in') return <span className="gtsc in" title="Empresa criada na Central de Análise">● No sistema</span>;
  if (s === 'rdy') return <span className="gtsc rdy">→ Vai para o sistema</span>;
  return null;
}

export function Leads({ c }: { c: ContextoDiag }) {
  const [filtro, setFiltro] = useState<'all' | 'done' | 'open'>('all');
  const [trilha, setTrilha] = useState('');
  const [nivel, setNivel] = useState('');
  const [sistema, setSistema] = useState<'' | Sistema>('');
  const [busca, setBusca] = useState('');
  const [ordem, setOrdem] = useState('recente');
  const [apagar, setApagar] = useState<{ instancia: string; id: string; nome: string; convertida: boolean } | null>(null);
  const apagavel = podeApagarLead(c);
  const todos = [...c.linhas].sort((a, b) => Date.parse(b.d.atualizado_em) - Date.parse(a.d.atualizado_em));
  const feitos = todos.filter((l) => l.concluido);
  const q = normalizar(busca).trim();
  const nn = (v?: number) => (typeof v === 'number' ? v : -1);
  const lista = todos
    .filter((l) => (!q || buscaLinha(l).includes(q)) && (filtro === 'all' || (filtro === 'done' ? l.concluido : !l.concluido))
      && (!nivel || (nivel === 'sem' ? !l.nivel : l.nivel === nivel))
      && (!trilha || (trilha === 'sem' ? l.concluido && !l.trilha : l.trilha === trilha)) && (!sistema || l.sistema === sistema))
    .sort((x, y) => ordem === 'nome' ? x.nome.localeCompare(y.nome, 'pt-BR') : ordem === 'resultado' ? nn(y.p?.percentual) - nn(x.p?.percentual)
      : ordem === 'nota' ? nn(y.p?.lead_score) - nn(x.p?.lead_score) : Date.parse(y.d.atualizado_em) - Date.parse(x.d.atualizado_em));
  const chip = (k: typeof filtro, rotulo: string, n: number) => <button type="button" className="chipb" aria-pressed={filtro === k} onClick={() => setFiltro(k)}>{rotulo} <b>{n}</b></button>;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div className="cks cks5">
        {kp('Leads recebidos', todos.length, 'empresas no formulário', '#0E3A34')}
        {kp('Concluídos', feitos.length, `${pct(feitos.length, todos.length)}% dos leads`, '#059669')}
        {kp('Em andamento', todos.length - feitos.length, 'ainda preenchendo', '#D97706')}
        {kp('Resultado médio', mediaPct(feitos), 'entre os concluídos', '#0284C7')}
        {kp('Para converter', todos.filter((l) => l.trilha === 'Converter').length, 'trilha Converter', '#7C3AED')}
      </div>
      <section className="card lfil">
        <div className="row" style={{ justifyContent: 'space-between', gap: 12 }}>
          <div className="row" style={{ gap: 8 }}>{chip('all', 'Todos', todos.length)}{chip('done', 'Concluídos', feitos.length)}{chip('open', 'Em andamento', todos.length - feitos.length)}</div>
          <div className="row" style={{ gap: 8 }}>
            <input type="search" className="in" style={{ width: 380, maxWidth: '100%' }} placeholder="Buscar empresa, setor, responsável ou e-mail" aria-label="Buscar lead" value={busca} onChange={(e) => setBusca(e.target.value)} />
            <select className="in" aria-label="Ordenação" value={ordem} onChange={(e) => setOrdem(e.target.value)}>
              <option value="recente">Mais recentes</option><option value="resultado">Maior resultado</option><option value="nota">Maior pontuação</option><option value="nome">Nome</option>
            </select>
          </div>
        </div>
        <p className="sub" style={{ margin: 0 }}>Formulário → maturidade → encaminhamento ao sistema → N1 → trilha. A N1 não é exigida para encaminhar.</p>
        <div className="row" style={{ gap: 8 }} aria-label="Nível de maturidade do formulário">
          <span className="mut" style={{ fontWeight: 600, marginRight: 4 }}>Maturidade do formulário</span>
          {['', ...NIVEIS_MATURIDADE, 'sem'].map((n) => (
            <button type="button" key={n || 'todos'} className="chipb" aria-pressed={nivel === n} onClick={() => setNivel(n)}>
              {n === '' ? 'Todos' : n === 'sem' ? 'Sem resultado' : n} <b>{todos.filter((l) => !n || (n === 'sem' ? !l.nivel : l.nivel === n)).length}</b>
            </button>
          ))}
        </div>
        <div className="row" style={{ gap: 8 }}>
          <span className="mut" style={{ fontWeight: 600, marginRight: 4 }}>Trilha após N1</span>
          {['', ...TRILHAS, 'sem'].map((t) => (
            <button type="button" key={t || 'todas'} className="chipb" data-tr={TRILHAS.includes(t as never) ? '1' : '0'} style={chipTr(t)} aria-pressed={trilha === t} onClick={() => setTrilha(t)}>
              {t === '' ? 'Todas' : t === 'sem' ? 'Sem trilha DISEC' : t} <b>{todos.filter((l) => t === '' || (t === 'sem' ? l.concluido && !l.trilha : l.trilha === t)).length}</b>
            </button>
          ))}
        </div>
        <details>
          <summary>Como a maturidade e o alinhamento definem a trilha</summary>
          <p className="sub">Inicial: 0–34% · Em desenvolvimento: 35–59% · Estruturada: 60–79% · Avançada: 80–100%. O resultado é calculado ao concluir o formulário, antes de entrar no sistema.</p>
          <p className="sub">Depois do encaminhamento, a N1 mede o alinhamento ao DISEC pelas verticais e pelos critérios de avaliação. A trilha deste painel combina esse alinhamento com a maturidade original do formulário.</p>
          <ul style={{ margin: '8px 0', paddingLeft: 20 }}>
            <li>Converter: maturidade ≥ 60 e alinhamento ≥ 60 · negociação direta.</li>
            <li>Desenvolver: maturidade &lt; 60 e alinhamento ≥ 60 · mentoria e pitch.</li>
            <li>Conectar: maturidade ≥ 60 e alinhamento &lt; 60 · parceria ou fornecedor.</li>
            <li>Nutrir: maturidade &lt; 60 e alinhamento &lt; 60 · contato leve no MVP.</li>
          </ul>
          <p className="sub">Na avaliação DISEC, a nota combina 40% de maturidade, 40% de alinhamento e 20% de prontidão. A prontidão orienta a ordem de abordagem e não muda a trilha. A pontuação de captação é um indicador separado.</p>
        </details>
      </section>
      <section className="card lfil" style={{ padding: '12px 16px' }}>
        <div className="row" style={{ gap: 8 }}>
          <span className="mut" style={{ fontWeight: 600, marginRight: 4 }}>Sistema (GTS)</span>
          {([['', 'Todos'], ['in', 'Já no sistema'], ['rdy', 'Vão para o sistema'], ['out', 'Ainda fora do sistema']] as Array<['' | Sistema, string]>).map(([k, rotulo]) => (
            <button type="button" key={k || 'todos'} className="chipb" aria-pressed={sistema === k} onClick={() => setSistema(k)}>{rotulo} <b>{k ? todos.filter((l) => l.sistema === k).length : todos.length}</b></button>
          ))}
          <span className="mut" style={{ marginLeft: 'auto', fontSize: 13 }}>Elegíveis e concluídas vão para o sistema com o botão "Encaminhar ao sistema".</span>
        </div>
      </section>
      {lista.length ? (
        <div className="lgrid2">
          {lista.map((l) => {
            const cor = l.concluido ? '#14574B' : '#8593A6';
            return (
              <div key={chaveDiag(l.d)} style={{ position: 'relative', display: 'grid' }}>
              <button type="button" className={`lcard2 g-${l.sistema}`} style={{ '--c': cor } as CSSProperties} onClick={() => c.abrirLead(l.d)} aria-label={`Abrir lead ${l.nome}`}>
                <div className="lc2-top">
                  <span className="av">{iniciais(l.nome)}</span>
                  <div style={{ minWidth: 0, flex: 1 }}><b className="lc2-n">{l.nome}</b><span className="lc2-s">{[l.d.setor || l.perfil.setor || 'Setor não informado', l.perfil.tipo, l.perfil.porte].filter(Boolean).join(' · ')}</span></div>
                  <div className="lc2-pct">{l.concluido && l.p ? <><b>{l.p.percentual}%</b><span>diagnóstico</span></> : <span>sem resultado</span>}</div>
                </div>
                <div className="lc2-tags"><MaturidadePill nivel={l.nivel} />{!l.concluido ? <span className="trl" style={{ background: '#8593A6' }}>Em preenchimento</span> : !l.trilha && l.concluido && (l.provavel || l.perfil.percentual != null) ? <TrilhaProvavel percentual={l.perfil.percentual} trilha={l.provavel} /> : <TrPill t={l.trilha} />}{l.av.F.F1.vertical && <VTag v={l.av.F.F1.vertical} />}<SistemaChip s={l.sistema} /></div>
                <div className="lc2-ct">
                  <span className={l.perfil.email ? '' : 'mut'}>✉ {l.perfil.email || (l.p ? 'e-mail não informado' : 'contato restrito')}</span>
                  <span className={l.perfil.telefone ? '' : 'mut'}>☎ {l.perfil.telefone ? telefone(l.perfil.telefone) : l.p ? 'telefone não informado' : 'contato restrito'}</span>
                </div>
                <div className="lc2-prog"><Seg5 etapa={l.d.etapa} cor={cor} /><span>{progressoDiag(l.d.etapa).texto}</span></div>
                <div className="lc2-foot"><span className="lc-t">{l.concluido ? 'Concluído' : 'Última atividade'} {ha(l.d.atualizado_em)}</span><span className="lc2-acoes">{apagavel && <span className="lc2-slot" aria-hidden="true" />}<span className="btn-lead">Abrir lead</span></span></div>
              </button>
              {apagavel && <BotaoApagarLead nome={l.nome} className="lc2-del" aoClicar={() => setApagar({ instancia: l.d.instancia, id: l.d.id, nome: l.nome, convertida: l.estado === 'CONVERTED' })} />}
              </div>
            );
          })}
        </div>
      ) : <div className="empty">Nenhum lead encontrado. <button type="button" className="btn sm" onClick={() => { setFiltro('all'); setTrilha(''); setNivel(''); setSistema(''); setBusca(''); }}>Mostrar todos</button></div>}
      {c.maisDiagnosticos && <button type="button" className="btn" style={{ alignSelf: 'center' }} onClick={c.maisDiagnosticos}>Carregar mais leads</button>}
      {apagar && <ApagarLead c={c} alvo={apagar} fechar={() => setApagar(null)} />}
    </div>
  );
}

export function Empresas({ c }: { c: ContextoDiag }) {
  const [busca, setBusca] = useState('');
  const [trilha, setTrilha] = useState('');
  const todas = c.linhas.filter((l) => l.estado === 'CONVERTED').sort((a, b) => Date.parse(b.d.atualizado_em) - Date.parse(a.d.atualizado_em));
  const fila = c.linhas.filter((l) => l.av.grupo === 'g1');
  const q = normalizar(busca).trim();
  const linhas = todas.filter((l) => (!q || buscaLinha(l).includes(q)) && (!trilha || l.trilha === trilha));
  const cnt = (t: string) => todas.filter((l) => l.trilha === t).length;
  const notas = todas.map((l) => l.p?.lead_score).filter((x): x is number => typeof x === 'number');
  const media = notas.length ? String(Math.round(notas.reduce((a, b) => a + b, 0) / notas.length)) : '—';
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div className="cks cks5">
        {kp('Empresas no sistema', todas.length, 'convertidas na Central de Análise', '#5B21B6')}
        {kp('Para converter', cnt('Converter'), 'trilha Converter', TR_C.Converter)}
        {kp('Para desenvolver', cnt('Desenvolver'), 'trilha Desenvolver', TR_C.Desenvolver)}
        {kp('Pontuação média', media, 'das empresas no sistema', '#14574B')}
        {kp('Aguardando envio', fila.length, 'elegíveis e concluídas', '#D97706')}
      </div>
      <section className="card" aria-label="Empresas no sistema">
        <div className="between">
          <div><h2>Empresas no sistema</h2><p className="sub">Cadastro de cada empresa encaminhada: maturidade vinda do formulário e trilha definida depois pela N1.</p></div>
          <input type="search" className="in" style={{ width: 360, maxWidth: '100%' }} placeholder="Buscar empresa, responsável ou contato" aria-label="Buscar empresa" value={busca} onChange={(e) => setBusca(e.target.value)} />
        </div>
        <div className="row" style={{ gap: 8 }}>
          <button type="button" className="chipb" aria-pressed={trilha === ''} onClick={() => setTrilha('')}>Todas <b>{todas.length}</b></button>
          {TRILHAS.map((t) => <button type="button" key={t} className="chipb" data-tr="1" style={chipTr(t)} aria-pressed={trilha === t} onClick={() => setTrilha(trilha === t ? '' : t)}>{t} <b>{cnt(t)}</b></button>)}
        </div>
        {linhas.length ? (
          <div className="dgw"><div className="emin">
            <div className="emh"><span>EMPRESA</span><span>RESPONSÁVEL E CONTATO</span><span>VERTICAL</span><span>MATURIDADE DO FORMULÁRIO</span><span>PONTUAÇÃO DE CAPTAÇÃO</span><span>TRILHA APÓS N1</span><span>ATUALIZAÇÃO</span><span /></div>
            {linhas.map((l) => {
              const p = l.p, b = p?.score_breakdown;
              return (
                <div className="emr" key={chaveDiag(l.d)}>
                  <div className="c-org"><button type="button" className="linkbtn dgn" onClick={() => c.abrirLead(l.d)}>{l.nome}</button><span>{[l.d.setor, p?.cidade].filter(Boolean).join(' · ') || '—'}</span><span>instância {l.d.instancia}</span></div>
                  <div className="c-org"><b style={{ fontWeight: 600 }}>{p?.responsavel || '—'}</b>{p?.email && <span>✉ {p.email}</span>}{p?.telefone && <span>☎ {telefone(p.telefone)}</span>}</div>
                  <div className="c-v">{p ? <VTag v={p.suggested_vertical} /> : <span className="mut">—</span>}</div>
                  <div className="c-d"><b>{p ? `${p.percentual}%` : '—'}</b><MaturidadePill nivel={l.nivel} /><div className="mbar"><i style={{ width: `${p?.percentual ?? 0}%` }} /></div></div>
                  <div className="c-n"><b className="nbig">{p ? p.lead_score : '—'}</b><div className="mp2">{FATORES.map((f) => <span key={f.k}><i style={{ color: f.c }}>{f.s}</i> <b>{b ? b[f.k] : '—'}</b></span>)}</div></div>
                  <div>{l.trilha ? <TrPill t={l.trilha} /> : l.provavel ? <TrilhaProvavel percentual={null} trilha={l.provavel} /> : <span className="mut">Aguardando N1</span>}</div>
                  <div className="c-u"><b>{ha(l.d.atualizado_em)}</b><span>{dataHora(l.d.atualizado_em)}</span></div>
                  <div className="c-a"><button type="button" className="btn-lead" onClick={() => c.abrirLead(l.d)}>Abrir cadastro</button></div>
                </div>
              );
            })}
          </div></div>
        ) : <div className="empty">{todas.length ? 'Nenhuma empresa com estes filtros.' : 'Nenhuma empresa no sistema ainda. Encaminhe pelo botão Encaminhar das empresas prontas.'}</div>}
      </section>
      {fila.length > 0 && (
        <section className="card" aria-label="Aguardando envio">
          <div><h2 style={{ fontSize: 17 }}>Aguardando envio ao sistema</h2><p className="sub">Concluídas e aprovadas nos três filtros, ainda sem empresa criada.</p></div>
          {fila.map((l) => (
            <div className="gq-row" key={chaveDiag(l.d)}>
              <div className="gq-o"><button type="button" className="linkbtn dgn" onClick={() => c.abrirLead(l.d)}>{l.nome}</button><span>{contato(l) || l.d.setor || '—'}</span></div>
              <TrPill t={l.trilha} />
              <div><GtsBtn c={c} l={l} /></div>
            </div>
          ))}
        </section>
      )}
    </div>
  );
}
