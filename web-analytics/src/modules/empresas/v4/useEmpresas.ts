/**
 * Chamadas da página Empresas, isoladas da apresentação. Todas usam endpoints existentes:
 *  - registrarProtocolo: POST /api/startups/{id}/stage-entries (o servidor confere a etapa, gera o
 *    protocolo e grava justificativa e retrato numa transação; Idempotency-Key evita duplicar);
 *  - confirmarDisec: lê a avaliação atual (GET /api/disec/analyses/{analysisId}) e aprova
 *    (POST /api/disec/evaluations/{id}/approve) — o servidor exige outra pessoa e a revisão atual;
 *  - lerAnalise / lerFormulario: cadastro completo, N1 (preTriage) e o diagnóstico de origem;
 *  - consultarCnpj: dados públicos do CNPJ (POST /api/registry/cnpj), só para conferência;
 *  - registrarCnpj: grava o CNPJ obtido com a empresa (POST /api/startups/{id}/identity).
 */
import { useCallback } from 'react';
import { lerJson } from '../../diagnosis/painel/formato';
import type { ProtocoloEtapa, ProtocoloFase } from '../jornada';

type Api = (path: string, init?: RequestInit) => Promise<Response>;
export type Resultado<T> = { ok: true; dados: T } | { ok: false; erro: string };

type ErroApi = { detail?: string; message?: string } | null;
/** Retrato público do CNPJ devolvido pela consulta cadastral. */
export interface DadosCnpj { legalName?: string; tradeName?: string; status?: string; cnae?: string; cnaeDescription?: string; city?: string; state?: string; foundationDate?: string; companySize?: string; source?: string }
/** Filtros de entrada DISEC Meta 4 (saúde, CNPJ, decisor, integridade): passa / não passa / descrição pendente. */
export type EstadoFiltro = 'pass' | 'fail' | 'pending';
export type FiltrosTriagem = Record<string, { status: EstadoFiltro; reason: string }>;
type ItemAvaliacao = { id: string; revision: number; completed_at?: string | null; approved_at?: string | null };

const falha = (d: ErroApi, r: Response, padrao: string) => d?.detail || d?.message || `${padrao} (${r.status}).`;
const abortado = (e: unknown) => (e as { name?: string } | null)?.name === 'AbortError';

