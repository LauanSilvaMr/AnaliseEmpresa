/** Seções 05–07: adoção de produto, jornadas/retenção e experiência do usuário. */
import { Cartao, Kpi, Secao, Tabela } from './Base';
import { Barras, GraficoLinhas, Legenda, Rosca } from './Graficos';
import type { ContextoPainel } from './contexto';
import { curtoSistema, dec, duracao, nomeSistema, num, pct, somar } from './formato';

export function S05Produto({ c }: { c: ContextoPainel }) {
  const { snap } = c;
  const pe = snap.product_engagement;
  const feats = [...(snap.product_features ?? [])].sort((a, b) => b.uses - a.uses);
  const adocao = feats.length ? Math.round(somar(feats, (f) => f.adoption_percent) / feats.length) : null;
  const friccao = feats
    .flatMap((f) => [
      { recurso: f.feature, sistema: f.system, sinal: 'Cliques repetidos', n: f.repeated_clicks },
      { recurso: f.feature, sistema: f.system, sinal: 'Erros de interface', n: f.ui_errors },
    ])
    .filter((x) => x.n > 0)
    .sort((a, b) => b.n - a.n);
  return (
    <Secao id="s05" numero="05" area="product" titulo="Adoção de produto e fluxos" descricao="Adoção de recursos, caminhos de navegação e sinais de comportamento." natureza={{ texto: 'Medido' }} paineis={4}
      stats={[{ rotulo: 'DAU', valor: num(pe?.dau), nota: 'ativos/dia' }, { rotulo: 'WAU', valor: num(pe?.wau), nota: 'ativos/semana' }, { rotulo: 'MAU', valor: num(pe?.mau), nota: 'ativos/mês' }]}>
      <div className="smallstats">
        <Kpi rotulo="DAU" valor={num(pe?.dau)} nota="Ativos/dia" cor="#14574b" />
        <Kpi rotulo="WAU" valor={num(pe?.wau)} nota="Ativos/semana" cor="#2f9b83" />
        <Kpi rotulo="MAU" valor={num(pe?.mau)} nota="Ativos/mês" cor="#387fbe" />
        <Kpi rotulo="Adoção média" valor={adocao === null ? '—' : `${adocao}%`} nota={`Retorno ${pct(pe?.returning_rate_percent)}`} cor="#8170ba" />
      </div>
      <div className="row">
        <Cartao titulo="Frequência de uso por funcionalidade" col={6}>
          <Barras itens={feats.slice(0, 8).map((f) => ({ rotulo: `${f.feature} · ${curtoSistema(f.system)}`, valor: f.uses }))} />
        </Cartao>
        <Cartao titulo="Fluxos e caminhos de navegação" col={6} tipo="table">
          <Tabela
            linhas={[...(snap.navigation_flows ?? [])].sort((a, b) => b.value - a.value)}
            chave={(f, i) => f.source + f.target + i}
            colunas={[
              { titulo: 'Origem', valor: (f) => f.source },
              { titulo: 'Destino', valor: (f) => f.target },
              { titulo: 'Transições', num: true, valor: (f) => num(f.value) },
            ]}
          />
        </Cartao>
      </div>
      <div className="row">
        <Cartao titulo="Sinais heurísticos de fricção" col={6} tipo="table">
          <Tabela
            linhas={friccao}
            chave={(f, i) => f.recurso + f.sinal + i}
            vazio="Nenhum sinal de fricção registrado."
            colunas={[
              { titulo: 'Recurso', valor: (f) => `${f.recurso} · ${curtoSistema(f.sistema)}` },
              { titulo: 'Sinal', valor: (f) => f.sinal },
              { titulo: 'Ocorrências', num: true, valor: (f) => num(f.n) },
            ]}
          />
        </Cartao>
        <Cartao titulo="Recursos pouco utilizados" col={6}>
          <Barras itens={(pe?.least_used_features ?? []).map((f) => ({ rotulo: `${f.feature} · ${curtoSistema(f.system)}`, valor: f.uses }))} vazio="Nenhum recurso com baixa adoção identificado." />
        </Cartao>
      </div>
    </Secao>
  );
}

