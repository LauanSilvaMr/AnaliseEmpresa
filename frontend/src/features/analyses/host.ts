/**
 * Datas do ritmo de entradas e publicações:
 *  - sessão real: live.js grava window.ADTIS_PANORAMA_DADOS e dispara 'adtis:panorama-dados' a cada carga;
 *  - prévia sem servidor: as datas de cadastro da própria fila;
 *  - antes disso, null ("carregando"). Não existe cenário de exemplo.
 */
import { useEffect, useMemo, useState } from 'react';
import { entradasDaFila } from './panorama';
import type { EstadoCentral } from './store';
import type { EmpresaPanorama } from './types';

export function lerDatas(reais: EmpresaPanorama[] | undefined, central: Pick<EstadoCentral, 'previa' | 'empresas'>): EmpresaPanorama[] | null {
  if (Array.isArray(reais)) return reais;
  if (central.previa) return entradasDaFila(central.empresas);
  return null;
}

export function useDatasPanorama(central: Pick<EstadoCentral, 'previa' | 'empresas'>): EmpresaPanorama[] | null {
  const [reais, setReais] = useState<EmpresaPanorama[] | undefined>(() => window.ADTIS_PANORAMA_DADOS);
  useEffect(() => {
    const atualizar = () => setReais(window.ADTIS_PANORAMA_DADOS ? [...window.ADTIS_PANORAMA_DADOS] : undefined);
    window.addEventListener('adtis:panorama-dados', atualizar);
    atualizar();
    return () => window.removeEventListener('adtis:panorama-dados', atualizar);
  }, []);
  return useMemo(() => lerDatas(reais, central), [reais, central.previa, central.empresas]);
}
