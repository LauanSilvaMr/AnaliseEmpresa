/**
 * Modais da página Empresas (layout V4). Cada confirmação chama a operação real:
 *  - protocolo (Liberar para a triagem / Enviar para acompanhamento): POST stage-entries;
 *  - confirmação DISEC: aprovação independente (POST /api/disec/evaluations/{id}/approve);
 *  - avaliação DISEC e conferências da N1: feitas na Central de Análise (o modal mostra o estado real e leva até lá);
 *  - contato (formulário sem CNPJ): dados do responsável, consulta pública do CNPJ e registro (POST identity).
 * "Devolver" fica visível e desativado: protocolos e etapas não são desfeitos pela interface (pendente de backend).
 */
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { STATUS, fone, n1DeTriagem, type N1 } from '../empresa';
import { Comprovante } from '../ProtocoloModal';
import type { ProtocoloEtapa } from '../jornada';
import { COR_ETAPA } from './componentes';
import { GRUPOS_N1, requisitos, type AcaoEtapa, type LinhaEmpresa } from './modelo';
import type { DadosCnpj, EstadoFiltro, FiltrosTriagem, useEmpresas } from './useEmpresas';
import { TRIAGE_FILTERS } from '../../../../../shared/triage.mjs';
import { cnpjValido, mascaraCnpj, soDigitos } from '../../diagnosis/painel/cnpj';

type Ops = ReturnType<typeof useEmpresas>;
const DESTINO: Record<AcaoEtapa['tipo'], (l: LinhaEmpresa, a: AcaoEtapa) => string> = {
  protocolo: (_l, a) => (a.tipo === 'protocolo' && a.passagem.etapa === 'ACOMPANHAMENTO' ? 'Em acompanhamento' : 'Em triagem'),
  triagem: () => 'Avaliação DISEC',
  avaliacao: () => 'Aguardando confirmação',
  confirmacao: () => 'Confirmada',
  contato: () => 'Pronta para a triagem',
};
const COR_DESTINO: Record<string, string> = { 'Em triagem': '#0B73A8', 'Em acompanhamento': '#14574B', 'Avaliação DISEC': '#7C3AED', 'Aguardando confirmação': '#C2570C', Confirmada: '#14574B' };
export const linkCentral = (id: string) => `/#central-analise?empresa=${encodeURIComponent(id)}`;
/** Abre a empresa na Central de Análises (painel principal, fora do iframe do módulo). */
export const irParaCentral = (id: string) => (window.top ?? window).location.assign(linkCentral(id));

/** Moldura comum: fecha com Escape e clique fora (exceto durante o envio). */
function Moldura({ titulo, rotulo, nome, fechar, ocupado, abas, children, rodape, largo }: {
  titulo: string; rotulo: string; nome: string; fechar: () => void; ocupado?: boolean; abas?: ReactNode; children: ReactNode; rodape: ReactNode;
  /** Janela larga (liberação com os dados do lead ao lado). */
  largo?: boolean;
}) {
  const painel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    painel.current?.focus();
    const esc = (ev: KeyboardEvent) => { if (ev.key === 'Escape' && !ocupado) fechar(); };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [fechar, ocupado]);
  return (
    <div className="mdl" onMouseDown={(ev) => { if (ev.target === ev.currentTarget && !ocupado) fechar(); }}>
      <div className={`mc${largo ? ' mc-largo' : ''}`} role="dialog" aria-modal="true" aria-labelledby="ev4-mdl-t" ref={painel} tabIndex={-1}>
        <div className="mh"><small>{rotulo}</small><h3 id="ev4-mdl-t">{titulo}</h3><p>{nome}</p>{abas}</div>
        <div className="mb">{children}</div>
        <div className="mf">{rodape}</div>
      </div>
    </div>
  );
}

const Abas = () => (
  <div className="seg2" role="tablist" aria-label="Tipo de ação">
    <button type="button" role="tab" aria-selected="true" className="on">Liberar</button>
    <button type="button" role="tab" aria-selected="false" aria-disabled="true" disabled title="Pendente de backend: protocolos e etapas não são desfeitos pela interface.">Devolver</button>
  </div>
);