export function S06Jornadas({ c }: { c: ContextoPainel }) {
  const { snap } = c;
  const etapas = snap.funnel_steps ?? [];
  const coortes = snap.cohort_retention ?? [];
  const conv = etapas.length > 1 && etapas[0].sessions ? Math.round((etapas.at(-1)!.sessions / etapas[0].sessions) * 100) : null;
  const val = (v: number | null) => (v === null ? 0 : v);
  return (
    <Secao id="s06" numero="06" area="product" titulo="Jornadas, conversão e retenção" descricao="Conversão por etapa, tempo mediano e retenção por coorte." natureza={{ texto: 'Medido · abandono estimado', alerta: true }} paineis={4}
      stats={[{ rotulo: 'Etapas do funil', valor: num(etapas.length), nota: 'jornada monitorada' }, { rotulo: 'Conversão total', valor: conv === null ? '—' : `${conv}%`, nota: etapas.length ? `${etapas[0].label} → ${etapas.at(-1)!.label}` : 'sem dados' }, { rotulo: 'Coortes', valor: num(coortes.length), nota: 'retenção D1/D7/D30' }]}>
      <div className="row">
        <Cartao titulo="Funil de maturidade e portal" sub="sessões por etapa" col={12} tipo="chart">
          <GraficoLinhas rotulos={etapas.map((e) => e.label)} series={[{ n: 'Sessões', c: '#14574b', v: etapas.map((e) => e.sessions) }]} altura={210} pontos valores aria="Funil por etapa" />
          <Legenda itens={[['#14574b', 'Sessões por etapa']]}>{conv !== null && <span className="muted">Conversão {etapas[0].label} → {etapas.at(-1)!.label}: <b>{conv}%</b></span>}</Legenda>
        </Cartao>
        <Cartao titulo="Conversão, abandono e tempo mediano por etapa" col={12} tipo="table">
          <Tabela
            linhas={etapas}
            chave={(e) => e.step_id}
            colunas={[
              { titulo: 'Etapa', valor: (e) => e.label },
              { titulo: 'Sessões', num: true, valor: (e) => num(e.sessions) },
              { titulo: 'Empresas', num: true, valor: (e) => num(e.unique_companies) },
              { titulo: 'Conv.', num: true, valor: (e) => pct(e.conversion_from_prev_percent) },
              { titulo: 'Abandono est.', num: true, valor: (e) => num(e.abandon_estimated) },
              { titulo: 'Mediana', valor: (e) => duracao(e.median_seconds) },
            ]}
          />
        </Cartao>
      </div>
      <div className="row">
        <Cartao titulo="Curva de retenção por coorte" col={6} tipo="chart">
          <GraficoLinhas rotulos={coortes.map((r) => r.cohort)} series={[{ n: 'Retenção D1', c: '#2f9b83', v: coortes.map((r) => val(r.d1_percent)) }, { n: 'Retenção D7', c: '#387fbe', v: coortes.map((r) => val(r.d7_percent)) }, { n: 'Retenção D30', c: '#8170ba', v: coortes.map((r) => val(r.d30_percent)) }]} altura={180} unidade="%" area="nenhuma" pontos aria="Retenção por coorte" />
          <Legenda itens={[['#2f9b83', 'Retenção D1'], ['#387fbe', 'Retenção D7'], ['#8170ba', 'Retenção D30']]}><span className="muted">Coortes ainda sem janela completa aparecem como 0.</span></Legenda>
        </Cartao>
        <Cartao titulo="Matriz de coortes e retenção" col={6} tipo="table">
          <Tabela
            linhas={coortes}
            chave={(r) => r.cohort}
            colunas={[
              { titulo: 'Coorte', valor: (r) => r.cohort },
              { titulo: 'Sessões', num: true, valor: (r) => num(r.sessions) },
              { titulo: 'D1', num: true, valor: (r) => pct(r.d1_percent) },
              { titulo: 'D7', num: true, valor: (r) => pct(r.d7_percent) },
              { titulo: 'D30', num: true, valor: (r) => pct(r.d30_percent) },
            ]}
          />
        </Cartao>
      </div>
    </Secao>
  );
}

/** Faixas oficiais do Core Web Vitals para LCP (ms). */
const faixaLcp = (ms: number) => (ms <= 2500 ? 0 : ms <= 4000 ? 1 : 2);

