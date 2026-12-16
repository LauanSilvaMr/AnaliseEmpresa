/** Aba Comparar: 2 ou 3 empresas, gráfico em barras ou linhas, tabela e "Limpar seleção". */
import GroupedChart from './charts/GroupedChart';
import { TrilhaPill } from './ui';

const CORES = ['#14574b', '#2f9b83', '#7fd4bd'];
const METRICAS = [['Nota DISEC', 'nota'], ['Maturidade', 'maturidade'], ['Alinhamento', 'alinhamento'], ['Prontidão', 'prontidao']];
const arred = (v) => (v == null ? 0 : Math.round(v * 10) / 10);

export default function CompareTab({ selecionadas, modo, setModo, onLimpar, irRanking }) {
  if (selecionadas.length < 2) {
    return (
      <div className="empty" style={{ marginTop: 14 }}>
        <b>Escolha de 2 a 3 empresas para comparar</b><br />
        Marque a caixinha ao lado de cada empresa na aba Ranking. Selecionadas agora: {selecionadas.length}.
        <div style={{ marginTop: 12 }}><button type="button" className="btn dk" onClick={irRanking}>Ir para o ranking</button></div>
      </div>
    );
  }
  const linhas = [
    ['Posição', (d) => <b>{d.posicao ? `${d.posicao}º` : '—'}</b>],
    ['Trilha', (d) => (d.trilha ? <TrilhaPill trilha={d.trilha} /> : '—')],
    ['Setor', (d) => d.setor || '—'],
    ['Cidade', (d) => d.cidade || '—'],
    ['Responsável', (d) => d.responsavel || '—'],
    ['Pendências', (d) => (d.pendencias === 0 ? 'Em dia' : d.pendencias ?? 'Sim')],
  ];
  return (
    <>
      <section className="card pad" style={{ marginTop: 14 }}>
        <h2 className="h2">Comparação</h2>
        <p className="sub">Compare as notas e dimensões. Passe o mouse para ver os valores.</p>
        <div style={{ display: 'flex', gap: 14, alignItems: 'center', flexWrap: 'wrap', margin: '12px 0 4px' }}>
          <div className="seg2" role="group" aria-label="Tipo de gráfico">
            <button type="button" className={modo === 'bar' ? 'on' : ''} aria-pressed={modo === 'bar'} onClick={() => setModo('bar')}>Barras</button>
            <button type="button" className={modo === 'line' ? 'on' : ''} aria-pressed={modo === 'line'} onClick={() => setModo('line')}>Linhas</button>
          </div>
          <div className="lg">{selecionadas.map((d, i) => <span key={d.id}><i style={{ background: CORES[i] }} />{d.nome}</span>)}</div>
        </div>
        <GroupedChart mode={modo} names={selecionadas.map((d) => d.nome)} colors={CORES} groups={METRICAS.map((m) => m[0])}
          data={selecionadas.map((d) => METRICAS.map(([, k]) => arred(d[k])))} />
      </section>
      <section className="card pad" style={{ marginTop: 14, overflow: 'auto' }}>
        <table className="cmpt">
          <thead><tr><th><span className="sr">Campo</span></th>{selecionadas.map((d) => <th key={d.id} scope="col">{d.nome}</th>)}</tr></thead>
          <tbody>
            {linhas.map(([rotulo, f]) => <tr key={rotulo}><td>{rotulo}</td>{selecionadas.map((d) => <td key={d.id}>{f(d)}</td>)}</tr>)}
          </tbody>
        </table>
        <div style={{ marginTop: 12 }}><button type="button" className="btn" onClick={onLimpar}>Limpar seleção</button></div>
      </section>
    </>
  );
}