/** Um dado do lead usado para conferir um filtro: rótulo, valor e tom (ok, atenção ou faltando). */
type Evidencia = [rotulo: string, valor: string | null, tom?: 'ok' | 'warn' | 'bad'];
const txt = (v: unknown) => (v == null || v === '' ? null : String(v));
const dataBr = (v: unknown) => { const t = Date.parse(String(v ?? '')); return Number.isFinite(t) ? new Date(t).toLocaleDateString('pt-BR') : txt(v); };

/** Parte da análise (GET /api/analyses/{id}) usada na liberação: cadastro, Receita e origem no formulário. */
interface AnaliseLead {
  onboarding?: {
    legalName?: string; contactName?: string; email?: string; phone?: string; foundationDate?: string;
    registry?: { status?: string; legalName?: string; cnae?: string; foundationDate?: string; companySize?: string; queriedAt?: string } | null;
    childOrigin?: {
      perfil?: Record<string, string>;
      resultado?: { percentual?: number; nivel?: string } | null;
      pontuacao?: { leadScore?: number; prioridade?: string; vertical?: { codigo: string; nome: string } | null } | null;
      oportunidade?: { interessado?: boolean | null } | null;
      consentimento?: { em?: string } | null;
      encaminhamento?: { excecao?: boolean; justificativa?: string } | null;
    } | null;
  };
}

/** Dados do próprio lead (cadastro, Receita e formulário do Diagnóstico) que ajudam a decidir cada filtro. */
function evidencias(id: string, e: LinhaEmpresa['e'], a: AnaliseLead | null): Evidencia[] {
  const ob: NonNullable<AnaliseLead['onboarding']> = a?.onboarding ?? {}, rg = ob.registry ?? null, co = ob.childOrigin ?? null, pf: Record<string, string> = co?.perfil ?? {};
  const vt = co?.pontuacao?.vertical;
  const situacao = txt(rg?.status);
  if (id === 'health') return [
    ['Setor informado', txt(pf.setor) ?? txt(e.sector), pf.setor || e.sector ? 'ok' : 'bad'],
    ['Tipo de organização', txt(pf.tipo)],
    ['Vertical sugerida', vt ? `${vt.codigo} · ${vt.nome}` : null, vt ? 'ok' : undefined],
    ['Atividade na Receita (CNAE)', txt(rg?.cnae)],
    ['Diagnóstico', co?.resultado?.percentual != null ? `${co.resultado.percentual}% · ${co.resultado.nivel ?? ''}`.trim() : null],
  ];
  if (id === 'cnpj') return [
    ['CNPJ', txt(e.document), e.documentType === 'CNPJ' && e.document ? 'ok' : 'bad'],
    ['Situação na Receita', situacao, !situacao ? undefined : /ativa/i.test(situacao) ? 'ok' : 'bad'],
    ['Razão social', txt(rg?.legalName) ?? txt(ob.legalName)],
    ['Abertura', dataBr(rg?.foundationDate ?? ob.foundationDate)],
    ['Porte', txt(rg?.companySize) ?? txt(pf.porte)],
    ['Consulta à Receita', rg?.queriedAt ? `em ${dataBr(rg.queriedAt)}` : null, rg ? undefined : 'warn'],
  ];
  if (id === 'decisionMaker') return [
    ['Responsável', txt(ob.contactName) ?? txt(e.contactName) ?? txt(pf.responsavel), ob.contactName || e.contactName || pf.responsavel ? 'ok' : 'bad'],
    ['E-mail', txt(ob.email) ?? txt(e.contactEmail), ob.email || e.contactEmail ? 'ok' : 'bad'],
    ['Telefone', txt(fone(ob.phone ?? e.contactPhone)), ob.phone || e.contactPhone ? 'ok' : 'warn'],
    ['Pediu contato', co?.oportunidade?.interessado == null ? null : co.oportunidade.interessado ? 'Sim' : 'Não'],
    ['Tempo de atuação', txt(pf.tempo)],
  ];
  return [
    ['Termo de uso aceito', co?.consentimento?.em ? `Sim, em ${dataBr(co.consentimento.em)}` : co ? 'Não registrado' : null, co?.consentimento?.em ? 'ok' : co ? 'warn' : undefined],
    ['Situação na Receita', situacao, !situacao ? undefined : /ativa/i.test(situacao) ? 'ok' : 'bad'],
    ['Encaminhamento', co?.encaminhamento ? (co.encaminhamento.excecao ? 'Com exceção aos filtros' : 'Dentro dos critérios') : null, co?.encaminhamento?.excecao ? 'warn' : co?.encaminhamento ? 'ok' : undefined],
    ['Justificativa do encaminhamento', txt(co?.encaminhamento?.justificativa)],
  ];
}

