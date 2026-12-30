/** Banner verde (degradê liso): título, aviso de atualização, Atualizar, Exportar CSV e abas em pílula. */
import { hora } from '../utils/formato';

export default function RankingHero({ aba, setAba, publicadas, selecionadas, carregando, atualizadoEm, onAtualizar, onExportar, podeExportar }) {
  const abas = [['ranking', 'Ranking', publicadas], ['panorama', 'Panorama', null], ['comparar', 'Comparar', selecionadas]];
  return (
    <header className="hero">
      <div className="htop">
        <div>
          <h1>Ranking Geral</h1>
          <p>Empresas classificadas pela nota DISEC publicada.</p>
        </div>
        <div className="hact">
          <span className="live" role="status"><i />
            <span>{carregando ? 'Atualizando…' : atualizadoEm ? `Atualizado às ${hora(atualizadoEm)}` : 'Carregando dados…'}</span>
          </span>
          <button type="button" className="hb" onClick={onAtualizar} disabled={carregando}>Atualizar</button>
          <button type="button" className="hb w" onClick={onExportar} disabled={!podeExportar}>Exportar CSV</button>
        </div>
      </div>
      <div className="tabs" role="tablist" aria-label="Seções do Ranking Geral">
        {abas.map(([id, rotulo, n]) => (
          <button key={id} type="button" role="tab" id={`rg4-tab-${id}`} aria-controls="rg4-view" aria-selected={aba === id}
            className={`tab ${aba === id ? 'on' : ''}`} onClick={() => setAba(id)}>
            {rotulo}{n != null && <em>{n}</em>}
          </button>
        ))}
      </div>
    </header>
  );
}
