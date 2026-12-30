/**
 * Abre a N1 da versão do método da avaliação: a metodologia completa (2026.12.4) usa a pesquisa de Maturidade;
 * versões anteriores continuam com o questionário. Decide pelo método da avaliação em andamento (ou, sem
 * avaliação ainda, pelo método ativo), nunca por uma chave do cliente.
 */
import { useEffect, useState, type ReactElement } from 'react';
import { isMetodoCompleto } from '../../../../../shared/disec-completo.mjs';
import { lerDisec } from '../api';
import type { LinhaFila } from '../types';
import { N1PesquisaCompleta } from './N1PesquisaCompleta';
import { N1Questionario } from './N1Questionario';

export function N1Roteador({ l }: { l: LinhaFila }): ReactElement | null {
  const [completo, setCompleto] = useState<boolean | null>(l.fluxo.data.workflow === '2026.12.4' ? true : null);
  useEffect(() => {
    if (completo !== null) return;
    let vivo = true;
    lerDisec(l.id)
      .then((h) => {
        const atual = h.items.find((x) => !x.completed_at) ?? null;
        const config = atual?.method ?? h.methods.find((m) => m.version === atual?.method_version)?.config ?? h.methods[0]?.config;
        if (vivo) setCompleto(isMetodoCompleto(config));
      })
      .catch(() => vivo && setCompleto(false));
    return () => {
      vivo = false;
    };
  }, [completo, l.id]);
  if (completo === null) return null;
  return completo ? <N1PesquisaCompleta key={l.id} l={l} /> : <N1Questionario key={l.id} l={l} />;
}
