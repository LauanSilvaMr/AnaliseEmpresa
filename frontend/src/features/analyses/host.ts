/**
 * Fonte de dados do Panorama analítico:
 *  - sessão real: live.js grava window.ADTIS_PANORAMA_DADOS (EmpresaPanorama[]) e dispara
 *    'adtis:panorama-dados' a cada carga ou atualização da fila;
 *  - prévia sem servidor: o panorama é calculado da própria fila (vazia até haver cadastros);
 *  - antes disso, "carregando". Não existe cenário de exemplo.
 */
import { useEffect, useMemo, useState } from 'react';
import { entradasDaFila, montarPanorama } from './panorama';
import { useCentral, type EstadoCentral } from './store';
import type { EmpresaPanorama, Panorama } from './types';

export type EstadoPanorama = { status: 'carregando' } | { status: 'pronto'; panorama: Panorama };

export function lerEstado(dadosReais: EmpresaPanorama[] | undefined, central: Pick<EstadoCentral, 'previa' | 'empresas'>, agora = new Date()): EstadoPanorama {
  if (Array.isArray(dadosReais)) return { status: 'pronto', panorama: montarPanorama(dadosReais, agora) };
  if (central.previa) return { status: 'pronto', panorama: montarPanorama(entradasDaFila(central.empresas), agora) };
  return { status: 'carregando' };
}

export function usePanorama(): EstadoPanorama {
  const central = useCentral();
  const [reais, setReais] = useState<EmpresaPanorama[] | undefined>(() => window.ADTIS_PANORAMA_DADOS);
  useEffect(() => {
    const atualizar = () => setReais(window.ADTIS_PANORAMA_DADOS ? [...window.ADTIS_PANORAMA_DADOS] : undefined);
    window.addEventListener('adtis:panorama-dados', atualizar);
    atualizar();
    return () => window.removeEventListener('adtis:panorama-dados', atualizar);
  }, []);
  return useMemo(() => lerEstado(reais, central), [reais, central.previa, central.empresas]);
}
