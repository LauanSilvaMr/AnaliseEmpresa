import { useState } from 'react';
import type { EChartsOption } from 'echarts';
import { AlertTriangle } from 'lucide-react';
import type { OverviewSnapshot } from '../../../../shared/analyticsTypes';
import { EChartPanel } from '../EChartPanel';
import { formatDuration, formatSystemName } from '../../utils/formatters';

export function ProductAnalyticsView({
  snapshot,
  onSeedPrototype,
}: {
  snapshot: OverviewSnapshot;
  onSeedPrototype: () => void;
}) {
  const featuresOption: EChartsOption = {
    tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
    grid: { left: 150, right: 24, top: 18, bottom: 28 },
    xAxis: {
      type: 'value',
      splitLine: { lineStyle: { color: '#E1EAE6', type: 'dashed' } },
      axisLabel: { color: '#4A6560', fontSize: 11, fontFamily: 'JetBrains Mono' },
    },
    yAxis: {
      type: 'category',
      data: snapshot.product_features.slice(0, 8).map((f) => f.feature),
      axisLabel: { color: '#0D2925', fontSize: 11 },
    },
    series: [
      {
        name: 'Usos',
        type: 'bar',
        barMaxWidth: 18,
        data: snapshot.product_features.slice(0, 8).map((f) => f.uses),
        itemStyle: { color: '#14574B' },
      },
      {
        name: 'Sessões Únicas',
        type: 'bar',
        barMaxWidth: 18,
        data: snapshot.product_features.slice(0, 8).map((f) => f.unique_sessions),
        itemStyle: { color: '#2F9B83' },
      },
    ],
  };

  const navFlows = [
    { from: '/empresas/listagem', to: '/empresas/ranking', count: snapshot.recent_events.filter((e) => e.system === 'adtis_principal').length },
    { from: '/formularios/maturidade-etapa-1', to: '/formularios/maturidade-etapa-2', count: snapshot.funnel_steps[3]?.sessions || 0 },
    { from: '/formularios/envio-concluido', to: '/calculos/resultado-trl', count: snapshot.funnel_steps[5]?.sessions || 0 },
    { from: '/portal/login', to: '/portal/resultados-liberados', count: snapshot.funnel_steps[6]?.sessions || 0 },
  ];

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-lg font-bold text-[#0D2925]">05. Analytics de Produto (Prioridade 2)</h2>
        <p className="text-xs text-[#4A6560]">
          Uso de funcionalidades, adoção por sistema, fluxos de navegação e sinais heurísticos de fricção (cliques repetidos não implicam defeito confirmado sem investigação)
        </p>
      </div>

      <EChartPanel
        title="Frequência de Uso por Funcionalidade"
        subtitle="Comparativo entre volume de acionamentos e sessões únicas"
        option={featuresOption}
        height={280}
        isEmpty={snapshot.product_features.length === 0}
        onEmptyAction={onSeedPrototype}
        emptyActionLabel="Ativar Protótipo (3 Sistemas)"
        tableColumns={[
          { key: 'feature', label: 'Funcionalidade', align: 'left' },
          { key: 'system', label: 'Sistema', align: 'left' },
          { key: 'uses', label: 'Usos', align: 'right' },
          { key: 'unique_sessions', label: 'Sessões', align: 'right' },
          { key: 'adoption_percent', label: 'Adoção (%)', align: 'right' },
        ]}
        tableRows={snapshot.product_features}
        csvFilename="adtis-v4-produto-funcionalidades.csv"
        ariaSummary="Gráfico de barras de uso de funcionalidades."
      />

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <section className="bg-white border border-[#E1EAE6] rounded-lg p-5 space-y-3">
          <h3 className="text-[15px] font-semibold text-[#0D2925]">Sinais Heurísticos e Adoção</h3>
          <div className="overflow-x-auto border border-[#E1EAE6] rounded-md">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="bg-[#F1F5F3] text-[#0D2925]">
                <tr>
                  <th className="py-2 px-3 font-semibold border-b border-[#E1EAE6]">Recurso</th>
                  <th className="py-2 px-3 font-semibold border-b border-[#E1EAE6]">Sistema</th>
                  <th className="py-2 px-3 font-semibold border-b border-[#E1EAE6] text-right">Adoção</th>
                  <th className="py-2 px-3 font-semibold border-b border-[#E1EAE6] text-right">Cliques Rep.</th>
                  <th className="py-2 px-3 font-semibold border-b border-[#E1EAE6] text-right">Erros UI</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E1EAE6]">
                {snapshot.product_features.map((f) => (
                  <tr key={`${f.system}-${f.feature}`} className="hover:bg-[#F1F5F3]/60">
                    <td className="py-2 px-3 font-mono text-[11px]">{f.feature}</td>
                    <td className="py-2 px-3 text-[#4A6560]">{formatSystemName(f.system)}</td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums">{f.adoption_percent}%</td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums">{f.repeated_clicks}</td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums text-[#B91C1C]">{f.ui_errors}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="bg-white border border-[#E1EAE6] rounded-lg p-5 space-y-3">
          <h3 className="text-[15px] font-semibold text-[#0D2925]">Caminhos e Transições Frequentes</h3>
          <div className="divide-y divide-[#E1EAE6] border border-[#E1EAE6] rounded-md">
            {navFlows.map((flow, idx) => (
              <div key={idx} className="p-3 flex items-center justify-between gap-3 text-xs">
                <div className="font-mono text-[11px] text-[#0D2925] truncate">
                  {flow.from} <span className="text-[#2F9B83]">→</span> {flow.to}
                </div>
                <span className="font-mono tabular-nums font-semibold text-[#14574B] shrink-0">
                  {flow.count} transições
                </span>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}

export function FunnelsRetentionView({
  snapshot,
  onSeedPrototype,
}: {
  snapshot: OverviewSnapshot;
  onSeedPrototype: () => void;
}) {
  const [unitMode, setUnitMode] = useState<'sessions' | 'unique_companies'>('sessions');

  const funnelOption: EChartsOption = {
    tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
    grid: { left: 195, right: 32, top: 20, bottom: 28 },
    xAxis: {
      type: 'value',
      splitLine: { lineStyle: { color: '#E1EAE6', type: 'dashed' } },
      axisLabel: { color: '#4A6560', fontSize: 11, fontFamily: 'JetBrains Mono' },
    },
    yAxis: {
      type: 'category',
      inverse: true,
      data: snapshot.funnel_steps.map((s) => s.label),
      axisLabel: { color: '#0D2925', fontSize: 11 },
    },
    series: [
      {
        name: unitMode === 'sessions' ? 'Sessões' : 'Empresas Únicas',
        type: 'bar',
        barMaxWidth: 22,
        data: snapshot.funnel_steps.map((s) => s[unitMode]),
        itemStyle: { color: '#14574B' },
      },
    ],
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-[#0D2925]">06. Funis, Jornadas e Retenção</h2>
          <p className="text-xs text-[#4A6560]">
            Denominadores explícitos · Distinção entre contagem por sessões e empresas únicas vinculadas
          </p>
        </div>
        <div className="flex items-center bg-white border border-[#E1EAE6] rounded-md p-0.5">
          <button
            type="button"
            onClick={() => setUnitMode('sessions')}
            className={`px-3 py-1.5 text-xs font-medium rounded ${
              unitMode === 'sessions' ? 'bg-[#14574B] text-white' : 'text-[#4A6560]'
            }`}
          >
            Por Sessões
          </button>
          <button
            type="button"
            onClick={() => setUnitMode('unique_companies')}
            className={`px-3 py-1.5 text-xs font-medium rounded ${
              unitMode === 'unique_companies' ? 'bg-[#14574B] text-white' : 'text-[#4A6560]'
            }`}
          >
            Por Empresas Únicas
          </button>
        </div>
      </div>

      <EChartPanel
        title="Funil Completo de Maturidade e Portal"
        subtitle="Visita → Abertura → Início → Avanço → Conclusão → Cálculo → Acesso Portal Empresa"
        option={funnelOption}
        height={300}
        isEmpty={snapshot.funnel_steps.every((s) => s.sessions === 0)}
        onEmptyAction={onSeedPrototype}
        emptyActionLabel="Ativar Protótipo (3 Sistemas)"
        tableColumns={[
          { key: 'label', label: 'Etapa', align: 'left' },
          { key: 'sessions', label: 'Sessões', align: 'right' },
          { key: 'unique_companies', label: 'Empresas Únicas', align: 'right' },
          { key: 'conversion_from_prev_percent', label: 'Conversão Etapa (%)', align: 'right' },
        ]}
        tableRows={snapshot.funnel_steps}
        csvFilename="adtis-v4-funil.csv"
        ariaSummary="Gráfico de funil das etapas de formulário e portal empresa."
      />

      <section className="bg-white border border-[#E1EAE6] rounded-lg p-5 space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-[15px] font-semibold text-[#0D2925]">Tabela de Conversão e Tempo Mediano</h3>
            <p className="text-xs text-[#4A6560]">Abandono estimado após 15 minutos sem avanço de etapa</p>
          </div>
        </div>
        <div className="overflow-x-auto border border-[#E1EAE6] rounded-md">
          <table className="w-full text-left border-collapse text-xs">
            <thead className="bg-[#F1F5F3] text-[#0D2925]">
              <tr>
                <th className="py-2.5 px-3 font-semibold border-b border-[#E1EAE6]">Etapa do Funil</th>
                <th className="py-2.5 px-3 font-semibold border-b border-[#E1EAE6] text-right">Sessões</th>
                <th className="py-2.5 px-3 font-semibold border-b border-[#E1EAE6] text-right">Empresas</th>
                <th className="py-2.5 px-3 font-semibold border-b border-[#E1EAE6] text-right">Conv. Anterior</th>
                <th className="py-2.5 px-3 font-semibold border-b border-[#E1EAE6] text-right">Tempo Mediano</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E1EAE6]">
              {snapshot.funnel_steps.map((st, idx) => (
                <tr key={st.step_id} className="hover:bg-[#F1F5F3]/60">
                  <td className="py-2.5 px-3 font-medium text-[#0D2925]">
                    {idx + 1}. {st.label}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums">{st.sessions}</td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums">{st.unique_companies}</td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums">{st.conversion_from_prev_percent}%</td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums">{formatDuration(st.median_seconds)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="p-3 bg-[#F1F5F3] border border-[#E1EAE6] rounded-md text-xs text-[#4A6560]">
          <strong>Coortes D1 / D7 / D30:</strong> Retenção longitudinal exige histórico persistido por 7 e 30 dias em PostgreSQL; janelas futuras sem histórico suficiente exibem estado indisponível sem extrapolação artificial.
        </div>
      </section>
    </div>
  );
}

export function UxExperienceView({ snapshot }: { snapshot: OverviewSnapshot }) {
  const v = snapshot.ux_vitals;

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-lg font-bold text-[#0D2925]">07. Experiência do Usuário e Web Vitals</h2>
        <p className="text-xs text-[#4A6560]">
          Desempenho percebido (LCP, INP, CLS), fricções de interface e rolagem agregada · Sem gravação de digitação
        </p>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-[#E1EAE6] rounded-lg p-4">
          <div className="text-xs text-[#4A6560]">LCP Médio (Largest Contentful Paint)</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-[#0D2925] mt-1">
            {v.lcp_ms !== null ? `${v.lcp_ms} ms` : 'Sem amostra'}
          </div>
          <div className="text-[11px] text-[#14574B] mt-1">Meta recomendada: &le; 2.500 ms</div>
        </div>
        <div className="bg-white border border-[#E1EAE6] rounded-lg p-4">
          <div className="text-xs text-[#4A6560]">INP Médio (Interaction to Next Paint)</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-[#0D2925] mt-1">
            {v.inp_ms !== null ? `${v.inp_ms} ms` : 'Sem amostra'}
          </div>
          <div className="text-[11px] text-[#14574B] mt-1">Meta recomendada: &le; 200 ms</div>
        </div>
        <div className="bg-white border border-[#E1EAE6] rounded-lg p-4">
          <div className="text-xs text-[#4A6560]">CLS Médio (Cumulative Layout Shift)</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-[#0D2925] mt-1">
            {v.cls !== null ? v.cls : 'Sem amostra'}
          </div>
          <div className="text-[11px] text-[#14574B] mt-1">Meta recomendada: &le; 0.1</div>
        </div>
        <div className="bg-white border border-[#E1EAE6] rounded-lg p-4">
          <div className="text-xs text-[#4A6560]">Rolagem Média Agregada</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-[#0D2925] mt-1">
            {v.scroll_avg_percent}%
          </div>
          <div className="text-[11px] text-[#4A6560] mt-1">Apenas eventos scroll_depth</div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="bg-white border border-[#E1EAE6] rounded-lg p-5">
          <div className="text-xs text-[#4A6560]">Exceções JavaScript</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-[#B91C1C] mt-1">{v.js_exceptions}</div>
          <p className="text-xs text-[#4A6560] mt-2">Capturadas por listener global sem payload sensível.</p>
        </div>
        <div className="bg-white border border-[#E1EAE6] rounded-lg p-5">
          <div className="text-xs text-[#4A6560]">Sinais de Cliques Repetidos (&ge;3)</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-[#B45309] mt-1">{v.repeated_clicks_signals}</div>
          <p className="text-xs text-[#4A6560] mt-2">Indicador heurístico para revisão de responsividade de UI.</p>
        </div>
        <div className="bg-white border border-[#E1EAE6] rounded-lg p-5">
          <div className="text-xs text-[#4A6560]">Erros de Validação / UI</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-[#0D2925] mt-1">{v.form_validation_errors}</div>
          <p className="text-xs text-[#4A6560] mt-2">Contagem agregada sem registrar texto digitado pelo usuário.</p>
        </div>
      </div>

      <div className="bg-white border border-[#E1EAE6] rounded-lg p-4 flex items-start gap-2.5 text-xs text-[#0D2925]">
        <AlertTriangle className="w-4 h-4 text-[#B45309] shrink-0 mt-0.5" aria-hidden="true" />
        <span>
          <strong>Governança LGPD:</strong> Heatmaps intensivos de clique permanecem desabilitados até parecer formal de base legal; a telemetria atual coleta apenas profundidade agregada de rolagem e contagens de interação permitidas.
        </span>
      </div>
    </div>
  );
}
