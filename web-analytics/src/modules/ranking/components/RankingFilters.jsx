/** Busca, setor, ordenação, "Com pendências" e os chips de Trilha e Situação (com contagens). */
import { COR_SITUACAO, COR_TRILHA, SITUACOES, TRILHAS } from '../utils/dados';
import { ORDENS } from '../utils/filtros';

export default function RankingFilters({ filtros, setFiltro, ordem, setOrdem, setores, contagens }) {
  return (
    <>
      <div className="filters">
        <label className="sr" htmlFor="rg4-busca">Buscar</label>
        <input id="rg4-busca" className="in grow" type="search" placeholder="Buscar empresa, setor, cidade ou responsável…"
          value={filtros.busca} onChange={(e) => setFiltro('busca', e.target.value)} />
        <label className="sr" htmlFor="rg4-setor">Setor</label>
        <select id="rg4-setor" className="in" value={filtros.setor} onChange={(e) => setFiltro('setor', e.target.value)}>
          <option value="Todos">Todos</option>
          {setores.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
        <label className="sr" htmlFor="rg4-ordem">Ordenar por</label>
        <select id="rg4-ordem" className="in" value={ordem} onChange={(e) => setOrdem(e.target.value)}>
          {ORDENS.map(([v, r]) => <option key={v} value={v}>{r}</option>)}
        </select>
        <button type="button" className={`chip ${filtros.pendentes ? 'on' : ''}`} aria-pressed={filtros.pendentes} onClick={() => setFiltro('pendentes', !filtros.pendentes)}>
          Com pendências <b>{contagens.pendentes}</b>
        </button>
      </div>
      <div className="chips">
        <label id="rg4-l-trilha">TRILHA</label>
        <span role="group" aria-labelledby="rg4-l-trilha" style={{ display: 'contents' }}>
          <button type="button" className={`chip ${filtros.trilha === 'Todas' ? 'on' : ''}`} aria-pressed={filtros.trilha === 'Todas'} data-trilha="Todas" onClick={() => setFiltro('trilha', 'Todas')}>Todas</button>
          {TRILHAS.map((t) => (
            <button key={t} type="button" className={`chip ${filtros.trilha === t ? 'on' : ''}`} aria-pressed={filtros.trilha === t} data-trilha={t} onClick={() => setFiltro('trilha', t)}>
              <i style={{ background: COR_TRILHA[t] }} />{t} <b>{contagens.trilha[t]}</b>
            </button>
          ))}
        </span>
        <span className="sepv" />
        <label id="rg4-l-sit">SITUAÇÃO</label>
        <span role="group" aria-labelledby="rg4-l-sit" style={{ display: 'contents' }}>
          <button type="button" className={`chip ${filtros.situacao === 'Todas' ? 'on' : ''}`} aria-pressed={filtros.situacao === 'Todas'} data-situacao="Todas" onClick={() => setFiltro('situacao', 'Todas')}>Todas</button>
          {SITUACOES.map((s) => (
            <button key={s} type="button" className={`chip ${filtros.situacao === s ? 'on' : ''}`} aria-pressed={filtros.situacao === s} data-situacao={s} onClick={() => setFiltro('situacao', s)}>
              <i style={{ background: COR_SITUACAO[s] }} />{s} <b>{contagens.situacao[s]}</b>
            </button>
          ))}
        </span>
      </div>
    </>
  );
}