function Evidencias({ itens }: { itens: Evidencia[] }) {
  const vis = itens.filter(([, v]) => v != null);
  if (!vis.length) return <p className="evd-vazio">Sem dados do lead para este filtro: confira com a empresa.</p>;
  return (
    <dl className="evd">
      {vis.map(([r, v, t]) => <div key={r} className={t ?? ''}><dt>{r}</dt><dd>{v}</dd></div>)}
    </dl>
  );
}

export function ModalLiberacao({ l, acao, ops, autor, fechar, concluido }: {
  l: LinhaEmpresa; acao: AcaoEtapa; ops: Ops; autor: string; fechar: () => void; concluido: (texto: string) => void;
}) {
  const { e, status } = l;
  const rq = requisitos(l, acao);
  const ruins = rq.filter(([, ok]) => !ok).length;
  // O servidor exige 20 caracteres no protocolo e 10 na aprovação; requisito pendente vira exceção (30).
  const minimo = ruins ? 30 : acao.tipo === 'protocolo' ? 20 : 10;
  const [texto, setTexto] = useState('');
  const [conferi, setConferi] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [emitido, setEmitido] = useState<ProtocoloEtapa | null>(null);
  const chave = useRef(crypto.randomUUID());
  const n = texto.trim().length;
  const destino = DESTINO[acao.tipo](l, acao);
  const central = acao.tipo === 'avaliacao';
  // Filtros de entrada (DISEC Meta 4) antes de liberar para a triagem: só "passa" libera.
  const comFiltros = acao.tipo === 'protocolo' && acao.passagem.etapa === 'TRIAGEM';
  const [filtros, setFiltros] = useState<FiltrosTriagem>(() => Object.fromEntries((TRIAGE_FILTERS as [string, string, string][]).map(([id]) => [id, { status: '' as unknown as EstadoFiltro, reason: '' }])));
  const filtrosRespondidos = Object.values(filtros).every((f) => !!f.status && (f.status === 'pass' || f.reason.trim().length >= 5));
  const filtrosOk = Object.values(filtros).every((f) => f.status === 'pass');
  const mudarFiltro = (id: string, p: Partial<{ status: EstadoFiltro; reason: string }>) => setFiltros((fs) => ({ ...fs, [id]: { ...fs[id], ...p } }));
  const pronto = !central && n >= minimo && conferi && !enviando && (!comFiltros || (filtrosRespondidos && filtrosOk));
  // Dados do próprio lead (cadastro, Receita e formulário), só leitura, para conferir os filtros.
  const [analise, setAnalise] = useState<AnaliseLead | null | undefined>(undefined);
  useEffect(() => {
    if (!comFiltros || !e.analysisId) { setAnalise(null); return; }
    let vivo = true;
    ops.lerAnalise(e.analysisId).then((a) => { if (vivo) setAnalise(a ?? null); }).catch(() => { if (vivo) setAnalise(null); });
    return () => { vivo = false; };
  }, [ops, e.analysisId, comFiltros]);
  const co = analise?.onboarding?.childOrigin ?? null;
  const passam = Object.values(filtros).filter((f) => f.status === 'pass').length, totalFiltros = Object.keys(filtros).length || 1;
  const ob = analise?.onboarding;
  const contato = { nome: txt(ob?.contactName) ?? txt(e.contactName), email: txt(ob?.email) ?? txt(e.contactEmail), tel: txt(ob?.phone) ?? txt(e.contactPhone) };

  const confirmar = async () => {
    if (!pronto) return;
    setEnviando(true); setErro(null);
    const just = (ruins ? '[Exceção: requisito pendente] ' : '') + texto.trim();
    try {
      if (acao.tipo === 'protocolo') {
        const r = await ops.registrarProtocolo(e.id, acao.passagem.etapa, just, chave.current, comFiltros ? filtros : undefined);
        if (!r.ok) { setErro(r.erro); return; }
        // Liberada para a triagem: segue direto para a Central de Análises, já na empresa.
        if (acao.passagem.etapa === 'TRIAGEM') { irParaCentral(e.id); return; }
        setEmitido({ ...r.dados, createdByName: r.dados.createdByName || autor });
      } else if (acao.tipo === 'confirmacao' && e.analysisId) {
        const r = await ops.confirmarDisec(e.analysisId, just);
        if (!r.ok) { setErro(r.erro); return; }
        concluido(`${e.name}: avaliação DISEC confirmada`);
      }
    } finally { setEnviando(false); }
  };

  if (emitido) {
    return (
      <Moldura titulo="Protocolo emitido" rotulo="COMPROVANTE DE PASSAGEM DE ETAPA" nome={e.name} fechar={() => concluido(`${e.name}: protocolo ${emitido.protocol} registrado`)}
        rodape={<><button type="button" className="btn" onClick={() => window.print()}>Imprimir comprovante</button><button type="button" className="btn dk" onClick={() => concluido(`${e.name}: protocolo ${emitido.protocol} registrado`)}>Concluir</button></>}>
        <Comprovante p={emitido} l={l} alvo />
      </Moldura>
    );
  }

  return (
    <Moldura titulo={acao.titulo} rotulo="LIBERAÇÃO CONTROLADA" nome={e.name} fechar={fechar} ocupado={enviando} abas={<Abas />} largo={comFiltros}
      rodape={<>
        <button type="button" className="btn" disabled={enviando} onClick={fechar}>Cancelar</button>
        {central
          ? <a className="btn dk" href={linkCentral(e.id)} target="_top">Abrir avaliação na Central ↗</a>
          : <button type="button" className="btn dk" disabled={!pronto} onClick={() => void confirmar()}>{enviando ? 'Registrando…' : 'Confirmar liberação'}</button>}
      </>}>
      <div className={comFiltros ? 'lib-grade' : ''}>
      <div className="lib-main">
      <div className="flow">
        <span style={{ '--c': COR_ETAPA[status] } as CSSProperties}>{STATUS[status].curto}</span><i aria-hidden="true">→</i>
        <span style={{ '--c': COR_DESTINO[destino] ?? '#14574B' } as CSSProperties}>{destino}</span>
      </div>
      <div className="lbl" style={{ marginTop: 16 }}>Requisitos</div>
      <ul className="rq">{rq.map(([t, ok]) => <li key={t} className={ok ? 'ok' : 'no'}><i aria-hidden="true">{ok ? '✓' : '!'}</i>{t}<span className="sr">{ok ? ' (atendido)' : ' (pendente)'}</span></li>)}</ul>
      {central ? (
        <div className="note" style={{ background: '#EAF6F0', borderColor: '#C5E5D6', color: '#14574B' }}>
          A avaliação DISEC é preenchida e concluída pelo avaliador na Central de Análise, com a metodologia vigente. Quando ela for concluída, a empresa passa para "Aguardando confirmação".
        </div>
      ) : <>
        {comFiltros && <>
          <div className="lbl" style={{ marginTop: 16 }}>Filtros de entrada · DISEC Meta 4 <span className="lbl-n">(os quatro precisam passar)</span></div>
          <ul className="lb-fs" aria-label="Filtros de entrada">
            {(TRIAGE_FILTERS as [string, string, string][]).map(([id, rotulo, pergunta], i) => {
              const f = filtros[id];
              return (
                <li key={id} className={'lb-f ' + (f.status || 'vazio')}>
                  <div className="lb-fh">
                    <i aria-hidden="true">{f.status === 'pass' ? '✓' : f.status === 'fail' ? '✕' : f.status === 'pending' ? '…' : i + 1}</i>
                    <div><b>{rotulo}</b><span>{pergunta}</span></div>
                  </div>
                  <div role="radiogroup" aria-label={'Filtro ' + rotulo} className="lb-op">
                    {([['pass', 'Passa'], ['fail', 'Não passa'], ['pending', 'Descrição pendente']] as [EstadoFiltro, string][]).map(([v, t]) => (
                      <button key={v} type="button" role="radio" aria-checked={f.status === v} className={'lb-b ' + v + (f.status === v ? ' on' : '')} onClick={() => mudarFiltro(id, { status: v })}>{t}</button>
                    ))}
                  </div>
                  {analise === undefined ? <p className="evd-vazio">Carregando os dados do lead…</p> : <Evidencias itens={evidencias(id, e, analise)} />}
                  {f.status && f.status !== 'pass' && (
                    <input className="mta" style={{ marginTop: 4 }} maxLength={500} aria-label={'Motivo do filtro ' + rotulo} placeholder="Motivo (obrigatório, mín. 5 caracteres)" value={f.reason} onChange={(ev) => mudarFiltro(id, { reason: ev.target.value })} />
                  )}
                </li>
              );
            })}
          </ul>
          {filtrosRespondidos && !filtrosOk && <div className="note"><b>Filtro de entrada não atendido.</b> A empresa não pode ser liberada para a triagem enquanto algum filtro não passar ou estiver com descrição pendente.</div>}
        </>}
        {ruins > 0 && <div className="note"><b>Há requisitos pendentes.</b> A liberação será registrada como exceção e exige justificativa detalhada (mín. 30 caracteres).</div>}
        {acao.tipo === 'confirmacao' && <div className="note" style={{ background: '#EAF6F0', borderColor: '#C5E5D6', color: '#14574B' }}>A confirmação é a aprovação independente da avaliação DISEC: o servidor só aceita de quem tem a permissão de aprovar e não foi o avaliador.</div>}
        <label className="lbl" htmlFor="ev4-mta" style={{ marginTop: 16, display: 'block' }}>Justificativa <span className="lbl-n">(obrigatório · mín. {minimo} caracteres)</span></label>
        <textarea id="ev4-mta" className="mta" rows={3} maxLength={2000} value={texto} onChange={(ev) => setTexto(ev.target.value)}
          placeholder={acao.tipo === 'confirmacao' ? 'Por que a avaliação DISEC pode ser confirmada?' : 'Por que esta empresa pode seguir para a próxima etapa?'} />
        <div className="cnt" aria-live="polite">{n} / {minimo}</div>
        <label className="mck"><input type="checkbox" checked={conferi} onChange={(ev) => setConferi(ev.target.checked)} /> Confirmo que revisei os dados da empresa e assumo a responsabilidade por esta liberação.</label>
        <div className="mmeta">Responsável: {autor} · a ação gera registro com data e justificativa.</div>
        {erro && <div className="notice err" role="alert">{erro}</div>}
      </>}
      </div>
      {comFiltros && (
        <aside className="lib-side" aria-label="Dados do lead">
          <div className="lb-id">
            <span className="lb-av" aria-hidden="true">{(e.name || '?').trim().charAt(0).toUpperCase()}</span>
            <div>
              <small>Dados do lead</small>
              <b>{e.name}</b>
              <span>{[co?.perfil?.setor ?? e.sector, co?.perfil?.tipo, co?.perfil?.porte].filter(Boolean).join(' · ') || 'Perfil não informado'}</span>
              <em>{co ? 'Formulário do Diagnóstico Empresarial' : 'Cadastro interno'}</em>
            </div>
          </div>
          {(co?.resultado?.percentual != null || co?.pontuacao) && (
            <div className="lb-dg">
              {co?.resultado?.percentual != null && (
                <div className="lb-anel" style={{ '--p': co.resultado.percentual } as CSSProperties} aria-label={`Diagnóstico ${co.resultado.percentual}%`}>
                  <b>{co.resultado.percentual}%</b>
                </div>
              )}
              <div className="lb-dgt">
                <small>Diagnóstico</small>
                <b>{co?.resultado?.nivel ?? '—'}</b>
                {co?.pontuacao?.vertical && <span>{co.pontuacao.vertical.codigo} · {co.pontuacao.vertical.nome}</span>}
                {co?.pontuacao?.leadScore != null && <em>Pontuação {co.pontuacao.leadScore} · prioridade {String(co.pontuacao.prioridade ?? '').toLowerCase()}</em>}
              </div>
            </div>
          )}
          <div className="lb-box">
            <div className="lb-bh"><b>Conferência dos filtros</b><span>{passam} de {totalFiltros} passam</span></div>
            <div className="lb-bar" aria-hidden="true"><i style={{ width: `${(passam / totalFiltros) * 100}%` }} /></div>
            <ul className="lb-ck">
              {(TRIAGE_FILTERS as [string, string, string][]).map(([id, rotulo]) => {
                const st = filtros[id].status;
                return <li key={id} className={st || 'vazio'}><i aria-hidden="true">{st === 'pass' ? '✓' : st === 'fail' ? '✕' : st === 'pending' ? '…' : ''}</i>{rotulo}<span>{st === 'pass' ? 'Passa' : st === 'fail' ? 'Não passa' : st === 'pending' ? 'Pendente' : 'A conferir'}</span></li>;
              })}
            </ul>
          </div>
          <div className="lb-box">
            <div className="lb-bh"><b>Contato</b></div>
            <dl className="lb-kv">
              <div><dt>Responsável</dt><dd>{contato.nome ?? '—'}</dd></div>
              <div><dt>E-mail</dt><dd>{contato.email ?? '—'}</dd></div>
              <div><dt>Telefone</dt><dd>{contato.tel ? fone(contato.tel) : '—'}</dd></div>
            </dl>
            <div className="lb-at">
              {contato.email && <a className="lb-a" href={`mailto:${contato.email}`}>E-mail</a>}
              {contato.tel && <a className="lb-a" href={`https://wa.me/55${soDigitos(contato.tel)}`} target="_blank" rel="noreferrer">WhatsApp</a>}
              {contato.tel && <a className="lb-a" href={`tel:+55${soDigitos(contato.tel)}`}>Ligar</a>}
            </div>
          </div>
          <div className="lb-box">
            <dl className="lb-kv">
              {co?.perfil?.tempo && <div><dt>Tempo de atuação</dt><dd>{co.perfil.tempo}</dd></div>}
              {co?.oportunidade?.interessado != null && <div><dt>Pediu contato</dt><dd>{co.oportunidade.interessado ? 'Sim' : 'Não'}</dd></div>}
              <div><dt>Cadastrada em</dt><dd>{dataBr(e.registeredAt ?? e.createdAt) ?? '—'}</dd></div>
            </dl>
            {analise === null && <p className="evd-vazio">Os dados completos do cadastro não estão disponíveis para a sua conta.</p>}
          </div>
          <p className="lib-dica">Os dados vêm do cadastro, da consulta à Receita e do formulário. São autodeclarados: confirme com a empresa antes de marcar “Passa”.</p>
        </aside>
      )}
      </div>
    </Moldura>
  );
}

