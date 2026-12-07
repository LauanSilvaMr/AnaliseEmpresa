/**
 * Etapas Aval. → N1 → N2 → Ranking: concluída = círculo verde com check e linha contínua;
 * atual = círculo com ponto no centro; faltando = círculo e linha tracejados.
 */
export default function StepTrack({ passos }) {
  const atual = passos.find((p) => p.atual);
  return (
    <div className="stp" role="list" aria-label={atual ? `Etapa atual: ${atual.rotulo}` : 'Etapas até o ranking'}>
      {passos.map((p) => (
        <div key={p.rotulo} role="listitem" className={`${p.feito ? 'f' : ''} ${p.atual ? 'c' : ''}`}
          aria-label={`${p.rotulo}: ${p.feito ? 'concluída' : p.atual ? 'etapa atual' : 'pendente'}`}>
          <i />{p.rotulo}
        </div>
      ))}
    </div>
  );
}
