import { useEffect, useRef, useState } from 'react';
import * as echarts from 'echarts/core';
import { MapChart } from 'echarts/charts';
import { GeoComponent, TooltipComponent, VisualMapComponent } from 'echarts/components';
import { CanvasRenderer } from 'echarts/renderers';
echarts.use([MapChart, GeoComponent, TooltipComponent, VisualMapComponent, CanvasRenderer]);

const BRASIL_SVG_MAP = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 520 520">
  <g stroke="#FFFFFF" stroke-width="2" fill="#F1F5F3">
    <!-- Norte -->
    <path name="RR" d="M135,28 L185,24 L196,76 L146,88 Z"/>
    <path name="AP" d="M250,36 L296,36 L306,86 L258,92 Z"/>
    <path name="AM" d="M36,92 L146,88 L196,76 L206,158 L98,176 L32,148 Z"/>
    <path name="PA" d="M196,76 L258,92 L306,86 L324,162 L248,184 L206,158 Z"/>
    <path name="AC" d="M26,154 L98,176 L88,204 L22,190 Z"/>
    <path name="RO" d="M98,176 L160,168 L164,224 L106,228 Z"/>
    <path name="TO" d="M286,172 L324,162 L334,244 L288,252 Z"/>
    <!-- Nordeste -->
    <path name="MA" d="M324,116 L368,118 L364,186 L320,178 Z"/>
    <path name="PI" d="M368,118 L404,132 L388,202 L352,194 Z"/>
    <path name="CE" d="M404,112 L448,122 L442,168 L398,162 Z"/>
    <path name="RN" d="M448,132 L488,138 L484,164 L444,162 Z"/>
    <path name="PB" d="M444,162 L488,164 L486,184 L442,182 Z"/>
    <path name="PE" d="M404,178 L486,184 L480,206 L400,202 Z"/>
    <path name="AL" d="M444,204 L480,206 L474,222 L440,218 Z"/>
    <path name="SE" d="M432,218 L466,222 L460,238 L428,234 Z"/>
    <path name="BA" d="M342,194 L434,204 L424,296 L338,284 Z"/>
    <!-- Centro-Oeste -->
    <path name="MT" d="M164,168 L286,172 L288,266 L176,266 Z"/>
    <path name="GO" d="M276,246 L338,244 L344,312 L274,312 Z"/>
    <path name="DF" d="M308,268 L328,268 L328,284 L308,284 Z"/>
    <path name="MS" d="M196,266 L274,274 L268,354 L198,348 Z"/>
    <!-- Sudeste -->
    <path name="MG" d="M312,284 L406,292 L392,364 L304,358 Z"/>
    <path name="ES" d="M398,312 L430,316 L422,356 L392,352 Z"/>
    <path name="RJ" d="M372,360 L416,356 L412,382 L368,382 Z"/>
    <path name="SP" d="M268,334 L368,348 L356,400 L264,390 Z"/>
    <!-- Sul -->
    <path name="PR" d="M242,384 L318,392 L310,432 L236,424 Z"/>
    <path name="SC" d="M254,426 L312,432 L306,460 L248,454 Z"/>
    <path name="RS" d="M212,448 L298,460 L268,504 L198,488 Z"/>
  </g>
</svg>`;

const WORLD_SVG_MAP = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 320">
  <g stroke="#FFFFFF" stroke-width="2" fill="#F1F5F3">
    <path name="América do Norte" d="M40,40 L185,36 L200,130 L120,150 L50,110 Z"/>
    <path name="Brasil / América do Sul" d="M140,158 L225,168 L205,285 L150,275 L128,200 Z"/>
    <path name="Europa" d="M275,45 L385,42 L392,115 L280,118 Z"/>
    <path name="África" d="M278,128 L378,132 L362,258 L294,250 L265,175 Z"/>
    <path name="Ásia" d="M396,42 L585,48 L572,175 L402,168 Z"/>
    <path name="Oceania" d="M485,200 L585,205 L575,275 L480,268 Z"/>
  </g>
</svg>`;

let mapsRegistered = false;
function ensureMapsRegistered() {
  if (mapsRegistered) return;
  echarts.registerMap('brasil_adtis', { svg: BRASIL_SVG_MAP });
  echarts.registerMap('world_adtis', { svg: WORLD_SVG_MAP });
  mapsRegistered = true;
}

interface GeoMapChartProps {
  byState: Array<{ state: string; sessions: number; active: number }>;
  totalSessions: number;
  selectedState: string | null;
  onSelectState: (state: string | null) => void;
}

