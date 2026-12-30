/**
 * Peças do modelo para elegibilidade e encaminhamento: cartões F1/F3/F4, "Resultado da
 * filtragem", botão "Encaminhar ao sistema", modal "Ver por que" e modal de encaminhamento.
 * O encaminhamento é uma ação só: leva a oportunidade a "Em análise" (exigência do servidor) e cria a
 * startup na Central de Análise. Dentro dos critérios basta a confirmação; fora deles (exceção) exige
 * justificativa e senha. Sessão sem confirmação recente solicita a senha antes de retomar o envio.
 * O descarte é uma ação separada, com justificativa no histórico.
 */
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { cnpjValido, mascaraCnpj, soDigitos } from './cnpj';
import { reauthenticate } from '../../admin/shared';
import type { ContextoDiag } from './contexto';
import { BarraH } from './Graficos';
import { FATORES, TR_C, VERT_C, VERT_S, type Linha } from './dadosCaptacao';
import {
  ADER_LABEL, ELEG_TXT, FCOL, FSYM, ORDEM_FILTROS, REGRAS_VERSAO, avaliar,
  type Avaliacao, type Filtro, type Perfil, type Situacao,
} from './regrasElegibilidade';
import { ETAPAS, OPORTUNIDADE, chaveDiag, dataHora, iniciais, lerJson, progressoDiag, telefone } from './formato';
import { MaturidadePill, PlanoLead, TrilhaProvavel } from './PlanoLead';

/** Passos até "Em análise" a partir de cada estado (mesma ordem exigida por captacao.update_child_opportunity). */
const CAMINHO_ATE_ANALISE: Record<string, string[]> = {
  IDENTIFIED: ['TRIAGE', 'CONTACT', 'ANALYSIS'],
  TRIAGE: ['CONTACT', 'ANALYSIS'],
  CONTACT: ['ANALYSIS'],
  DISCARDED: ['TRIAGE', 'CONTACT', 'ANALYSIS'],
  ANALYSIS: [],
};

export const DIM_COR = ['#059669', '#0284C7', '#7C3AED', '#D97706', '#E5484D'];
const SIM_NAO: Record<string, string> = { '1': 'Sim', '0': 'Não' };

export const fstyle = (st: Filtro['st']): CSSProperties => {
  const c = FCOL[st] ?? FCOL['Pendente de informação'];
  return { display: 'inline-block', padding: '2px 8px', borderRadius: 999, fontSize: 12, fontWeight: 700, background: c[0], color: c[1] };
};

export function FiltroCard({ k, f }: { k: string; f: Filtro }) {
  return (
    <div className="fcard">
      <div className="between"><strong>{k} · {f.nome}</strong><span style={fstyle(f.st)}>{FSYM[f.st]} {f.st}</span></div>
      <p style={{ margin: '6px 0 4px', fontSize: 13 }}>{f.just}</p>
      <div style={{ fontSize: 12, color: 'var(--muted)' }}>Fonte: {f.fonte}<br />Regra: {f.regra} · {REGRAS_VERSAO}</div>
    </div>
  );
}

export const corSituacao = (s: Situacao) => (s === 'ELEG' ? '#059669' : s === 'NAO' ? '#475569' : s === 'REVISAO' ? '#C2410C' : '#0284C7');
export const tituloEncaminhavel = (s: Situacao) => (s === 'ELEG' ? 'É encaminhável' : s === 'NAO' ? 'Não é encaminhável' : s === 'REVISAO' ? 'Precisa de revisão' : s === 'AVAL' ? 'Potencialmente encaminhável' : 'Ainda preenchendo');

export function EgHero({ av, titulo, frase }: { av: Avaliacao; titulo: string; frase: string }) {
  return (
    <div className="eg-hero" style={{ background: corSituacao(av.sit), margin: 0 }}>
      <div><div className="eg-k">Resultado da filtragem</div><div className="eg-t">{titulo}</div><p>{frase}</p></div>
      <div className="eg-m"><b>{av.aprovados} de 3</b><span>filtros aprovados</span>
        <div className="eg-segs">{ORDEM_FILTROS.map((k) => <span key={k} className="eg-s" style={{ background: av.F[k].st === 'Aprovado' ? '#fff' : 'rgba(255,255,255,.28)' }} />)}</div>
      </div>
    </div>
  );
}

const fraseEnc = (av: Avaliacao, concluido: boolean) => av.sit === 'ELEG'
  ? (concluido ? 'Aprovada nos três filtros e com o formulário concluído.' : 'Aprovada nos três filtros, falta concluir o formulário.')
  : av.sit === 'NAO' ? 'Pelo menos um filtro reprovou a empresa.' : 'Falta confirmar ou revisar algum filtro.';

/** Botão do modelo ("Encaminhar ao GTS"), aqui encaminhando ao sistema (Central de Análise). */
export function GtsBtn({ c, l, big }: { c: ContextoDiag; l: Linha; big?: boolean }) {
  const cls = `btn-gts${big ? ' big' : ''}`;
  if (l.estado === 'CONVERTED') return <span className={`gts-ok${big ? ' big' : ''}`} title="Empresa já criada na Central de Análise">✓ Encaminhada</span>;
  if (!c.estadosProntos) return <button type="button" className={cls} disabled>Conferindo…</button>;
  if (l.estado === 'DISCARDED') return <span className="mut">Descartada</span>;
  if (l.av.motivos.length) return <button type="button" className={`${cls} exc`} title={`Fora dos critérios: ${l.av.motivos.join(' ')} Só com justificativa e confirmação de senha.`} onClick={() => c.abrirEncaminhar(l.d)}>Encaminhar (exceção)</button>;
  return <button type="button" className={cls} onClick={() => c.abrirEncaminhar(l.d)}>Encaminhar ao sistema</button>;
}

