/** Peças de formulário do modal: campo com rótulo/erro, entrada mascarada e grupo de chips. */
import type { ReactNode } from 'react';

export const fid = (k: string): string => `adtis-new-${k}`;

interface FieldProps {
  k: string;
  label: ReactNode;
  required?: boolean;
  /** Etiqueta mostrada quando o valor veio de consulta (AUTO, SUGERIDO). Omitida: campo manual. */
  autoTag?: string;
  auto?: boolean;
  wide?: boolean;
  bad?: boolean;
  hint?: ReactNode;
  error?: string;
  counter?: string;
  extraClass?: string;
  hidden?: boolean;
  children: ReactNode;
  /** Chips não têm um único controle: o rótulo vira legenda do grupo. */
  group?: boolean;
}

export function Field({ k, label, required, auto, autoTag, wide, bad, hint, error, counter, extraClass, hidden, children, group }: FieldProps) {
  const cls = ['f', wide ? 'w' : '', bad ? 'bad' : '', auto ? 'auto' : '', extraClass ?? ''].filter(Boolean).join(' ');
  // Mesma composição do protótipo: o rótulo é flex com space-between (texto, *, etiqueta, contador).
  const labelInner = (
    <>
      {label}
      {required && <em aria-hidden="true">*</em>}
      {autoTag && <span className="au">{autoTag}</span>}
      {counter && <small aria-live="polite">{counter}</small>}
    </>
  );
  return (
    <div className={cls} data-f={k} style={hidden ? { display: 'none' } : undefined} role={group ? 'group' : undefined} aria-labelledby={group ? fid(k) + '-lbl' : undefined}>
      {group ? <label id={fid(k) + '-lbl'}>{labelInner}</label> : <label htmlFor={fid(k)}>{labelInner}</label>}
      {children}
      {hint && <div className="h" id={fid(k) + '-hint'}>{hint}</div>}
      {error && (
        <div className="er-t" id={fid(k) + '-err'} aria-live="polite">
          {bad ? error : ''}
        </div>
      )}
    </div>
  );
}

export const describedBy = (k: string, hint?: boolean, error?: boolean): string | undefined =>
  [hint ? fid(k) + '-hint' : '', error ? fid(k) + '-err' : ''].filter(Boolean).join(' ') || undefined;

interface ChipsProps<T extends string> {
  name: string;
  options: ReadonlyArray<readonly [T, string, string?]>;
  value: T | T[];
  multi?: boolean;
  onChange: (v: T) => void;
}

/** Grupo de chips: único (radio) ou múltiplo (checkbox), com estado anunciado a leitores de tela. */
export function Chips<T extends string>({ name, options, value, multi, onChange }: ChipsProps<T>) {
  const on = (v: T) => (Array.isArray(value) ? value.includes(v) : value === v);
  return (
    <div className="chips" data-chip={name} role={multi ? undefined : 'radiogroup'}>
      {options.map(([v, label, cls]) => (
        <button
          key={v}
          type="button"
          className={['chip', cls ?? '', on(v) ? 'on' : ''].filter(Boolean).join(' ')}
          data-v={v}
          role={multi ? undefined : 'radio'}
          aria-checked={multi ? undefined : on(v)}
          aria-pressed={multi ? on(v) : undefined}
          onClick={() => onChange(v)}
        >
          {label}
        </button>
      ))}
    </div>
  );
}
