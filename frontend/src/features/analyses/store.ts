/**
 * Estado da Central de Análises e contrato com o sistema.
 *
 * Fontes de dados (nenhuma fictícia):
 *  - sessão real: live.js chama window.Analises.atualizarEmpresasReais(items, owners) e definirSessao(...);
 *  - prévia sem servidor (ADTIS_BRIDGE_STATUS='preview'): a fila começa vazia e só recebe startups
 *    cadastradas pelo botão "Nova startup" da Visão Geral (postMessage 'adtis:registrar-startup'),
 *    guardadas neste navegador.
 * Antes de o sistema responder, a sessão é de leitura e a fila mostra "carregando".
 */
import { useSyncExternalStore } from 'react';
import { ETAPAS_FLUXO, MATRIZ_PADRAO } from './config';
import { bloqueio, hojeIso, notaDisec, pode, validar } from './regras';
import type { Analistas, AnalisesApi, Empresa, EtapaIndice, Matriz, PapelId, Usuario } from './types';

export const CHAVE_CADASTROS = 'adtis2_startups_cadastradas_v1';

const SESSAO_PENDENTE: Usuario = { id: 'pendente', n: 'Sessão em verificação', papel: 'leitor', i: '·' };
const SESSAO_PREVIA: Usuario = { id: 'previa', n: 'Prévia local', papel: 'sa', i: 'P' };

export interface EstadoCentral {
  empresas: Empresa[];
  analistas: Analistas;
  usuarios: Usuario[];
  sessaoId: string;
  matriz: Matriz;
  /** A fila já foi recebida do servidor ou a prévia foi confirmada. */
  carregado: boolean;
  previa: boolean;
  toast: { texto: string; id: number } | null;
  /** Incrementado quando um cadastro novo pede para limpar os filtros da fila. */
  reinicioFiltros: number;
}

let estado: EstadoCentral = {
  empresas: [],
  analistas: {},
  usuarios: [SESSAO_PENDENTE],
  sessaoId: SESSAO_PENDENTE.id,
  matriz: structuredClone(MATRIZ_PADRAO),
  carregado: false,
  previa: false,
  toast: null,
  reinicioFiltros: 0,
};
const ouvintes = new Set<() => void>();

function definir(parcial: Partial<EstadoCentral>): void {
  estado = { ...estado, ...parcial };
  if (estado.previa) salvarCadastros();
  ouvintes.forEach((f) => f());
}

export const obterEstado = () => estado;
export function assinar(f: () => void): () => void {
  ouvintes.add(f);
  return () => ouvintes.delete(f);
}
export function useCentral(): EstadoCentral {
  return useSyncExternalStore(assinar, obterEstado, obterEstado);
}

export const live = () => window.ADTIS_LIVE === true;
export const sessao = (s: EstadoCentral = estado) => s.usuarios.find((u) => u.id === s.sessaoId) ?? SESSAO_PENDENTE;
export const contexto = (s: EstadoCentral = estado, hoje = new Date()) => ({ sessao: sessao(s), matriz: s.matriz, live: live(), hoje });
export const podeAgora = (p: string, s: EstadoCentral = estado) => pode(contexto(s), p);

let idToast = 0;
export function avisar(texto: string): void {
  definir({ toast: { texto, id: ++idToast } });
}

function trocarEmpresa(id: number, mudar: (e: Empresa) => Empresa): void {
  definir({ empresas: estado.empresas.map((e) => (e.id === id ? mudar(e) : e)) });
}

/* --------------------------------------------------------------- Ações */

export function atribuir(e: Empresa, chave: string, sistema = false): void {
  if (live() && e._real) {
    window.adtisAssignAnalysisReal?.(e);
    return;
  }
  if (!sistema && !podeAgora('direcionar')) return avisar('Sem permissão para direcionar analista');
  trocarEmpresa(e.id, (x) => ({ ...x, o: chave, dt: hojeIso(new Date()) }));
  avisar(chave ? `${e.n} direcionada para ${estado.analistas[chave]?.[0] ?? chave} · preenchimento liberado` : 'Direcionamento removido · preenchimento bloqueado');
}

export function liberarDisec(id: number, sistema = false): void {
  if (live()) return avisar('A liberação depende do estado registrado pelo servidor.');
  if (!sistema && !podeAgora('liberar_disec')) return avisar('Sem permissão para liberar o DISEC');
  const e = estado.empresas.find((x) => x.id === id);
  if (e && e.k === 2) {
    trocarEmpresa(id, (x) => ({ ...x, lib: 1 }));
    avisar(`DISEC liberado para ${e.n}`);
  }
}

