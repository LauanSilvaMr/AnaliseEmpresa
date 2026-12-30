import type { MetodoDisec, PayloadDisec, SugestaoNota } from "./disec-method.mjs";

export type TipoPerguntaDisec = "ancora" | "escolha" | "marcar" | "faixa";
export interface PerguntaDisec {
  id: string;
  bloco: string;
  criterio: string;
  tipo: TipoPerguntaDisec;
  texto: string;
  opcoes: ReadonlyArray<readonly [string, string]>;
  pulaSe?: { id: string; valor: string };
}
export interface RespostaDisec { id: string; valores: string[] }
export interface SugestaoFormulario {
  id: string;
  value: number;
  filledBy: "startup";
  justification: string;
  suggested: SugestaoNota;
}
export interface AlertaFormulario { code: string; criterion: string; level: "aviso"; message: string }

export declare const FORM_VERSAO_DISEC: string;
export declare const REGRA_FORMULARIO_DISEC: string;
export declare const FONTE_FORMULARIO_DISEC: string;
export declare const TETO_AUTODECLARADO: number;
export declare const NAO_SEI: string;
export declare const PERGUNTAS_DISEC: ReadonlyArray<PerguntaDisec>;
export declare const BLOCOS_DISEC: ReadonlyArray<string>;
export declare const CNAE_POR_VERTICAL: Readonly<Record<string, ReadonlyArray<string>>>;
export declare const CNAE_NEUTRAS: ReadonlyArray<string>;
export declare function validarRespostasDisec(respostas: unknown): { ok: true; respostas: RespostaDisec[] } | { ok: false; erro: string };
export declare function sugestoesFormulario(
  respostas: ReadonlyArray<RespostaDisec> | undefined,
  method: MetodoDisec,
  opcoes?: { oficiais?: Iterable<string>; at?: string; fases?: string[] },
): { notas: SugestaoFormulario[]; enquadramento: { primaryVertical: string; verticalFit: string } | null };
export declare function verticalIncompativelComCnae(vertical: string | undefined, cnae: string | undefined): boolean | null;
export declare function alertasFormulario(
  payload: PayloadDisec | Record<string, unknown>,
  method: MetodoDisec,
  ctx?: { formulario?: ReadonlyArray<RespostaDisec>; cnae?: string; anvisaRegistro?: boolean; temJustificativaB1?: boolean },
): AlertaFormulario[];