/* ---------- carga do detalhe e da oportunidade ---------- */
function useLead(c: ContextoDiag, alvo: { instancia: string; id: string }) {
  const [detalhe, setDetalhe] = useState<any>(null);
  const [opp, setOpp] = useState<any>(null);
  const [erro, setErro] = useState<string | null>(null);
  useEffect(() => {
    const ctrl = new AbortController();
    const base = `${encodeURIComponent(alvo.instancia)}/${encodeURIComponent(alvo.id)}`;
    Promise.all([c.api(`/api/filho/diagnosticos/${base}`, { signal: ctrl.signal }), c.api(`/api/filho/oportunidades/${base}`, { signal: ctrl.signal })])
      .then(async ([d, o]) => {
        if (ctrl.signal.aborted) return;
        if (!d.ok) throw new Error('Diagnóstico indisponível.');
        setDetalhe(await lerJson(d));
        if (o.ok) setOpp(await lerJson(o));
      })
      .catch((e) => { if (!ctrl.signal.aborted && e.name !== 'AbortError') setErro(e.message || 'Falha ao carregar o lead.'); });
    return () => ctrl.abort();
  }, [alvo.instancia, alvo.id]);
  return { detalhe, opp, setOpp, erro };
}

/** Perfil completo (detalhe do diagnóstico) avaliado contra os demais diagnósticos carregados. */
export function avaliarDetalhe(c: ContextoDiag, alvo: { instancia: string; id: string }, det: any, opp: any) {
  const linha = c.linhas.find((l) => chaveDiag(l.d) === chaveDiag(alvo));
  const ident = det?.identificacao || {}, s1 = det?.etapas?.['1']?.dados || {};
  const etapa = Number(det?.etapa ?? linha?.d.etapa ?? 0);
  const res = det?.resultado;
  const perfil: Perfil = {
    chave: chaveDiag(alvo), org: ident.organizacao || s1.organizacao || linha?.nome || '',
    resp: ident.nome || s1.responsavel || linha?.p?.responsavel, email: ident.email || s1.email || linha?.p?.email,
    telefone: ident.telefone || s1.telefone || linha?.p?.telefone, setor: s1.setor || linha?.d.setor || undefined,
    tipo: s1.tipo ?? '', porte: s1.porte ?? '', consentimento: det ? Boolean(det.consentimento) : undefined,
    concluido: etapa >= 5, etapa, percentual: res?.percentual ?? null, vertical: linha?.p?.suggested_vertical ?? null,
    convertida: opp?.state === 'CONVERTED' || Boolean(opp?.companyId),
  };
  const outros = c.linhas.filter((l) => chaveDiag(l.d) !== perfil.chave).map((l) => l.perfil);
  return { perfil, av: avaliar(perfil, [...outros, perfil]), linha, ident, s1, etapa, res };
}

/* ---------- blocos comuns do lead ---------- */
const meta = (pares: Array<[string, any]>) => (
  <dl className="meta">{pares.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v ? String(v) : <span style={{ color: 'var(--muted)' }}>—</span>}</dd></div>)}</dl>
);
export const bloco = (n: string | number, t: string, corpo: ReactNode) => <section className="blk span3"><h3><span className="letter">{n}</span>{t}</h3>{corpo}</section>;
export const tile = (l: string, v: ReactNode, s: string, cor: string) => <div className="lk" style={{ '--c': cor } as CSSProperties}><span>{l}</span><b>{v}</b><small>{s}</small></div>;

function Respostas({ det, aberto = false }: { det: any; aberto?: boolean }) {
  const catalogo: any[] = Array.isArray(det?.catalogo) ? det.catalogo : [];
  const respostas = [2, 3, 4].flatMap((n) => {
    const dados: any[] = Array.isArray(det?.etapas?.[String(n)]?.dados) ? det.etapas[String(n)].dados : [];
    return dados.map((r) => ({ etapa: n, r, q: catalogo.find((q) => q.indice === r.indice) }));
  });
  if (!respostas.length) return null;
  return (
    <details className="pkjson" style={{ marginTop: 6 }} open={aberto}>
      <summary>Respostas do diagnóstico ({respostas.length} perguntas)</summary>
      <div style={{ padding: '6px 14px 12px', display: 'flex', flexDirection: 'column', gap: 8 }}>
        {respostas.map(({ etapa: n, r, q }) => {
          const valores: string[] = Array.isArray(r.valores) ? r.valores : [];
          const sn = q?.tipo === 'sn' || (!q?.tipo && valores.length <= 1 && ['0', '1'].includes(valores[0]));
          const texto = sn ? (SIM_NAO[valores[0]] ?? '—') : `${valores.length} marcada(s)`;
          const cor = sn ? (valores[0] === '1' ? '#14574B' : valores[0] === '0' ? '#A34444' : '#60756F') : 'var(--ink)';
          return (
            <div key={`${n}-${r.indice}`} style={{ display: 'flex', justifyContent: 'space-between', gap: 14, fontSize: 13, borderTop: '1px solid var(--line)', paddingTop: 8 }}>
              <span><span className="mut">Etapa {n} · </span>{q?.texto ?? `Pergunta ${r.indice + 1}`}</span>
              <span style={{ whiteSpace: 'nowrap', fontWeight: 600, color: cor }}>{texto}</span>
            </div>
          );
        })}
      </div>
    </details>
  );
}

