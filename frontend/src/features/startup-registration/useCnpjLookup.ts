/**
 * Consulta automática do CNPJ: dispara sozinha ao chegar a 14 dígitos válidos, não repete a consulta
 * para o mesmo CNPJ e descarta a resposta se o CNPJ mudou durante a requisição.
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
  /** Consulta agora (botões "Consultar de novo" e "Atualizar situação"). */
  run: () => void;
  /** Esquece a última consulta (por exemplo, ao desfazer o preenchimento). */
  forget: () => void;
}

export function useCnpjLookup(
  cnpjMasked: string,
  enabled: boolean,
  onResult: (lookup: Lookup) => void,
  fetcher: typeof lookupCnpj = lookupCnpj,
): UseCnpjLookup {
  const [state, setState] = useState<CnpjLookupState>({ status: 'idle', message: '' });
  const current = useRef('');
  const last = useRef('');
  const controller = useRef<AbortController | null>(null);
  const onResultRef = useRef(onResult);
  const c = digits(cnpjMasked);
  // Sincroniza antes dos efeitos abaixo: a resposta compara com o CNPJ atual da tela.
  useLayoutEffect(() => {
    onResultRef.current = onResult;
    current.current = c;
  });

  const run = useCallback(() => {
    const doc = current.current;
    if (!cnpjOk(doc)) {
      setState({ status: 'invalid', message: 'Informe um CNPJ válido para consultar.' });
      return;
    }
    if (!enabled) {
      setState({ status: 'unavailable', message: 'Consulta à Receita indisponível para este acesso. Preencha os dados manualmente.' });
      return;
    }
    last.current = doc;
    controller.current?.abort();
    const ctl = new AbortController();
    controller.current = ctl;
    setState({ status: 'loading', message: 'Consultando a Receita…' });
    fetcher(doc, ctl.signal)
      .then((res) => {
        if (ctl.signal.aborted || current.current !== doc) return;
        if (!res?.registry) throw Error('A fonte não devolveu dados para este CNPJ.');
        setState({ status: 'ok', message: '' });
        onResultRef.current({ cnpj: doc, registry: res.registry, token: res.lookupToken });
      })
      .catch((e: unknown) => {
        if (current.current !== doc || controller.current !== ctl) return;
        setState({ status: 'error', message: lookupErrorMessage(e, 'CNPJ') + ' Você pode continuar preenchendo manualmente.' });
      })
      .finally(() => {
        if (controller.current === ctl) controller.current = null;
      });
  }, [enabled, fetcher]);

  useEffect(() => {
    if (c.length === 14) {
      if (c === last.current) return;
      if (cnpjOk(c)) run();
      else setState({ status: 'invalid', message: 'CNPJ inválido. Confira os números.' });
    } else {
      if (last.current) last.current = '';
      controller.current?.abort();
      controller.current = null;
      setState((s) => (s.status === 'idle' ? s : { status: 'idle', message: '' }));
    }
  }, [c, run]);

  useEffect(() => () => controller.current?.abort(), []);

  const forget = useCallback(() => {
    last.current = '';
    controller.current?.abort();
    controller.current = null;
    setState({ status: 'idle', message: '' });
  }, []);

  return { ...state, run, forget };
}
