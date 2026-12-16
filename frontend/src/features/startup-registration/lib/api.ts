/**
 * Acesso ao servidor pelo cliente autenticado de live.js (window.adtisApiReal): mesma sessão,
 * conta selecionada e chave de idempotência. A BrasilAPI e o ViaCEP são consultados pelo servidor.
 */
import type { CepLookupResponse, CnpjLookupResponse, CreateStartupPayload, CreatedStartup } from '../types';

interface Bridge {
  request<T>(path: string, options?: { method?: string; body?: unknown; signal?: AbortSignal }): Promise<T>;
  getSession(): {
    actor?: { id: string; role?: string };
    activeContext?: { type?: string };
    capabilities?: Array<{ action: string }>;
  } | null;
  refresh(): unknown;
}

interface Host {
  adtisApiReal?: Bridge;
  ADTIS_LIVE?: boolean;
  adtisConcluirCadastroReal?: (created: CreatedStartup, draft: { nome: string }) => void;
}

const host = (): Host => window as unknown as Host;
export const isLive = (): boolean => host().ADTIS_LIVE === true && !!host().adtisApiReal;

function bridge(): Bridge {
  const b = host().adtisApiReal;
  if (!isLive() || !b) throw Error('Sessão do servidor indisponível. Entre novamente para cadastrar.');
  return b;
}

const can = (action: string): boolean => !!host().adtisApiReal?.getSession()?.capabilities?.some((c) => c.action === action);

/** Mesma regra do cadastro anterior: capacidade de criar análise (ou perfil ADMIN). */
export const canCreate = (): boolean => can('startup.analysis.create') || host().adtisApiReal?.getSession()?.actor?.role === 'ADMIN';

/** Consultas cadastrais exigem contexto interno e a capacidade registry.lookup. */
export const canLookup = (): boolean => isLive() && host().adtisApiReal?.getSession()?.activeContext?.type === 'INTERNAL' && can('registry.lookup');

interface ApiError extends Error { status?: number; code?: string }

/** Mensagem amigável para falhas de consulta (404, 429, tempo esgotado, rede). */
export function lookupErrorMessage(e: unknown, what: 'CNPJ' | 'CEP'): string {
  const err = e as ApiError;
  if (err?.name === 'AbortError' || err?.name === 'TimeoutError') return `A consulta do ${what} demorou demais.`;
  if (err?.status === 404) return what === 'CNPJ' ? 'CNPJ não encontrado na Receita.' : 'CEP não encontrado.';
  if (err?.status === 429) return 'Muitas consultas seguidas. Aguarde um minuto e tente de novo.';
  if (err?.status === 403) return 'Seu perfil não pode fazer consultas cadastrais.';
  if (err?.status && err.status >= 500) return err.message || 'Fonte cadastral indisponível no momento.';
  return err?.message || `Não foi possível consultar o ${what}.`;
}

const withTimeout = (ms: number, outer?: AbortSignal): AbortSignal =>
  outer ? AbortSignal.any([outer, AbortSignal.timeout(ms)]) : AbortSignal.timeout(ms);

export const lookupCnpj = (cnpj: string, signal?: AbortSignal) =>
  bridge().request<CnpjLookupResponse>('/api/registry/cnpj', { method: 'POST', body: { document: cnpj }, signal: withTimeout(12000, signal) });

export const lookupCep = (cep: string, signal?: AbortSignal) =>
  bridge().request<CepLookupResponse>('/api/registry/cep', { method: 'POST', body: { cep }, signal: withTimeout(10000, signal) });

export const createStartup = (payload: CreateStartupPayload) =>
  bridge().request<CreatedStartup>('/api/startups', { method: 'POST', body: payload });

/** Atualiza listas e painéis sem recarregar a página (mesmo padrão do cadastro anterior). */
export function refreshAfterCreate(): void {
  try { void host().adtisApiReal?.refresh(); } catch { /* a lista é recarregada na próxima sincronização */ }
}

/** Próximos passos já existentes (live.js): abre a empresa no Dash Geral ao concluir. */
export function concludeRegistration(created: CreatedStartup, nome: string): void {
  host().adtisConcluirCadastroReal?.(created, { nome });
}

/**
 * Prévia sem servidor: a Central de Análises (iframe) inclui a startup localmente, como no cadastro
 * anterior ('adtis:registrar-startup' → 'adtis:resultado-cadastro').
 */
export function registerPreview(startup: Record<string, string>): Promise<void> {
  const frame = document.getElementById('adtis-analises-frame') as HTMLIFrameElement | null;
  const target = frame?.contentWindow;
  if (!target) return Promise.reject(Error('A Central de Análises ainda não está pronta para concluir o cadastro.'));
  const id = 'asm-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  return new Promise((resolve, reject) => {
    const done = (fn: () => void) => { clearTimeout(timer); window.removeEventListener('message', listen); fn(); };
    const listen = (e: MessageEvent) => {
      const m = e.data as { tipo?: string; id?: string; ok?: boolean; erro?: string } | null;
      if (e.source !== target || !m || m.tipo !== 'adtis:resultado-cadastro' || String(m.id) !== id) return;
      done(() => (m.ok ? resolve() : reject(Error(m.erro || 'Não foi possível cadastrar a startup.'))));
    };
    const timer = setTimeout(() => done(() => reject(Error('Não foi possível confirmar o cadastro. Tente novamente.'))), 6500);
    window.addEventListener('message', listen);
    target.postMessage({ tipo: 'adtis:registrar-startup', id, startup }, '*');
  });
}