/** Avanço do formulário etapa a etapa: concluídas (com data e respostas), a atual e as que faltam. */
export function ProgressoEtapas({ det, etapa }: { det: any; etapa: number }) {
  const { feitas, atual } = progressoDiag(etapa);
  return (
    <ol className="etp" aria-label="Avanço do formulário">
      {ETAPAS.map((nome, i) => {
        const n = i + 1, info = det?.etapas?.[String(n)];
        const qtd = Array.isArray(info?.dados) ? info.dados.length : 0;
        const estado = n <= feitas ? 'ok' : n === atual ? 'agora' : 'falta';
        return (
          <li key={nome} className={estado}>
            <i aria-hidden="true">{estado === 'ok' ? '✓' : n}</i>
            <span><b>Etapa {n} · {nome}</b>
              <small>{estado === 'ok' ? `concluída${info?.concluida_em ? ' ' + dataHora(info.concluida_em) : ''}${n >= 2 && n <= 4 ? ` · ${qtd} respostas` : ''}` : estado === 'agora' ? 'em preenchimento' : 'aguardando'}</small>
            </span>
          </li>
        );
      })}
    </ol>
  );
}

export function Resultado({ det, etapa, comRespostas }: { det: any; etapa: number; comRespostas?: boolean }) {
  const res = det?.resultado;
  if (!res) return (
    <>
      <p className="sub" style={{ margin: 0 }}>O resultado sai quando as 5 etapas forem concluídas. Até lá, o lead mostra o que já foi respondido: {progressoDiag(etapa).texto}.</p>
      <ProgressoEtapas det={det} etapa={etapa} />
      {comRespostas && <Respostas det={det} aberto />}
    </>
  );
  return (
    <>
      <div className="resrow">
        <div className="resl">
          <div className="sub">Resultado final</div>
          <div style={{ fontSize: 64, fontWeight: 700, lineHeight: 1.05, color: '#14574B' }}>{res.percentual}%</div>
          <p className="sub" style={{ margin: '10px 0 0' }}>Autodiagnóstico preliminar do formulário{res.nivel ? ` · nível ${res.nivel}` : ''}.</p>
        </div>
        <div className="resr">
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {(res.dimensoes || []).map((x: any, i: number) => <BarraH key={x.nome} rotulo={x.nome} valor={x.percentual} total={100} cor={DIM_COR[i % 5]} direita={`${x.percentual}%`} larguraRotulo="240px" />)}
          </div>
          <p className="sub" style={{ margin: '4px 0 0' }}><strong style={{ color: 'var(--ink)' }}>Pontos fortes:</strong> {res.pontos_fortes?.length ? res.pontos_fortes.join(', ') : 'nenhuma dimensão acima de 70%'}</p>
          <p className="sub" style={{ margin: 0 }}><strong style={{ color: 'var(--ink)' }}>Pontos de atenção:</strong> {res.pontos_atencao?.length ? res.pontos_atencao.join(', ') : 'nenhuma dimensão abaixo de 50%'}</p>
        </div>
      </div>
      {comRespostas && <Respostas det={det} />}
    </>
  );
}

export const perfilOrg = (perfil: Perfil, s1: any, av: Avaliacao, extra: Array<[string, any]>) => meta([
  ['Nome da organização', perfil.org], ['Tipo de organização', s1.tipo], ['Setor', perfil.setor], ['Porte', s1.porte], ['Tempo de atuação', s1.tempo],
  ['Responsável', perfil.resp], ['E-mail', perfil.email], ['Telefone ou WhatsApp', telefone(perfil.telefone)],
  ['Vertical preliminar', av.F.F1.vertical ? VERT_S[av.F.F1.vertical] ?? av.F.F1.vertical : ''], ...extra,
]);

export function PorQue({ av, concluido, rotulo }: { av: Avaliacao; concluido: boolean; rotulo?: string }) {
  return (
    <>
      <EgHero av={av} titulo={rotulo ?? tituloEncaminhavel(av.sit)} frase={fraseEnc(av, concluido)} />
      <div className="fgrid">{ORDEM_FILTROS.map((k) => <FiltroCard key={k} k={k} f={av.F[k]} />)}</div>
      {av.motivos.length > 0 && <div className="note"><strong>O que falta:</strong><ul style={{ margin: '6px 0 0', paddingLeft: 18 }}>{av.motivos.map((x) => <li key={x}>{x}</li>)}</ul></div>}
    </>
  );
}

function useEsc(fechar: () => void, bloqueado: boolean) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.focus();
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape' && !bloqueado) fechar(); };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [fechar, bloqueado]);
  return ref;
}

