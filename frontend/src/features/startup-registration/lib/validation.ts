/** Validações e bloqueios por etapa do cadastro. Funções puras: testáveis sem DOM. */
import type { CheckField, FormState } from '../types';
import { brToIso, digits } from './masks';

export function cnpjOk(value: string): boolean {
  const c = digits(value);
  if (c.length !== 14 || /^(\d)\1+$/.test(c)) return false;
  const dv = (n: number): number => {
    let s = 0;
    let p = n - 7;
    for (let i = 0; i < n; i++) {
      s += Number(c[i]) * p--;
      if (p < 2) p = 9;
    }
    const r = s % 11;
    return r < 2 ? 0 : 11 - r;
  };
  return dv(12) === Number(c[12]) && dv(13) === Number(c[13]);
}

export function cpfOk(value: string): boolean {
  const c = digits(value);
  if (c.length !== 11 || /^(\d)\1+$/.test(c)) return false;
  const dv = (n: number): number => {
    let s = 0;
    for (let i = 0; i < n; i++) s += Number(c[i]) * (n + 1 - i);
    return ((s * 10) % 11) % 10;
  };
  return dv(9) === Number(c[9]) && dv(10) === Number(c[10]);
}

export const emailOk = (e: string): boolean => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e);
export const siteOk = (v: string): boolean => {
  if (!/^https?:\/\/[^\s.]+\.[^\s]+$/.test(v)) return false;
  try {
    const u = new URL(v);
    return !u.username && !u.password;
  } catch {
    return false;
  }
};

export const UFS = ['AC','AL','AP','AM','BA','CE','DF','ES','GO','MA','MT','MS','MG','PA','PB','PR','PE','PI','RJ','RN','RS','RO','RR','SC','SP','SE','TO'];

/** Sem CNPJ, o CPF do responsável passa a ser obrigatório (etapa 2). */
export const needCpf = (f: FormState): boolean => !digits(f.text.cnpj);

const today = (): string => new Date().toISOString().slice(0, 10);

/** Regra de cada campo; `true` quando válido. */
export function fieldOk(k: CheckField, f: FormState): boolean {
  const t = f.text;
  switch (k) {
    case 'cnpj': return !t.cnpj.trim() || cnpjOk(t.cnpj);
    case 'nome': return t.nome.trim().length >= 2;
    case 'setor': return !!t.setor;
    case 'cidade': return t.cidade.trim().length >= 2;
    case 'uf': return UFS.includes(t.uf.trim().toUpperCase());
    case 'cep': return !t.cep.trim() || digits(t.cep).length === 8;
    case 'abertura': {
      if (!t.abertura.trim()) return true;
      const iso = brToIso(t.abertura.trim());
      return !!iso && iso <= today();
    }
    case 'ano': {
      if (!t.ano.trim()) return true;
      const y = Number(t.ano);
      return /^\d{4}$/.test(t.ano) && y >= 1900 && y <= new Date().getFullYear();
    }
    case 'estagio': return !!f.estagio;
    case 'vende': return f.vende.length > 0;
    case 'grupo': return !!t.grupo;
    case 'faz': return t.faz.trim().length >= 10;
    case 'ajuda': return t.ajuda.trim().length >= 10;
    case 'rnome': return t.rnome.trim().length >= 3;
    case 'email': return emailOk(t.email.trim());
    case 'tel': return digits(t.tel).length >= 10;
    case 'site': return !t.site.trim() || siteOk(t.site.trim());
    case 'cpf': return !needCpf(f) || cpfOk(t.cpf);
  }
}

/** Obrigatórios mostrados no resumo lateral e na revisão: [campo, rótulo, etapa]. */
export const REQUIRED: ReadonlyArray<readonly [CheckField, string, number]> = [
  ['nome', 'Nome da startup', 0],
  ['setor', 'Setor de atuação', 0],
  ['cidade', 'Cidade', 0],
  ['uf', 'UF', 0],
  ['estagio', 'Momento do produto', 0],
  ['vende', 'Para quem vende', 0],
  ['grupo', 'Grupo da solução', 0],
  ['faz', 'O que a empresa faz', 0],
  ['ajuda', 'Como ajuda o cliente', 0],
  ['rnome', 'Nome do responsável', 1],
  ['email', 'E-mail de contato', 1],
  ['tel', 'Telefone / WhatsApp', 1],
];

/** Campos conferidos ao sair de cada etapa, na ordem em que aparecem na tela. */
export function stepFields(step: number, f: FormState): CheckField[] {
  if (step === 0) return ['cnpj', 'nome', 'setor', 'abertura', 'cep', 'cidade', 'uf', 'estagio', 'ano', 'vende', 'grupo', 'faz', 'ajuda'];
  if (step === 1) return ['rnome', 'email', 'tel', ...(needCpf(f) ? (['cpf'] as CheckField[]) : []), 'site'];
  return [];
}

export const invalidFields = (step: number, f: FormState): CheckField[] => stepFields(step, f).filter((k) => !fieldOk(k, f));

export const missingRequired = (f: FormState) => REQUIRED.filter(([k]) => !fieldOk(k, f));

/** Primeira etapa (antes de `target`) que ainda bloqueia o avanço, ou -1. */
export function firstBlockedStep(from: number, target: number, f: FormState): number {
  for (let s = from; s < target; s++) if (invalidFields(s, f).length) return s;
  return -1;
}
