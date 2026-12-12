/** Aba "Visão analítica & funil": diagnósticos registrados, indicadores, evolução e funil. */
import type { ContextoDiag } from './contexto';
import { GraficoLinhas, Kpi, Pilha, Vazio } from './Graficos';
import { GtsSecao, PorTrilha } from './Captacao';
import { ETAPAS, num, pct, rotuloMomento, variacao } from './formato';

function Delta({ v }: { v: number | null }) {
  if (v == null) return null;
  return <span style={{ color: v >= 0 ? '#047857' : '#B45309', fontWeight: 700 }}> {v >= 0 ? '▲' : '▼'} {Math.abs(v)}%</span>;
}

export function VisaoAnalitica({ c }: { c: ContextoDiag }) {
  const a = c.analitica;
  const m = a?.metricas ?? {};
  const ant = a?.comparacao?.metricas ?? null;
  const funil = Array.isArray(a?.funil) ? a!.funil : [];
  const picos = Array.isArray(a?.picos) ? a!.picos : [];
  const opps = a?.oportunidades ?? {};

  const iniciados = Number(m.iniciados ?? 0), concluidos = Number(m.concluidos ?? 0), incompletos = Number(m.incompletos ?? Math.max(0, iniciados - concluidos));

  // Evolução: sessões com presença por hora (até 2 dias) ou por dia.
  const porDia = picos.length > 1 && Date.parse(picos.at(-1)!.momento) - Date.parse(picos[0].momento) > 2 * 86400e3;
  const rotPicos = picos.map((p) => rotuloMomento(p.momento, porDia));

  const entradas = funil.map((f) => Number(f.entradas) || 0);
  const quedas = funil.slice(0, -1).map((f, i) => ({ i, d: (Number(f.entradas) || 0) - (Number(funil[i + 1].entradas) || 0) })).sort((x, y) => y.d - x.d)[0];
  const retencao = entradas[0] ? pct(entradas.at(-1) ?? 0, entradas[0]) : 0;

  const totOpp = Object.values(opps).reduce((s, v) => s + (Number(v) || 0), 0);
  // Resultado médio: só diagnósticos concluídos com pontuação do servidor.
  const pontuadas = c.linhas.filter((l) => l.concluido && l.p);
  const resMedio = pontuadas.length ? Math.round(pontuadas.reduce((s, l) => s + (Number(l.p!.percentual) || 0), 0) / pontuadas.length) : null;
  const abandonosNovos = c.alertas.filter((x) => x.alert_type === 'ABANDONO_DETECTADO' && x.status === 'NOVO').length;
  const alertasNovos = c.alertas.filter((x) => x.status === 'NOVO').length;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      {/* Diagnósticos registrados por trilha, no topo (antes dos indicadores). */}
      {a && <PorTrilha c={c} />}

      {!a ? (
        <Vazio>{c.carregando ? 'Carregando a analítica do Sistema Filho…' : 'Analítica indisponível no momento.'}</Vazio>
      ) : (
        <>
          <section className="bento" aria-label="Indicadores">
            <div className="hero span-2" style={{ gridColumn: 'span 2', gridRow: 'span 2' }}>
              <div>
                <div className="l">TAXA DE CONCLUSÃO</div>
                <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, marginTop: 4 }}>
                  <span className="v">{m.taxa_conclusao == null ? '—' : `${num(m.taxa_conclusao)}%`}</span>
                  <span className="m" style={{ fontSize: 14 }}>{num(concluidos)} de {num(iniciados)} diagnósticos</span>
                </div>
              </div>
              <div>
                <Pilha partes={[{ rotulo: 'Concluídos', valor: concluidos, cor: '#7FD4BD', tinta: '#0E3A34' }, { rotulo: 'Incompletos', valor: incompletos, cor: '#D97706' }]} />
                <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 8 }} className="m"><span>Concluídos {num(concluidos)}</span><span>Incompletos {num(incompletos)}</span></div>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, borderTop: '1px solid #1F4D45', paddingTop: 14 }}>
                <div><div className="m">Taxa de desistência</div><div style={{ fontSize: 22, fontWeight: 700 }}>{m.taxa_desistencia == null ? '—' : `${num(m.taxa_desistencia)}%`}</div></div>
                <div><div className="m">Oportunidades</div><div style={{ fontSize: 22, fontWeight: 700 }}>{num(m.oportunidades ?? totOpp)}</div></div>
              </div>
            </div>
            <Kpi rotulo="Diagnósticos iniciados" valor={num(iniciados)} sub={<>No período e filtros<Delta v={variacao(iniciados, ant?.iniciados)} /></>} cor="#059669" />
            <Kpi rotulo="Diagnósticos concluídos" valor={num(concluidos)} sub={<>{num(incompletos)} incompleto(s)<Delta v={variacao(concluidos, ant?.concluidos)} /></>} cor="#7C3AED" />
            <Kpi rotulo="Resultado médio" valor={resMedio == null ? '—' : `${resMedio}%`} sub="entre os concluídos" cor="#0284C7" />
            <Kpi rotulo="Tempo ativo" valor={m.tempo_medio == null ? '—' : `${num(m.tempo_medio, 0)} s`} sub={`Média · mediana ${m.tempo_mediano == null ? '—' : num(m.tempo_mediano, 0) + ' s'}`} cor="#D97706" />
            <div className="kpi span-2" style={{ '--k': '#DB2777', gridColumn: 'span 4' } as React.CSSProperties}>
              <span className="l">Tráfego e presença</span>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4,1fr)', gap: 8 }}>
                {([['Online agora', m.online], ['Pedidos de contato', m.contatos], ['Abandonos detectados', abandonosNovos], ['Alertas novos', alertasNovos]] as Array<[string, number | null | undefined]>).map(([l, v]) => (
                  <div key={l}><div style={{ fontSize: 26, fontWeight: 800 }}>{num(v)}</div><div className="s">{l}</div></div>
                ))}
              </div>
            </div>
          </section>

          <section className="card" aria-label="Evolução">
            <div className="between">
              <div><h2>Evolução {porDia ? 'diária' : 'por hora'}</h2><p className="sub">Sessões com presença registrada no formulário. Passe o mouse, toque no gráfico ou use as setas do teclado para consultar os valores.</p></div>
              <span className="chip g">DADOS DO SERVIDOR</span>
            </div>
            {picos.length ? (
              <GraficoLinhas rotulos={rotPicos} series={[{ chave: 'ses', rotulo: 'Sessões', cor: '#059669', valores: picos.map((p) => Number(p.sessoes) || 0) }]} aria="Evolução de sessões no período" />
            ) : <Vazio>Nenhuma sessão com presença registrada neste período.</Vazio>}
          </section>

          <section className="card" aria-label="Funil">
            <div className="between">
              <div><h2>Funil do diagnóstico</h2><p className="sub">Sessões que chegaram a cada etapa e quantas pararam nela.</p></div>
              <div className="row">
                <span className="chip g">Retenção total {retencao}%</span>
                {quedas && quedas.d > 0 && entradas[0] > 0 && <span className="chip a">Maior queda: etapa {quedas.i + 1} → {quedas.i + 2} (−{pct(quedas.d, entradas[0])}%)</span>}
              </div>
            </div>
            {funil.length && entradas.some(Boolean) ? (
              <>
                <GraficoLinhas
                  rotulos={funil.map((f) => `${f.etapa}. ${ETAPAS[f.etapa - 1] ?? ''}`)}
                  series={[
                    { chave: 'ent', rotulo: 'Sessões que chegaram', cor: '#059669', valores: entradas },
                    { chave: 'ab', rotulo: 'Pararam nesta etapa', cor: '#E5484D', valores: funil.map((f) => Number(f.abandonos) || 0) },
                  ]}
                  altura={190} totais={false} preenchimento={0.14} ticksX={5} aria="Sessões que chegaram a cada etapa do diagnóstico"
                  tituloDica={(i) => `Etapa ${funil[i].etapa} · ${ETAPAS[funil[i].etapa - 1] ?? ''}`}
                  extraDica={(i) => (
                    <div style={{ marginTop: 6, paddingTop: 6, borderTop: '1px solid #1F4D45', color: '#8FDCC6', fontWeight: 600 }}>
                      {pct(entradas[i], entradas[0])}% de quem começou{i ? ` · ${pct(entradas[i], entradas[i - 1])}% da etapa anterior` : ''}
                      {funil[i].media != null && <> · {num(funil[i].media, 0)} s ativos em média</>}
                    </div>
                  )}
                />
                <div className="fnstrip">
                  {funil.slice(1).map((f, i) => {
                    const perdidos = entradas[i] - entradas[i + 1];
                    return (
                      <div className="fns" key={f.etapa}>
                        <span>Etapa {funil[i].etapa} → {f.etapa}</span>
                        <b>{pct(entradas[i + 1], entradas[i])}%</b>
                        <small>seguiram{perdidos > 0 ? ` · ▼ ${perdidos} ${perdidos > 1 ? 'saíram' : 'saiu'}` : ' · sem perdas'}</small>
                      </div>
                    );
                  })}
                </div>
              </>
            ) : <Vazio>Nenhuma sessão chegou ao funil com estes filtros.</Vazio>}
          </section>

          <GtsSecao c={c} />
        </>
      )}
    </div>
  );
}
