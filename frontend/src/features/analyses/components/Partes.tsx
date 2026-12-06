/** Peças reutilizadas pela linha da fila e pelo painel da empresa. */
import type { CSSProperties, MouseEvent, ReactElement } from 'react';
import { ETAPAS_FLUXO } from '../config';
import { acao, atraso, dataBr, fmtDuracao, parada, prazoEtapa, relativo, situacao, tempoNaEtapa, type Contexto } from '../regras';
import type { AcaoTipo, Analistas, Empresa, EtapaIndice } from '../types';
import { IconeCadeado, IconeCheck, IconePessoaMais, IconeRelogio, IconeSeta } from './Icones';

const cssVar = (nome: string, valor: string) => ({ [nome]: valor }) as CSSProperties;

export function ChipEtapa({ k }: { k: EtapaIndice }): ReactElement {
  const c = ETAPAS_FLUXO[k].c;
  return (
    <span
      className="stg"
      style={{ background: `color-mix(in srgb,${c} 24%,#fff)`, color: `color-mix(in srgb,${c} 88%,#000)`, boxShadow: `inset 0 0 0 1px color-mix(in srgb,${c} 55%,#fff)`, alignSelf: 'flex-start' }}
    >
      <span className="dot" style={{ background: c }} />
      {ETAPAS_FLUXO[k].n}
    </span>
  );
}

export function PassosEtapa({ k }: { k: EtapaIndice }): ReactElement {
  return (
    <span className="sp" role="img" aria-label={`Etapa ${k + 1} de 4: ${ETAPAS_FLUXO[k].n}`}>
      {ETAPAS_FLUXO.map((s, i) => (
        <span key={s.n} style={{ display: 'contents' }}>
          {i < k || (k === 3 && i === 3) ? (
            <b className="d" style={cssVar('--c', s.c)}><IconeCheck /></b>
          ) : i === k ? (
            <b className="c" style={cssVar('--c', s.c)} />
          ) : (
            <b />
          )}
          {i < 3 && (i < k ? <u className="d" style={cssVar('--c', s.c)} /> : <u />)}
        </span>
      ))}
    </span>
  );
}

export function NotaDisec({ e, live }: { e: Empresa; live: boolean }): ReactElement {
  if (e.nota === null || e.nota === undefined) return <span className="sm2">{live ? 'Sem nota DISEC publicada' : 'Sem nota DISEC'}</span>;
  const v = e.nota;
  const cor = v >= 70 ? 'var(--cor-positivo-texto)' : v >= 50 ? 'var(--cor-alerta-texto)' : 'var(--cor-perigo-texto)';
  return (
    <div className="ds adtis-vivid-score">
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 6 }}>
        <b style={{ fontSize: 20, color: cor, lineHeight: 1 }}>{v}</b>
        <small>/100 DISEC consolidado</small>
      </div>
      <div className="mb"><i style={{ width: `${v}%`, background: 'var(--adtis-vivid-gradient)' }} /></div>
    </div>
  );
}

export function SituacaoEtapa({ e, live }: { e: Empresa; live: boolean }): ReactElement {
  const c = situacao(e);
  // Na sessão real, o texto detalhado do servidor fica como dica sobre o selo do layout.
  const dica = live && e._real ? [e.evaluationLabel, e.nextAction].filter(Boolean).join(' · ') || undefined : undefined;
  if (c === 'pend') return (<><span className="warn" title={dica}>Preenchimento pendente</span><small className="sm2">Aguardando o analista</small></>);
  if (c === 'dir') return (<><span className="stg s-lk" title={dica}><IconeCadeado />Sem analista</span><small className="sm2">Direcione para liberar o preenchimento</small></>);
  if (c === 'lock') return (<><span className="stg s-lk" title={dica}><IconeCadeado />Aguardando liberação</span><small className="sm2">Liberação feita em outra área</small></>);
  if (c === 'lib') return (<><span className="stg s-lb" title={dica}>Liberado para preencher</span><small className="sm2">DISEC disponível</small></>);
  if (c === 'ok' && e.k < 2) return (<><span className="stg s-ok" title={dica}>Etapa concluída</span><small className="sm2">Pronta para avançar</small></>);
  return (<><span title={dica}><NotaDisec e={e} live={live} /></span><small className="sm2">{c === 'ok' ? 'DISEC preenchido · pronto para publicar' : 'Publicada'}</small></>);
}

