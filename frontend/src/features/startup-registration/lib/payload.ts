/**
 * Formulário → corpo de POST /api/startups. Campos do protótipo sem equivalente na API são mapeados
 * para campos já aceitos (decisão do produto), sem criar chaves novas:
 *  - "O que faz" + "Como ajuda" → summary (≥ 30 caracteres pela API); "Como ajuda" → problemStatement;
 *  - "Para quem vende" + "Quem usa" → market; "Segmento da empresa" → businessModel;
 *  - logradouro, número, complemento e bairro → address (texto único);
 *  - ciência da situação cadastral → linha registrada em intakeNotes.
 * Porte e natureza jurídica não são enviados: ficam no snapshot da Receita (lookupToken).
 */
import type { CreateStartupPayload, FormState, RegistrySnapshot, TextField } from '../types';
import { brToIso, digits } from './masks';
import { situacaoLabel } from './registry';
import { normalizeSite } from './validation';

const EMPTY_TEXT: Record<TextField, string> = {
  cnpj: '', nome: '', setor: '', razao: '', abertura: '', porte: '', natureza: '',
  cep: '', num: '', comp: '', logr: '', bairro: '', cidade: '', uf: '',
  ano: '', grupo: '', cliente: '', faz: '', ajuda: '', tec: '',
  rnome: '', cargo: '', email: '', tel: '', cpf: '', site: '', obs: '',
};

export function emptyForm(): FormState {
  return { text: { ...EMPTY_TEXT }, estagio: '', vende: [], decide: 'Não informado', canal: 'Sem preferência', hora: 'Qualquer período', prio: 'Normal' };
}

const STAGE: Record<Exclude<FormState['estagio'], ''>, CreateStartupPayload['profile']['stage']> = {
  'Ideia / concepção': 'Ideação',
  'MVP / protótipo': 'Validação',
  'Em operação': 'Operação',
  'Em escala': 'Escala',
};

export const composeAddress = (t: FormState['text']): string =>
  [t.logr, t.num, t.comp, t.bairro].map((x) => x.trim()).filter(Boolean).join(', ').slice(0, 300);

export const composeSummary = (t: FormState['text']): string => `${t.faz.trim()}\n\nComo ajuda o cliente: ${t.ajuda.trim()}`;

export function composeMarket(f: FormState): string {
  return [f.vende.length ? 'Vende para: ' + f.vende.join(', ') : '', f.text.cliente ? 'Quem usa: ' + f.text.cliente : ''].filter(Boolean).join(' · ');
}

export interface Lookup {
  /** CNPJ (só dígitos) a que a consulta se refere. */
  cnpj: string;
  registry: RegistrySnapshot;
  token?: string;
}

/** Linha de ciência quando a situação cadastral não é ATIVA e o usuário confirmou. */
export function acknowledgementNote(reg: RegistrySnapshot | null, ciente: boolean): string {
  if (!reg || reg.status === 'ATIVA' || !ciente) return '';
  return `[Cadastro] Ciência registrada: empresa ${situacaoLabel(reg.status)} na Receita${reg.statusDate ? ' desde ' + reg.statusDate.split('-').reverse().join('/') : ''}, conforme consulta de ${reg.queriedAt.slice(0, 10).split('-').reverse().join('/')}.`;
}

export function buildPayload(f: FormState, lookup: Lookup | null, ciente: boolean): CreateStartupPayload {
  const t = f.text;
  if (!f.estagio) throw Error('Escolha em que momento está o produto.');
  const cnpj = digits(t.cnpj);
  const cpf = digits(t.cpf);
  const current = lookup && lookup.cnpj === cnpj ? lookup : null;
  const notes = [t.obs.trim(), acknowledgementNote(current?.registry ?? null, ciente)].filter(Boolean).join('\n\n');
  const optional = (v: string) => (v.trim() ? v.trim() : undefined);
  const payload: CreateStartupPayload = {
    name: t.nome.trim().replace(/\s+/g, ' ').toLocaleUpperCase('pt-BR'),
    sector: t.setor,
    city: t.cidade.trim(),
    documentType: cnpj ? 'CNPJ' : 'CPF',
    document: cnpj || cpf,
    profile: {
      contactName: t.rnome.trim(),
      email: t.email.trim(),
      phone: t.tel.trim(),
      website: normalizeSite(t.site),
      summary: composeSummary(t),
      summaryMode: 'DESCRIBED',
      stage: STAGE[f.estagio],
      legalName: t.razao.trim(),
      state: t.uf.trim().toUpperCase(),
      postalCode: t.cep.trim(),
      address: composeAddress(t),
      foundationDate: brToIso(t.abertura.trim()),
      businessModel: t.grupo,
      market: composeMarket(f),
      problemStatement: t.ajuda.trim(),
      preferredChannel: f.canal,
      contactDecisionAuthority: f.decide,
      contactWindow: f.hora,
      intakePriority: f.prio,
    },
  };
  const extras: Array<[keyof CreateStartupPayload['profile'], string | undefined]> = [
    ['foundationYear', optional(t.ano)],
    ['technology', optional(t.tec)],
    ['contactRole', optional(t.cargo)],
    ['intakeNotes', notes || undefined],
  ];
  for (const [k, v] of extras) if (v !== undefined) (payload.profile as Record<string, string>)[k] = v;
  if (current?.token) payload.lookupToken = current.token;
  return payload;
}

/** Entrada da prévia sem servidor (Central de Análises em modo local: 'adtis:registrar-startup'). */
export function previewEntry(f: FormState): Record<string, string> {
  const t = f.text;
  return {
    nome: t.nome.trim().toLocaleUpperCase('pt-BR'), setor: t.setor, cnpj: digits(t.cnpj), cidade: [t.cidade.trim(), t.uf.trim()].filter(Boolean).join(' / '),
    contato: t.rnome.trim(), email: t.email.trim(), telefone: t.tel.trim(), estagio: f.estagio, site: normalizeSite(t.site), cargo: t.cargo.trim(),
    prioridade: f.prio, observacoes: t.obs.trim(), resumo: t.faz.trim(), fundacao: t.ano.trim(), publico: composeMarket(f).slice(0, 100),
    problema: t.ajuda.trim(), canal: f.canal, decisor: f.decide, periodoContato: f.hora, origem: 'Captação direta',
  };
}
