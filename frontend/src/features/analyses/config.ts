/**
 * Configuração do fluxo da Central (layout ADTIS2_Central_de_Analise.html): etapas, campos de cada
 * etapa e o modelo de permissões por papel. Não contém dados de empresas nem de pessoas.
 */
import type { Matriz, PapelId } from './types';

export interface Campo {
  id: string;
  t: 'check' | 'text' | 'sel' | 'range';
  l: string;
  req?: boolean;
  op?: string[];
}

export interface EtapaFluxo {
  n: string;
  c: string;
  d: string;
  campos: Campo[];
}

/**
 * Prazo, em dias corridos, para permanecer em cada etapa (Triagem, Auditoria, DISEC) antes de a
 * empresa contar como atrasada. Mesmo limite de 10 dias da legenda "parada" do layout; ajuste aqui
 * por etapa se a operação definir prazos diferentes. A etapa Publicada não tem prazo.
 */
export const PRAZO_ETAPA_DIAS: readonly [number, number, number] = [10, 10, 10];

/** Texto da regra de atenção, coerente com os prazos acima. */
export const LEGENDA_PRAZO = PRAZO_ETAPA_DIAS.every((d) => d === PRAZO_ETAPA_DIAS[0])
  ? `há mais de ${PRAZO_ETAPA_DIAS[0]} dias na mesma etapa`
  : `acima do prazo da etapa (Triagem ${PRAZO_ETAPA_DIAS[0]} d, Auditoria ${PRAZO_ETAPA_DIAS[1]} d, DISEC ${PRAZO_ETAPA_DIAS[2]} d)`;

export const ETAPAS_FLUXO: EtapaFluxo[] = [
  {
    n: 'Triagem',
    c: '#5a3cc0',
    d: 'Entrada e validação inicial',
    campos: [
      { id: 'docs', t: 'check', l: 'Documentos básicos recebidos', req: true },
      { id: 'setor', t: 'check', l: 'Setor e porte confirmados', req: true },
      { id: 'elig', t: 'check', l: 'Empresa elegível ao ecossistema', req: true },
      { id: 'obs', t: 'text', l: 'Observações da triagem' },
    ],
  },
  {
    n: 'Auditoria',
    c: '#0a7b9c',
    d: 'Verificação das evidências',
    campos: [
      { id: 'ev', t: 'sel', l: 'Nível das evidências', op: ['Selecione', 'Parcial', 'Completa'], req: true },
      { id: 'campo', t: 'check', l: 'Documentação conferida' },
      { id: 'parecer', t: 'text', l: 'Parecer da auditoria', req: true },
    ],
  },
  {
    n: 'DISEC',
    c: '#c2680c',
    d: 'Avaliação de maturidade (requer liberação)',
    campos: [
      ...[1, 2, 3, 4, 5].map((i) => ({ id: `d${i}`, t: 'range' as const, l: `Dimensão ${i}`, req: true })),
      { id: 'just', t: 'text', l: 'Justificativa da avaliação', req: true },
    ],
  },
  {
    n: 'Publicada',
    c: '#0b8a3e',
    d: 'Resultado publicado',
    campos: [{ id: 'ok', t: 'check', l: 'Confirmo que o resultado foi aprovado pelo comitê', req: true }],
  },
];

export interface Papel {
  id: PapelId;
  n: string;
  nv: number;
  c: string;
  d: string;
}

export const PAPEIS: Papel[] = [
  { id: 'sa', n: 'Superadmin', nv: 1, c: 'var(--cor-primario)', d: 'Acesso total e gestão de permissões' },
  { id: 'admin', n: 'Admin', nv: 2, c: 'var(--cor-marca-verde-3)', d: 'Gerencia a operação e publica resultados' },
  { id: 'analista', n: 'Analista', nv: 3, c: 'var(--cor-primario-2)', d: 'Preenche as etapas das empresas direcionadas a ele' },
  { id: 'leitor', n: 'Leitor', nv: 4, c: 'var(--cor-trilha-converter)', d: 'Somente consulta, sem alterar nada' },
];

export interface Permissao {
  id: string;
  n: string;
  g: string;
  /** Sem permissão: 'ocultar' (nem aparece) ou 'bloquear' (aparece com cadeado). */
  modo: 'ocultar' | 'bloquear';
  /** Exclusiva do Superadmin. */
  so?: boolean;
}

export const PERMISSOES: Permissao[] = [
  { id: 'ver_analitico', n: 'Ver panorama analítico', g: 'Visualização', modo: 'ocultar' },
  { id: 'preencher_triagem', n: 'Preencher triagem', g: 'Etapas', modo: 'bloquear' },
  { id: 'preencher_auditoria', n: 'Preencher auditoria', g: 'Etapas', modo: 'bloquear' },
  { id: 'preencher_disec', n: 'Preencher DISEC', g: 'Etapas', modo: 'bloquear' },
  { id: 'avancar', n: 'Avançar etapa', g: 'Fluxo', modo: 'bloquear' },
  { id: 'publicar', n: 'Publicar resultado', g: 'Fluxo', modo: 'bloquear' },
  { id: 'direcionar', n: 'Direcionar analista', g: 'Gestão', modo: 'bloquear' },
  { id: 'liberar_disec', n: 'Liberar DISEC', g: 'Gestão', modo: 'ocultar' },
  { id: 'gerenciar_acessos', n: 'Gerenciar permissões de acesso', g: 'Administração', modo: 'ocultar', so: true },
];

export const MATRIZ_PADRAO: Matriz = {
  admin: { ver_analitico: 1, preencher_triagem: 1, preencher_auditoria: 1, preencher_disec: 1, avancar: 1, publicar: 1, direcionar: 1, liberar_disec: 1 },
  analista: { ver_analitico: 1, preencher_triagem: 1, preencher_auditoria: 1, avancar: 1 },
  leitor: {},
};

export const papel = (id: PapelId): Papel => PAPEIS.find((p) => p.id === id) ?? PAPEIS[PAPEIS.length - 1];
