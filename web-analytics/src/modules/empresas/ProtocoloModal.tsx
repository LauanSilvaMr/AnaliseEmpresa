/**
 * Passagem de etapa com justificativa e protocolo ("Ir para a triagem", "Enviar para acompanhamento").
 * O servidor confere a etapa atual, gera o número de protocolo, guarda a justificativa e um retrato dos
 * dados da empresa (POST /api/startups/{id}/stage-entries). Depois, o comprovante pode ser impresso.
 */
import { useEffect, useRef, useState } from 'react';
import { lerJson } from '../diagnosis/painel/formato';
import { ORIGEM, STATUS, meioDeEntrada, pendenciasEmpresa, progressoN1, resultadoTriagem, type Passagem } from './empresa';
import type { LinhaEmpresa } from './EmpresasCards';
import { dataCurta, type ProtocoloEtapa } from './jornada';

type Api = (path: string, init?: RequestInit) => Promise<Response>;
const MIN = 20;
export const ETAPA_ROTULO: Record<string, string> = { TRIAGEM: 'Triagem', ACOMPANHAMENTO: 'Acompanhamento' };

export function ProtocoloModal({ api, linha: l, passagem, autor, leCadastro, fechar, concluido }: {
  api: Api; linha: LinhaEmpresa; passagem: Passagem; autor: string; leCadastro: boolean;
  fechar: () => void; concluido: (p: ProtocoloEtapa) => void;
}) {
  const { e, origem, n1, status } = l;
  const [motivo, setMotivo] = useState('');
  const [conferi, setConferi] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [emitido, setEmitido] = useState<ProtocoloEtapa | null>(null);
  // A mesma chave em toda a tentativa: reenviar após uma falha de rede não gera dois protocolos.
  const chave = useRef(crypto.randomUUID());
  const painel = useRef<HTMLDivElement>(null);
  const pend = pendenciasEmpresa(e, n1, leCadastro);
  const res = resultadoTriagem(e);
  const tam = motivo.trim().length;
  const pronto = tam >= MIN && conferi && !enviando;

  useEffect(() => {
    painel.current?.focus();
    const esc = (ev: KeyboardEvent) => { if (ev.key === 'Escape' && !enviando) fechar(); };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [fechar, enviando]);

  const enviar = async () => {
    if (!pronto) return;
    setEnviando(true); setErro(null);
    try {
      const r = await api(`/api/startups/${encodeURIComponent(e.id)}/stage-entries`, {
        method: 'POST', headers: { 'Idempotency-Key': chave.current, 'Content-Type': 'application/json' },
        body: JSON.stringify({ stage: passagem.etapa, reason: motivo.trim() }),
      });
      const d = await lerJson(r);
      if (!r.ok) { setErro(d?.detail || d?.message || `Não foi possível registrar (${r.status}).`); return; }
      setEmitido({ stage: d.stage, protocol: d.protocol, reason: d.reason, createdAt: d.createdAt, createdByName: autor, snapshot: d.snapshot });
    } catch (err: any) {
      if (err?.name !== 'AbortError') setErro('Erro de rede. Tente de novo: o mesmo pedido não gera protocolo duplicado.');
    } finally { setEnviando(false); }
  };

  const titulo = emitido ? 'Protocolo emitido' : passagem.rotulo;
  return (
    <div className="dg-modal dx-protocolo-modal">
      <div className="ov" onMouseDown={(ev) => { if (ev.target === ev.currentTarget && !enviando) (emitido ? concluido(emitido) : fechar()); }}>
        <div className="ov-panel dx-protocolo" role="dialog" aria-modal="true" aria-labelledby="dxProt" ref={painel} tabIndex={-1}>
          <header className="ov-head">
            <div>
              <span className="eyebrow">{emitido ? 'COMPROVANTE DE PASSAGEM DE ETAPA' : `PASSAGEM DE ETAPA · ${ETAPA_ROTULO[passagem.etapa].toUpperCase()}`}</span>
              <h2 id="dxProt" style={{ fontSize: 22, marginTop: 4 }}>{titulo}</h2>
              <div className="sub">{e.name}</div>
            </div>
          </header>
          <div className="ov-body dx-protocolo-body">
            {emitido ? <Comprovante p={emitido} l={l} alvo /> : <>
              <p className="sub" style={{ margin: 0 }}>
                {passagem.etapa === 'TRIAGEM'
                  ? 'A empresa sai de "cadastrada" e entra na triagem. O sistema gera um número de protocolo que fica guardado nos dados da empresa, com a sua justificativa, data, hora e responsável.'
                  : 'A triagem terminou com nota, maturidade e trilha. A empresa segue para acompanhamento e o sistema gera um novo protocolo guardado nos dados dela.'}
              </p>
              <div className="dx-resumo">
                <div><span>Origem</span><b>{ORIGEM[origem].rotulo}</b><small>{meioDeEntrada(e)}</small></div>
                <div><span>Documento</span><b>{e.document ? `${e.documentType} ${e.document}` : e.documentType || 'Não cadastrado'}</b></div>
                <div><span>Etapa atual</span><b>{STATUS[status].rotulo}</b></div>
                <div><span>N1 · triagem inicial</span><b>{progressoN1(n1)}</b></div>
                {res && <div><span>Resultado da triagem</span><b>Nota {res.nota ?? '—'} · Maturidade {res.maturidade ?? '—'} · {res.trilha || 'trilha —'}</b></div>}
              </div>
              {pend.length > 0 && (
                <div className="note a" style={{ display: 'block' }}>
                  <b>Pendências que seguem registradas junto com a passagem:</b>
                  <ul className="dx-next">{pend.map((p) => <li key={p.rotulo}>{p.rotulo}{p.bloqueia ? ' (bloqueante)' : ''}</li>)}</ul>
                </div>
              )}
              <label className="dx-campo" htmlFor="dx-motivo">
                <b>Justificativa <span className="mut">(obrigatória, mínimo {MIN} caracteres)</span></b>
                <textarea id="dx-motivo" className="in" rows={4} maxLength={2000} value={motivo} onChange={(ev) => setMotivo(ev.target.value)}
                  placeholder={passagem.etapa === 'TRIAGEM' ? 'Por que esta empresa deve entrar na triagem agora? Ex.: cadastro conferido, CNPJ ativo, demanda alinhada ao edital…' : 'Por que esta empresa deve seguir para acompanhamento? Ex.: trilha Converter, nota aprovada, plano definido com a empresa…'} />
                <small className={tam >= MIN ? 'mut' : 'dx-falta'}>{tam >= MIN ? `${tam} caracteres` : `Faltam ${MIN - tam} caracteres`}</small>
              </label>
              <label className="dx-check"><input type="checkbox" checked={conferi} onChange={(ev) => setConferi(ev.target.checked)} /> Conferi os dados acima e assumo esta decisão como <b>{autor}</b>.</label>
              {erro && <div className="notice err" role="alert">{erro}</div>}
            </>}
          </div>
          <footer className="ov-foot">
            {emitido ? <>
              <button type="button" className="btn" onClick={() => window.print()}>Imprimir comprovante</button>
              <button type="button" className="btn-lead big" onClick={() => concluido(emitido)}>Concluir</button>
            </> : <>
              <button type="button" className="btn ghost" disabled={enviando} onClick={fechar}>Cancelar</button>
              <button type="button" className="btn-lead big" disabled={!pronto} onClick={() => void enviar()}>{enviando ? 'Gerando protocolo…' : `Gerar protocolo e ${passagem.etapa === 'TRIAGEM' ? 'enviar para a triagem' : 'enviar para acompanhamento'}`}</button>
            </>}
          </footer>
        </div>
      </div>
    </div>
  );
}

/** Comprovante do protocolo (também usado no histórico do perfil). A classe dx-print limita a impressão a ele. */
export function Comprovante({ p, l, alvo }: { p: ProtocoloEtapa; l: LinhaEmpresa; alvo?: boolean }) {
  const s = p.snapshot || {};
  const retrato: Array<[string, string]> = [];
  if (s.n1?.status) retrato.push(['N1 no momento', ({ PRONTA_PARA_REVISAO: 'Conferências completas', PENDENCIAS: `${s.n1.pendingCount ?? 0} pendência(s)`, IMPEDIMENTO_CADASTRAL: 'Impedimento cadastral', SEM_CADASTRO_LEGAL: 'Sem cadastro legal' } as Record<string, string>)[s.n1.status] ?? s.n1.status]);
  if (s.score != null) retrato.push(['Nota', String(Math.round(s.score * 10) / 10)]);
  if (s.maturity != null) retrato.push(['Maturidade', String(Math.round(s.maturity * 10) / 10)]);
  if (s.route) retrato.push(['Trilha', s.route]);
  return (
    <div className={`dx-comprovante${alvo ? ' dx-print' : ''}`}>
      <div className="dx-comp-num"><span>Protocolo</span><strong>{p.protocol}</strong></div>
      <div className="dx-resumo">
        <div><span>Empresa</span><b>{l.e.name}</b><small>{l.e.document ? `${l.e.documentType} ${l.e.document}` : l.e.documentType || 'Sem documento'}</small></div>
        <div><span>Etapa</span><b>{ETAPA_ROTULO[p.stage] ?? p.stage}</b></div>
        <div><span>Data e hora</span><b>{dataCurta(p.createdAt)}</b></div>
        <div><span>Responsável</span><b>{p.createdByName || '—'}</b></div>
        <div><span>Origem</span><b>{ORIGEM[l.origem].rotulo}</b></div>
        {retrato.map(([k, v]) => <div key={k}><span>{k}</span><b>{v}</b></div>)}
      </div>
      <div className="dx-comp-motivo"><span>Justificativa</span><p>{p.reason}</p></div>
      <small className="mut">Documento gerado pelo ADTIS. O protocolo é único e fica registrado nos dados da empresa e na trilha de auditoria.</small>
    </div>
  );
}
