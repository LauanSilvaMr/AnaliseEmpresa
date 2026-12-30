/**
 * As 8 etapas da Central (Dados → Publicação): concluída = círculo verde com check e linha contínua;
 * atual = círculo com ponto no centro; faltando = círculo e linha tracejados. Só a etapa atual mostra o nome
 * (oito nomes não cabem no card); todos ficam no title e na leitura de tela.
 */
export default function StepTrack({ passos }) {
  const atual = passos.find((p) => p.atual);
  return (
    <div className="stp" role="list" aria-label={atual ? `Etapa atual: ${atual.rotulo}` : 'Etapas até o ranking'}
      style={{ gridTemplateColumns: `repeat(${passos.length}, 1fr)` }}>
      {passos.map((p) => (
        <div key={p.rotulo} role="listitem" title={p.rotulo} className={`${p.feito ? 'f' : ''} ${p.atual ? 'c' : ''}`}
          aria-label={`${p.rotulo}: ${p.feito ? 'concluída' : p.atual ? 'etapa atual' : 'pendente'}`}>
          <i /><span style={{ visibility: p.atual ? 'visible' : 'hidden', whiteSpace: 'nowrap' }}>{p.rotulo}</span>
        </div>
      ))}
    </div>
  );
}