export function avancar(e: Empresa): void {
  if (live() && e._real) {
    window.adtisOpenAnalysisReal?.(e);
    return;
  }
  const b = bloqueio(e, 'adv', contexto());
  if (b) return avisar(b.m);
  const k = (e.k + 1) as EtapaIndice;
  trocarEmpresa(e.id, (x) => ({ ...x, k, dt: hojeIso(new Date()), desde: new Date().toISOString() }));
  avisar(`${e.n} avançou para ${ETAPAS_FLUXO[k].n}${k === 2 && !e.lib ? ' · aguardando liberação' : ''}`);
}

/**
 * Salva o formulário de uma etapa (só na prévia). Devolve a lista de erros; vazia = salvo.
 * `etapa` 3 = publicação.
 */
export function salvarEtapa(e: Empresa, etapa: number, dados: Record<string, unknown>, concluir: boolean): string[] {
  if (live()) {
    avisar('Use a avaliação oficial do servidor.');
    return ['Use a avaliação oficial do servidor.'];
  }
  const b = bloqueio(e, etapa === 3 ? 'pubf' : 'fill', contexto());
  if (b) return [b.m];
  const rascunhos = { ...e.dados, [etapa]: dados };
  if (!concluir) {
    trocarEmpresa(e.id, (x) => ({ ...x, dados: rascunhos }));
    avisar('Rascunho salvo');
    return [];
  }
  const erros = validar(etapa, dados);
  if (erros.length) return erros;
  trocarEmpresa(e.id, (x) => {
    const base = { ...x, dados: rascunhos, dt: hojeIso(new Date()) };
    if (etapa === 3) return { ...base, k: 3 };
    const f = [...x.f] as Empresa['f'];
    f[etapa] = 1;
    return { ...base, f, nota: etapa === 2 ? notaDisec(dados) : x.nota };
  });
  avisar(etapa === 3 ? `${e.n} publicada` : `${ETAPAS_FLUXO[etapa].n} concluída em ${e.n}`);
  return [];
}

export function abrirAnaliseReal(e: Empresa): boolean {
  if (live() && e._real) {
    window.adtisOpenAnalysisReal?.(e);
    return true;
  }
  return false;
}

export function definirPermissao(papelId: Exclude<PapelId, 'sa'>, permissao: string, ativo: boolean): void {
  definir({ matriz: { ...estado.matriz, [papelId]: { ...estado.matriz[papelId], [permissao]: ativo ? 1 : 0 } } });
}

export function definirPapelUsuario(id: string, papelId: PapelId): void {
  definir({ usuarios: estado.usuarios.map((u) => (u.id === id ? { ...u, papel: papelId } : u)) });
  avisarPermissaoCadastro();
}

/* ---------------------------------------------- Cadastros desta prévia */

function texto(v: unknown, max: number): string {
  return String(v ?? '').trim().replace(/\s+/g, ' ').slice(0, max);
}

export function carregarCadastros(armazenamento: Pick<Storage, 'getItem'> | null = globalThis.localStorage ?? null): Empresa[] {
  try {
    const lista: unknown = JSON.parse(armazenamento?.getItem(CHAVE_CADASTROS) || '[]');
    if (!Array.isArray(lista)) return [];
    const hoje = hojeIso(new Date());
    return lista
      .slice(0, 200)
      .filter((a) => a && typeof a.n === 'string' && a.n.trim() && typeof a.s === 'string' && a.s.trim())
      .map((a, i) => ({
        id: i,
        n: a.n.trim().slice(0, 100),
        s: a.s.trim().slice(0, 60),
        k: Math.max(0, Math.min(3, Number(a.k) || 0)) as EtapaIndice,
        // Analistas não são guardados na prévia: um direcionamento antigo não é reaproveitado.
        o: '',
        dt: /^\d{4}-\d{2}-\d{2}$/.test(a.dt || '') ? a.dt : hoje,
        desde: typeof a.desde === 'string' && Number.isFinite(Date.parse(a.desde)) ? a.desde : null,
        f: Array.isArray(a.f) ? ([0, 1, 2].map((j) => (a.f[j] ? 1 : 0)) as Empresa['f']) : [0, 0, 0],
        lib: a.lib ? 1 : 0,
        nota: typeof a.nota === 'number' && Number.isFinite(a.nota) && a.nota > 0 ? Math.min(100, a.nota) : null,
        dados: a.dados && typeof a.dados === 'object' ? a.dados : {},
        _adtisAdded: true,
      }));
  } catch {
    return [];
  }
}

