/**
 * Estado da Central de Análises e contrato com o sistema.
 *
 * Fontes de dados (nenhuma fictícia):
 *  - sessão real: live.js chama window.Analises.atualizarEmpresasReais(items, owners) e definirSessao(...);
 *    o registro de cada etapa do fluxo vem de GET /api/analysis-flow (db/095_analysis_flow.sql);
 *  - prévia sem servidor (ADTIS_BRIDGE_STATUS='preview'): a fila começa vazia e só recebe startups
 *    cadastradas pelo botão "Nova startup" da Visão Geral, guardadas neste navegador. Na prévia nada
 *    avança de etapa: as ações dependem do servidor.
 * A janela aberta (ModalAberto) e o popover de analistas também ficam aqui: um de cada por vez.
 */
import { useSyncExternalStore } from 'react';
import type { ChaveCampo, Campos } from '../../../../shared/analysis-flow.mjs';
import type { PayloadDisec } from '../../../../shared/disec-method.mjs';
import { n2bResolvida } from '../../../../shared/n2b-gatilhos.mjs';
import * as servidor from './api';
import { acaoDaLinha, ehAdmin, etapa, textoLiberacao } from './lib';
import type { Analista, Analistas, AnalisesApi, Empresa, LinhaFila, ModalAberto, N2Registro, RegistroFluxo, RevisaoRegistro, Usuario, ValidacaoRegistro } from './types';

export const CHAVE_CADASTROS = 'adtis2_startups_cadastradas_v1';

const SESSAO_PENDENTE: Usuario = { id: 'pendente', nome: 'Sessão em verificação', papel: 'leitor' };
const SESSAO_PREVIA: Usuario = { id: 'previa', nome: 'Prévia local', papel: 'sa' };

export interface Popover {
  /** Linha (id da análise) cujos analistas estão sendo editados. */
  id: string;
  /** Posição do botão que abriu o popover. */
  ancora: { left: number; top: number; bottom: number };
}

export interface EstadoCentral {
  preCadastros: servidor.PreCadastro[];
  empresas: Empresa[];
  analistas: Analistas;
  usuario: Usuario;
  /** A fila já foi recebida do servidor ou a prévia foi confirmada. */
  carregado: boolean;
  previa: boolean;
  toast: { texto: string; id: number } | null;
  /** Incrementado quando um cadastro novo pede para limpar os filtros da fila. */
  reinicioFiltros: number;
  /** Registros do fluxo por id da análise. */
  registros: ReadonlyMap<string, RegistroFluxo>;
  /** Pessoas que podem ser analistas (nome e papel). */
  pessoas: Analista[];
  /** Conta da sessão atual. */
  ator: string;
  modal: ModalAberto | null;
  popover: Popover | null;
  /** Escolha de analistas aguardando a confirmação da senha (o banco exige autenticação recente). */
  senhaAnalistas: { id: string; ids: string[] } | null;
  /** Uma operação está em andamento no servidor. */
  ocupado: boolean;
}

const inicial = (): EstadoCentral => ({
  preCadastros: [],
  empresas: [],
  analistas: {},
  usuario: SESSAO_PENDENTE,
  carregado: false,
  previa: false,
  toast: null,
  reinicioFiltros: 0,
  registros: new Map(),
  pessoas: [],
  ator: '',
  modal: null,
  popover: null,
  senhaAnalistas: null,
  ocupado: false,
});

let estado: EstadoCentral = inicial();
const ouvintes = new Set<() => void>();

