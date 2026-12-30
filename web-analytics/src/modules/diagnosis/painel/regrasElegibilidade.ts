/**
 * Regras de elegibilidade do modelo (filtros-v1.1) aplicadas sobre os dados REAIS do Sistema Filho.
 * Nada é estimado: cada filtro só lê o que o formulário registrou (setor, nome, responsável,
 * e-mail, telefone, termo) e compara com os demais diagnósticos carregados (duplicidade).
 * Campo que o servidor não entregou conta como "Pendente de informação", nunca como aprovado.
 */
export const REGRAS_VERSAO = 'filtros-v1.1';

export type StatusFiltro = 'Aprovado' | 'Reprovado' | 'Requer revisão' | 'Em validação' | 'Pendente de informação';
export type ChaveFiltro = 'F1' | 'F3' | 'F4';
export interface Filtro { nome: string; st: StatusFiltro; just: string; fonte: string; regra: string }
export type Situacao = 'ELEG' | 'AVAL' | 'REVISAO' | 'NAO' | 'PREENCH';
export type Aderencia = 'direta' | 'potencial' | 'ausente' | 'pendente';

export const ORDEM_FILTROS: ChaveFiltro[] = ['F1', 'F3', 'F4'];
export const FCOL: Record<StatusFiltro, [string, string]> = {
  Aprovado: ['#EAF4EF', '#14574B'], Reprovado: ['#FBEEEE', '#A34444'], 'Requer revisão': ['#FBF5E9', '#926321'],
  'Em validação': ['#EDF4F7', '#285B70'], 'Pendente de informação': ['#F1F5F3', '#60756F'],
};
export const FSYM: Record<StatusFiltro, string> = { Aprovado: '✓', Reprovado: '✕', 'Requer revisão': '!', 'Em validação': '…', 'Pendente de informação': '○' };
export const ELEG_TXT: Record<Situacao, [string, string, string]> = {
  ELEG: ['Elegível', '#EAF4EF', '#14574B'], AVAL: ['Potencialmente elegível', '#EDF4F7', '#285B70'],
  REVISAO: ['Requer revisão', '#FBF5E9', '#926321'], NAO: ['Não elegível', '#F1F5F3', '#475569'], PREENCH: ['Em preenchimento', '#F1F5F3', '#60756F'],
};
export const ADER_LABEL: Record<Aderencia, string> = {
  direta: 'Setor da saúde declarado', potencial: 'Potencial de aplicação (a confirmar)', ausente: 'Sem aderência identificada', pendente: 'Não avaliável (setor não informado)',
};
const ADER_F1: Record<Aderencia, [StatusFiltro, string]> = {
  direta: ['Aprovado', 'Setor declarado na área da saúde ou biotecnologia. O formulário não coleta descrição da solução: a aderência vem do setor e do nome.'],
  potencial: ['Em validação', 'Setor ou nome indicam potencial de aplicação em saúde (tecnologia, educação ou inovação social). Depende de análise humana.'],
  ausente: ['Reprovado', 'Setor e nome sem relação identificada com saúde. Decisão revisável pelo analista.'],
  pendente: ['Pendente de informação', 'Setor não informado.'],
};

export const GRUPOS_CAP = [
  { k: 'g1', l: 'Elegíveis e concluídas, prontas para encaminhar', c: '#059669' },
  { k: 'g2', l: 'Elegíveis aguardando conclusão', c: '#0284C7' },
  { k: 'g3', l: 'Potencialmente elegíveis, aguardando informações ou validação', c: '#D97706' },
  { k: 'g4', l: 'Exigem revisão humana', c: '#E5484D' },
  { k: 'g5', l: 'Demais em preenchimento', c: '#94A3B8' },
  { k: 'g6', l: 'Não elegíveis', c: '#475569' },
  { k: 'g7', l: 'Já encaminhadas ao sistema', c: '#7C3AED' },
] as const;
export type Grupo = (typeof GRUPOS_CAP)[number]['k'];
export const GRUPO_CAP_IDX: Record<string, number> = Object.fromEntries(GRUPOS_CAP.map((g, i) => [g.k, i]));

/** Dados do formulário usados pelos filtros. `undefined` = o servidor não informou. */
export interface Perfil {
  chave: string;
  org: string;
  resp?: string;
  email?: string;
  telefone?: string;
  setor?: string;
  tipo?: string;
  porte?: string;
  consentimento?: boolean;
  concluido: boolean;
  etapa: number;
  percentual?: number | null;
  vertical?: string | null;
  convertida: boolean;
}

export interface Avaliacao {
  F: Record<ChaveFiltro, Filtro & { vertical?: string | null }>;
  sit: Situacao;
  grupo: Grupo;
  aderencia: Aderencia;
  motivos: string[];
  aprovados: number;
}

