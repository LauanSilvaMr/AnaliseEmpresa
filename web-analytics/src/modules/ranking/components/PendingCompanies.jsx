/** "A caminho do ranking": empresas ainda fora da classificação (sem prévia de nota). */
import { passosDoCaminho } from '../utils/dados';
import { setorCidade } from '../utils/formato';
import StepTrack from './StepTrack';
import { Avatar, PendTag } from './ui';

export default function PendingCompanies({ itens, onOpen }) {
  return (
    <>
      <h3 className="section-h3">A caminho do ranking <span className="sub">({itens.length}) · entram na classificação quando a nota DISEC for publicada</span></h3>
      <div className="path">
        {itens.map((d) => {
          const { passos, falta } = passosDoCaminho(d);
          return (
            <div className="pc" key={d.id} data-id={d.id}>
              <div className="emp"><Avatar nome={d.nome} /><div style={{ minWidth: 0, flex: 1 }}><b>{d.nome}</b><small>{setorCidade(d)}</small></div></div>
              <StepTrack passos={passos} />
              <span className="falta">{falta}</span>
              <div className="ft">
                <PendTag n={d.pendencias} longo />
                <button type="button" className="btn" onClick={(e) => onOpen(d.id, e.currentTarget)}>Detalhes</button>
              </div>
            </div>
          );
        })}
      </div>
    </>
  );
}