function definir(parcial: Partial<EstadoCentral>): void {
  estado = { ...estado, ...parcial };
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

let idToast = 0;
export function avisar(texto: string): void {
  definir({ toast: { texto, id: ++idToast } });
}

/* ------------------------------------------------- Janelas e popover */

let cargaFila = 0;
let resumoPendente: RegistroFluxo | undefined;
export async function abrirModal(m: ModalAberto): Promise<void> {
  if (estado.ocupado) return;
  const atual = estado.registros.get(m.id);
  if (atual?.summary) {
    const detalhe = await executar(() => servidor.carregarDetalhe(m.id));
    if (!detalhe) return;
    const ultimo = estado.registros.get(m.id);
    if (!ultimo || (ultimo.revision ?? 0) > (detalhe.revision ?? 0)) return avisar('A fila mudou. Abra a análise novamente.');
    aplicar(detalhe);
    if (atual.revision !== detalhe.revision) return avisar('A análise mudou. Confira a etapa e os responsáveis antes de abrir.');
  }
  definir({ modal: m, popover: null });
}
export function fecharModal(): void {
  const pendente = resumoPendente;
  resumoPendente = undefined;
  const atual = pendente && estado.registros.get(pendente.analysisId);
  if (pendente && atual && (pendente.revision ?? -1) > (atual.revision ?? -1)) aplicar(pendente);
  definir({ modal: null });
}
export const fecharPopover = () => definir({ popover: null, senhaAnalistas: null });

/** Superadmin e Analista operam a Central; o leitor só consulta. */
export const podeOperar = (u = estado.usuario): boolean => u.papel === 'sa' || u.papel === 'analista';
/** Superadmin opera qualquer startup; o Analista, só as que lhe foram atribuídas. */
export const atribuidoA = (l: LinhaFila, u = estado.usuario): boolean => u.papel === 'sa' || l.fluxo.analysts.includes(u.id);
/** Escolher os analistas de uma startup exige role.grant: só o Superadmin. */
export const podeAtribuir = (u = estado.usuario): boolean => u.papel === 'sa';

/** Abre o popover de analistas junto ao botão (o mesmo botão fecha). */
export function alternarPopover(id: string, botao: Element): void {
  if (!podeAtribuir()) return;
  if (estado.popover?.id === id) return fecharPopover();
  const r = botao.getBoundingClientRect();
  definir({ popover: { id, ancora: { left: r.left, top: r.top, bottom: r.bottom } } });
}

/** Sem analista não se avança de fase: avisa e abre o popover da linha (ou da janela aberta). */
export function exigirAnalista(l: LinhaFila): boolean {
  if (l.fluxo.analysts.length) return false;
  avisar('Atribua ao menos um analista para avançar de fase');
  const alvo = document.querySelector(`.mdl [data-anp="${CSS.escape(l.id)}"]`) ?? document.querySelector(`[data-anp="${CSS.escape(l.id)}"]`);
  if (alvo) {
    const r = alvo.getBoundingClientRect();
    definir({ popover: { id: l.id, ancora: { left: r.left, top: r.top, bottom: r.bottom } } });
  }
  return true;
}

/* ------------------------------------------------------- Servidor */

function aplicar(r: RegistroFluxo): void {
  const m = new Map(estado.registros);
  if ((m.get(r.analysisId)?.revision ?? -1) > (r.revision ?? -1)) return;
  m.set(r.analysisId, r);
  definir({ registros: m });
}

/** Executa uma operação no servidor; erro vira aviso. Devolve null quando falha. */
async function executar<T>(trabalho: () => Promise<T>): Promise<T | null> {
  if (estado.ocupado) return null;
  definir({ ocupado: true });
  try {
    return await trabalho();
  } catch (e) {
    avisar(e instanceof Error ? e.message : 'Falha ao falar com o servidor.');
    return null;
  } finally {
    definir({ ocupado: false });
  }
}

/** Recarrega os registros do fluxo e a lista de analistas. */
export async function recarregarFluxos(): Promise<void> {
  if (!live() || !window.adtisApiReal) return;
  const carga = ++cargaFila;
  const anteriores = estado.registros;
  try {
    const r = await servidor.carregarFluxos();
    if (carga !== cargaFila) return;
    const registros = new Map(r.registros.map((x) => [x.analysisId, x]));
    if (estado.ator && estado.ator !== r.ator) {
      resumoPendente = undefined;
    } else {
      for (const [id, local] of estado.registros) {
        const novo = registros.get(id);
        if (!novo) {
          if (anteriores.get(id) !== local) registros.set(id, local);
          continue;
        }
        if ((local.revision ?? -1) >= (novo.revision ?? -1)) {
          registros.set(id, local);
        } else if (estado.modal?.id === id) {
          // Manter a revisão original para o servidor detectar conflito ao salvar.
          registros.set(id, local);
          if (resumoPendente?.analysisId !== id || (novo.revision ?? -1) > (resumoPendente.revision ?? -1)) resumoPendente = novo;
        }
      }
    }
    definir({ registros, pessoas: r.analistas, ator: r.ator, preCadastros: r.preCadastros });
  } catch (e) {
    if (carga !== cargaFila) return;
    avisar(e instanceof Error ? e.message : 'Não foi possível carregar o fluxo das análises.');
  }
}

/** Depois de uma operação oficial, a fila de live.js também é recarregada (estado e publicação). */
function atualizarSistema(): void {
  void window.adtisApiReal?.refresh();
}

const nomeDe = (l: LinhaFila) => l.e.n;

/** Botão da linha: a ação da etapa (sem "Abrir análise"). */
export async function acionarLinha(l: LinhaFila, agora: Date): Promise<void> {
  if (!podeOperar()) {
    if (l.fluxo.data.n2) abrirModal({ tipo: 'registro', id: l.id });
    return;
  }
  // O Analista só opera as startups em que o Superadmin o atribuiu (o servidor também recusa).
  if (!atribuidoA(l)) {
    if (l.fluxo.data.n2) abrirModal({ tipo: 'registro', id: l.id });
    else avisar('Esta startup está com outros analistas. Peça ao Superadmin para incluir você.');
    return;
  }
  const a = acaoDaLinha(l, agora);
  if (a.tipo === 'nenhuma') return;
  if (exigirAnalista(l)) return;
  switch (a.tipo) {
    case 'dados':
      return abrirModal({ tipo: 'dados', id: l.id });
    case 'n1':
      return abrirModal({ tipo: 'n1', id: l.id });
    case 'agendar':
      return abrirModal({ tipo: 'agendar', id: l.id });
    case 'aguardar':
      return avisar(`A N2 (DISEC) só é liberada 1 hora antes da reunião (${textoLiberacao(l.fluxo)})`);
    case 'iniciar-n2':
      return void iniciarN2(l);
    case 'n2':
      return abrirModal({ tipo: 'n2', id: l.id });
    case 'revisao':
      return abrirModal({ tipo: 'revisao', id: l.id });
    case 'validacao':
      return abrirModal({ tipo: 'validacao', id: l.id });
    case 'confirmacao':
      if (!l.fluxo.analysts.some((id) => ehAdmin(estado.pessoas, id))) {
        avisar('A confirmação é feita somente por admin ou superadmin');
        const alvo = document.querySelector(`[data-anp="${CSS.escape(l.id)}"]`);
        if (alvo) alternarPopover(l.id, alvo);
        return;
      }
      return abrirModal({ tipo: 'confirmacao', id: l.id });
    case 'devolutiva':
      return abrirModal({ tipo: 'devolutiva', id: l.id });
  }
}

/**
 * Escolher analistas dá acesso à startup, e o banco exige autenticação recente (últimos 5 minutos) para isso.
 * Quando ele pede, o popover mostra o campo de senha; confirmada, a mesma escolha é repetida.
 */
export async function definirAnalistas(l: LinhaFila, ids: string[]): Promise<void> {
  if (estado.ocupado) return;
  definir({ ocupado: true });
  try {
    aplicar(await servidor.enviarAcao(l.fluxo, 'analistas', { analysts: ids }));
    definir({ senhaAnalistas: null });
  } catch (e) {
    if (e instanceof servidor.ErroApi && e.code === 'REAUTH_REQUIRED') {
      definir({ senhaAnalistas: { id: l.id, ids } });
      avisar('Confirme sua senha para escolher os analistas.');
    } else avisar(e instanceof Error ? e.message : 'Falha ao falar com o servidor.');
  } finally {
    definir({ ocupado: false });
  }
}

export async function confirmarSenhaAnalistas(l: LinhaFila, senha: string): Promise<void> {
  const pendente = estado.senhaAnalistas;
  if (!pendente || pendente.id !== l.id || !senha) return;
  const ok = await executar(async () => {
    await servidor.reautenticar(senha);
    return true;
  });
  if (ok) await definirAnalistas(l, pendente.ids);
}

export function sufixoProtocolos(r: RegistroFluxo): string {
  const ps = r.generatedProtocols ?? [];
  if (!ps.length) return '';
  if (ps.length === 1) return ` · protocolo ${ps[0].protocol}`;
  return ` · protocolos ${ps.map((p) => p.protocol).join(' e ')}`;
}

export async function salvarDados(l: LinhaFila, campos: Campos, recebidos: ChaveCampo[], conferidos: ChaveCampo[], concluir: boolean): Promise<boolean> {
  if (concluir && exigirAnalista(l)) return false;
  const r = await executar(() => servidor.enviarAcao(l.fluxo, 'dados', { campos, recebidos, conferidos, concluir }));
  if (!r) return false;
  aplicar(r);
  fecharModal();
  avisar(concluir ? `${nomeDe(l)}: dados concluídos · segue para a N1${sufixoProtocolos(r)}` : `${nomeDe(l)}: rascunho salvo`);
  return true;
}

/**
 * N1 · triagem de mesa (metodologia DISEC Meta 4). Aprova a triagem oficial com os dados conferidos
 * (quando ainda não aprovada), cria o rascunho da avaliação DISEC, grava os critérios de mesa (B1, B3, B5
 * e o que der de A1 a A5) e, ao concluir, passa para a Agenda com a nota preliminar registrada.
 */
export async function salvarN1(l: LinhaFila, payload: PayloadDisec, concluir: boolean, perguntas: Record<string, string[]>, base: servidor.AvaliacaoDisec | null, atualizarBase: (av: servidor.AvaliacaoDisec) => void): Promise<boolean> {
  if (concluir && exigirAnalista(l)) return false;
  const c = l.fluxo.data.dados?.campos ?? {};
  const r = await executar(async () => {
    await servidor.aprovarTriagem(l.id, {
      cnpj: c.cnpj ?? '',
      situacao: c.situacao ?? '',
      razao: c.razao ?? '',
      cnae: c.segmento ?? '',
      justificativa: (c.just ?? '').length >= 10 ? (c.just ?? '') : 'Dados conferidos na Central de Análises; triagem de mesa (N1) iniciada.',
    });
    const { avaliacao, metodo } = await servidor.rascunhoDisec(l.id, base);
    if (!base) atualizarBase(avaliacao);
    const gravada = await servidor.salvarDisec(l.id, avaliacao, { ...payload, phase: 'desk' }, false, l.fluxo.revision);
    atualizarBase(gravada);
    // Na versão completa todo o rascunho pertence à avaliação. Não há perguntas legadas no fluxo.
    if (!concluir && metodo.workflowPolicy?.version === '2026.12.4') return l.fluxo;
    return servidor.enviarAcao(l.fluxo, 'n1', { concluir, perguntas });
  });
  if (!r) return false;
  aplicar(r);
  if (concluir) {
    fecharModal();
    atualizarSistema();
    avisar(`${nomeDe(l)}: triagem de mesa concluída · nota preliminar registrada · segue para a ${etapa(3).nome}${sufixoProtocolos(r)}`);
  } else avisar(`${nomeDe(l)}: triagem de mesa salva`);
  return true;
}

/** Metodologia completa: registra as provas de alinhamento enviadas pela startup (até três). */
export async function registrarProvas(l: LinhaFila, itens: Array<{ tipo: string; descricao: string; url: string }>): Promise<boolean> {
  if (exigirAnalista(l)) return false;
  const r = await executar(() => servidor.enviarAcao(l.fluxo, 'provas', { itens }));
  if (!r) return false;
  aplicar(r);
  avisar(`${nomeDe(l)}: provas de alinhamento registradas`);
  return true;
}

/** Metodologia completa: registra a opinião da startup sobre a reunião (duas perguntas rápidas). */
export async function registrarOpiniao(l: LinhaFila, opiniao: { claro: string; mostrou: string; comentario: string }): Promise<boolean> {
  const r = await executar(() => servidor.enviarAcao(l.fluxo, 'opiniao', opiniao));
  if (!r) return false;
  aplicar(r);
  avisar(`${nomeDe(l)}: opinião sobre a reunião registrada`);
  return true;
}

/** N1 completa: conclui sobre o rascunho já salvo e assinado (não regrava a avaliação). */
export async function revisarSancao(l: LinhaFila, riscos: unknown, motivo: string): Promise<void> {
  const r = await executar(() => servidor.enviarAcao(l.fluxo, 'revisar-sancao', { riscos, motivo }));
  if (r) { aplicar(r); avisar('Revisão registrada. Confira e assine o termo da pesquisa.'); }
}

export async function concluirN1Completa(l: LinhaFila): Promise<boolean> {
  if (exigirAnalista(l)) return false;
  const r = await executar(() => servidor.enviarAcao(l.fluxo, 'n1', { concluir: true, perguntas: {} }));
  if (!r) return false;
  aplicar(r);
  fecharModal();
  atualizarSistema();
  avisar(`${nomeDe(l)}: N1 concluída · segue para a ${etapa(3).nome}${sufixoProtocolos(r)}`);
  return true;
}

/** N1 por questionário: salva o rascunho ou conclui (aprova a triagem antes de concluir). */
export async function salvarN1Questionario(l: LinhaFila, respostas: Record<string, string | string[]>, concluir: boolean): Promise<boolean> {
  if (concluir && exigirAnalista(l)) return false;
  const c = l.fluxo.data.dados?.campos ?? {};
  const r = await executar(async () => {
    if (concluir)
      await servidor.aprovarTriagem(l.id, {
        cnpj: c.cnpj ?? '',
        situacao: c.situacao ?? '',
        razao: c.razao ?? '',
        cnae: c.segmento ?? '',
        justificativa: (c.just ?? '').length >= 10 ? (c.just ?? '') : 'Dados conferidos na Central de Análises; pesquisa de mesa (N1) concluída.',
      });
    return servidor.enviarAcao(l.fluxo, 'n1q', { respostas, concluir });
  });
  if (!r) return false;
  aplicar(r);
  if (concluir) {
    fecharModal();
    atualizarSistema();
    avisar(`${nomeDe(l)}: N1 concluída · nota ${r.data.n1?.nota ?? '—'} · segue para a ${etapa(3).nome}`);
  } else avisar(`${nomeDe(l)}: N1 salva`);
  return true;
}

/** 5.2 · Marca a data da N2 já na abertura da N1 (o modal continua aberto). */
export async function marcarReuniaoN1(l: LinhaFila, data: string, hora: string): Promise<boolean> {
  const r = await executar(() => servidor.enviarAcao(l.fluxo, 'agenda', { data, hora }));
  if (!r) return false;
  aplicar(r);
  avisar(`${nomeDe(l)}: N2 marcada para ${data.split('-').reverse().slice(0, 2).join('/')} às ${hora}`);
  return true;
}

export async function agendar(l: LinhaFila, data: string, hora: string): Promise<boolean> {
  const r = await executar(() => servidor.enviarAcao(l.fluxo, 'agenda', { data, hora }));
  if (!r) return false;
  aplicar(r);
  fecharModal();
  avisar(`${nomeDe(l)}: reunião confirmada em ${data.split('-').reverse().slice(0, 2).join('/')} às ${hora} · N2 libera 1 h antes (${textoLiberacao(r)})`);
  return true;
}

/** Libera a N2 (1 h antes da reunião), cria o rascunho DISEC e abre a avaliação. */
export async function iniciarN2(l: LinhaFila): Promise<void> {
  const r = await executar(async () => {
    const novo = await servidor.enviarAcao(l.fluxo, 'iniciar-n2');
    await servidor.rascunhoDisec(l.id);
    return novo;
  });
  if (!r) return;
  aplicar(r);
  avisar(`${nomeDe(l)}: N2 (DISEC) iniciada · preencha a avaliação${sufixoProtocolos(r)}`);
  abrirModal({ tipo: 'n2', id: l.id });
}

const HORA = /^([01]\d|2[0-3]):[0-5]\d$/;
/** Corpo da N2 para o servidor: sem os campos que só o servidor preenche e sem horário incompleto. */
function corpoN2(n2: N2Registro) {
  const corpo = { ...n2 };
  delete corpo.nota;
  delete corpo.rota;
  delete corpo.avaliacao;
  return { ...corpo, inicio: HORA.test(corpo.inicio) ? corpo.inicio : '', termino: HORA.test(corpo.termino) ? corpo.termino : '' };
}

export async function salvarN2(l: LinhaFila, n2: N2Registro, silencioso = false): Promise<RegistroFluxo | null> {
  const corpo = corpoN2(n2);
  const r = silencioso ? await servidor.enviarAcao(l.fluxo, 'n2', { n2: corpo, concluir: false }).catch((e: Error) => (avisar(e.message), null)) : await executar(() => servidor.enviarAcao(l.fluxo, 'n2', { n2: corpo, concluir: false }));
  if (r) aplicar(r);
  return r;
}

/**
 * Conclui a N2: grava o registro, conclui a avaliação DISEC oficial (se ainda não concluída) e passa o
 * fluxo para a Revisão. Os estados EM_REVISAO/CONCLUIDA da análise pertencem à nota por critérios legada
 * e não fazem parte do processo DISEC (triagem → avaliação → aprovação → publicação).
 */
export async function concluirN2(l: LinhaFila, n2: N2Registro, av: servidor.AvaliacaoDisec, payload: PayloadDisec): Promise<boolean> {
  const corpo = corpoN2(n2);
  const r = await executar(async () => {
    let salvo = await servidor.enviarAcao(l.fluxo, 'n2', { n2: corpo, concluir: false });
    aplicar(salvo);
    // Relê a avaliação: depois de assinar o termo, a tela pode estar com uma revisão antiga.
    let atual = (await servidor.rascunhoDisec(l.id)).avaliacao ?? av;
    // 5.4 · Fim da N2a: com a avaliação ainda em rascunho, o servidor calcula os gatilhos da N2b. Com
    // gatilho pendente, a N2 não conclui: a N2b é marcada e a avaliação segue aberta para a segunda reunião.
    const reuniaoUnica = (atual.method as { workflowPolicy?: { singleMeeting?: boolean } } | undefined)?.workflowPolicy?.singleMeeting === true;
    if (!reuniaoUnica && Array.isArray(salvo.data.n1?.pontos) && !n2bResolvida(salvo.data.n2b)) {
      if (!atual.completed_at) atual = await servidor.salvarDisec(l.id, atual, payload, false);
      salvo = await servidor.enviarAcao(salvo, 'n2a');
      aplicar(salvo);
      if (!n2bResolvida(salvo.data.n2b)) return { pendente: salvo };
    }
    if (!atual.completed_at) await servidor.salvarDisec(l.id, atual, payload, true);
    return servidor.enviarAcao(salvo, 'n2', { n2: corpo, concluir: true });
  });
  if (!r) return false;
  if ('pendente' in r) {
    aplicar(r.pendente);
    avisar(`${nomeDe(l)}: N2b marcada · ${(r.pendente.data.n2b?.pendentes ?? []).map((g) => g.code).join(', ') || 'pedida pelo analista'}`);
    return false;
  }
  aplicar(r);
  atualizarSistema();
  avisar(`${nomeDe(l)}: N2 concluída · nota ${r.data.n2?.nota == null ? '—' : String(Math.round(r.data.n2.nota * 10) / 10).replace('.', ',')} · enviada para Revisão${sufixoProtocolos(r)}`);
  abrirModal({ tipo: 'registro', id: l.id });
  return true;
}

/** 5.4 · Dispensa de gatilho, pedido de N2b ou registro da N2b realizada (sempre com texto escrito). */
export async function acaoN2b(l: LinhaFila, corpo: { dispensar?: { code: string; justificativa: string }; pedir?: string; realizada?: { resumo: string } }): Promise<boolean> {
  const r = await executar(() => servidor.enviarAcao(l.fluxo, 'n2b', corpo));
  if (!r) return false;
  aplicar(r);
  avisar(`${nomeDe(l)}: ${r.data.n2b?.registro ?? 'N2b atualizada'}`);
  return true;
}

export async function salvarRevisao(l: LinhaFila, rv: RevisaoRegistro, concluir: boolean, segundoOlhar?: boolean): Promise<boolean> {
  if (concluir && exigirAnalista(l)) return false;
  const r = await executar(() =>
    servidor.enviarAcao(l.fluxo, 'revisao', { passo: rv.passo, blocos: rv.blocos, parecer: rv.parecer, concluir, ...(concluir && segundoOlhar !== undefined ? { segundoOlhar } : {}) }),
  );
  if (!r) return false;
  aplicar(r);
  if (concluir) {
    fecharModal();
    // 5.5 · Revisão seletiva: sem segundo olhar obrigatório nem pedido, segue direto para a Confirmação.
    avisar(r.stage === 7 ? `${nomeDe(l)}: revisão concluída · sem segundo olhar obrigatório · segue para a Confirmação${sufixoProtocolos(r)}` : `${nomeDe(l)}: revisão concluída · segue para Validação (outro analista)${sufixoProtocolos(r)}`);
  }
  return true;
}

export async function salvarValidacao(l: LinhaFila, vl: ValidacaoRegistro, concluir: boolean): Promise<boolean> {
  if (concluir && exigirAnalista(l)) return false;
  const corpo = { passo: vl.passo, blocos: vl.blocos, parecer: vl.parecer, ciente: vl.ciente };
  const r = await executar(() => servidor.enviarAcao(l.fluxo, 'validacao', { ...corpo, concluir }));
  if (!r) return false;
  aplicar(r);
  if (concluir) {
    atualizarSistema();
    fecharModal();
    avisar(`${nomeDe(l)}: validação concluída · segue para Confirmação (admin ou superadmin)${sufixoProtocolos(r)}`);
  }
  return true;
}

export async function confirmarPublicacao(l: LinhaFila, senha: string): Promise<boolean> {
  const r = await executar(async () => {
    await servidor.aprovarEPublicar(l.id, senha, 'Confirmação na Central de Análises: painel revisado, nota DISEC aprovada para publicação.', l.fluxo.data.workflow === '2026.12.4');
    return servidor.enviarAcao(l.fluxo, 'confirmar', { ciente: true });
  });
  if (!r) return false;
  aplicar(r);
  atualizarSistema();
  fecharModal();
  avisar(`${nomeDe(l)}: nota confirmada e publicada${sufixoProtocolos(r)}`);
  return true;
}

export async function naoPublicar(l: LinhaFila, motivo: string): Promise<boolean> {
  const r = await executar(() => servidor.enviarAcao(l.fluxo, 'nao-publicar', { motivo }));
  if (!r) return false;
  aplicar(r);
  fecharModal();
  avisar(`${nomeDe(l)}: publicação não aprovada · volta para a Validação${sufixoProtocolos(r)}`);
  return true;
}

/* ---------------------------------------------- Cadastros desta prévia */

function texto(v: unknown, max: number): string {
  return String(v ?? '').trim().replace(/\s+/g, ' ').slice(0, max);
}

export function carregarCadastros(armazenamento: Pick<Storage, 'getItem'> | null = globalThis.localStorage ?? null): Empresa[] {
  try {
    const lista: unknown = JSON.parse(armazenamento?.getItem(CHAVE_CADASTROS) || '[]');
    if (!Array.isArray(lista)) return [];
    const hoje = new Date().toISOString().slice(0, 10);
    return lista
      .slice(0, 200)
      .filter((a) => a && typeof a.n === 'string' && a.n.trim() && typeof a.s === 'string' && a.s.trim())
      .map((a, i) => ({
        id: i,
        n: a.n.trim().slice(0, 100),
        s: a.s.trim().slice(0, 60),
        // Analistas, etapas e notas não são guardados na prévia: nada é reaproveitado de versões antigas.
        o: '',
        dt: /^\d{4}-\d{2}-\d{2}$/.test(a.dt || '') ? a.dt : hoje,
        desde: typeof a.desde === 'string' && Number.isFinite(Date.parse(a.desde)) ? a.desde : null,
        nota: null,
        dados: a.dados && typeof a.dados === 'object' ? a.dados : {},
        _adtisAdded: true,
      }));
  } catch {
    return [];
  }
}

function salvarCadastros(): boolean {
  try {
    const lista = estado.empresas.filter((e) => e._adtisAdded).map(({ n, s, dt, desde, dados }) => ({ n, s, dt, desde, dados }));
    globalThis.localStorage?.setItem(CHAVE_CADASTROS, JSON.stringify(lista));
    return true;
  } catch {
    return false;
  }
}

/** Entra na prévia local (sem servidor): sessão local e fila só com cadastros deste navegador. */
export function iniciarPrevia(): void {
  if (live() || estado.previa) return;
  definir({ previa: true, carregado: true, empresas: carregarCadastros(), usuario: SESSAO_PREVIA });
  avisarPermissaoCadastro();
}

export function cadastroPermitido(): boolean {
  if (live()) return !!window.adtisApiReal?.getSession()?.capabilities?.some((c) => c.action === 'startup.analysis.create');
  return estado.previa;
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
  if (cnpj && estado.empresas.some((e) => String(e.dados?.cnpj ?? '').replace(/\D/g, '') === cnpj))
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
  const nova: Empresa = {
    id: estado.empresas.reduce((m, e) => Math.max(m, e.id + 1), 0),
    n: nome,
    s: setor,
    o: '',
    dt: new Date().toISOString().slice(0, 10),
    desde: new Date().toISOString(),
    nota: null,
    dados,
    _adtisAdded: true,
  };
  definir({ empresas: [...estado.empresas, nova], reinicioFiltros: estado.reinicioFiltros + 1 });
  return { ok: true, salvo: salvarCadastros() };
}

/** Responsáveis reais em ordem alfabética, todos com a cor primária (como no layout). */
export function ordenarAnalistas(owners: Record<string, [string, string?]>): Analistas {
  const chaves = Object.keys(owners).sort(
    (a, b) => String(owners[a]?.[0] ?? '').localeCompare(String(owners[b]?.[0] ?? ''), 'pt-BR') || a.localeCompare(b),
  );
  return Object.fromEntries(chaves.map((k) => [k, [String(owners[k]?.[0] || 'Analista'), '#14574b']]));
}

/* ------------------------------------------- Contrato com live.js e o shell */

const api: AnalisesApi = {
  get empresas() {
    return estado.empresas;
  },
  definirSessao: (o) => {
    // live.js informa 'sa' (Superadmin), 'analista' (perfil Analista) ou outro papel para quem só consulta.
    if (estado.usuario.id !== o.id || o.papel !== 'sa') definir({ preCadastros: [] });
    definir({ usuario: { id: o.id, nome: o.nome || o.id, papel: o.papel === 'sa' ? 'sa' : o.papel === 'analista' ? 'analista' : 'leitor' } });
    avisarPermissaoCadastro();
  },
  atualizar: () => definir({}),
  atualizarEmpresasReais: (items, owners) => {
    if (!Array.isArray(items)) return;
    definir({
      empresas: [...items],
      analistas: owners && typeof owners === 'object' ? ordenarAnalistas(owners) : estado.analistas,
      carregado: true,
      previa: false,
    });
    void recarregarFluxos();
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
        .map((e) => ({ ref: String(e.id), n: e.n, s: e.s, dt: e.dt, dados: { cidade: String(e.dados?.cidade ?? '') } }));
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
  estado = { ...inicial(), ...parcial };
  ouvintes.forEach((f) => f());
}

export async function guardarTriagem(f: RegistroFluxo, action: 'vincular-pesquisa' | 'pesquisa'|'entrevista', ficha: unknown, concluir:boolean) {
  const salvo=await servidor.enviarAcao(f,action,{ficha,concluir});
  aplicar(salvo);
  return salvo;
}
