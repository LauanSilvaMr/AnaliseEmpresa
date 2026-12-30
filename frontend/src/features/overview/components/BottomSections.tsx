import { abrirPainel } from '../host';
import { FAIXAS_INDICE } from '../model';
import type { modeloAtividades, modeloFunil, modeloMapaFaixas, modeloRanking } from '../model';

const Vazio = ({ texto }: { texto: string }) => (
  <p role="note" className="sub" style={{ padding: 22, textAlign: 'center', border: '1px dashed #d3e0db', borderRadius: 14 }}>
    {texto}
  </p>
);

const Leitura = ({ texto }: { texto: string }) => (
  <p style={{ margin: 'auto 0 0', fontSize: 13, lineHeight: 1.5, color: '#4a625d', paddingTop: 10, borderTop: '1px solid #e8efec' }}>
    <b style={{ color: '#0d2925' }}>Leitura:</b> {texto.charAt(0).toLowerCase() + texto.slice(1)}
  </p>
);

/* ------------------------------------------------------------------ Destaques do ranking */

export function RankingHighlights({ ranking }: { ranking: ReturnType<typeof modeloRanking> }) {
  return (
    <section className="card" aria-labelledby="destaques" style={{ flex: '1.7 1 520px' }}>
      <div className="hd">
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <h2 id="destaques" className="h2">
            Destaques do ranking
          </h2>
          <p className="sub">Índice atual e variação em 6 meses</p>
        </div>
        <a
          href="#ranking-geral"
          onClick={(e) => {
            if (!window.adtisMostrarPainel) return;
            e.preventDefault();
            abrirPainel('ranking');
          }}
          style={{ fontSize: 13, fontWeight: 700 }}
        >
          Ver ranking completo →
        </a>
      </div>
      {ranking.length === 0 ? (
        <Vazio texto="Nenhuma startup publicada no ranking ainda." />
      ) : (
        <div style={{ overflowX: 'auto', flex: 1, display: 'flex', flexDirection: 'column' }}>
          <div role="table" aria-labelledby="destaques" style={{ minWidth: 520, display: 'flex', flexDirection: 'column', gap: 2, flex: 1 }}>
            <div role="row" className="rk" style={{ fontSize: 12, fontWeight: 700, letterSpacing: '.06em', color: '#4a625d', paddingTop: 2, paddingBottom: 6 }}>
              <span role="columnheader">#</span>
              <span role="columnheader">STARTUP</span>
              <span role="columnheader">ÍNDICE</span>
              <span role="columnheader">6 MESES</span>
              <span role="columnheader">TRILHA</span>
            </div>
            {ranking.map((r) => (
              <div role="row" className="rk" key={r.chave}>
                <b role="cell">{r.pos}</b>
                <span role="cell" style={{ fontWeight: 600 }}>
                  {r.nome}
                </span>
                <span role="cell" style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <span className="bar" style={{ flex: 1 }}>
                    <i style={{ width: `${r.indice}%` }} />
                  </span>
                  <b>{r.indice}</b>
                </span>
                <span role="cell" style={{ fontWeight: 700, color: r.positiva ? '#14574b' : '#94560f' }}>
                  {r.variacao}
                </span>
                <span role="cell" className="pill" style={{ background: `${r.trilhaCor}33`, color: '#0d2925', justifySelf: 'start' }}>
                  {r.trilha}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}

/* ------------------------------------------------------------------ Conversão e tempo por etapa */

function Anel({ pct, cor, rotulo }: { pct: number; cor: string; rotulo: string }) {
  return (
    <svg viewBox="0 0 90 90" width="92" height="92" role="img" aria-label={rotulo}>
      <g fill="none" strokeWidth="10" strokeLinecap="round" transform="rotate(-90 45 45)">
        <circle cx="45" cy="45" r="36" stroke="#e8f0ed" />
        <circle cx="45" cy="45" r="36" stroke={cor} pathLength={100} strokeDasharray={`${pct} 100`} />
      </g>
      <text x="45" y="50" textAnchor="middle" fontSize="17" fontWeight="800" fill="#0d2925">
        {pct}%
      </text>
    </svg>
  );
}

export function StageFunnel({ funil }: { funil: ReturnType<typeof modeloFunil> }) {
  return (
    <section className="card" aria-labelledby="funil" style={{ flex: '1 1 340px' }}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
        <h2 id="funil" className="h2">
          Conversão e tempo por etapa
        </h2>
        <p className="sub">Quantas startups avançam e quanto tempo levam</p>
      </div>
      {!funil ? (
        <Vazio texto="Ainda não há análises suficientes para medir a conversão por etapa." />
      ) : (
        <>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, flexWrap: 'wrap' }}>
            <span className="kpi" style={{ fontSize: 44, color: '#14574b' }}>
              {funil.conversao}%
            </span>
            <span className="sub">
              chegam à publicação ({funil.inicio} → {funil.fim})
            </span>
          </div>
          <div aria-hidden="true" style={{ display: 'flex', gap: 4, height: 12 }}>
            {funil.segmentos.map((s, i) => (
              <span key={i} style={{ flex: s.n, background: s.cor, borderRadius: 6 }} />
            ))}
          </div>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', justifyContent: 'space-between' }}>
            {funil.linhas.map((l) => (
              <div key={l.id} style={{ flex: '1 1 90px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8, textAlign: 'center' }}>
                <Anel pct={l.pct} cor={l.cor} rotulo={`${l.nome}: ${l.pct}% avançam`} />
                <span style={{ fontSize: 14, fontWeight: 700 }}>{l.nome}</span>
                <span className="sub">
                  {l.avancaram} de {l.entraram} avançam
                </span>
                <span className="pill" style={l.gargalo ? { background: '#fbead5', color: '#7a4a0c' } : { background: '#eef3f1', color: '#3d5853' }}>
                  {l.dias}
                </span>
              </div>
            ))}
          </div>
          <Leitura texto={funil.leitura} />
        </>
      )}
    </section>
  );
}

/* ------------------------------------------------------------------ Trilha por faixa de índice */

export function TrailHeatmap({ mapa }: { mapa: ReturnType<typeof modeloMapaFaixas> }) {
  const celula = { borderRadius: 10, padding: '13px 0' };
  return (
    <section className="card" aria-labelledby="heat" style={{ flex: '1 1 min(340px, 100%)', minWidth: 0, maxWidth: '100%', boxSizing: 'border-box' }}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
        <h2 id="heat" className="h2">
          Trilha por faixa de índice
        </h2>
        <p className="sub">Onde as {mapa.total} startups estão concentradas</p>
      </div>
      {mapa.linhas.length === 0 ? (
        <Vazio texto="Nenhuma trilha publicada ainda." />
      ) : (
        <div style={{ overflowX: 'auto', maxWidth: '100%' }}>
        <div
          role="table"
          aria-labelledby="heat"
          style={{ display: 'grid', gridTemplateColumns: '96px repeat(4,1fr) 34px', gap: 6, alignItems: 'center', fontSize: 12, fontWeight: 600, color: '#4a625d', textAlign: 'center', minWidth: 260 }}
        >
          <span />
          {FAIXAS_INDICE.map((f) => (
            <span key={f} role="columnheader">
              {f}
            </span>
          ))}
          <span role="columnheader" aria-label="Total">
            Σ
          </span>
          {mapa.linhas.map((l) => (
            <div key={l.id} role="row" style={{ display: 'contents' }}>
              <span role="rowheader" style={{ textAlign: 'left', color: '#0d2925', fontSize: 13 }}>
                {l.nome}
              </span>
              {l.celulas.map((c, i) => (
                <span key={i} role="cell" style={{ ...celula, background: c.bg, color: c.fg, fontWeight: c.forte ? 800 : undefined }}>
                  {c.v}
                </span>
              ))}
              <b role="cell" style={{ color: '#0d2925' }}>
                {l.total}
              </b>
            </div>
          ))}
          <div role="row" style={{ display: 'contents' }}>
            <span role="rowheader" style={{ textAlign: 'left' }}>
              Total
            </span>
            {mapa.colunas.map((v, i) => (
              <b key={i} role="cell" style={{ color: '#0d2925' }}>
                {v}
              </b>
            ))}
            <b role="cell" style={{ color: '#0d2925' }}>
              {mapa.total}
            </b>
          </div>
        </div>
        </div>
      )}
      <Leitura texto={mapa.leitura} />
    </section>
  );
}

/* ------------------------------------------------------------------ Atividade recente */

export function RecentActivity({ atividades }: { atividades: ReturnType<typeof modeloAtividades> }) {
  return (
    <section className="card" aria-labelledby="atividade" style={{ flex: '1.3 1 min(420px, 100%)', minWidth: 0, maxWidth: '100%', boxSizing: 'border-box' }}>
      <div className="hd" style={{ alignItems: 'center' }}>
        <h2 id="atividade" className="h2">
          Atividade recente
        </h2>
        <span className="sub">últimos eventos</span>
      </div>
      {atividades.length === 0 ? (
        <Vazio texto="Nenhum evento registrado ainda." />
      ) : (
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 14 }}>
          {atividades.map((a) => (
            <div className="ev" key={a.chave}>
              <span className="dot" style={{ background: a.alerta ? '#c98a2b' : '#14574b', boxShadow: `0 0 0 4px ${a.alerta ? '#fbead5' : '#dff1ea'}` }} />
              <div style={{ flex: 1 }}>
                <b>{a.titulo}</b>
                <span>{a.detalhe}</span>
              </div>
              <span className="pill" style={{ background: '#eef3f1', color: '#3d5853', alignSelf: 'flex-start' }}>
                {a.quando}
              </span>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
