/** "Mostrando X–Y de N empresas", "Por página" (5 ou 10) e botões ‹ 1 2 ›. */
export default function Pagination({ pag, porPagina, setPorPagina, setPagina }) {
  return (
    <nav className="pgr" aria-label="Paginação da classificação">
      <span>Mostrando <b>{pag.de}–{pag.ate}</b> de <b>{pag.total}</b> empresas</span>
      <div className="pgc">
        <label htmlFor="rg4-pp">Por página</label>
        <select id="rg4-pp" className="in" value={porPagina} onChange={(e) => setPorPagina(Number(e.target.value))}>
          <option value={5}>5</option><option value={10}>10</option>
        </select>
        <button type="button" className="pb" aria-label="Página anterior" disabled={pag.pagina === 0} onClick={() => setPagina(pag.pagina - 1)}>‹</button>
        {Array.from({ length: pag.paginas }, (_, k) => (
          <button key={k} type="button" className={`pb ${k === pag.pagina ? 'on' : ''}`} aria-current={k === pag.pagina ? 'page' : undefined} onClick={() => setPagina(k)}>{k + 1}</button>
        ))}
        <button type="button" className="pb" aria-label="Próxima página" disabled={pag.pagina >= pag.paginas - 1} onClick={() => setPagina(pag.pagina + 1)}>›</button>
      </div>
    </nav>
  );
}
