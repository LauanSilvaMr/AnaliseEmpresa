/**
 * Modais da página Empresas (layout V4). Cada confirmação chama a operação real:
 *  - protocolo (Liberar para a triagem / Enviar para acompanhamento): POST stage-entries;
 *  - confirmação DISEC: aprovação independente (POST /api/disec/evaluations/{id}/approve);
 *  - avaliação DISEC e conferências da N1: feitas na Central de Análise (o modal mostra o estado real e leva até lá);
 *  - contato (formulário sem CNPJ): dados do responsável, consulta pública do CNPJ e registro (POST identity).
 * "Devolver" fica visível e desativado: protocolos e etapas não são desfeitos pela interface (pendente de backend).
 */
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { STATUS, n1DeTriagem, type N1 } from '../empresa';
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
function Moldura({ titulo, rotulo, nome, fechar, ocupado, abas, children, rodape }: {
  titulo: string; rotulo: string; nome: string; fechar: () => void; ocupado?: boolean; abas?: ReactNode; children: ReactNode; rodape: ReactNode;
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
      <div className="mc" role="dialog" aria-modal="true" aria-labelledby="ev4-mdl-t" ref={painel} tabIndex={-1}>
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
    <Moldura titulo={acao.titulo} rotulo="LIBERAÇÃO CONTROLADA" nome={e.name} fechar={fechar} ocupado={enviando} abas={<Abas />}
      rodape={<>
        <button type="button" className="btn" disabled={enviando} onClick={fechar}>Cancelar</button>
        {central
          ? <a className="btn dk" href={linkCentral(e.id)} target="_top">Abrir avaliação na Central ↗</a>
          : <button type="button" className="btn dk" disabled={!pronto} onClick={() => void confirmar()}>{enviando ? 'Registrando…' : 'Confirmar liberação'}</button>}
      </>}>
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
          <ul className="rq" aria-label="Filtros de entrada">
            {(TRIAGE_FILTERS as [string, string, string][]).map(([id, rotulo, pergunta]) => {
              const f = filtros[id];
              return (
                <li key={id} className={f.status === 'pass' ? 'ok' : f.status ? 'no' : ''} style={{ display: 'block' }}>
                  <b>{rotulo}</b> · <span className="sub">{pergunta}</span>
                  <div role="radiogroup" aria-label={'Filtro ' + rotulo} style={{ display: 'flex', gap: 6, marginTop: 4, flexWrap: 'wrap' }}>
                    {([['pass', 'Passa'], ['fail', 'Não passa'], ['pending', 'Descrição pendente']] as [EstadoFiltro, string][]).map(([v, t]) => (
                      <button key={v} type="button" role="radio" aria-checked={f.status === v} className={'btn' + (f.status === v ? ' dk' : '')} onClick={() => mudarFiltro(id, { status: v })}>{t}</button>
                    ))}
                  </div>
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
  const linha = (rot: string, v?: string | null) => v ? <li key={rot}><span>{rot}</span><b>{v}</b></li> : null;
  return (
    <Moldura titulo="Entrar em contato" rotulo="CADASTRO LEGAL · FORMULÁRIO" nome={e.name} fechar={fechar} ocupado={enviando}
      rodape={<>
        <button type="button" className="btn" disabled={enviando} onClick={fechar}>Fechar</button>
        <button type="button" className="btn dk" disabled={!valido || !conferi || enviando} onClick={() => void registrar()}>{enviando ? 'Registrando…' : 'Confirmar CNPJ'}</button>
      </>}>
      <div className="note">A empresa chegou pelo formulário sem CNPJ. Fale com o responsável, obtenha o CNPJ e confirme abaixo. Os demais documentos são conferidos na triagem (N1), quando necessários.</div>
      <div className="lbl" style={{ marginTop: 14 }}>Responsável</div>
      <ul className="ctt">
        {linha('Nome', e.contactName)}
        {linha('E-mail', e.contactEmail)}
        {linha('Telefone', e.contactPhone)}
      </ul>
      <label className="lbl" htmlFor="ev4-cnpj" style={{ marginTop: 16, display: 'block' }}>CNPJ informado pela empresa</label>
      <div className="ctt-doc">
        <input id="ev4-cnpj" className="cin" inputMode="numeric" placeholder="00.000.000/0000-00" value={doc} disabled={enviando} aria-invalid={!!doc && !valido}
          onChange={(ev) => { setDoc(mascaraCnpj(ev.target.value)); setDados(null); setConferi(false); }} />
        <button type="button" className="btn" disabled={!valido || consultando || enviando} onClick={() => void consultar()}>{consultando ? 'Consultando…' : 'Consultar dados públicos'}</button>
      </div>
      {doc && !valido && <small className="sub" style={{ color: '#A34444' }}>CNPJ inválido. Confira os números.</small>}
      {dados && (
        <ul className="ctt" aria-label="Dados públicos do CNPJ">
          {linha('Razão social', dados.legalName)}
          {linha('Nome fantasia', dados.tradeName)}
          {linha('Situação', dados.status)}
          {linha('Atividade principal', [dados.cnae, dados.cnaeDescription].filter(Boolean).join(' · '))}
          {linha('Município', [dados.city, dados.state].filter(Boolean).join(' / '))}
          {linha('Abertura', dados.foundationDate)}
          {linha('Porte', dados.companySize)}
        </ul>
      )}
      <label className="mck"><input type="checkbox" checked={conferi} disabled={!valido} onChange={(ev) => setConferi(ev.target.checked)} /> Confirmo que o CNPJ foi informado pela empresa e corresponde a {e.name}.</label>
      {erro && <div className="notice err" role="alert">{erro}</div>}
    </Moldura>
  );
}
