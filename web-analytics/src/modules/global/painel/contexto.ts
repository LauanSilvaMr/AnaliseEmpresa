/** Contrato comum que o painel entrega a cada seção (dados reais + ações oficiais). */
import type { DashboardWidgetConfig, IncidentStatus, MetricDefinition, OverviewSnapshot, SavedDashboardView, TimezoneOption } from '../../../../../shared/analyticsTypes';
import type { WsServerMessage } from '../../../utils/realtimeWsClient';
import { rotuloBucket } from './formato';

export type BuscarApi = (path: string, init?: RequestInit) => Promise<Response>;

export interface ContextoPainel {
  snap: OverviewSnapshot;
  tz: TimezoneOption;
  comparar: boolean;
  pausado: boolean;
  /** Rótulos dos buckets da série temporal, no fuso escolhido. */
  rotulos: string[];
  api: BuscarApi;
  atualizar: () => void;
  alterarIncidente: (id: string, status: IncidentStatus) => void;
  enviarNota: (mensagem: string) => boolean;
  reconhecerIncidente: (id: string) => boolean;
  feedWs: WsServerMessage[];
  definicoes: MetricDefinition[];
  widgets: DashboardWidgetConfig[];
  visoes: SavedDashboardView[];
  aoAlterarWidgets: (w: DashboardWidgetConfig[]) => void;
  aoRestaurarWidgets: () => void;
  aoSalvarVisao: (v: SavedDashboardView[]) => void;
}

export function rotulosSerie(snap: OverviewSnapshot, tz: TimezoneOption): string[] {
  const ts = snap.timeseries ?? [];
  const primeiro = Date.parse(ts[0]?.bucket ?? '');
  const ultimo = Date.parse(ts.at(-1)?.bucket ?? '');
  const multiDia = Number.isFinite(primeiro) && Number.isFinite(ultimo) && ultimo - primeiro > 26 * 3600e3;
  return ts.map((p) => rotuloBucket(p.bucket, tz, multiDia));
}

/** Lê a resposta JSON de uma ação e devolve a mensagem de erro do servidor quando houver. */
export async function respostaAcao(res: Response): Promise<{ ok: boolean; data: any; erro: string }> {
  const data = await res.json().catch(() => null);
  return { ok: res.ok, data, erro: res.ok ? '' : data?.message || data?.detail || `Operação recusada (HTTP ${res.status}).` };
}