/** Conferências da N1 lidas do servidor (preTriage); a conferência é feita na Central de Análise. */
export function ModalPreencherTriagem({ l, ops, fechar }: { l: LinhaEmpresa; ops: Ops; fechar: () => void }) {
  const { e } = l;
  const [n1, setN1] = useState<N1 | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  useEffect(() => {
    if (!e.analysisId) return;
    let vivo = true;
    ops.lerAnalise(e.analysisId).then((a) => {
      if (!vivo) return;
      if (a?.onboarding?.preTriage) setN1(n1DeTriagem(a.onboarding.preTriage));
      else setErro('Conferências indisponíveis para a sua sessão.');
    }).catch((err: unknown) => { if (vivo && (err as { name?: string } | null)?.name !== 'AbortError') setErro('Não foi possível carregar as conferências.'); });
    return () => { vivo = false; };
  }, [ops, e.analysisId]);
  const total = n1?.total ?? n1?.checks.length ?? 0, feitos = n1?.passed ?? n1?.checks.filter((c) => c.ok).length ?? 0;
  const pct = total ? Math.round((feitos / total) * 100) : 0;
  return (
    <Moldura titulo="Preencher dados da triagem" rotulo="TRIAGEM · N1" nome={e.name} fechar={fechar}
      rodape={<>
        <button type="button" className="btn" disabled title="Pendente de backend: a etapa não é desfeita pela interface.">Devolver para Cadastrada</button>
        <span style={{ flex: 1 }} />
        <button type="button" className="btn" onClick={fechar}>Fechar</button>
        <a className="btn dk" href={linkCentral(e.id)} target="_top">Conferir na Central ↗</a>
      </>}>
      <div className="lbl">Conferências da N1 (calculadas pelo servidor a partir do cadastro, da consulta cadastral e dos documentos)</div>
      {erro && <div className="notice err" role="alert">{erro}</div>}
      {!n1 && !erro && <p className="sub">Carregando as conferências…</p>}
      {n1 && GRUPOS_N1.map((g) => {
        const itens = n1.checks.filter((c) => g.codigos.includes(c.code));
        if (!itens.length) return null;
        return (
          <div key={g.titulo}>
            <div className="h4" style={{ color: g.cor }}>{g.titulo}</div>
            <ul className="rq">{itens.map((c) => <li key={c.code} className={c.ok ? 'ok' : 'no'}><i aria-hidden="true">{c.ok ? '✓' : '!'}</i>{c.label}<span className="sr">{c.ok ? ' (conferido)' : ' (pendente)'}</span></li>)}</ul>
          </div>
        );
      })}
      {n1 && <div className="cnt" style={{ textAlign: 'left', fontWeight: 700, marginTop: 10 }}>N1 em {pct}% · {feitos} de {total} conferências · {n1.pendingCount} pendência(s)</div>}
      <div className="mmeta">Com todas as conferências feitas, a triagem é concluída na Central de Análise e a empresa segue para a avaliação DISEC.</div>
    </Moldura>
  );
}