export function useEmpresas(api: Api) {
  const registrarProtocolo = useCallback(async (empresaId: string, etapa: 'TRIAGEM' | 'ACOMPANHAMENTO', justificativa: string, chave: string, filtros?: FiltrosTriagem): Promise<Resultado<ProtocoloEtapa>> => {
    try {
      const r = await api(`/api/startups/${encodeURIComponent(empresaId)}/stage-entries`, {
        method: 'POST', headers: { 'Idempotency-Key': chave, 'Content-Type': 'application/json' },
        body: JSON.stringify({ stage: etapa, reason: justificativa, ...(filtros ? { filters: filtros } : {}) }),
      });
      const d = await lerJson(r);
      if (!r.ok) return { ok: false, erro: falha(d, r, 'Não foi possível registrar') };
      return { ok: true, dados: { stage: d.stage, protocol: d.protocol, reason: d.reason, createdAt: d.createdAt, createdByName: d.createdByName ?? null, snapshot: d.snapshot } };
    } catch (e) {
      if (abortado(e)) throw e;
      return { ok: false, erro: 'Erro de rede. Tente de novo: o mesmo pedido não gera protocolo duplicado.' };
    }
  }, [api]);

  const confirmarDisec = useCallback(async (analysisId: string, justificativa: string): Promise<Resultado<{ aprovadaEm: string | null }>> => {
    try {
      const h = await api(`/api/disec/analyses/${encodeURIComponent(analysisId)}`);
      const hd = await lerJson<ErroApi & { items?: ItemAvaliacao[] }>(h);
      if (!h.ok) return { ok: false, erro: falha(hd, h, 'Não foi possível ler a avaliação') };
      const atual = (Array.isArray(hd?.items) ? hd.items : []).find((x) => x?.completed_at && !x?.approved_at);
      if (!atual) return { ok: false, erro: 'Não há avaliação DISEC concluída aguardando confirmação.' };
      const r = await api(`/api/disec/evaluations/${encodeURIComponent(atual.id)}/approve`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ revision: atual.revision, justification: justificativa }),
      });
      const d = await lerJson<ErroApi & { approved_at?: string; approvedAt?: string }>(r);
      if (!r.ok) return { ok: false, erro: falha(d, r, 'Não foi possível confirmar') };
      return { ok: true, dados: { aprovadaEm: d?.approved_at ?? d?.approvedAt ?? null } };
    } catch (e) {
      if (abortado(e)) throw e;
      return { ok: false, erro: 'Erro de rede ao confirmar. Confira na Central antes de tentar de novo.' };
    }
  }, [api]);

  const lerAnalise = useCallback(async (analysisId: string): Promise<any | null> => {
    const r = await api(`/api/analyses/${encodeURIComponent(analysisId)}`);
    return r.ok ? lerJson(r) : null;
  }, [api]);

  const lerFormulario = useCallback(async (analysisId: string): Promise<{ det: any; evid: any }> => {
    const d = await api(`/api/disec/analyses/${encodeURIComponent(analysisId)}`);
    const dj = d.ok ? await lerJson(d) : null;
    const evid = Array.isArray(dj?.childEvidence) ? dj.childEvidence[0] : null;
    if (!evid?.instanceId || !evid?.personId) return { det: null, evid: null };
    const f = await api(`/api/filho/diagnosticos/${encodeURIComponent(evid.instanceId)}/${encodeURIComponent(evid.personId)}`);
    return { det: f.ok ? await lerJson(f) : null, evid };
  }, [api]);

  const consultarCnpj = useCallback(async (cnpj: string): Promise<Resultado<DadosCnpj>> => {
    try {
      const r = await api('/api/registry/cnpj', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ document: cnpj }) });
      const d = await lerJson<ErroApi & { registry?: DadosCnpj }>(r);
      if (!r.ok || !d?.registry) return { ok: false, erro: falha(d, r, 'Não foi possível consultar o CNPJ') };
      return { ok: true, dados: d.registry };
    } catch (e) {
      if (abortado(e)) throw e;
      return { ok: false, erro: 'Erro de rede na consulta do CNPJ.' };
    }
  }, [api]);

  const registrarCnpj = useCallback(async (empresaId: string, cnpj: string, chave: string): Promise<Resultado<true>> => {
    try {
      const r = await api(`/api/startups/${encodeURIComponent(empresaId)}/identity`, {
        method: 'POST', headers: { 'Idempotency-Key': chave, 'Content-Type': 'application/json' }, body: JSON.stringify({ documentType: 'CNPJ', document: cnpj }),
      });
      const d = await lerJson<ErroApi>(r);
      if (!r.ok) return { ok: false, erro: falha(d, r, 'Não foi possível registrar o CNPJ') };
      return { ok: true, dados: true };
    } catch (e) {
      if (abortado(e)) throw e;
      return { ok: false, erro: 'Erro de rede. Recarregue a empresa antes de tentar de novo.' };
    }
  }, [api]);

  const listarProtocolos = useCallback(async (empresaId: string): Promise<Resultado<ProtocoloFase[]>> => {
    try {
      const r = await api(`/api/startups/${encodeURIComponent(empresaId)}/protocols`);
      const d = await lerJson<ErroApi & { items?: ProtocoloFase[] }>(r);
      if (!r.ok || !Array.isArray(d?.items)) return { ok: false, erro: falha(d, r, 'Não foi possível atualizar os protocolos') };
      return { ok: true, dados: d.items };
    } catch (e) {
      if (abortado(e)) throw e;
      return { ok: false, erro: 'Erro de rede ao consultar os protocolos.' };
    }
  }, [api]);

  const gerarProtocoloFase = useCallback(async (empresaId: string, phase: string, summary: string, reference: string, chave: string): Promise<Resultado<ProtocoloFase>> => {
    try {
      const r = await api(`/api/startups/${encodeURIComponent(empresaId)}/protocols`, {
        method: 'POST',
        headers: { 'Idempotency-Key': chave, 'Content-Type': 'application/json' },
        body: JSON.stringify({ phase, summary, ...(reference.trim() ? { reference: reference.trim() } : {}) }),
      });
      const d = await lerJson<ErroApi & ProtocoloFase>(r);
      if (!r.ok || !d?.protocol) return { ok: false, erro: falha(d, r, 'Não foi possível gerar o protocolo') };
      return { ok: true, dados: d };
    } catch (e) {
      if (abortado(e)) throw e;
      return { ok: false, erro: 'Erro de rede. Repita com segurança: a chave de idempotência evita protocolo duplicado.' };
    }
  }, [api]);

  return { registrarProtocolo, confirmarDisec, lerAnalise, lerFormulario, consultarCnpj, registrarCnpj, listarProtocolos, gerarProtocoloFase };
}