function salvarCadastros(): boolean {
  try {
    const lista = estado.empresas
      .filter((e) => e._adtisAdded)
      .map(({ n, s, k, dt, desde, f, lib, nota, dados }) => ({ n, s, k, o: '', dt, desde, f, lib, nota, dados }));
    globalThis.localStorage?.setItem(CHAVE_CADASTROS, JSON.stringify(lista));
    return true;
  } catch {
    return false;
  }
}

/** Entra na prévia local (sem servidor): sessão de Superadmin local e fila só com cadastros deste navegador. */
export function iniciarPrevia(): void {
  if (live() || estado.previa) return;
  definir({ previa: true, carregado: true, empresas: carregarCadastros(), usuarios: [SESSAO_PREVIA], sessaoId: SESSAO_PREVIA.id });
  avisarPermissaoCadastro();
}

export function cadastroPermitido(): boolean {
  if (live()) return !!window.adtisApiReal?.getSession()?.capabilities?.some((c) => c.action === 'startup.analysis.create');
  const p = sessao().papel;
  return estado.previa && (p === 'sa' || p === 'admin');
}

function avisarPermissaoCadastro(): void {
  if (window.parent !== window) window.parent.postMessage({ tipo: 'adtis:permissao-cadastro', permitido: cadastroPermitido() }, '*');
}

/** Valida e inclui uma startup vinda do assistente "Nova startup" (somente na prévia). */
export function registrarStartup(entrada: Record<string, unknown>): { ok: boolean; erro?: string; salvo?: boolean } {
  if (!cadastroPermitido()) return { ok: false, erro: 'Este perfil não tem permissão para cadastrar startups.' };
  const nome = texto(entrada.nome, 100);
  const setor = texto(entrada.setor, 60);
  const cnpj = String(entrada.cnpj ?? '').replace(/\D/g, '');
  const email = texto(entrada.email, 180);
  if (nome.length < 2 || setor.length < 2) return { ok: false, erro: 'Informe o nome e o setor da startup.' };
  if (estado.empresas.some((e) => e.n.trim().toLocaleLowerCase('pt-BR') === nome.toLocaleLowerCase('pt-BR')))
    return { ok: false, erro: 'Esta startup já está cadastrada na fila.' };
  if (cnpj && cnpj.length !== 14) return { ok: false, erro: 'Informe um CNPJ com 14 dígitos ou deixe em branco.' };
  if (cnpj && estado.empresas.some((e) => String((e.dados as Record<string, unknown>)?.cnpj ?? '').replace(/\D/g, '') === cnpj))
    return { ok: false, erro: 'Este CNPJ já pertence a uma empresa cadastrada.' };
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { ok: false, erro: 'Informe um e-mail válido.' };
  const limites: Record<string, number> = {
    contato: 100, telefone: 24, observacoes: 800, estagio: 80, site: 180, cargo: 80, prioridade: 30, origem: 80, cidade: 90,
    objetivo: 80, resumo: 350, fundacao: 4, modelo: 100, publico: 100, problema: 350, canal: 40, decisor: 45, periodoContato: 45,
    piloto: 45, prazo: 60, necessidade: 100, logoEscolha: 20,
  };
  const dados: Record<string, unknown> = { email, cnpj };
  for (const [campo, max] of Object.entries(limites)) dados[campo] = texto(entrada[campo], max);
  const logo = entrada.logo;
  dados.logo = typeof logo === 'string' && /^data:image\/png;base64,[A-Za-z0-9+/=]{1,160000}$/.test(logo) ? logo : '';
  const analista = texto(entrada.analista, 40);
  const nova: Empresa = {
    id: estado.empresas.reduce((m, e) => Math.max(m, e.id + 1), 0),
    n: nome,
    s: setor,
    k: 0,
    o: Object.hasOwn(estado.analistas, analista) ? analista : '',
    dt: hojeIso(new Date()),
    desde: new Date().toISOString(),
    f: [0, 0, 0],
    lib: 0,
    nota: null,
    dados,
    _adtisAdded: true,
  };
  definir({ empresas: [...estado.empresas, nova], reinicioFiltros: estado.reinicioFiltros + 1 });
  return { ok: true, salvo: salvarCadastros() };
}

/** Cores das bolinhas de analista, na ordem do layout aprovado. */
export const CORES_ANALISTA = ['var(--cor-primario)', 'var(--cor-alerta-texto)', 'var(--cor-escuro-2)', 'var(--cor-escuro-3)', 'var(--cor-primario-2)', 'var(--cor-trilha-converter)'];