export function GeoMapChart({
  byState,
  totalSessions,
  selectedState,
  onSelectState,
}: GeoMapChartProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [scope, setScope] = useState<'brasil' | 'mundo'>('brasil');

  useEffect(() => {
    ensureMapsRegistered();
    const el = containerRef.current;
    if (!el) return;

    const instance = echarts.init(el);
    const maxVal = Math.max(1, ...byState.map((s) => s.sessions));

    if (scope === 'brasil') {
      instance.setOption({
        tooltip: {
          trigger: 'item',
          formatter: (params: unknown) => {
            const p = params as { name: string; value?: number };
            const found = byState.find((s) => s.state === p.name);
            return `<strong>UF: ${p.name}</strong><br/>Sessões: ${found?.sessions ?? 0}<br/>Ativas: ${found?.active ?? 0}`;
          },
        },
        visualMap: {
          min: 0,
          max: maxVal,
          left: 8,
          bottom: 8,
          text: ['Maior', 'Menor'],
          calculable: false,
          inRange: {
            color: ['#F1F5F3', '#8FDCC6', '#2F9B83', '#14574B'],
          },
          textStyle: { color: '#4A6560', fontSize: 10 },
        },
        series: [
          {
            name: 'Sessões por UF',
            type: 'map',
            map: 'brasil_adtis',
            roam: true,
            selectedMode: 'single',
            itemStyle: {
              borderColor: '#FFFFFF',
              borderWidth: 1.5,
              areaColor: '#F1F5F3',
            },
            emphasis: {
              label: { show: true, color: '#0D2925', fontWeight: 'bold' },
              itemStyle: { areaColor: '#2F9B83' },
            },
            select: {
              label: { show: true, color: '#FFFFFF' },
              itemStyle: { areaColor: '#0E3A34' },
            },
            data: byState.map((s) => ({
              name: s.state,
              value: s.sessions,
              selected: selectedState === s.state,
            })),
          },
        ],
      });

      instance.on('click', (params: unknown) => {
        const p = params as { name?: string };
        if (p.name) {
          onSelectState(selectedState === p.name ? null : p.name);
        }
      });
    } else {
      instance.setOption({
        tooltip: { trigger: 'item' },
        visualMap: {
          min: 0,
          max: Math.max(1, totalSessions),
          left: 8,
          bottom: 8,
          text: ['Maior', 'Menor'],
          inRange: { color: ['#F1F5F3', '#8FDCC6', '#14574B'] },
          textStyle: { color: '#4A6560', fontSize: 10 },
        },
        series: [
          {
            name: 'Sessões por Região Global',
            type: 'map',
            map: 'world_adtis',
            roam: true,
            itemStyle: { borderColor: '#FFFFFF', borderWidth: 1.5, areaColor: '#F1F5F3' },
            emphasis: {
              label: { show: true, color: '#0D2925' },
              itemStyle: { areaColor: '#2F9B83' },
            },
            data: [
              { name: 'Brasil / América do Sul', value: totalSessions },
              { name: 'América do Norte', value: 0 },
              { name: 'Europa', value: 0 },
              { name: 'África', value: 0 },
              { name: 'Ásia', value: 0 },
              { name: 'Oceania', value: 0 },
            ],
          },
        ],
      });
    }

    const observer = new ResizeObserver(() => instance.resize());
    observer.observe(el);

    return () => {
      observer.disconnect();
      instance.dispose();
    };
  }, [scope, byState, totalSessions, selectedState, onSelectState]);

  return (
    <section className="bg-white border border-[#E1EAE6] rounded-lg p-5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-[15px] font-semibold text-[#0D2925]">
            {scope === 'brasil' ? 'Mapa Geográfico do Brasil (por UF)' : 'Mapa Mundial por Macrorregião'}
          </h3>
          <p className="text-xs text-[#4A6560]">
            Clique em uma UF para filtrar sessões · Densidade aproximada por IP
          </p>
        </div>
        <div className="flex items-center bg-[#F1F5F3] border border-[#E1EAE6] p-0.5 rounded-md">
          <button
            type="button"
            onClick={() => setScope('brasil')}
            className={`px-2.5 py-1 text-xs font-medium rounded ${
              scope === 'brasil' ? 'bg-[#14574B] text-white' : 'text-[#4A6560]'
            }`}
          >
            Brasil (UFs)
          </button>
          <button
            type="button"
            onClick={() => setScope('mundo')}
            className={`px-2.5 py-1 text-xs font-medium rounded ${
              scope === 'mundo' ? 'bg-[#14574B] text-white' : 'text-[#4A6560]'
            }`}
          >
            Mundial
          </button>
        </div>
      </div>

      <div
        ref={containerRef}
        style={{ height: '270px', width: '100%' }}
        role="img"
        aria-label="Mapa geográfico interativo de densidade de sessões"
      />
    </section>
  );
}
