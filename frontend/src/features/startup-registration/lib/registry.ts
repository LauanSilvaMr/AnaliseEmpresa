/**
 * Mapeamento das consultas (CNPJ e CEP) para os campos do formulário, e a regra de preenchimento
 * automático: nunca sobrescrever o que o usuário digitou — só preenche campo vazio ou ainda marcado AUTO.
 */
import { SETORES_ADTIS, SETOR_DTI, SETOR_SAUDE } from '../../../../../shared/setores-adtis.mjs';
import type { AutoMap, AutoSource, CepLookupResponse, FormState, RegistrySnapshot, Situacao, TextField } from '../types';
import { isoToBr, maskCep, titleCase } from './masks';

export type FieldValues = Partial<Record<TextField, string>>;

/** Setores oferecidos no cadastro (lista do protótipo). */
/** Setores do ADTIS: Saúde e Desenvolvimento tecnológico e inovação (o segmento vem de shared/setores-adtis.mjs). */
export const SETORES = SETORES_ADTIS;

/** Setor sugerido pela natureza jurídica e pela divisão (2 primeiros dígitos) do CNAE principal. */
export function sectorFromCnae(cnae: string, legalNature = ''): string {
  void legalNature; // a natureza jurídica não indica o setor
  const c = String(cnae).replace(/\D/g, '').padStart(7, '0');
  const g = Number(c.slice(0, 2));
  if (!g) return '';
  // Saúde: atenção à saúde (86, 87), farmoquímicos e farmacêuticos (21), instrumentos médicos e odontológicos (325).
  if ([86, 87, 21].includes(g) || c.startsWith('325')) return SETOR_SAUDE;
  // Desenvolvimento tecnológico e inovação: software e TI (62, 63), P&D (72), eletrônicos (26), telecom (61).
  if ([62, 63, 72, 26, 61].includes(g)) return SETOR_DTI;
  return '';
}

const tc = (s: string | undefined): string => (s ? titleCase(s.trim()) : '');

/** Resposta da consulta de CNPJ → valores sugeridos. Campos vazios na fonte não geram sugestão. */
export function registryToValues(r: RegistrySnapshot): FieldValues {
  const street = [r.streetType, r.street].filter((x) => x && x.trim()).join(' ');
  const v: FieldValues = {
    nome: ((r.tradeName || '').trim() || (r.legalName || '').trim()).toLocaleUpperCase('pt-BR'),
    setor: sectorFromCnae(r.cnae, r.legalNature),
    ano: /^\d{4}-\d{2}-\d{2}$/.test(r.foundationDate) ? r.foundationDate.slice(0, 4) : '',
    razao: (r.legalName || '').trim(),
    abertura: isoToBr(r.foundationDate),
    porte: tc(r.companySize),
    natureza: (r.legalNature || '').trim(),
    cep: r.postalCode ? maskCep(r.postalCode) : '',
    logr: tc(street),
    num: (r.streetNumber || '').trim(),
    comp: tc(r.complement),
    bairro: tc(r.neighborhood),
    cidade: tc(r.city),
    uf: (r.state || '').trim().toUpperCase(),
  };
  return Object.fromEntries(Object.entries(v).filter(([, x]) => x)) as FieldValues;
}

/** Resposta da consulta de CEP → logradouro, bairro, cidade e UF. */
export function cepToValues(r: CepLookupResponse): FieldValues {
  const v: FieldValues = {
    logr: (r.street || '').trim(),
    bairro: (r.neighborhood || '').trim(),
    cidade: (r.city || '').trim(),
    uf: (r.state || '').trim().toUpperCase(),
  };
  return Object.fromEntries(Object.entries(v).filter(([, x]) => x)) as FieldValues;
}

/** Aplica sugestões sem sobrescrever o que o usuário digitou. */
export function applyAuto(form: FormState, auto: AutoMap, values: FieldValues, source: AutoSource): { form: FormState; auto: AutoMap } {
  const text = { ...form.text };
  const next: AutoMap = { ...auto };
  for (const [k, value] of Object.entries(values) as Array<[TextField, string]>) {
    if (!value) continue;
    if (!text[k].trim() || next[k]) {
      text[k] = value;
      next[k] = source;
    }
  }
  return { form: { ...form, text }, auto: next };
}

/** "Desfazer preenchimento": limpa tudo que veio de uma consulta. */
export function clearAuto(form: FormState, auto: AutoMap, source: AutoSource): { form: FormState; auto: AutoMap } {
  const text = { ...form.text };
  const next: AutoMap = {};
  for (const [k, s] of Object.entries(auto) as Array<[TextField, AutoSource]>) {
    if (s === source) text[k] = '';
    else next[k] = s;
  }
  return { form: { ...form, text }, auto: next };
}

/** Cor da etiqueta de situação: a (verde), w (âmbar), r (vermelho). */
export function situacaoClass(s: Situacao | '' | undefined): '' | 'a' | 'w' | 'r' {
  if (s === 'ATIVA') return 'a';
  if (s === 'SUSPENSA' || s === 'INAPTA') return 'w';
  if (s === 'BAIXADA' || s === 'NULA') return 'r';
  return '';
}

export const situacaoLabel = (s: Situacao): string => (s === 'NAO_IDENTIFICADA' ? 'NÃO IDENTIFICADA' : s);