/**
 * Empresa vinda do formulário sem CNPJ: a equipe fala com o responsável, confere o CNPJ na consulta pública e o registra.
 * Com o CNPJ gravado, o cartão passa a oferecer "Liberar para a triagem", onde a N1 confere os demais documentos.
 */
export function ModalContato({ l, ops, fechar, concluido }: { l: LinhaEmpresa; ops: Ops; fechar: () => void; concluido: (texto: string) => void }) {
  const { e } = l;
  const [doc, setDoc] = useState('');
  const [dados, setDados] = useState<DadosCnpj | null>(null);
  const [consultando, setConsultando] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [conferi, setConferi] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const chave = useRef(crypto.randomUUID());
  const valido = cnpjValido(doc);
  const consultar = async () => {
    if (!valido || consultando) return;
    setConsultando(true); setErro(null); setDados(null);
    try {
      const r = await ops.consultarCnpj(soDigitos(doc));
      if (r.ok) setDados(r.dados); else setErro(`${r.erro} Você ainda pode registrar o CNPJ: a triagem refaz a consulta.`);
    } finally { setConsultando(false); }
  };
  const registrar = async () => {
    if (!valido || !conferi || enviando) return;
    setEnviando(true); setErro(null);
    try {
      const r = await ops.registrarCnpj(e.id, soDigitos(doc), chave.current);
      if (!r.ok) { setErro(r.erro); return; }
      concluido(`${e.name}: CNPJ registrado. Agora a empresa pode ser liberada para a triagem.`);
    } finally { setEnviando(false); }
  };
  const dado = (rot: string, v?: string | null, largo = false) => v ? <div key={rot} className={largo ? 'w' : ''}><dt>{rot}</dt><dd>{v}</dd></div> : null;
  const tel = soDigitos(e.contactPhone || '');
  const zap = tel ? (tel.length <= 11 ? `55${tel}` : tel) : '';
  const etapa = conferi ? 3 : valido ? 2 : 1;
  return (
    <Moldura titulo="Completar o cadastro legal" rotulo="CADASTRO LEGAL · EMPRESA DO FORMULÁRIO" nome={`${e.name} chegou sem CNPJ. Obtenha o número com o responsável e confirme aqui.`} fechar={fechar} ocupado={enviando}
      rodape={<>
        <span className="cad-st">{valido && conferi ? 'Pronto para confirmar' : `Passo ${etapa} de 3`}</span>
        <button type="button" className="btn" disabled={enviando} onClick={fechar}>Fechar</button>
        <button type="button" className="btn dk" disabled={!valido || !conferi || enviando} onClick={() => void registrar()}>{enviando ? 'Registrando…' : 'Confirmar CNPJ'}</button>
      </>}>
      <ol className="cad">
        <li className={`cad-s${etapa > 1 ? ' ok' : ' on'}`}>
          <span className="cad-n" aria-hidden="true">{etapa > 1 ? '✓' : '1'}</span>
          <div className="cad-c">
            <h4>Fale com o responsável</h4>
            <div className="cad-p">
              <span className="cad-av" aria-hidden="true">{(e.contactName || e.name || '?').trim().split(/\s+/).slice(0, 2).map((x) => x[0]).join('').toUpperCase()}</span>
              <div className="cad-pi">
                <b>{e.contactName || 'Responsável não informado'}</b>
                <span>{[e.contactEmail, fone(e.contactPhone)].filter(Boolean).join(' · ') || 'Sem contato registrado'}</span>
              </div>
            </div>
            <div className="cad-ac">
              {e.contactEmail && <a className="cad-btn" href={`mailto:${e.contactEmail}?subject=${encodeURIComponent(`CNPJ de ${e.name}`)}`}>✉ E-mail</a>}
              {zap && <a className="cad-btn" href={`https://wa.me/${zap}`} target="_blank" rel="noopener noreferrer">WhatsApp</a>}
              {tel && <a className="cad-btn" href={`tel:+${zap}`}>☎ Ligar</a>}
            </div>
          </div>
        </li>
        <li className={`cad-s${etapa > 2 ? ' ok' : etapa === 2 || doc ? ' on' : ''}`}>
          <span className="cad-n" aria-hidden="true">{etapa > 2 ? '✓' : '2'}</span>
          <div className="cad-c">
            <h4><label htmlFor="ev4-cnpj">Informe o CNPJ</label></h4>
            <div className="ctt-doc">
              <div className={`cad-in${doc ? (valido ? ' ok' : ' bad') : ''}`}>
                <input id="ev4-cnpj" className="cin" inputMode="numeric" autoComplete="off" placeholder="00.000.000/0000-00" value={doc} disabled={enviando} aria-invalid={!!doc && !valido} aria-describedby="ev4-cnpj-st"
                  onChange={(ev) => { setDoc(mascaraCnpj(ev.target.value)); setDados(null); setConferi(false); }} />
                <span id="ev4-cnpj-st" className="cad-tag">{!doc ? '' : valido ? '✓ válido' : 'inválido'}</span>
              </div>
              <button type="button" className="btn" disabled={!valido || consultando || enviando} onClick={() => void consultar()}>{consultando ? 'Consultando…' : 'Consultar Receita'}</button>
            </div>
            <small className="cad-h">{doc && !valido ? 'Confira os 14 números: o dígito verificador não confere.' : 'A consulta aos dados públicos é opcional: serve só para conferir com a empresa.'}</small>
            {dados && (
              <dl className="cad-dados" aria-label="Dados públicos do CNPJ">
                {dado('Razão social', dados.legalName, true)}
                {dado('Nome fantasia', dados.tradeName)}
                {dado('Situação', dados.status)}
                {dado('Atividade principal', [dados.cnae, dados.cnaeDescription].filter(Boolean).join(' · '), true)}
                {dado('Município', [dados.city, dados.state].filter(Boolean).join(' / '))}
                {dado('Abertura', dados.foundationDate)}
                {dado('Porte', dados.companySize)}
              </dl>
            )}
          </div>
        </li>
        <li className={`cad-s${conferi ? ' ok' : valido ? ' on' : ''}`}>
          <span className="cad-n" aria-hidden="true">{conferi ? '✓' : '3'}</span>
          <div className="cad-c">
            <h4>Confirme</h4>
            <label className={`cad-ck${conferi ? ' on' : ''}${valido ? '' : ' off'}`}>
              <input type="checkbox" checked={conferi} disabled={!valido} onChange={(ev) => setConferi(ev.target.checked)} />
              <span>O CNPJ foi informado pela empresa e corresponde a <b>{e.name}</b>.</span>
            </label>
            <small className="cad-h">Os demais documentos são conferidos na triagem (N1), quando necessários.</small>
          </div>
        </li>
      </ol>
      {erro && <div className="notice err" role="alert">{erro}</div>}
    </Moldura>
  );
}
