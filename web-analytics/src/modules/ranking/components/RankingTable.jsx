/**
 * Tabela das publicadas: Pos. (círculo + variação), comparar, Empresa, Trilha, Nota DISEC, Pend. e Detalhes.
 * Sem colunas de Situação ou Diagnóstico. A tabela rola dentro do próprio card em telas estreitas.
 */
import { corTrilha } from '../utils/dados';
import { num, setorCidade } from '../utils/formato';
import { Avatar, PendTag, TrilhaPill, ValidadeTag } from './ui';

function Variacao({ v }) {
  if (v == null) return null;
  const [classe, texto, ajuda] = v > 0 ? ['up', `▲ ${v}`, `Subiu ${v} posição(ões) desde a última mudança`]
    : v < 0 ? ['dn', `▼ ${Math.abs(v)}`, `Desceu ${Math.abs(v)} posição(ões) desde a última mudança`]
      : ['eq', '● 0', 'Mesma posição desde a entrada no ranking'];
  return <span className={`dl ${classe}`} title={ajuda}>{texto}</span>;
}

export default function RankingTable({ itens, comparar, alternarComparar, onOpen }) {
  return (
    <div className="tbl" role="table" aria-label="Classificação">
      <div className="th" role="row">
        <span role="columnheader">Pos.</span><span role="columnheader"><span className="sr">Comparar</span></span><span role="columnheader">Empresa</span>
        <span role="columnheader">Trilha</span><span role="columnheader">Nota DISEC</span><span role="columnheader">Pend.</span><span role="columnheader"><span className="sr">Ações</span></span>
      </div>
      {itens.map((d) => (
        <div key={d.id} className={`tr ${d.posicao <= 3 ? 'top' : ''}`} role="row" data-id={d.id} onClick={(e) => onOpen(d.id, e.currentTarget)}>
          <div className="rkc" role="cell"><span className={`rkb ${d.posicao <= 3 ? 't' : ''}`}>{d.posicao}</span><Variacao v={d.variacaoPosicao} /></div>
          <span role="cell" style={{ display: 'contents' }}>
            <input type="checkbox" className="ck" checked={comparar.includes(d.id)} title="Comparar" aria-label={`Comparar ${d.nome}`}
              onClick={(e) => e.stopPropagation()} onChange={() => alternarComparar(d.id)} />
          </span>
          <div className="emp" role="cell"><Avatar nome={d.nome} /><div style={{ minWidth: 0 }}><b>{d.nome}</b><small>{setorCidade(d)}</small></div></div>
          <span role="cell" className="trc"><TrilhaPill trilha={d.trilha} /><ValidadeTag validade={d.validade} motivo={d.validadeMotivo} /></span>
          <div className="nota" role="cell"><b>{num(d.nota)}</b><div className="track"><i style={{ width: `${Math.max(0, Math.min(100, d.nota ?? 0))}%`, background: corTrilha(d.trilha) }} /></div></div>
          <span role="cell" style={{ display: 'contents' }}><PendTag n={d.pendencias} /></span>
          <span role="cell" style={{ display: 'contents' }}>
            <button type="button" className="btn" onClick={(e) => { e.stopPropagation(); onOpen(d.id, e.currentTarget); }}>Detalhes</button>
          </span>
        </div>
      ))}
    </div>
  );
}