export function S07Experiencia({ c }: { c: ContextoPainel }) {
  const { snap } = c;
  const ux = snap.ux_vitals;
  const carga = ux?.load_by_system ?? [];
  const faixas = [0, 0, 0];
  for (const s of carga) if (s.avg_lcp_ms > 0) faixas[faixaLcp(s.avg_lcp_ms)]++;
  const avaliados = faixas[0] + faixas[1] + faixas[2];
  return (
    <Secao id="s07" numero="07" area="product" titulo="Experiência do usuário e Web Vitals" descricao="Indicadores coletados no navegador; não substituem Web Vitals de campo do CrUX." natureza={{ texto: 'Aproximado', alerta: true }} paineis={4}
      stats={[{ rotulo: 'LCP médio', valor: ux?.lcp_ms == null ? '—' : `${dec(ux.lcp_ms / 1000, 1)} s`, nota: 'maior conteúdo visível' }, { rotulo: 'INP médio', valor: ux?.inp_ms == null ? '—' : `${num(ux.inp_ms)} ms`, nota: 'resposta à interação' }, { rotulo: 'CLS médio', valor: ux?.cls == null ? '—' : dec(ux.cls, 2), nota: 'estabilidade visual' }]}>
      <div className="kpis">
        <Kpi rotulo="LCP médio" valor={ux?.lcp_ms == null ? '—' : `${dec(ux.lcp_ms / 1000, 1)} s`} nota={ux?.lcp_ms == null ? 'Sem medição' : 'Coletado no navegador'} cor="#14574b" />
        <Kpi rotulo="INP médio" valor={ux?.inp_ms == null ? '—' : `${num(ux.inp_ms)} ms`} nota={ux?.inp_ms == null ? 'Sem medição' : 'Coletado no navegador'} cor="#2f9b83" />
        <Kpi rotulo="CLS médio" valor={ux?.cls == null ? '—' : dec(ux.cls, 2)} nota={ux?.cls == null ? 'Sem medição' : 'Coletado no navegador'} cor="#387fbe" />
        <Kpi rotulo="Rolagem média" valor={pct(ux?.scroll_avg_percent)} nota="Agregada" cor="#8170ba" />
        <Kpi rotulo="Exceções JS" valor={num(ux?.js_exceptions)} nota="Eventos" cor="#d99a3d" />
        <Kpi rotulo="Cliques repetidos" valor={num(ux?.repeated_clicks_signals)} nota="Sinais" cor="#d35d60" />
        <Kpi rotulo="Erros UI/form" valor={num(ux?.form_validation_errors)} nota="Validação" cor="#69a4a0" />
      </div>
      <div className="row">
        <Cartao titulo="Faixas de LCP por sistema" col={3} tipo="dist">
          <div className="vitals">
            <Rosca centro={avaliados || '—'} fatias={[{ rotulo: 'Boa (≤ 2,5 s)', valor: faixas[0], cor: '#14574b' }, { rotulo: 'Atenção (≤ 4 s)', valor: faixas[1], cor: '#d99a3d' }, { rotulo: 'Crítica (> 4 s)', valor: faixas[2], cor: '#d35d60' }]}>
              <p className="muted">{avaliados ? `${avaliados} sistema(s) com medição` : 'Nenhum sistema com LCP medido'}</p>
            </Rosca>
          </div>
        </Cartao>
        <Cartao titulo="Distribuição de rolagem" col={3}>
          <Barras itens={(ux?.scroll_buckets ?? []).map((b) => ({ rotulo: b.range, valor: b.events }))} />
        </Cartao>
        <Cartao titulo="LCP e INP por sistema" col={3} tipo="table">
          <Tabela
            linhas={carga}
            chave={(s) => s.system}
            colunas={[
              { titulo: 'Sistema', valor: (s) => curtoSistema(s.system) },
              { titulo: 'LCP ms', num: true, valor: (s) => num(Math.round(s.avg_lcp_ms)) },
              { titulo: 'INP ms', num: true, valor: (s) => num(Math.round(s.avg_inp_ms)) },
            ]}
          />
        </Cartao>
        <Cartao titulo="Mapa agregado de atenção e fricção" col={3} tipo="table">
          <Tabela
            linhas={ux?.attention_by_page ?? []}
            chave={(p) => p.system + p.page_id}
            colunas={[
              { titulo: 'Rota', valor: (p) => <span title={nomeSistema(p.system)}>{p.page_id}</span> },
              { titulo: 'Rolagem', num: true, valor: (p) => pct(p.avg_scroll_percent) },
              { titulo: 'Fricção', num: true, valor: (p) => num(p.friction_signals) },
            ]}
          />
        </Cartao>
      </div>
    </Secao>
  );
}