/** Dá a cada analista real uma cor estável (ordem alfabética do nome), como no layout. */
export function colorirAnalistas(owners: Analistas): Analistas {
  const chaves = Object.keys(owners).sort((a, b) => String(owners[a]?.[0] ?? '').localeCompare(String(owners[b]?.[0] ?? ''), 'pt-BR') || a.localeCompare(b));
  return Object.fromEntries(chaves.map((k, i) => [k, [String(owners[k]?.[0] || 'Analista'), CORES_ANALISTA[i % CORES_ANALISTA.length]]]));
}

/* ------------------------------------------- Contrato com live.js e o shell */

const api: AnalisesApi = {
  get empresas() {
    return estado.empresas;
  },
  get etapas() {
    return ETAPAS_FLUXO;
  },
  get matriz() {
    return estado.matriz;
  },
  regras: { bloqueio: (e: Empresa, a: 'fill' | 'adv' | 'pubf' | 'view') => bloqueio(e, a, contexto()), validar, nota: notaDisec },
  pode: (p) => podeAgora(p),
  liberarDisec: (id) => liberarDisec(id, true),
  direcionar: (id, chave) => {
    const e = estado.empresas.find((x) => x.id === id);
    if (e) atribuir(e, chave, true);
  },
  definirSessao: (o) => {
    const existente = estado.usuarios.find((u) => u.id === o.id);
    const nome = o.nome || o.id;
    const u: Usuario = {
      ...(existente ?? { id: o.id, n: nome, i: nome.slice(0, 2).toUpperCase() }),
      papel: o.papel,
      ...(o.permissoes ? { permissoes: o.permissoes } : {}),
    };
    definir({ usuarios: [...estado.usuarios.filter((x) => x.id !== o.id && x.id !== SESSAO_PENDENTE.id), u], sessaoId: u.id });
    avisarPermissaoCadastro();
  },
  atualizar: () => definir({}),
  atualizarEmpresasReais: (items, owners) => {
    if (!Array.isArray(items)) return;
    definir({
      empresas: [...items],
      analistas: owners && typeof owners === 'object' ? colorirAnalistas(owners) : estado.analistas,
      carregado: true,
      previa: false,
    });
  },
};

let instalado = false;
/** Publica window.Analises e os canais de mensagem com a Visão Geral. Idempotente. */
export function instalarContrato(): void {
  if (instalado || typeof window === 'undefined') return;
  instalado = true;
  window.Analises = api;

  window.addEventListener('adtis:admin-access', () => {
    if (window.ADTIS_BRIDGE_STATUS === 'preview') iniciarPrevia();
  });
  if (window.ADTIS_BRIDGE_STATUS === 'preview') iniciarPrevia();

  window.addEventListener('message', (ev: MessageEvent) => {
    if (ev.source !== window.parent || !ev.data || typeof ev.data !== 'object') return;
    const msg = ev.data as { tipo?: string; id?: unknown; startup?: Record<string, unknown> };
    if (msg.tipo === 'adtis:consultar-permissao') return avisarPermissaoCadastro();
    if (msg.tipo === 'adtis:ranking-consultar') {
      const items = estado.empresas
        .filter((e) => e._adtisAdded)
        .slice(0, 200)
        .map((e) => ({ ref: String(e.id), n: e.n, s: e.s, dt: e.dt, dados: { cidade: String((e.dados as Record<string, unknown>)?.cidade ?? '') } }));
      window.parent.postMessage({ tipo: 'adtis:ranking-startups', items }, '*');
      return;
    }
    // Na sessão real o cadastro é feito pela API (live.js), nunca nesta fila.
    if (msg.tipo !== 'adtis:registrar-startup' || live()) return;
    const r = registrarStartup(msg.startup ?? {});
    window.parent.postMessage({ tipo: 'adtis:resultado-cadastro', id: msg.id, ok: r.ok, erro: r.erro ?? '', saved: !!r.salvo }, '*');
  });
}

/** Só para testes: volta ao estado inicial. */
export function reiniciarParaTeste(parcial: Partial<EstadoCentral> = {}): void {
  estado = {
    empresas: [],
    analistas: {},
    usuarios: [SESSAO_PENDENTE],
    sessaoId: SESSAO_PENDENTE.id,
    matriz: structuredClone(MATRIZ_PADRAO),
    carregado: false,
    previa: false,
    toast: null,
    reinicioFiltros: 0,
    ...parcial,
  };
  ouvintes.forEach((f) => f());
}