/* ---------- "Ver por que": elegibilidade de uma empresa da Central ---------- */
export function ElegibilidadeModal({ c, l, fechar }: { c: ContextoDiag; l: Linha; fechar: () => void }) {
  const painel = useEsc(fechar, false);
  const { av, perfil } = l;
  const tit = av.sit === 'ELEG' ? 'É elegível' : av.sit === 'NAO' ? 'Não é elegível' : av.sit === 'REVISAO' ? 'Precisa de revisão humana' : av.sit === 'AVAL' ? 'Potencialmente elegível' : 'Ainda em preenchimento';
  const frase = av.sit === 'ELEG' ? `A empresa foi aprovada nos três filtros${l.concluido ? ' e concluiu o formulário, por isso pode ser encaminhada ao sistema.' : ', mas ainda não concluiu o formulário.'}`
    : av.sit === 'NAO' ? 'Pelo menos um filtro reprovou a empresa. Veja abaixo qual e por quê.' : 'Falta confirmar ou revisar algum filtro antes de decidir.';
  return (
    <div className="dg-modal">
      <div className="ov" onMouseDown={(e) => { if (e.target === e.currentTarget) fechar(); }}>
        <div className="ov-panel" role="dialog" aria-modal="true" aria-labelledby="egTitle" ref={painel} tabIndex={-1}>
          <header className="ov-head">
            <div>
              <span className="eyebrow">ELEGIBILIDADE</span>
              <h2 id="egTitle" style={{ fontSize: 22, marginTop: 2 }}>{l.nome}</h2>
              <div className="sub">{[perfil.setor, l.d.instancia].filter(Boolean).join(' · ')}</div>
              <div className="sub">{[perfil.resp, perfil.email, telefone(perfil.telefone)].filter(Boolean).join(' · ') || 'Contato visível apenas com a pontuação do servidor'}</div>
            </div>
            <div className="row"><button type="button" className="btn ghost sm" onClick={() => { fechar(); c.abrirLead(l.d); }}>Abrir lead</button><button type="button" className="btn" onClick={fechar}>Fechar</button></div>
          </header>
          <div className="ov-body lead">
            <div className="span3"><EgHero av={av} titulo={tit} frase={frase} /></div>
            <div className="fgrid span3">{ORDEM_FILTROS.map((k) => <FiltroCard key={k} k={k} f={av.F[k]} />)}</div>
            {bloco('i', 'Perfil considerado', meta([
              ['Setor', perfil.setor], ['Aderência em saúde', ADER_LABEL[av.aderencia]], ['Vertical preliminar', av.F.F1.vertical ? VERT_S[av.F.F1.vertical] ?? av.F.F1.vertical : ''],
              ['Formulário', l.concluido ? 'Concluído' : `${progressoDiag(l.d.etapa).feitas} de 5 etapas`], ['Diagnóstico', l.p && l.concluido ? `${l.p.percentual}%` : 'Indisponível'],
              ['No sistema', l.estado === 'CONVERTED' ? 'Sim · empresa criada' : 'Ainda não'],
            ]))}
            {av.motivos.length
              ? <div className="note span3"><strong>O que impede o encaminhamento agora:</strong><ul style={{ margin: '6px 0 0', paddingLeft: 18 }}>{av.motivos.map((x) => <li key={x}>{x}</li>)}</ul></div>
              : <div className="note b span3"><strong>Nada impede o encaminhamento.</strong> O botão "Encaminhar ao sistema" fica na Visão analítica e funil.</div>}
          </div>
          <footer className="ov-foot"><button type="button" className="btn ghost" onClick={fechar}>Fechar</button></footer>
        </div>
      </div>
    </div>
  );
}

