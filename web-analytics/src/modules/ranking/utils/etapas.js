/** Etapas do card "A caminho do ranking": as mesmas 8 da fila da Central de Análises. */
/** As 8 etapas da Central de Análises (frontend/src/features/analyses/config.ts), na mesma ordem. */
export const ETAPAS_FLUXO = [
  ['Dados', 'cadastro e documentos'], ['N1', 'triagem de mesa'], ['Agenda', 'agendar a reunião'], ['N2 · DISEC', 'avaliação na reunião'],
  ['Revisão', 'revisão da análise'], ['Validação', 'validação técnica'], ['Confirmação', 'confirmação da nota'], ['Publicação', 'resultado publicado'],
];

/**
 * Etapa atual (1–8). Vem do registro do fluxo da Central; sem ele (empresa ainda fora da Central ou conta sem
 * evaluation.read), é estimada pela situação do ranking.
 */
export function etapaDoFluxo(etapa, situacao, n1Concluida) {
  if (Number.isInteger(etapa) && etapa >= 1 && etapa <= 8) return etapa;
  if (situacao === 'No ranking') return 8;
  if (situacao === 'Confirmada') return 7;
  if (situacao === 'Avaliada') return 5;
  return n1Concluida ? 3 : 1;
}

/** Mesmo progresso da fila da Central: etapas anteriores concluídas, a atual marcada, as seguintes pendentes. */
export function passosDoCaminho(d) {
  const etapa = d.etapa ?? etapaDoFluxo(null, d.situacao, d.n1Concluida);
  const [nome, desc] = ETAPAS_FLUXO[etapa - 1];
  return {
    etapa,
    passos: ETAPAS_FLUXO.map(([rotulo], i) => ({ rotulo, feito: i + 1 < etapa || etapa === 8, atual: i + 1 === etapa })),
    falta: etapa === 8 ? 'Publicada: entra no ranking' : `Etapa ${etapa} de 8 · falta concluir ${nome} (${desc})`,
  };
}
