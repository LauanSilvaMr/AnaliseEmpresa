/** Contrato entre o modal (dono do estado) e as etapas. */
import type { AutoMap, CheckField, FormState, TextField } from '../types';

export interface StepCtx {
  form: FormState;
  auto: AutoMap;
  setText: (k: TextField, v: string) => void;
  update: (patch: Partial<Omit<FormState, 'text'>>) => void;
  /** Mostra erro no campo (fica marcado até ser corrigido). */
  isBad: (k: CheckField) => boolean;
  /** Ao sair do campo com valor, valida e mostra o erro (como o protótipo). */
  touch: (k: CheckField) => void;
}
