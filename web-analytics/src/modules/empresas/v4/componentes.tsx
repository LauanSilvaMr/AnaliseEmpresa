/** Peças da lista de Empresas (layout V4): stepper, anéis, KPIs, filtros e o cartão da empresa. */
import type { CSSProperties, ReactNode } from 'react';
import { iniciais } from '../../diagnosis/painel/formato';
import { ORIGEM, STATUS, diasNaEtapa, fone, meioDeEntrada, protocoloDe, resultadoTriagem, type Origem, type Status } from '../empresa';
import { dataCurta } from '../jornada';
import { ETAPAS_CARD, acaoDaEtapa, anelDisec, etapaDe, pctN1, type AcaoEtapa, type LinhaEmpresa } from './modelo';
import { BotaoRemoverEmpresa } from './RemoverEmpresa';

const css = (v: Record<string, string | number>) => v as CSSProperties;
/** Cor de cada etapa (tokens do tema .dg5 mapeados para o protótipo). */
export const COR_ETAPA: Record<Status, string> = { CADASTRADA: '#5D6F69', EM_TRIAGEM: '#0B73A8', EM_AVALIACAO: '#7C3AED', AVALIADA: '#C2570C', CONFIRMADA: '#14574B', PUBLICADA: '#14574B', ACOMPANHAMENTO: '#14574B', REPROVADA: '#DC4A26' };
export const FUNDO_ETAPA: Record<Status, string> = { CADASTRADA: '#F1F4F3', EM_TRIAGEM: '#EAF4FB', EM_AVALIACAO: '#F3EEFE', AVALIADA: '#FBF0E8', CONFIRMADA: '#E8F5EE', PUBLICADA: '#E8F5EE', ACOMPANHAMENTO: '#E8F5EE', REPROVADA: '#FDEDEA' };
export const COR_ORIGEM: Record<Origem, string> = { FORMULARIO: '#0B73A8', INTERNO: '#14574B' };
export const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

/** Stepper em círculos: concluídas (✓), atual (anel na cor da etapa) e futuras (tracejado). */
export function StepperCircular({ status, rotulos = ETAPAS_CARD, sub, grande }: { status: Status; rotulos?: readonly string[]; sub?: (i: number) => ReactNode; grande?: boolean }) {
  const et = etapaDe(status);
  return (
    <ol className={`stp${grande ? ' big' : ''}`} aria-label={`Jornada: etapa ${et.numero} de 7 (${STATUS[status].curto})`} style={css({ '--c': COR_ETAPA[status] })}>
      {rotulos.map((r, i) => {
        const cls = i < et.concluidas ? 'd' : i + 1 === et.numero ? 'c' : '';
        return (
          <li key={r} className={cls} aria-current={cls === 'c' ? 'step' : undefined}>
            <i aria-hidden="true" />
            {grande ? <b>{r}</b> : r}
            {sub && <small>{sub(i)}</small>}
            <span className="sr">{cls === 'd' ? ' (concluída)' : cls === 'c' ? ' (atual)' : ''}</span>
          </li>
        );
      })}
    </ol>
  );
}

export function Ring({ pct, cor, rotulo, tamanho }: { pct: number; cor: string; rotulo: string; tamanho?: number }) {
  return (
    <span className="ring" role="img" aria-label={`${rotulo} ${pct}%`} style={css({ '--p': pct, '--rc': cor, ...(tamanho ? { '--sz': `${tamanho}px` } : {}) })}>
      <b>{pct}%<small>{rotulo}</small></b>
    </span>
  );
}

export function RingN1({ l, tamanho }: { l: LinhaEmpresa; tamanho?: number }) {
  const p = pctN1(l);
  return <Ring pct={p} cor={p < 100 ? '#D97706' : '#14574B'} rotulo="N1" tamanho={tamanho} />;
}

/** Título e subtítulo do bloco N1 (como no protótipo). */
export function textoN1(l: LinhaEmpresa): { titulo: string; sub: string } {
  const p = pctN1(l), conf = l.n1.pendingCount;
  const resumo = l.n1.status === 'SEM_DADOS' ? 'Sem cadastro legal' : p >= 100 ? 'Conferências completas' : `${p}% · ${plural(conf, 'pendência', 'pendências')}`;
  if (l.status === 'REPROVADA') return { titulo: 'Triagem encerrada', sub: 'Reprovada na Central de Análise' };
  if (l.status === 'CADASTRADA') return { titulo: 'N1 · triagem não iniciada', sub: l.n1.status === 'SEM_DADOS' ? resumo : `Prévia: ${resumo}` };
  if (l.status === 'EM_TRIAGEM') return { titulo: 'N1 · triagem inicial', sub: resumo };
  return { titulo: 'Triagem concluída ✓', sub: 'Central de Análise: Em análise' };
}

export function BlocoN1({ l }: { l: LinhaEmpresa }) {
  const t = textoN1(l);
  return <div className="n1"><RingN1 l={l} /><div><b className="t">{t.titulo}</b><span className="s">{t.sub}</span></div></div>;
}
export function BlocoDisec({ status }: { status: Status }) {
  const d = anelDisec(status);
  if (!d) return null;
  return <div className="n1 dis"><Ring pct={d.pct} cor={d.pct < 100 ? '#7C3AED' : '#14574B'} rotulo="DISEC" /><div><b className="t">{d.titulo}</b><span className="s">{d.sub}</span></div></div>;
}