/* ---------- Encaminhar ao sistema (conferência + ação real) ---------- */
export function EncaminharModal({ c, alvo, fechar }: { c: ContextoDiag; alvo: { instancia: string; id: string }; fechar: () => void }) {
  const { detalhe, opp, setOpp, erro } = useLead(c, alvo);
  const canAssign = c.can('captacao.assign'), canDecide = c.can('captacao.decide');
  const canConvert = canDecide && canAssign && c.can('startup.analysis.create');
  const [ocupado, setOcupado] = useState(false);
  const [aviso, setAviso] = useState<{ t: string; erro?: boolean } | null>(null);
  const [ok, setOk] = useState(false);
  const [just, setJust] = useState('');
  const [senha, setSenha] = useState('');
  const [precisaReautenticar, setPrecisaReautenticar] = useState(false);
  const [descartando, setDescartando] = useState(false);
  // Empresas do formulário não usam CPF; o CNPJ é opcional e pode ser informado depois, na triagem.
  // Cidade e estágio não são digitados: o servidor usa os dados do formulário (estágio pelo tempo de atuação).
  const [conv, setConv] = useState({ doc: '', email: '' });
  const cnpjOk = !conv.doc.trim() || cnpjValido(conv.doc);
  const painel = useEsc(fechar, ocupado);
  const { perfil, av, s1, etapa, res, linha } = avaliarDetalhe(c, alvo, detalhe, opp);
  const p = linha?.p;

  useEffect(() => { if (detalhe) setConv((v) => ({ ...v, email: perfil.email || '' })); }, [detalhe]);

  const convertida = opp?.state === 'CONVERTED' || Boolean(opp?.companyId);
  const excecao = av.motivos.length > 0;
  const exigeSenha = excecao || precisaReautenticar;
  const minJust = excecao ? 30 : 8;
  const motivoEnvio = just.trim() || `Encaminhamento autorizado do diagnóstico ${perfil.org}.`;
  const pacote = {
    instanceId: alvo.instancia, personId: alvo.id, revision: opp?.revision ?? null, reason: motivoEnvio, name: perfil.org,
    sector: perfil.setor || '', documentType: conv.doc.trim() ? 'CNPJ' : '', document: conv.doc.trim() ? '(informado na conferência)' : '',
    contactName: perfil.resp || '', email: conv.email.trim(),
    captacao: { regras_versao: REGRAS_VERSAO, elegibilidade: ELEG_TXT[av.sit][0], filtros: ORDEM_FILTROS.map((k) => ({ filtro: k, nome: av.F[k].nome, situacao: av.F[k].st, justificativa: av.F[k].just })), pendencias: av.motivos, excecao },
    pontuacao_servidor: p ? { lead_score: p.lead_score, trilha: p.projected_track, vertical: p.suggested_vertical, fatores: p.score_breakdown ?? null } : null,
    diagnostico: res ? { percentual: res.percentual, nivel: res.nivel, dimensoes: (res.dimensoes || []).map((x: any) => ({ nome: x.nome, pct: x.percentual })) } : null,
  };

  /** Muda o estado da oportunidade e devolve a versão atualizada (o servidor exige a revisão atual). */
  const transicionar = async (state: string, reason: string, revision = Number(opp?.revision || 1)) => {
    const r = await c.api(`/api/filho/oportunidades/${encodeURIComponent(alvo.instancia)}/${encodeURIComponent(alvo.id)}`, {
      method: 'POST', headers: { 'Idempotency-Key': crypto.randomUUID() },
      body: JSON.stringify({ revision, state, reason }),
    });
    const d = await lerJson(r);
    if (!r.ok) throw Object.assign(new Error(d?.detail || d?.message || 'Não foi possível atualizar a oportunidade.'), { code: d?.code });
    setOpp(d);
    return d;
  };

  /**
   * Encaminhamento em uma ação: leva a oportunidade a "Em análise" (exigência do servidor para criar a empresa)
   * e cria a empresa na Central de Análise. Fora dos critérios, exige justificativa e confirmação de senha.
   */
  const encaminhar = async () => {
    if (!canConvert || !opp) return;
    if (!conv.email.trim()) { setAviso({ t: 'Informe o e-mail da empresa.', erro: true }); return; }
    if (!cnpjOk) { setAviso({ t: 'CNPJ inválido. Confira os números ou deixe em branco para informar depois.', erro: true }); return; }
    if (excecao && just.trim().length < minJust) { setAviso({ t: `A exceção exige justificativa de pelo menos ${minJust} caracteres.`, erro: true }); return; }
    if (exigeSenha && !senha) { setAviso({ t: 'Confirme sua senha para continuar o encaminhamento.', erro: true }); return; }
    if (!ok) { setAviso({ t: 'Confirme a revisão antes de encaminhar.', erro: true }); return; }
    setOcupado(true); setAviso(null);
    const motivo = (excecao ? '[Exceção aos filtros] ' : '') + motivoEnvio;
    try {
      if (exigeSenha) await reauthenticate(senha);
      // O banco só aceita a sequência Identificada → Triagem → Contato → Em análise; cada passo fica no histórico.
      let atual = opp;
      for (const proximo of CAMINHO_ATE_ANALISE[atual.state] ?? []) atual = await transicionar(proximo, motivo, Number(atual.revision));
      if (atual.state !== 'ANALYSIS') throw new Error(`A oportunidade está em "${OPORTUNIDADE[atual.state] ?? atual.state}" e não pode ser encaminhada.`);
      const r = await c.api('/api/filho/convert-to-startup', {
        method: 'POST', headers: { 'Idempotency-Key': crypto.randomUUID() },
        body: JSON.stringify({ instanceId: alvo.instancia, personId: alvo.id, revision: atual.revision, reason: motivo, name: perfil.org, sector: perfil.setor || 'Tecnologia', documentType: conv.doc.trim() ? 'CNPJ' : '', document: soDigitos(conv.doc), contactName: perfil.resp || perfil.org, email: conv.email.trim(), analise: pacote.captacao }),
      });
      const d = await lerJson(r);
      if (!r.ok) throw Object.assign(new Error(d?.detail || d?.message || 'Não foi possível encaminhar.'), { code: d?.code });
      setOpp(d?.opportunity ?? atual); setOk(false); setJust('');
      setAviso({ t: `${perfil.org} encaminhada: empresa criada na Central de Análise e vinculada à oportunidade.` });
      c.recarregar();
    } catch (e) {
      if (e instanceof Error && 'code' in e && e.code === 'REAUTH_REQUIRED') {
        setPrecisaReautenticar(true);
        setAviso({ t: 'Por segurança, confirme sua senha e clique novamente em encaminhar. Os dados preenchidos foram mantidos.', erro: true });
      } else {
        setAviso({ t: (e instanceof Error && e.message) || 'Erro de rede ao encaminhar.', erro: true });
      }
    }
    finally { setSenha(''); setOcupado(false); }
  };

  /** Descarte: ação separada, com justificativa registrada no histórico. */
  const descartar = async () => {
    if (!canDecide || !opp) return;
    if (just.trim().length < 8) { setAviso({ t: 'Escreva na justificativa o motivo do descarte (mínimo de 8 caracteres).', erro: true }); return; }
    setOcupado(true); setAviso(null);
    try {
      const d = await transicionar('DISCARDED', just.trim());
      setJust(''); setOk(false); setDescartando(false);
      setAviso({ t: `Oportunidade marcada como ${OPORTUNIDADE[d.state] ?? d.state}.` });
      c.recarregar();
    } catch (e) { setAviso({ t: (e instanceof Error && e.message) || 'Erro de rede ao descartar.', erro: true }); }
    finally { setOcupado(false); }
  };

  const exportar = () => {
    const url = URL.createObjectURL(new Blob([JSON.stringify(pacote, null, 2)], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `${alvo.instancia}-${alvo.id.slice(0, 8)}-pacote.json`;
    document.body.append(a); a.click(); a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const historico: any[] = Array.isArray(opp?.history) ? opp.history : [];
  const aud = historico.length ? <div className="cf-aud"><b>Histórico da oportunidade</b>{historico.slice(0, 6).map((h) => <div key={h.id}>{dataHora(h.occurredAt)} · {OPORTUNIDADE[h.beforeState] ?? h.beforeState ?? '—'} → {OPORTUNIDADE[h.afterState] ?? h.afterState} · {h.reason}</div>)}</div> : null;
  const confirma = (texto: ReactNode, desab: boolean) => (
    <label className={`cf-ck${ok ? ' on' : ''}${desab ? ' off' : ''}`}><input type="checkbox" checked={ok} disabled={desab || ocupado} onChange={(e) => setOk(e.target.checked)} /><span>{texto}</span></label>
  );
  const campoJust = (
    <>
      <label className="f">Justificativa {excecao ? <span className="mut" style={{ fontWeight: 400 }}>(explique por que esta empresa deve seguir mesmo fora dos critérios)</span> : <span className="mut" style={{ fontWeight: 400 }}>(fica no histórico da oportunidade)</span>}
        <textarea className="in" rows={excecao ? 3 : 2} maxLength={600} value={just} disabled={ocupado} onChange={(e) => setJust(e.target.value)} placeholder={excecao ? 'Ex.: Empresa atua com diagnóstico em saúde e o setor foi declarado de forma incorreta no formulário.' : `Mínimo de ${minJust} caracteres`} />
      </label>
      <div className="cf-cnt" style={{ color: just.trim().length >= minJust ? '#047857' : '#B45309' }}>{just.trim().length} de {minJust} caracteres mínimos</div>
    </>
  );

  let acao: ReactNode = null;
  if (detalhe && opp && !convertida && opp.state !== 'DISCARDED') {
    const pronto = canConvert && ok && cnpjOk && conv.email.trim() && (!excecao || just.trim().length >= minJust) && (!exigeSenha || senha);
    acao = (
      <section className={`confirm${excecao ? ' exc' : ''} span3`} aria-labelledby="cfTitle">
        <div className="cf-head"><span className="cf-ic">{excecao ? '!' : '✓'}</span><div>
          <h3 id="cfTitle">{excecao ? 'Encaminhamento excepcional' : 'Confirmar o encaminhamento'}</h3>
          <p>{excecao ? 'Esta empresa não passa pelos critérios, mas pode ser encaminhada com justificativa e confirmação de senha. Tudo fica registrado no histórico da oportunidade.' : `${perfil.org} será criada na Central de Análise com o cadastro do diagnóstico e vinculada à oportunidade.`}</p>
        </div></div>
        <div className="cf-body">
          {!canConvert && <p className="sub" style={{ margin: 0 }}>Sua sessão não tem permissão para criar a empresa na Central de Análise.</p>}
          <div className="g2">
            <label className="f">CNPJ (opcional)<input className="in" value={conv.doc} disabled={ocupado} aria-invalid={!cnpjOk} onChange={(e) => setConv({ ...conv, doc: mascaraCnpj(e.target.value) })} placeholder="00.000.000/0000-00" /><small className="sub" style={!cnpjOk ? { color: '#A34444' } : undefined}>{!cnpjOk ? 'CNPJ inválido.' : 'CPF não é aceito. Sem CNPJ, a empresa entra com a pendência de cadastro legal.'}</small></label>
            <label className="f">E-mail da empresa<input className="in" type="email" value={conv.email} disabled={ocupado} onChange={(e) => setConv({ ...conv, email: e.target.value })} /></label>
            <div className="f">Trilha<div className="in ro" aria-readonly="true" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>{linha?.trilha ? <span className="trl" style={{ background: TR_C[linha.trilha] }}>{linha.trilha}</span> : linha?.provavel || res?.percentual != null ? <><MaturidadePill nivel={res?.nivel ?? null} /><TrilhaProvavel percentual={res?.percentual} trilha={linha?.provavel} /></> : <span className="mut">Sem trilha calculada</span>}</div><small className="sub">{linha?.trilha ? 'Trilha oficial do resultado DISEC publicado.' : linha?.provavel ? 'Provável: Maturidade do formulário + Alinhamento da N1. A oficial vem das notas DISEC.' : res?.percentual == null ? 'Maturidade do formulário + alinhamento da N1.' : `Puxada do diagnóstico (${res.percentual}% ${res.percentual >= 60 ? '≥' : '<'} 60). Depois do encaminhamento, a N1 define entre as duas pelo Alinhamento.`} O estágio entra pelo tempo de atuação informado ({s1.tempo || 'não informado'}).</small></div>
            <div className="f">Vertical<div className="in ro" aria-readonly="true" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>{p?.suggested_vertical ? <><span className="vtag" style={{ background: VERT_C[p.suggested_vertical] ?? '#8593A6' }}>{VERT_S[p.suggested_vertical] ?? p.suggested_vertical}</span></> : <span className="mut">Sem vertical calculada</span>}</div><small className="sub">Sugerida a partir do formulário (setor, nome e tipo){p?.vertical_candidates && p.vertical_candidates.length > 1 ? ` · candidatas ${p.vertical_candidates.join(', ')}: confirmar na N1` : ''}{p?.vertical_rule_version ? ` · régua ${p.vertical_rule_version}` : ''}.</small></div>
            {exigeSenha && <label className="f">Confirme sua senha<input className="in" type="password" autoComplete="current-password" value={senha} disabled={!canConvert || ocupado} onChange={(e) => setSenha(e.target.value)} /></label>}
          </div>
          {campoJust}
          {confirma(excecao ? <><b>Assumo o encaminhamento excepcional.</b> Sei que os filtros serão ignorados e que a justificativa fica registrada.</> : <><b>Confirmo o encaminhamento autorizado.</b> Revisei o perfil, o diagnóstico, a pontuação e o motivo de a empresa ser encaminhável.</>, !canConvert)}
          <div className="cf-act">
            <span style={aviso?.erro ? { color: '#A34444' } : undefined}>{aviso?.t ?? (pronto ? 'Tudo certo. Pode encaminhar.' : excecao ? 'Preencha os dados, a justificativa e a senha, e marque a confirmação.' : 'Preencha os dados e marque a confirmação para liberar o botão.')}</span>
            <button type="button" className={`btn-lead big${excecao ? ' exc' : ''}`} disabled={!pronto || ocupado} onClick={() => void encaminhar()}>{ocupado ? 'Enviando…' : excecao ? 'Encaminhar com exceção →' : 'Encaminhar ao sistema →'}</button>
          </div>
          {canDecide && (
            <div className="cf-act" style={{ justifyContent: 'flex-start', gap: 10 }}>
              {!descartando
                ? <button type="button" className="btn" disabled={ocupado} onClick={() => setDescartando(true)}>Descartar oportunidade</button>
                : <>
                    <span className="sub">Descartar usa a justificativa acima e fica no histórico.</span>
                    <button type="button" className="btn" disabled={ocupado || just.trim().length < 8} onClick={() => void descartar()}>Confirmar descarte</button>
                    <button type="button" className="btn" disabled={ocupado} onClick={() => setDescartando(false)}>Cancelar</button>
                  </>}
            </div>
          )}
          {aud}
        </div>
      </section>
    );
  }

  const fatores = p?.score_breakdown;
  return (
    <div className="dg-modal">
      <div className="ov" onMouseDown={(e) => { if (e.target === e.currentTarget && !ocupado) fechar(); }}>
        <div className="ov-panel" role="dialog" aria-modal="true" aria-labelledby="ovTitle" ref={painel} tabIndex={-1}>
          <header className="ov-head">
            <div className="row" style={{ gap: 14, alignItems: 'center' }}>
              <span className="av" style={{ width: 52, height: 52, fontSize: 18 }}>{iniciais(perfil.org || '?')}</span>
              <div>
                <span className="eyebrow">ENCAMINHAR AO SISTEMA</span>
                <h2 id="ovTitle" style={{ fontSize: 22, marginTop: 2 }}>{detalhe ? perfil.org : 'Carregando…'}</h2>
                {detalhe && <div className="sub">{[perfil.setor, s1.tipo, s1.porte].filter(Boolean).join(' · ') || 'Perfil não informado'}</div>}
                {detalhe && <div className="sub">{[perfil.resp, perfil.email, telefone(perfil.telefone)].filter(Boolean).join(' · ')}</div>}
              </div>
            </div>
            <div className="row">
              {opp && <span className="tag" style={convertida ? { background: '#EAF4EF', color: '#14574B' } : { background: '#F1F5F3', color: '#60756F' }}>{convertida ? 'Encaminhada' : 'Não encaminhada'}</span>}
              <button type="button" className="btn" onClick={fechar} disabled={ocupado} aria-label="Fechar conferência">Fechar</button>
            </div>
          </header>
          <div className="ov-body lead">
            {erro && <div className="notice err span3" role="alert">{erro}</div>}
            {!detalhe && !erro && <p className="sub span3">Carregando o diagnóstico…</p>}
            {detalhe && (
              <>
                {convertida && <div className="note b span3" role="status">Encaminhada: empresa {opp?.companyName ? `"${opp.companyName}" ` : ''}criada na Central de Análise e vinculada à oportunidade. Novo envio bloqueado para esta inscrição.</div>}
                {opp?.state === 'DISCARDED' && <div className="note a span3">Oportunidade descartada. Reabra a triagem antes de encaminhar.</div>}
                {!opp && <div className="note a span3">Sem oportunidade registrada: ela é criada quando o diagnóstico é concluído.</div>}
                <div className="lks span3">
                  {tile('Diagnóstico', res ? `${res.percentual}%` : '—', res ? 'resultado do formulário' : `${progressoDiag(etapa).feitas} de 5 etapas concluídas`, '#14574B')}
                  {tile('Pontuação de captação', p ? p.lead_score : '—', p ? `trilha ${linha?.trilha ?? (linha?.provavel ? `provável ${linha.provavel}` : 'após a triagem de mesa (N1)')}` : 'disponível ao Super Administrador', linha?.trilha ? TR_C[linha.trilha] : '#94A3B8')}
                  {tile('Destino', 'Central de Análise', 'vai com cadastro e diagnóstico', '#5B21B6')}
                </div>
                {bloco(1, 'Perfil da organização', perfilOrg(perfil, s1, av, [['Identificador da inscrição', `${alvo.instancia} · ${alvo.id.slice(0, 8)}`]]))}
                {bloco(2, 'Resultado do diagnóstico', <Resultado det={detalhe} etapa={etapa} />)}
                {bloco(3, 'Pontuação de captação', (
                  <>
                    <div className="nfin">
                      <div className="nfin-l">
                        <div className="sub">Indicador de captação</div>
                        <div className="nfin-v" style={{ color: p ? '#14574B' : '#94A3B8' }}>{p ? p.lead_score : '—'}</div>
                        {linha?.trilha && <span className="trl" style={{ background: TR_C[linha.trilha] }}>{linha.trilha}</span>}
                        <p className="sub" style={{ margin: '8px 0 0' }}>Vertical {p?.suggested_vertical ?? '—'}</p>
                      </div>
                      <div className="nfin-r">
                        {FATORES.map((f) => {
                          const v = fatores ? fatores[f.k] : null;
                          return (
                            <div className="dbar" key={f.k}>
                              <div className="between"><span><b style={{ color: f.c }}>{f.n}</b> <span className="mut">· máx. {f.max}</span></span><strong style={{ fontSize: 18 }}>{v ?? '—'}</strong></div>
                              <div className="track" style={{ height: 12 }}><div className="fill" style={{ width: `${v == null ? 0 : (v / f.max) * 100}%`, background: f.c }} /></div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                    <details className="pkjson"><summary>Ver tudo o que será enviado (JSON)</summary><pre>{JSON.stringify(pacote, null, 2)}</pre></details>
                  </>
                ))}
                {bloco(4, av.sit === 'ELEG' ? 'Por que é encaminhável' : 'Por que não é encaminhável', <PorQue av={av} concluido={perfil.concluido} />)}
                {acao}
                {aviso && !acao && <div className={`notice ${aviso.erro ? 'err' : 'ok'} span3`} role="status">{aviso.t}</div>}
              </>
            )}
          </div>
          <footer className="ov-foot">
            <div className="row"><button type="button" className="btn ghost" onClick={fechar} disabled={ocupado}>Voltar</button><button type="button" className="btn sm" onClick={exportar} disabled={!detalhe}>Exportar pacote (JSON)</button></div>
            {convertida ? <button type="button" className="btn" disabled>Já encaminhada</button> : null}
          </footer>
        </div>
      </div>
    </div>
  );
}

/* ---------- Detalhe do lead (layout do modelo) ---------- */
export function LeadDetalhe({ c, alvo, fechar }: { c: ContextoDiag; alvo: { instancia: string; id: string }; fechar: () => void }) {
  const { detalhe, opp, erro } = useLead(c, alvo);
  const painel = useEsc(fechar, false);
  const { perfil, av, linha, s1, etapa, res } = avaliarDetalhe(c, alvo, detalhe, opp);
  const convertida = opp?.state === 'CONVERTED' || Boolean(opp?.companyId);
  const pronta = av.sit === 'ELEG' && perfil.concluido;
  const tit = tituloEncaminhavel(av.sit);
  return (
    <div className="dg-modal">
      <div className="ov" onMouseDown={(e) => { if (e.target === e.currentTarget) fechar(); }}>
        <div className="ov-panel" role="dialog" aria-modal="true" aria-labelledby="ldTitle" ref={painel} tabIndex={-1}>
          <header className="ov-head">
            <div className="row" style={{ gap: 14, alignItems: 'center' }}>
              <span className="av" style={{ width: 52, height: 52, fontSize: 18 }}>{iniciais(perfil.org || '?')}</span>
              <div>
                <span className="eyebrow">LEAD</span>
                <h2 id="ldTitle" style={{ fontSize: 22, marginTop: 2 }}>{detalhe ? perfil.org : 'Carregando lead…'}</h2>
                {detalhe && <div className="sub">{[perfil.setor, s1.tipo, s1.porte].filter(Boolean).join(' · ') || 'Perfil não informado'}</div>}
                {detalhe && <div className="sub">{[perfil.resp, perfil.email, telefone(perfil.telefone)].filter(Boolean).join(' · ')}</div>}
              </div>
            </div>
            <button type="button" className="btn" onClick={fechar} aria-label="Fechar lead">Fechar</button>
          </header>
          <div className="ov-body lead">
            {erro && <div className="notice err span3" role="alert">{erro}</div>}
            {!detalhe && !erro && <p className="sub span3">Carregando o diagnóstico…</p>}
            {detalhe && (
              <>
                <div className="lks span3">
                  {tile('Diagnóstico', res ? `${res.percentual}%` : '—', res ? 'resultado do formulário' : `${progressoDiag(etapa).feitas} de 5 etapas concluídas`, '#14574B')}
                  {tile('Encaminhamento', tit, `${av.aprovados} de 3 filtros aprovados`, corSituacao(av.sit))}
                  {tile('Sistema', convertida ? 'Já está no sistema' : pronta ? 'Pronta para ir ao sistema' : 'Ainda fora do sistema', convertida ? (opp?.companyName || 'empresa vinculada') : 'Central de Análise', convertida ? '#5B21B6' : pronta ? '#059669' : '#64748B')}
                </div>
                {convertida && opp?.companyId && (
                  <div className="note b span3 row" style={{ gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                    <span>Empresa vinculada a este diagnóstico{opp.companyName ? `: ${opp.companyName}` : ''}.</span>
                    <a className="btn sm" href={`/#dash-geral?empresa=${encodeURIComponent(opp.companyId)}`} target="_top">Perfil da empresa ↗</a>
                    <a className="btn sm ghost" href={`/#central-analise?empresa=${encodeURIComponent(opp.companyId)}`} target="_top">Análise na Central ↗</a>
                  </div>
                )}
                {bloco(1, 'Perfil da organização', perfilOrg(perfil, s1, av, [['Termo de uso aceito', detalhe.consentimento ? 'Sim' : 'Não']]))}
                {bloco(2, 'Resultado do diagnóstico', <Resultado det={detalhe} etapa={etapa} comRespostas />)}
                {res && bloco(3, 'Plano de ação do diagnóstico', <PlanoLead det={detalhe} trilha={linha?.trilha} alinhamento={linha?.p?.n1_alignment} />)}
                {bloco(res ? 4 : 3, av.sit === 'ELEG' ? 'Por que é encaminhável' : 'Por que não é ainda encaminhável', <PorQue av={av} concluido={perfil.concluido} />)}
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
