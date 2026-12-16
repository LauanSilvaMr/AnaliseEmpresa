/**
 * Comprovante do protocolo de passagem de etapa (POST /api/startups/{id}/stage-entries) e dos
 * protocolos por fase vinculados à empresa (POST /api/startups/{id}/protocols e transições do fluxo).
 */
import { PHASE_PROTOCOLS } from '../../../../shared/phase-protocols.mjs';
import { ORIGEM } from './empresa';
import type { LinhaEmpresa } from './v4/modelo';
import { dataCurta, type ProtocoloEtapa, type ProtocoloFase } from './jornada';

export const ETAPA_ROTULO: Record<string, string> = Object.fromEntries(
  Object.entries(PHASE_PROTOCOLS).map(([k, v]) => [k, v.label]),
);

const ORIGEM_PROTOCOLO: Record<string, string> = {
  STAGE_GATE: 'Passagem oficial de etapa',
  AUTOMATIC: 'Gerado automaticamente na Central de Análises',
  MANUAL: 'Emitido manualmente no perfil da empresa',
};

type ProtocoloComprovante = ProtocoloEtapa | ProtocoloFase;

function normalizarComprovante(p: ProtocoloComprovante) {
  if ('phase' in p) {
    return {
      etapa: p.phase,
      protocol: p.protocol,
      reason: p.summary,
      createdAt: p.createdAt,
      createdByName: p.createdByName,
      originLabel: ORIGEM_PROTOCOLO[p.origin] || p.origin,
      snap: p.metadata || {},
    };
  }
  return {
    etapa: p.stage,
    protocol: p.protocol,
    reason: p.reason,
    createdAt: p.createdAt,
    createdByName: p.createdByName,
    originLabel: ORIGEM_PROTOCOLO.STAGE_GATE,
    snap: p.snapshot || {},
  };
}

/** Comprovante do protocolo (também usado no histórico do perfil). A classe dx-print limita a impressão a ele. */
export function Comprovante({ p, l, alvo }: { p: ProtocoloComprovante; l: LinhaEmpresa; alvo?: boolean }) {
  const n = normalizarComprovante(p);
  const s = n.snap;
  const retrato: Array<[string, string]> = [];
  if (s.n1?.status) retrato.push(['N1 no momento', ({ PRONTA_PARA_REVISAO: 'Conferências completas', PENDENCIAS: `${s.n1.pendingCount ?? 0} pendência(s)`, IMPEDIMENTO_CADASTRAL: 'Impedimento cadastral', SEM_CADASTRO_LEGAL: 'Sem cadastro legal' } as Record<string, string>)[s.n1.status] ?? s.n1.status]);
  if (s.score != null) retrato.push(['Nota', String(Math.round(Number(s.score) * 10) / 10)]);
  if (s.maturity != null) retrato.push(['Maturidade', String(Math.round(Number(s.maturity) * 10) / 10)]);
  if (s.alignment != null) retrato.push(['Alinhamento N1', String(Math.round(Number(s.alignment) * 10) / 10)]);
  if (s.route) retrato.push(['Trilha', String(s.route)]);
  if (s.reuniao?.data) retrato.push(['Reunião N2', `${s.reuniao.data}${s.reuniao.hora ? ` às ${s.reuniao.hora}` : ''}`]);
  if (s.reference) retrato.push(['Referência', String(s.reference)]);
  return (
    <div className={`dx-comprovante${alvo ? ' dx-print' : ''}`}>
      <div className="dx-comp-num"><span>Protocolo</span><strong>{n.protocol}</strong></div>
      <div className="dx-resumo">
        <div><span>Empresa</span><b>{l.e.name}</b><small>{l.e.document ? `${l.e.documentType} ${l.e.document}` : l.e.documentType || 'Sem documento'}</small></div>
        <div><span>Fase</span><b>{ETAPA_ROTULO[n.etapa] ?? n.etapa}</b></div>
        <div><span>Data e hora</span><b>{dataCurta(n.createdAt)}</b></div>
        <div><span>Responsável</span><b>{n.createdByName || '—'}</b></div>
        <div><span>Origem da empresa</span><b>{ORIGEM[l.origem].rotulo}</b></div>
        <div><span>Tipo de emissão</span><b>{n.originLabel}</b></div>
        {retrato.map(([k, v]) => <div key={k}><span>{k}</span><b>{v}</b></div>)}
      </div>
      <div className="dx-comp-motivo"><span>Registro / justificativa</span><p>{n.reason}</p></div>
      <small className="mut">Documento gerado pelo ADTIS. O protocolo é único, imutável e fica vinculado permanentemente à empresa.</small>
    </div>
  );
}