export interface KpiItem { rotulo: string; valor: number; sub: string; cor: string }
export function KpiStrip({ itens }: { itens: KpiItem[] }) {
  return (
    <section className="kpis" aria-label="Indicadores de empresas">
      {itens.map((k) => <div key={k.rotulo} className="card kpi" style={css({ '--a': k.cor })}><small>{k.rotulo}</small><b>{k.valor.toLocaleString('pt-BR')}</b><span>{k.sub}</span></div>)}
    </section>
  );
}

export interface Filtros { busca: string; soCnpj: boolean; soPend: boolean; origem: Origem | ''; status: Status | '' }
export function FiltrosBusca({ f, set, total, vis, contaOrigem, contaStatus, comPend }: {
  f: Filtros; set: (p: Partial<Filtros>) => void; total: number; vis: number;
  contaOrigem: Record<string, number>; contaStatus: Record<string, number>; comPend: number;
}) {
  const presentes = (Object.keys(STATUS) as Status[]).filter((k) => contaStatus[k]).sort((a, b) => STATUS[a].ordem - STATUS[b].ordem);
  return (
    <>
      <div className="lh">
        <div><h2 className="h2">Empresas</h2><p className="sub">{vis} de {total} · empresas com CNPJ aparecem primeiro.</p></div>
        <div className="filters">
          <label className="sr" htmlFor="ev4-busca">Buscar empresa</label>
          <input id="ev4-busca" className="in" type="search" placeholder="Empresa, CNPJ, protocolo, e-mail…" value={f.busca} onChange={(ev) => set({ busca: ev.target.value })} />
          <button type="button" className="chip" aria-pressed={f.soCnpj} onClick={() => set({ soCnpj: !f.soCnpj })}>Só com CNPJ</button>
          <button type="button" className="chip" aria-pressed={f.soPend} onClick={() => set({ soPend: !f.soPend })}>Com pendências <b>{comPend}</b></button>
        </div>
      </div>
      <div className="chips">
        <span className="lbl-f" id="ev4-f-origem">ORIGEM</span>
        <div role="group" aria-labelledby="ev4-f-origem" className="grp">
          <button type="button" className="chip" aria-pressed={!f.origem} onClick={() => set({ origem: '' })}>Todas <b>{total}</b></button>
          {(Object.keys(ORIGEM) as Origem[]).map((k) => <button key={k} type="button" className="chip" aria-pressed={f.origem === k} onClick={() => set({ origem: k })}><i style={{ background: COR_ORIGEM[k] }} />{ORIGEM[k].rotulo} <b>{contaOrigem[k] || 0}</b></button>)}
        </div>
        <span className="sepv" aria-hidden="true" />
        <span className="lbl-f" id="ev4-f-etapa">ETAPA</span>
        <div role="group" aria-labelledby="ev4-f-etapa" className="grp">
          <button type="button" className="chip" aria-pressed={!f.status} onClick={() => set({ status: '' })}>Todas</button>
          {presentes.map((k) => <button key={k} type="button" className="chip" aria-pressed={f.status === k} onClick={() => set({ status: k })} title={STATUS[k].rotulo}><i style={{ background: COR_ETAPA[k] }} />{STATUS[k].curto} <b>{contaStatus[k]}</b></button>)}
        </div>
      </div>
    </>
  );
}

/** Faixa da origem (topo do card e do detalhe). */
export function FaixaOrigem({ l }: { l: LinhaEmpresa }) {
  return <div className="strip" style={css({ '--sc': COR_ORIGEM[l.origem] })} title={ORIGEM[l.origem].como}><b>{ORIGEM[l.origem].rotulo.toUpperCase()}</b><span>{meioDeEntrada(l.e)}</span></div>;
}

/** Bloco do protocolo atual (acompanhamento tem precedência sobre triagem, com contagem de protocolos por fase). */
export function Protocolo({ l, escuro }: { l: LinhaEmpresa; escuro?: boolean }) {
  const p = protocoloDe(l.e, 'ACOMPANHAMENTO') || protocoloDe(l.e, 'TRIAGEM');
  const fases = l.e.phaseProtocols || [];
  const ultimoFase = fases[0] || null;
  if (!p && !ultimoFase) return <div className={`prot${escuro ? '' : ' none'}`}><small>PROTOCOLO</small><b>Sem protocolo</b><span>{l.e.analysisId ? 'Gerado ao enviar para a triagem ou por fase' : 'Empresa sem análise aberta'}</span></div>;
  if (!p && ultimoFase) {
    return (
      <div className="prot" title={ultimoFase.summary}>
        <small>PROTOCOLO · {ultimoFase.phase}</small>
        <b>{ultimoFase.protocol}</b>
        <span>{dataCurta(ultimoFase.createdAt)}{ultimoFase.createdByName ? ` · ${ultimoFase.createdByName}` : ''}{fases.length > 1 ? ` · +${fases.length - 1} fase(s)` : ''}</span>
      </div>
    );
  }
  return <div className="prot" title={`Justificativa: ${p!.reason}`}><small>PROTOCOLO · {p!.stage === 'TRIAGEM' ? 'TRIAGEM' : 'ACOMPANHAMENTO'}</small><b>{p!.protocol}</b><span>{dataCurta(p!.createdAt)}{p!.createdByName ? ` · ${p!.createdByName}` : ''}{fases.length ? ` · +${fases.length} de fase` : ''}</span></div>;
}

