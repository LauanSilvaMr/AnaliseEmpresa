/**
 * GUIA DE LEITURA — src/EvaluationCharts.jsx
 * Função: Gráficos e resumo por dimensão dos resultados recebidos.
 * Efeitos: Renderiza indicadores sem gravar registros nem recalcular a metodologia.
 * Manutenção: Cores, rótulos e apresentação; manter estados sem dados e não converter ausência em
 *   resultado real.
 * Mapa completo e limites: docs/GUIA-DO-CODIGO.md.
 */
import React from "react";
import { BarChart3, CalendarDays, Layers3 } from "lucide-react";
const colors = ["#0b2329", "#367c77", "#69a4a0", "#c3ddd8"];

function NoData() {
  return (
    <div className="evaluation-chart-empty">
      <BarChart3 size={28} />

      <strong>
        Nenhuma avaliação DISEC aprovada neste período
      </strong>

      <p>
        Os gráficos serão preenchidos automaticamente
        quando uma avaliação DISEC for concluída e
        aprovada pelo administrador.
      </p>
    </div>
  );
}

export function DimensionSummary({ evaluation }) {
  if (!evaluation?.count) return <NoData />;
  return (
    <div className="evaluation-dimensions">
      {evaluation.dimensions.map((d) => (
        <div className="dimension-row" key={d.name}>
          <span>
            {d.name}
            <small>{d.count} avaliação(ões)</small>
          </span>
          <div>
            <i style={{ width: (d.index ?? 0) + "%" }} />
          </div>
          <b>
            {d.index ?? "—"}
            {d.index !== null && <small>/100</small>}
          </b>
        </div>
      ))}
    </div>
  );
}
export default function EvaluationCharts({
  evaluation,
  period,
  onPeriodChange,
}) {
  const data = evaluation || { count: 0, points: [], bands: [], average: null };
  let stop = 0;
  const segments = data.bands.map((b, i) => {
    const from = stop;
    stop += data.count ? (b.count / data.count) * 100 : 0;
    return `${colors[i]} ${from}% ${stop}%`;
  });
  const background = data.count
    ? `conic-gradient(${segments.join(",")})`
    : "#e5eeec";
  return (
    <div className="charts-grid">
      <section className="card evolution-card">
        <div className="card-heading">
          <div>
            <h2>Resultados das avaliações</h2>
            <p>Última avaliação calculada de cada startup no período.</p>
          </div>
          <label className="select-button">
            <CalendarDays size={14} />
            <select
              aria-label="Período do gráfico"
              value={period}
              onChange={(e) => onPeriodChange(e.target.value)}
            >
              <option>Últimos 6 meses</option>
              <option>Últimos 12 meses</option>
            </select>
          </label>
        </div>
        {data.count ? (
          <>
            <div className="chart-summary">
              <strong>
                {data.average}
                <span>/100</span>
              </strong>
              <span>
                {data.count} avaliação(ões) com todos os critérios salvos
              </span>
            </div>
            <div
              className="evaluation-bars"
              role="list"
              aria-label="Índices recebidos das avaliações"
            >
              {data.points.map((p) => (
                <div
                  className="evaluation-bar-row"
                  key={p.analysisId}
                  role="listitem"
                >
                  <div>
                    <strong>{p.name}</strong>
                    <small>
                      {new Date(p.updatedAt).toLocaleDateString("pt-BR", {
                        timeZone: "America/Fortaleza",
                      })}{" "}
                      ·{" "}
                      {p.state === "PUBLICADA"
                        ? "Publicada"
                        : p.state === "CONCLUIDA"
                          ? "Concluída"
                          : "Em avaliação — provisória"}
                      {" · "}
                      {p.criteriaVersion} · {p.criteriaCount} critérios
                    </small>
                  </div>
                  <div className="evaluation-bar-track">
                    <i style={{ width: p.index + "%" }} />
                  </div>
                  <b>
                    {p.index}
                    <small>/100</small>
                  </b>
                </div>
              ))}
            </div>
            <div className="chart-footer">
              <span>Resultados salvos no banco</span>
              <span>Resultados provisórios identificados</span>
            </div>
          </>
        ) : (
          <NoData />
        )}
      </section>
      <section className="card maturity-card">
        <div className="card-heading">
          <div>
          <h2>Distribuição por trilha DISEC</h2>
          <p>Startups classificadas em Converter, Desenvolver, Conectar e Nutrir.</p>
          </div>
          <Layers3 size={18} />
        </div>
        {data.count ? (
          <>
            <div className="donut-area">
              <div
                className="donut"
                style={{ background }}
                role="img"
                aria-label={data.bands
                  .map((b) => `${b.name}: ${b.count}`)
                  .join("; ")}
              >
                <div>
                  <strong>{data.count}</strong>
                  <span>avaliações</span>
                </div>
              </div>
            </div>
            <div className="donut-legend">
              {data.bands.map((b, i) => (
                <div key={b.name}>
                  <span>
                    <i style={{ background: colors[i] }} />
                    {b.name}
                  </span>
                  <b>
                    {b.count}
                    <small>{b.percent}%</small>
                  </b>
                </div>
              ))}
            </div>
          </>
        ) : (
          <NoData />
        )}
      </section>
    </div>
  );
}
