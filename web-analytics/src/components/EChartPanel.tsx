import { useEffect, useRef, useState } from 'react';
import { init } from '../utils/echartsRuntime';
import type { EChartsOption, ECharts } from 'echarts';
import { Download, Table as TableIcon, BarChart2 } from 'lucide-react';
import { exportRowsToCsv } from '../utils/formatters';

interface TableColumn {
  key: string;
  label: string;
  align?: 'left' | 'right';
}

interface EChartPanelProps {
  title: string;
  subtitle?: string;
  option: EChartsOption;
  height?: number;
  isEmpty?: boolean;
  emptyMessage?: string;
  onEmptyAction?: () => void;
  emptyActionLabel?: string;
  isStale?: boolean;
  errorMessage?: string | null;
  tableColumns: TableColumn[];
  tableRows: Array<Record<string, string | number | boolean | null>>;
  csvFilename?: string;
  ariaSummary: string;
  dataOriginLabel?: string;
  onChartClick?: (params: { name?: string; seriesName?: string; dataIndex?: number }) => void;
}

export function EChartPanel({
  title,
  subtitle,
  option,
  height = 280,
  isEmpty = false,
  emptyMessage = 'Sem eventos coletados para os filtros atuais.',
  onEmptyAction,
  emptyActionLabel,
  isStale = false,
  errorMessage = null,
  tableColumns,
  tableRows,
  csvFilename = 'adtis-v4-serie.csv',
  ariaSummary,
  dataOriginLabel,
  onChartClick,
}: EChartPanelProps) {
  const chartContainerRef = useRef<HTMLDivElement | null>(null);
  const chartInstanceRef = useRef<ECharts | null>(null);
  const [viewMode, setViewMode] = useState<'chart' | 'table'>('chart');

  const clickHandlerRef = useRef(onChartClick);
  useEffect(() => { clickHandlerRef.current = onChartClick; }, [onChartClick]);
  const canRender = viewMode === 'chart' && !isEmpty && !errorMessage;

  useEffect(() => {
    if (!canRender || !chartContainerRef.current) return;
    const el = chartContainerRef.current;
    const instance = init(el);
    chartInstanceRef.current = instance;
    instance.on('click', (params: unknown) => {
      clickHandlerRef.current?.(params as { name?: string; seriesName?: string; dataIndex?: number });
    });
    let frame = 0;
    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => instance.resize());
    });
    observer.observe(el);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      instance.dispose();
      chartInstanceRef.current = null;
    };
  }, [canRender]);

  useEffect(() => {
    if (canRender) chartInstanceRef.current?.setOption(option, true);
  }, [option, canRender]);

  const handleExport = () => {
    const headers = tableColumns.map((c) => c.label);
    const rows = tableRows.map((r) => tableColumns.map((c) => r[c.key] ?? ''));
    exportRowsToCsv(csvFilename, headers, rows);
  };

  return (
    <section
      className="bg-white border border-[#DCE6E1] rounded-xl p-5 flex flex-col gap-3.5 transition-colors hover:border-[#BFD3CA]"
      aria-label={title}
    >
      <div className="flex flex-wrap items-start justify-between gap-3 pb-2.5 border-b border-[#EEF3F0]">
        <div className="min-w-0">
          <h3 className="text-[15px] font-bold text-[#0D2925] leading-snug tracking-tight">{title}</h3>
          {(subtitle || dataOriginLabel) && (
            <p className="text-xs text-[#4A6560] mt-0.5 flex flex-wrap items-center gap-2">
              {subtitle && <span>{subtitle}</span>}
              {subtitle && dataOriginLabel && <span aria-hidden="true">·</span>}
              {dataOriginLabel && <span className="font-semibold text-[#14574B]">{dataOriginLabel}</span>}
            </p>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {isStale && (
            <span className="text-xs font-medium text-[#B45309] whitespace-nowrap">
              Atraso de atualização
            </span>
          )}
          <div
            className="flex items-center bg-[#F1F5F3] border border-[#DCE6E1] rounded-lg p-0.5"
            role="group"
            aria-label="Modo de visualização do gráfico"
          >
            <button
              type="button"
              onClick={() => setViewMode('chart')}
              className={`px-2.5 py-1 text-xs font-semibold rounded-md flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#14574B] ${
                viewMode === 'chart'
                  ? 'bg-[#14574B] text-white'
                  : 'text-[#4A6560] hover:text-[#0D2925]'
              }`}
            >
              <BarChart2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Gráfico</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('table')}
              className={`px-2.5 py-1 text-xs font-semibold rounded-md flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#14574B] ${
                viewMode === 'table'
                  ? 'bg-[#14574B] text-white'
                  : 'text-[#4A6560] hover:text-[#0D2925]'
              }`}
            >
              <TableIcon className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Tabela</span>
            </button>
          </div>
          <button
            type="button"
            onClick={handleExport}
            disabled={tableRows.length === 0}
            className="px-2.5 py-1.5 text-xs font-semibold text-[#14574B] bg-[#F1F5F3] border border-[#DCE6E1] rounded-lg hover:bg-[#E1EAE6] disabled:opacity-40 transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#14574B]"
            title="Exportar dados subjacentes em CSV"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            <span>CSV</span>
          </button>
        </div>
      </div>

      {errorMessage ? (
        <div
          className="border border-[#E1EAE6] bg-[#F1F5F3] rounded-md p-6 text-center"
          style={{ minHeight: height }}
        >
          <p className="text-sm font-semibold text-[#B91C1C]">Falha ao renderizar série</p>
          <p className="text-xs text-[#4A6560] mt-1">{errorMessage}</p>
        </div>
      ) : isEmpty ? (
        <div
          className="border border-[#E1EAE6] bg-[#F1F5F3] rounded-md p-6 flex flex-col items-center justify-center text-center gap-3"
          style={{ minHeight: height }}
        >
          <p className="text-sm font-medium text-[#0D2925]">{emptyMessage}</p>
          <p className="text-xs text-[#4A6560] max-w-md">
            Dados ausentes não são preenchidos artificialmente. Aguarde eventos reais dos sistemas ou utilize a carga rotulada de protótipo.
          </p>
          {onEmptyAction && emptyActionLabel && (
            <button
              type="button"
              onClick={onEmptyAction}
              className="px-4 py-2 text-xs font-semibold text-white bg-[#14574B] hover:bg-[#0E3A34] rounded-md transition-colors whitespace-nowrap"
            >
              {emptyActionLabel}
            </button>
          )}
        </div>
      ) : viewMode === 'chart' ? (
        <div>
          <div
            ref={chartContainerRef}
            style={{ height: `${height}px`, width: '100%' }}
            role="img"
            aria-label={ariaSummary}
          />
          <p className="sr-only">{ariaSummary}</p>
        </div>
      ) : (
        <div className="overflow-x-auto border border-[#E1EAE6] rounded-md" style={{ maxHeight: `${height}px` }}>
          <table className="w-full text-left border-collapse text-xs">
            <thead className="bg-[#F1F5F3] text-[#0D2925] sticky top-0">
              <tr>
                {tableColumns.map((col) => (
                  <th
                    key={col.key}
                    className={`py-2.5 px-3 font-semibold border-b border-[#E1EAE6] ${
                      col.align === 'right' ? 'text-right' : 'text-left'
                    }`}
                  >
                    {col.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E1EAE6]">
              {tableRows.map((row, idx) => (
                <tr key={idx} className="hover:bg-[#F1F5F3]/60">
                  {tableColumns.map((col) => (
                    <td
                      key={col.key}
                      className={`py-2 px-3 text-[#0D2925] ${
                        col.align === 'right' ? 'text-right font-mono tabular-nums' : ''
                      }`}
                    >
                      {String(row[col.key] ?? '—')}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