/** Botão da ação da etapa; sem permissão, mostra o motivo em vez do botão. */
export function BotaoAcao({ acao, nome, pode, abrir }: { acao: AcaoEtapa | null; nome: string; pode: (permissao: string) => boolean; abrir: (a: AcaoEtapa) => void }) {
  if (!acao) return null;
  if (!pode(acao.permissao)) return <span className="semperm" title={`Requer a permissão ${acao.permissao}`}>{acao.rotulo}: sem permissão</span>;
  return <button type="button" className="btn dk" onClick={() => abrir(acao)} aria-label={`${acao.rotulo}: ${nome}`}>{acao.rotulo} →</button>;
}

export function EmpresaCard({ l, abrir, agir, pode, remover }: { l: LinhaEmpresa; abrir: () => void; agir: (a: AcaoEtapa) => void; pode: (permissao: string) => boolean; remover?: () => void }) {
  const { e, status, pend } = l;
  const st = STATUS[status], et = etapaDe(status);
  const res = resultadoTriagem(e);
  const dias = diasNaEtapa(e, status);
  const n1Pend = l.n1.status !== 'CONCLUIDA' && l.n1.status !== 'OK' ? l.n1.pendingCount : 0;
  return (
    <article className="co" data-empresa={e.id} aria-label={e.name}>
      <FaixaOrigem l={l} />
      <div className={`cb${anelDisec(status) ? '' : ' sem-dis'}`}>
        <div className="who"><span className="av" aria-hidden="true">{iniciais(e.name || '?')}</span><div style={{ minWidth: 0 }}><h3 title={e.name}>{e.name}</h3><small>{[e.sector, e.city].filter(Boolean).join(' · ') || 'Setor e cidade não informados'}</small></div></div>
        <div className="stg" style={css({ '--c': COR_ETAPA[status], '--bg2': FUNDO_ETAPA[status] })}>
          <div className="t"><b>{st.rotulo}</b><span>Etapa <b>{et.numero}</b> de 7</span></div>
          <StepperCircular status={status} />
          <p><span>{st.ajuda}</span>{dias != null && <em>{dias === 0 ? 'desde hoje' : `há ${plural(dias, 'dia', 'dias')}`}</em>}</p>
        </div>
        <Protocolo l={l} />
        <dl className="info">
          <div><dt>{e.documentType === 'CPF' ? 'CPF' : 'CNPJ'}</dt><dd className={e.document ? '' : 'falta'}>{e.document || (e.documentType ? '—' : 'Não cadastrado')}</dd></div>
          <div><dt>Telefone</dt><dd className={e.contactPhone ? '' : 'falta'}>{fone(e.contactPhone) || 'Não informado'}</dd></div>
          <div className="w"><dt>E-mail</dt><dd className={`em${e.contactEmail ? '' : ' falta'}`} title={e.contactEmail || ''}>{e.contactEmail || 'Não informado'}</dd></div>
        </dl>
        <BlocoN1 l={l} />
        <BlocoDisec status={status} />
        {pend.length
          ? <div className="pd"><span>{plural(pend.length, 'pendência', 'pendências')}</span><span className="tag" title={pend.map((p) => p.rotulo).join('\n')}>{n1Pend ? `${n1Pend} conferência(s) da N1 pendente(s)` : pend[0].rotulo}</span></div>
          : <div className="pd z">Sem pendências</div>}
        <div className="mt" aria-label="Resultado DISEC">
          <div className={res ? 'ok' : ''}><small>NOTA</small><b>{res?.nota ?? '—'}</b></div>
          <div className={res ? 'ok' : ''}><small>MATURIDADE</small><b className={res ? 'v' : ''}>{res?.maturidade ?? '—'}</b></div>
          <div className={res ? 'ok' : ''}><small>TRILHA</small><b className={res?.trilha ? 'v' : ''} title={res?.trilha || ''}>{res?.trilha || '—'}</b></div>
        </div>
        <div className="ft">
          <div><small className="lbl">Responsável</small><b>{e.assignedName || e.responsible || 'Sem responsável'}</b><small>Cadastrada em {dataCurta(e.registeredAt || e.createdAt)}</small></div>
          <div className="btns">
            {remover && <BotaoRemoverEmpresa nome={e.name} aoClicar={remover} />}
            <button type="button" className="btn" onClick={abrir} aria-label={`Ver empresa ${e.name}`}>Ver empresa</button>
            <BotaoAcao acao={acaoDaEtapa(l)} nome={e.name} pode={pode} abrir={agir} />
          </div>
        </div>
      </div>
    </article>
  );
}
