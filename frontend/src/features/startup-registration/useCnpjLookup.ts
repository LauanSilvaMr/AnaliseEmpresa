/**
 * Consulta automática do CNPJ: dispara sozinha ao chegar a 14 dígitos válidos (sem clique), não repete
 * a consulta para o mesmo CNPJ e descarta a resposta se o CNPJ mudou durante a requisição.
 * A consulta parte do evento de digitação (`changed`), não de um efeito.
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { lookupCnpj, lookupErrorMessage } from './lib/api';
import { digits } from './lib/masks';
import type { Lookup } from './lib/payload';
import { cnpjOk } from './lib/validation';

export type LookupStatus = 'idle' | 'loading' | 'ok' | 'error' | 'invalid' | 'unavailable';

export interface CnpjLookupState {
  status: LookupStatus;
  message: string;
}

export interface UseCnpjLookup extends CnpjLookupState {
  /** Avisar a cada alteração do CNPJ (valor com ou sem máscara). */
  changed: (value: string) => void;
  /** Consulta agora (botões "Consultar de novo" e "Atualizar situação"). */
  run: () => void;
  /** Esquece a última consulta (desfazer preenchimento, novo cadastro). */
  forget: () => void;
}

type Fetcher = (cnpj: string, signal?: AbortSignal) => ReturnType<typeof lookupCnpj>;

export function useCnpjLookup(value: string, enabled: boolean, onResult: (lookup: Lookup) => void, fetcher: Fetcher = lookupCnpj): UseCnpjLookup {
  const [state, setState] = useState<CnpjLookupState & { doc: string }>({ doc: '', status: 'idle', message: '' });
  const current = useRef('');
  const last = useRef('');
  const controller = useRef<AbortController | null>(null);
  const onResultRef = useRef(onResult);
  useLayoutEffect(() => {
    onResultRef.current = onResult;
  });
  useEffect(() => () => controller.current?.abort(), []);

  const start = useCallback((doc: string) => {
    if (!enabled) {
      setState({ doc, status: 'unavailable', message: 'Consulta à Receita indisponível para este acesso. Preencha os dados manualmente.' });
      return;
    }
    last.current = doc;
    controller.current?.abort();
    const ctl = new AbortController();
    controller.current = ctl;
    setState({ doc, status: 'loading', message: 'Consultando a Receita…' });
    fetcher(doc, ctl.signal)
      .then((res) => {
        if (controller.current !== ctl || current.current !== doc) return;
        if (!res?.registry) throw Error('A fonte não devolveu dados para este CNPJ.');
        setState({ doc, status: 'ok', message: '' });
        onResultRef.current({ cnpj: doc, registry: res.registry, token: res.lookupToken });
      })
      .catch((e: unknown) => {
        if (controller.current !== ctl || current.current !== doc) return;
        setState({ doc, status: 'error', message: lookupErrorMessage(e, 'CNPJ') + ' Você pode continuar preenchendo manualmente.' });
      })
      .finally(() => {
        if (controller.current === ctl) controller.current = null;
      });
  }, [enabled, fetcher]);

  const changed = useCallback((v: string) => {
    const c = digits(v);
    current.current = c;
    if (c.length === 14) {
      if (c === last.current) return;
      if (cnpjOk(c)) start(c);
      else setState({ doc: c, status: 'invalid', message: 'CNPJ inválido. Confira os números.' });
      return;
    }
    last.current = '';
    controller.current?.abort();
    controller.current = null;
  }, [start]);

  const run = useCallback(() => {
    const doc = current.current;
    if (!cnpjOk(doc)) setState({ doc, status: 'invalid', message: 'Informe um CNPJ válido para consultar.' });
    else start(doc);
  }, [start]);

  const forget = useCallback(() => {
    current.current = '';
    last.current = '';
    controller.current?.abort();
    controller.current = null;
    setState({ doc: '', status: 'idle', message: '' });
  }, []);

  // O estado vale só para o CNPJ que está na tela.
  const visible = state.doc === digits(value) ? state : { status: 'idle' as const, message: '' };
  return { status: visible.status, message: visible.message, changed, run, forget };
}