export function BotaoAcao({ e, ctx, pequeno, onAcao }: { e: Empresa; ctx: Contexto; pequeno?: boolean; onAcao: (e: Empresa, tipo: AcaoTipo) => void }): ReactElement {
  const a = acao(e, ctx);
  const estilo: CSSProperties = { whiteSpace: 'nowrap', ...(pequeno ? { minHeight: 34, padding: '0 12px', fontSize: 13 } : {}) };
  if (!a.tipo)
    return (
      <button className="btn" type="button" disabled title={a.bloqueio} style={estilo}>
        <IconeCadeado />
        {a.rotulo}
      </button>
    );
  const tipo = a.tipo;
  return (
    <button className={tipo === 'view' ? 'btn' : 'btn p'} type="button" data-a={tipo} data-id={e.id} style={estilo} onClick={() => onAcao(e, tipo)}>
      {a.rotulo}
    </button>
  );
}

/**
 * Célula do responsável, no visual do layout: bolinha com iniciais + nome + seta, ou o botão
 * tracejado "Atribuir analista". Na sessão real a permissão vem do servidor e o clique abre a
 * atribuição oficial (tratado por quem recebe onDirecionar).
 */
export function Responsavel({
  e,
  analistas,
  live,
  podeDirecionar,
  onDirecionar,
}: {
  e: Empresa;
  analistas: Analistas;
  live: boolean;
  podeDirecionar: boolean;
  onDirecionar: (e: Empresa, ev: MouseEvent<HTMLButtonElement>) => void;
}): ReactElement {
  const dono = e.o ? analistas[e.o] : undefined;
  const nome = dono?.[0] || (e.o ? String(e.ownerName || '') : '');
  const cor = dono?.[1] ?? 'var(--cor-primario)';
  const pode = live && e._real ? !!window.adtisCanAssignAnalysis?.(e) : podeDirecionar;
  const bolinha = <span className="an" style={{ background: cor }} aria-hidden="true">{iniciaisNome(nome)}</span>;
  if (!pode)
    return nome ? (
      <span className="owp">{bolinha}<span className="sr">{nome}</span></span>
    ) : (
      <span className="owp" title="Sem permissão para atribuir analista" style={{ color: 'var(--cor-texto-suave)' }}>—</span>
    );
  return nome ? (
    <button className="owb" type="button" data-dir={e.id} aria-haspopup="true" aria-label={`Alterar analista de ${e.n}`} onClick={(ev) => onDirecionar(e, ev)}>
      {bolinha}
      <span className="sr">{nome}</span>
      <IconeSeta />
    </button>
  ) : (
    <button className="owb dirb" type="button" data-dir={e.id} aria-haspopup="true" aria-label={`Atribuir analista para ${e.n}`} onClick={(ev) => onDirecionar(e, ev)}>
      <IconePessoaMais tamanho={14} />
      Atribuir analista
    </button>
  );
}

export const iniciaisNome = (n: string) =>
  n
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0])
    .join('')
    .toUpperCase();

/**
 * Contador da etapa: há quanto tempo a empresa está na etapa atual (data real de entrada, atualizado
 * a cada minuto) e, passado o prazo da etapa, há quanto tempo está atrasada. Sem data de entrada,
 * mostra a última atualização como antes.
 */
export function TempoEtapa({ e, agora }: { e: Empresa; agora: Date }): ReactElement {
  const t = tempoNaEtapa(e, agora);
  if (t === null || !e.desde)
    return (
      <span style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
        {dataBr(e)}
        {parada(e, agora) ? (
          <span className="sla"><IconeRelogio />Parada {relativo(e, agora)}</span>
        ) : (
          <span style={{ color: 'var(--cor-texto-suave)' }}>{relativo(e, agora)}</span>
        )}
      </span>
    );
  const prazo = prazoEtapa(e);
  const a = atraso(e, agora);
  const etapa = ETAPAS_FLUXO[e.k].n;
  const entrada = new Date(e.desde).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
  return (
    <span style={{ display: 'flex', flexDirection: 'column', gap: 4 }} data-tempo-etapa={e.id} title={`Entrou em ${etapa} em ${entrada}${prazo ? ` · prazo da etapa: ${prazo} dias` : ''}`}>
      <span>
        {e.k === 3 ? 'Publicada há ' : `Em ${etapa} há `}
        <time dateTime={e.desde}><b style={{ whiteSpace: 'nowrap' }}>{fmtDuracao(t)}</b></time>
      </span>
      {a !== null && a > 0 ? (
        <span className="sla"><IconeRelogio />Atrasada {fmtDuracao(a)}</span>
      ) : a !== null ? (
        <span style={{ color: 'var(--cor-texto-suave)', fontSize: 12 }}>Prazo: faltam {fmtDuracao(-a)}</span>
      ) : null}
    </span>
  );
}
