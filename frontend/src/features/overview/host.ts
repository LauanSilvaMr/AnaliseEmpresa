/**
 * Ponte entre a Visão Geral React e o sistema hospedeiro.
 * ENTRADA: window.DISEC.setDados / setRegras, window.DISEC_DADOS, postMessage {tipo:'disec:dados'|'disec:regras'}.
 * SAÍDA:   evento window 'disec:acao' | 'disec:regras' e postMessage ao window.parent.
 */
import { useEffect, useState } from 'react';
import type { DadosVisaoGeral, RegrasParciais } from './types';

declare global {
  interface Window {
    DISEC?: {
      setDados?: (d: DadosVisaoGeral) => void;
      setRegras?: (r: RegrasParciais) => void;
    };
    DISEC_DADOS?: DadosVisaoGeral;
    ADTIS_LIVE?: boolean;
    adtisMostrarPainel?: (painel: string, foco?: boolean) => void;
  }
}

export interface EstadoHospedeiro {
  dados: DadosVisaoGeral | null;
  regras: RegrasParciais | null;
  real: boolean;
}

export function useHospedeiro(): EstadoHospedeiro {
  const [dados, setDados] = useState<DadosVisaoGeral | null>(() => window.DISEC_DADOS ?? null);
  const [regras, setRegras] = useState<RegrasParciais | null>(null);
  const [real, setReal] = useState(() => window.ADTIS_LIVE === true);

  useEffect(() => {
    const aoReceber = (d: DadosVisaoGeral) => {
      setDados(d);
      setReal(window.ADTIS_LIVE === true);
    };
    const mensagem = (e: MessageEvent) => {
      const d = e.data as { tipo?: string; dados?: DadosVisaoGeral; regras?: RegrasParciais } | null;
      if (!d || typeof d !== 'object') return;
      if (e.source !== window && e.source !== window.parent) return;
      if (d.tipo === 'disec:dados' && d.dados) aoReceber(d.dados);
      if (d.tipo === 'disec:regras' && d.regras) setRegras(d.regras);
    };
    window.DISEC = { ...(window.DISEC ?? {}), setDados: aoReceber, setRegras };
    window.addEventListener('message', mensagem);
    // Dados publicados antes da montagem (live.js pode ter rodado primeiro).
    if (window.DISEC_DADOS) aoReceber(window.DISEC_DADOS);
    return () => window.removeEventListener('message', mensagem);
  }, []);

  return { dados, regras, real };
}

export function emitir(tipo: 'acao' | 'regras', detalhe: unknown): void {
  try {
    window.dispatchEvent(new CustomEvent(`disec:${tipo}`, { detail: detalhe }));
    if (window.parent && window.parent !== window) {
      window.parent.postMessage({ tipo: `disec:${tipo}`, detalhe }, window.location.origin);
    }
  } catch {
    /* o hospedeiro pode não aceitar mensagens; a tela continua funcional */
  }
}

export function abrirPainel(painel: string, foco = true): void {
  window.adtisMostrarPainel?.(painel, foco);
}
