/**
 * Comprovante do protocolo de passagem de etapa (POST /api/startups/{id}/stage-entries).
 * A liberação em si fica em v4/modais.tsx (ModalLiberacao); aqui ficam o comprovante imprimível
 * e os rótulos das etapas protocoladas, usados pelo modal e pelo detalhe da empresa.
 */
import { ORIGEM } from './empresa';
import type { LinhaEmpresa } from './v4/modelo';
import { dataCurta, type ProtocoloEtapa } from './jornada';

export const ETAPA_ROTULO: Record<string, string> = { TRIAGEM: 'Triagem', ACOMPANHAMENTO: 'Acompanhamento' };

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