export const norm = (s?: string | null) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const digitos = (s?: string | null) => String(s || '').replace(/\D/g, '');

export function aderencia(p: Perfil): Aderencia {
  const set = norm(p.setor).trim(), txt = norm(`${p.org} ${p.tipo || ''}`);
  if (!set) return 'pendente';
  if (/(saude|biotec)/.test(set)) return 'direta';
  if (/(saude|diagnost|farmac|clinic|bio|lab|genom|medic|hospital)/.test(txt)) return 'potencial';
  if (/(tecnolog|educa|assist|social)/.test(set)) return 'potencial';
  return 'ausente';
}

export function avaliar(p: Perfil, todos: Perfil[]): Avaliacao {
  const ad = aderencia(p);
  // Vertical exibida: da saúde (servidor) só com aderência direta; potencial = "adj" (Adjacente); sem aderência = "fora".
  const vertical = ad === 'direta' ? p.vertical ?? null : ad === 'potencial' ? 'adj' : ad === 'ausente' ? 'fora' : null;
  const F1 = { nome: 'Saúde e tecnologia', st: ADER_F1[ad][0], just: ADER_F1[ad][1], fonte: 'Setor, nome e tipo declarados no formulário', regra: 'Setor e palavras-chave do nome; CNAE não é critério eliminatório', vertical };

  const hasR = norm(p.resp).trim().length > 1, hasE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(p.email || ''), hasP = digitos(p.telefone).length >= 10;
  const F3 = {
    nome: 'Decisor', st: (hasR && hasE && hasP ? 'Aprovado' : 'Pendente de informação') as StatusFiltro,
    just: hasR && hasE && hasP ? 'Responsável identificado, com e-mail e telefone informados. Cargo e poder de decisão não são coletados: confirmar depois.'
      : hasR ? `Responsável informado, mas falta ${!hasE && !hasP ? 'e-mail e telefone' : !hasE ? 'e-mail válido' : 'telefone com DDD'} (os dois são obrigatórios).` : 'Responsável não identificado.',
    fonte: 'Responsável, e-mail e telefone do formulário', regra: 'Responsável, e-mail e telefone obrigatórios',
  };

  const campos: Array<[string, unknown]> = [['organização', p.org], ['responsável', p.resp], ['e-mail', p.email], ['telefone', p.telefone], ['setor', p.setor]];
  if (p.tipo !== undefined) campos.push(['tipo', p.tipo]);
  if (p.porte !== undefined) campos.push(['porte', p.porte]);
  const falt = campos.filter(([, v]) => !String(v ?? '').trim()).map(([k]) => k);
  const dup = todos.some((x) => x.chave !== p.chave && ((p.email && norm(x.email) === norm(p.email)) || (norm(x.org) && norm(x.org) === norm(p.org))));
  let st4: StatusFiltro = 'Aprovado', j4 = 'Campos obrigatórios preenchidos, termo aceito e sem inconsistências detectadas.';
  if (falt.length) { st4 = 'Pendente de informação'; j4 = `Campos obrigatórios ausentes: ${falt.join(', ')}.`; }
  else if (p.consentimento === false) { st4 = 'Pendente de informação'; j4 = 'Termo de uso dos dados não aceito.'; }
  else if (dup) { st4 = 'Requer revisão'; j4 = 'Possível duplicidade: mesmo e-mail ou mesmo nome em outra inscrição.'; }
  const F4 = { nome: 'Integridade', st: st4, just: j4, fonte: 'Campos do formulário e registros da base', regra: 'Obrigatórios, termo e duplicidades por e-mail ou nome' };

  const F = { F1, F3, F4 };
  const sts = ORDEM_FILTROS.map((k) => F[k].st);
  const sit: Situacao = sts.includes('Reprovado') ? 'NAO' : F1.st === 'Pendente de informação' ? 'PREENCH' : sts.includes('Requer revisão') ? 'REVISAO' : sts.every((s) => s === 'Aprovado') ? 'ELEG' : 'AVAL';
  const grupo: Grupo = p.convertida ? 'g7' : sit === 'ELEG' ? (p.concluido ? 'g1' : 'g2') : sit === 'AVAL' ? 'g3' : sit === 'REVISAO' ? 'g4' : sit === 'PREENCH' ? 'g5' : 'g6';

  const motivos: string[] = [];
  if (!p.concluido) motivos.push(`Formulário incompleto (etapa ${p.etapa} de 5).`);
  ORDEM_FILTROS.forEach((k) => { if (F[k].st !== 'Aprovado') motivos.push(`${k} · ${F[k].nome}: ${F[k].st.toLowerCase()}.`); });
  if (p.concluido && p.percentual == null) motivos.push('Diagnóstico final indisponível.');
  return { F, sit, grupo, aderencia: ad, motivos, aprovados: sts.filter((s) => s === 'Aprovado').length };
}
