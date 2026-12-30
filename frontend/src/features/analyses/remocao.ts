/**
 * Remover e apagar empresas pela Central, usando as rotas oficiais de retenção (server/app.mjs):
 *  - POST /api/startups/{id}/archive          → Arquivadas (restaurável; vai ao Baú após 30 dias);
 *  - POST /api/startups/{id}/delete           → Lixeira (restaurável por 15 dias; depois Baú);
 *  - POST /api/startups/{id}/restore|restore-trash|restore-vault → volta à fila;
 *  - POST /api/startups/{id}/permanent-delete → apaga de vez (só da Lixeira ou do Baú; exige senha recente);
 *  - GET  /api/startups/archived|trash|vault  → listas.
 * Toda ação exige o nome exato da empresa, o motivo e a revisão atual (o servidor confere as três).
 */
import { ErroApi, reautenticar } from './api';

export type EstadoGuarda = 'ARCHIVED' | 'TRASH' | 'VAULT';
export interface EmpresaGuardada {
  id: string;
  name: string;
  sector: string | null;
  archivedAt: string | null;
  deletedAt: string | null;
  vaultAt: string | null;
  storageState: EstadoGuarda;
  archiveRevision: number;
}

export const FRASE_DEFINITIVA = 'EXCLUIR DEFINITIVAMENTE';

function cliente() {
  const api = window.adtisApiReal;
  if (!api || typeof api.request !== 'function') throw new ErroApi('Remover empresas exige o servidor. A prévia local é só de consulta.', 'PREVIEW');
  return api;
}
async function pedir<T>(path: string, body?: unknown): Promise<T> {
  try {
    return await cliente().request<T>(path, body === undefined ? undefined : { method: 'POST', body });
  } catch (e) {
    if (e instanceof ErroApi) throw e;
    const x = e as { message?: string; code?: string };
    throw new ErroApi(x?.message || 'Falha ao falar com o servidor.', x?.code);
  }
}

/** Permissões de retenção da sessão (capabilities do servidor). */
export function permissoesRetencao(): { ler: boolean; arquivar: boolean; lixeira: boolean; restaurar: boolean; apagar: boolean } {
  const caps = window.adtisApiReal?.getSession()?.capabilities ?? [];
  const tem = (a: string) => caps.some((c) => c?.action === a);
  return { ler: tem('retention.read'), arquivar: tem('retention.archive'), lixeira: tem('retention.delete'), restaurar: tem('retention.restore'), apagar: tem('retention.purge') };
}

export async function listarGuardadas(estado: EstadoGuarda): Promise<EmpresaGuardada[]> {
  const rota = estado === 'ARCHIVED' ? 'archived' : estado === 'TRASH' ? 'trash' : 'vault';
  const r = await pedir<{ items: EmpresaGuardada[] }>(`/api/startups/${rota}`);
  return r.items ?? [];
}

interface Confirmacao {
  nome: string;
  motivo: string;
  revisao: number;
  exitReason?: { motivo: string; texto?: string } | null;
}
const corpo = (c: Confirmacao) => ({
  confirmation: c.nome,
  reason: c.motivo,
  revision: c.revisao,
  ...(c.exitReason ? { exitReason: c.exitReason } : {}),
});
const rota = (id: string, acao: string) => `/api/startups/${encodeURIComponent(id)}/${acao}`;

export async function arquivar(id: string, c: Confirmacao): Promise<number> {
  return (await pedir<{ archiveRevision: number }>(rota(id, 'archive'), corpo(c))).archiveRevision;
}
export async function moverParaLixeira(id: string, c: Confirmacao): Promise<number> {
  return (await pedir<{ archiveRevision: number }>(rota(id, 'delete'), corpo(c))).archiveRevision;
}
export async function restaurar(e: EmpresaGuardada, motivo: string): Promise<void> {
  const acao = e.storageState === 'VAULT' ? 'restore-vault' : e.storageState === 'TRASH' ? 'restore-trash' : 'restore';
  await pedir(rota(e.id, acao), corpo({ nome: e.name, motivo, revisao: e.archiveRevision }));
}

/**
 * Apaga de vez. O servidor só apaga da Lixeira ou do Baú: uma empresa ativa ou arquivada passa antes
 * pela Lixeira. A senha é confirmada primeiro (o banco exige autenticação recente para apagar).
 * Se a exclusão falhar depois da Lixeira, a empresa continua na Lixeira, restaurável.
 */
export async function apagarDefinitivamente(id: string, estado: 'ACTIVE' | EstadoGuarda, c: Confirmacao, senha: string): Promise<void> {
  await reautenticar(senha);
  let revisao = c.revisao;
  if (estado === 'ACTIVE' || estado === 'ARCHIVED') revisao = await moverParaLixeira(id, c);
  try {
    await pedir(rota(id, 'permanent-delete'), { ...corpo({ ...c, revisao }), permanentConfirmation: FRASE_DEFINITIVA });
  } catch (e) {
    if (revisao !== c.revisao) {
      const msg = e instanceof Error ? e.message : 'Falha ao apagar.';
      throw new ErroApi(`A empresa foi para a Lixeira, mas não foi apagada: ${msg}`, (e as ErroApi)?.code);
    }
    throw e;
  }
}

export const recarregarSistema = () => void window.adtisApiReal?.refresh();
