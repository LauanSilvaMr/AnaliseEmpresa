/** Aba Panorama: indicadores, evolução, distribuição, trilhas, setores e os três pilares (só publicadas). */
import { COR_TRILHA, TRILHAS } from '../utils/dados';
import { FAIXAS, media, porFaixa, porSetor, porTrilha, rotuloFaixa, serieMensal } from '../utils/panorama';
import BarChart from './charts/BarChart';
import { ChartTooltip, useTooltip } from './charts/ChartTooltip';
import LineChart from './charts/LineChart';

const PILARES = [['Maturidade', 'maturidade', '#14574b'], ['Alinhamento', 'alinhamento', '#2f9b83'], ['Prontidão', 'prontidao', '#0b73a8']];
const PALETA_SETOR = ['#14574b', '#2f9b83', '#0b73a8', '#7c3aed', '#d97706'];
const SemDados = ({ children = 'Ainda não há notas publicadas para este gráfico.' }) => <div className="nochart">{children}</div>;

/** Linha com pelo menos um ponto; sem publicação no período, aviso em vez de gráfico. */
function Evolucao({ pub, chave, cor, rotulo, min = 0, altura = 220, minWidth = 300 }) {
  const s = serieMensal(pub, (d) => d[chave]);
  return s.values.length ? <LineChart labels={s.labels} values={s.values} color={cor} height={altura} min={min} label={rotulo} minWidth={minWidth} /> : <SemDados />;
}

function Distribuicao({ pub }) {
  const { dica, mostrar, esconder } = useTooltip();
  const bc = porFaixa(pub), bm = Math.max(...bc, 1);
  return (
    <div className="dist" role="img" aria-label={`Empresas por faixa de nota: ${FAIXAS.map((f, i) => `${rotuloFaixa(f)}: ${bc[i]}`).join(', ')}`}>
      {FAIXAS.map((f, i) => (
        <div key={rotuloFaixa(f)} onMouseMove={(e) => mostrar(e, `Faixa ${rotuloFaixa(f)}`, [['Empresas', String(bc[i])]])} onMouseLeave={esconder}>
          <b>{bc[i]}</b>
          <i style={{ height: `${(bc[i] / bm) * 130 + 4}px` }} />
          <small className="sub">{rotuloFaixa(f)}</small>
        </div>
      ))}
      <ChartTooltip dica={dica} />
    </div>
  );
}

export default function PanoramaTab({ pub, aguardando }) {
  const notas = pub.map((d) => d.nota);
  const lider = pub[0];
  const trilhas = porTrilha(pub);
  const setores = porSetor(pub);
  return (
    <>
      <section className="kp" aria-label="Indicadores do ranking">
        <div className="card" style={{ '--a': '#14574b' }}><small>Nota média do ranking</small><b>{notas.length ? media(notas).toFixed(1).replace('.', ',') : '—'}</b></div>
        <div className="card" style={{ '--a': '#2f9b83' }}><small>Empresas publicadas</small><b>{pub.length}</b></div>
        <div className="card" style={{ '--a': '#c2570c' }}><small>Aguardando publicação</small><b>{aguardando}</b></div>
        <div className="card" style={{ '--a': '#d99a3d' }}><small>Líder do ranking</small><b className="lider" title={lider?.nome}>{lider ? lider.nome : '—'}</b></div>
      </section>
      <section className="grid2">
        <div className="card pad">
          <h2 className="h2" style={{ fontSize: 17 }}>Evolução da nota média</h2>
          <p className="sub">Média das notas publicadas até o fim de cada mês. Passe o mouse para ver o valor.</p>
          <div style={{ marginTop: 10 }}><Evolucao pub={pub} chave="nota" cor="#14574b" rotulo="Nota média" /></div>
        </div>
        <div className="card pad">
          <h2 className="h2" style={{ fontSize: 17 }}>Distribuição das notas</h2>
          <p className="sub">Quantidade de empresas por faixa de nota.</p>
          {pub.length ? <Distribuicao pub={pub} /> : <SemDados />}
        </div>
        <div className="card pad cc">
          <h2 className="h2" style={{ fontSize: 17 }}>Empresas por trilha</h2>
          <p className="sub">Somente as publicadas no ranking.</p>
          <div style={{ marginTop: 10 }}>
            {pub.length
              ? <BarChart labels={TRILHAS} values={trilhas} colors={TRILHAS.map((t) => COR_TRILHA[t])} max={Math.max(4, Math.ceil(Math.max(...trilhas) / 4) * 4)} ytitle="Empresas" xtitle="Trilha" label="Empresas" inteiro />
              : <SemDados />}
          </div>
        </div>
        <div className="card pad cc">
          <h2 className="h2" style={{ fontSize: 17 }}>Nota média por setor</h2>
          <p className="sub">Do maior para o menor.</p>
          <div style={{ marginTop: 10 }}>
            {setores.length
              ? <BarChart labels={setores.map((x) => x[0])} values={setores.map((x) => x[1])} colors={setores.map((_, i) => PALETA_SETOR[i % PALETA_SETOR.length])} max={100} ytitle="Nota média" xtitle="Setor" label="Nota média" />
              : <SemDados />}
          </div>
        </div>
        <div className="dims3">
          {PILARES.map(([nome, chave, cor]) => {
            const m = media(pub.map((d) => d[chave]).filter((v) => v != null));
            return (
              <div className="card pad" key={chave} data-pilar={chave}>
                <div className="dimh">
                  <div><h2 className="h2" style={{ fontSize: 17 }}>{nome}</h2><p className="sub">Média entre as publicadas</p></div>
                  <b style={{ color: cor }}>{m == null ? '—' : Math.round(m)}</b>
                </div>
                <div style={{ marginTop: 8 }}><Evolucao pub={pub} chave={chave} cor={cor} rotulo={nome} min={40} altura={190} minWidth={260} /></div>
              </div>
            );
          })}
        </div>
      </section>
    </>
  );
}
