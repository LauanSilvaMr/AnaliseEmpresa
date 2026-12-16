/** Máscaras e formatação do cadastro (iguais às do protótipo). Sem dependências: testáveis isoladamente. */

export const digits = (s: string): string => s.replace(/\D/g, '');

export function maskCnpj(v: string): string {
  const d = digits(v).slice(0, 14);
  return d
    .replace(/^(\d{2})(\d)/, '$1.$2')
    .replace(/^(\d{2})\.(\d{3})(\d)/, '$1.$2.$3')
    .replace(/\.(\d{3})(\d)/, '.$1/$2')
    .replace(/(\d{4})(\d)/, '$1-$2');
}

export function maskCep(v: string): string {
  return digits(v).slice(0, 8).replace(/^(\d{5})(\d)/, '$1-$2');
}

export function maskPhone(v: string): string {
  const d = digits(v).slice(0, 11);
  if (d.length > 10) return d.replace(/^(\d{2})(\d{5})(\d{4})$/, '($1) $2-$3');
  return d.replace(/^(\d{2})(\d{4})(\d{1,4})$/, '($1) $2-$3').replace(/^(\d{2})(\d{1,4})$/, '($1) $2');
}

export function maskCpf(v: string): string {
  const d = digits(v).slice(0, 11);
  return d
    .replace(/(\d{3})(\d)/, '$1.$2')
    .replace(/(\d{3})\.(\d{3})(\d)/, '$1.$2.$3')
    .replace(/(\d{3})\.(\d{3})\.(\d{3})(\d)/, '$1.$2.$3-$4');
}

export function maskDate(v: string): string {
  return digits(v).slice(0, 8).replace(/^(\d{2})(\d)/, '$1/$2').replace(/^(\d{2})\/(\d{2})(\d)/, '$1/$2/$3');
}

export const maskYear = (v: string): string => digits(v).slice(0, 4);
export const maskUf = (v: string): string => v.replace(/[^a-zA-Z]/g, '').slice(0, 2).toUpperCase();

/** 'aaaa-mm-dd' → 'dd/mm/aaaa'. */
export const isoToBr = (d: string): string => (/^\d{4}-\d{2}-\d{2}$/.test(d) ? d.split('-').reverse().join('/') : '');

/** 'dd/mm/aaaa' → 'aaaa-mm-dd' (só se for uma data real). */
export function brToIso(d: string): string {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(d);
  if (!m) return '';
  const iso = `${m[3]}-${m[2]}-${m[1]}`;
  const t = Date.parse(iso + 'T00:00:00Z');
  return Number.isFinite(t) && new Date(t).toISOString().slice(0, 10) === iso ? iso : '';
}

/** Caixa de título em português (FORTALEZA → Fortaleza; "DA", "DE"… em minúsculas). */
export function titleCase(s: string): string {
  return s
    .toLowerCase()
    .replace(/(^|\s|\/|-)([a-zà-ú])/g, (_m, a: string, b: string) => a + b.toUpperCase())
    .replace(/(\s)(Da|De|Do|Das|Dos|E)(?=\s)/g, (_m, a: string, b: string) => a + b.toLowerCase());
}

/** Data/hora curta "dd/mm, hh:mm". */
export function shortDateTime(iso: string): string {
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return '';
  return new Date(t).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
}
