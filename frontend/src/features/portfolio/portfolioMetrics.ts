import type { DisecRouteName } from '../../types/company';
import type {
  PortfolioCompanyRow,
  PortfolioFilters,
  PortfolioSummaryStats,
  PortfolioVerticalCode,
  StartupApiRecord,
} from './types';

export const VERTICAL_INFO: Readonly<
  Record<PortfolioVerticalCode, { readonly label: string; readonly color: string }>
> = {
  V1: { label: 'IFA', color: '#157E69' },
  V2: { label: 'Reativos de Diagnóstico', color: '#258DB6' },
  V3: { label: 'Insumos Médico-Hospitalares', color: '#C68A34' },
  V4: { label: 'Soluções Digitais', color: '#6574C3' },
  V5: { label: 'Inovação Social', color: '#AE6F99' },
  V6: { label: 'Ciência de Fronteira', color: '#6C9383' },
  V0: { label: 'A classificar', color: '#78948B' },
};

export const CLASSIFICATION_COLORS: Readonly<
  Record<DisecRouteName | 'Sem classificação', string>
> = {
  Converter: '#07866E',
  Desenvolver: '#3D5DCC',
  Conectar: '#BA7416',
  Nutrir: '#7549B5',
  'Sem classificação': '#78948B',
};

const VERTICAL_ALIASES: Readonly<Record<string, PortfolioVerticalCode>> = {
  ifa: 'V1',
  'reativos de diagnostico': 'V2',
  'insumos medico-hospitalares': 'V3',
  'solucoes digitais': 'V4',
  'inovacao social': 'V5',
  'outras tecnologias': 'V6',
};

export function normalizePlain(value: string | null | undefined): string {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase('pt-BR');
}

export function resolveVerticalCode(record: StartupApiRecord): PortfolioVerticalCode {
  const candidates = [
    record.verticalCode,
    record.vertical,
    record.profile?.vertical,
    record.sector,
  ];
  for (const raw of candidates) {
    if (typeof raw !== 'string') continue;
    const clean = normalizePlain(raw).trim();
    if (/^v[1-6]$/.test(clean)) {
      return clean.toUpperCase() as PortfolioVerticalCode;
    }
    const aliased = VERTICAL_ALIASES[clean];
    if (aliased) {
      return aliased;
    }
  }
  return 'V0';
}

export function formatEvaluationStatus(state: string | null | undefined, hasPublished: boolean): string {
  if (hasPublished) return 'Publicada';
  switch (state) {
    case 'EM_REVISAO':
      return 'Em revisão';
    case 'EM_AUDITORIA':
      return 'Em análise';
    case 'EM_TRIAGEM':
      return 'Triagem';
    case 'CONCLUIDA':
      return 'Aguardando publicação';
    default:
      return 'Sem avaliação';
  }
}

export function formatOperationalStatus(record: StartupApiRecord): string {
  if ((record.activePlans ?? 0) > 0) return 'Ativo';
  if ((record.pendingItems?.length ?? 0) > 0) return 'Aguardando retorno';
  return 'Sem acompanhamento iniciado';
}

function resolveRoute(raw: string | null | undefined): DisecRouteName | 'Sem classificação' {
  if (raw === 'Converter' || raw === 'Desenvolver' || raw === 'Conectar' || raw === 'Nutrir') {
    return raw;
  }
  return 'Sem classificação';
}

export function formatBrDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  const slice = String(iso).slice(0, 10);
  const parsed = new Date(`${slice}T12:00:00`);
  if (Number.isNaN(parsed.getTime())) return '—';
  return new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(parsed);
}

export function formatScoreNumber(value: number | null | undefined): string {
  if (typeof value !== 'number' || !Number.isFinite(value)) return '—';
  return new Intl.NumberFormat('pt-BR', {
    maximumFractionDigits: 2,
    roundingMode: 'trunc',
  } as Intl.NumberFormatOptions).format(value);
}

/**
 * Projects raw `/api/startups` items into portfolio rows without fabricating missing scores or routes.
 */
export function buildPortfolioRows(items: readonly StartupApiRecord[]): readonly PortfolioCompanyRow[] {
  const seen = new Set<string>();
  const rows: PortfolioCompanyRow[] = [];

  for (const item of items) {
    if (!item || typeof item.id !== 'string' || !item.id.trim() || seen.has(item.id)) {
      continue;
    }
    seen.add(item.id);

    const published = item.disecPublished?.result?.complete === true ? item.disecPublished : null;
    const score =
      published && typeof published.result?.final === 'number' && Number.isFinite(published.result.final)
        ? published.result.final
        : null;
    const hasPublished = score !== null;

    const pendingItems = (item.pendingItems ?? []).map((p) => ({
      id: p.id,
      title: p.label || p.type || 'Pendência',
      type: p.type,
      priority: (p.severity === 'HIGH' ? 'Alta' : 'Média') as 'Alta' | 'Média',
      owner: p.responsible || 'Equipe ADTIS',
      due: p.dueAt ? String(p.dueAt).slice(0, 10) : '',
      blocking: p.blocking === true,
    }));

    const criticalPendingCount = pendingItems.filter((p) => p.priority === 'Alta').length;

    rows.push({
      id: item.id,
      name: String(item.name || 'Empresa sem nome'),
      sector: String(item.sector || 'Setor não informado'),
      city: String(item.city || 'Não informada'),
      vertical: resolveVerticalCode(item),
      state: item.currentAnalysisState ?? item.state ?? null,
      evalStatusLabel: formatEvaluationStatus(item.currentAnalysisState ?? item.state, hasPublished),
      operationalStatusLabel: formatOperationalStatus(item),
      analysisId: item.analysisId ?? null,
      responsible: item.responsible?.trim() || 'Não atribuído',
      createdAt: String(item.createdAt ?? item.created_at ?? '').slice(0, 10),
      origin: item.campaignOrigin || 'Cadastro no ADTIS',
      activePlans: Number(item.activePlans ?? 0),
      pendingCount: pendingItems.length,
      criticalPendingCount,
      publishedScore: score,
      publishedRoute: hasPublished ? resolveRoute(published?.result?.status) : 'Sem classificação',
      publishedAt: published?.publishedAt ? String(published.publishedAt).slice(0, 10) : null,
      methodVersion:
        hasPublished && typeof published?.methodVersion === 'number'
          ? published.methodVersion
          : null,
      evaluationId: hasPublished ? (published?.evaluationId ?? null) : null,
      pillars: hasPublished ? (published?.result?.notes ?? null) : null,
      explanation: hasPublished ? (published?.result?.explanation ?? null) : null,
      pendingItems,
    });
  }

  rows.sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
  return rows;
}

export function filterPortfolioRows(
  rows: readonly PortfolioCompanyRow[],
  filters: PortfolioFilters,
): readonly PortfolioCompanyRow[] {
  const query = normalizePlain(filters.q).trim();
  const filtered = rows.filter((row) => {
    if (query) {
      const hay = normalizePlain(`${row.name} ${row.sector} ${row.city} ${row.id} ${row.responsible}`);
      if (!hay.includes(query)) return false;
    }
    if (filters.vertical !== 'all' && row.vertical !== filters.vertical) return false;
    if (filters.classification !== 'all' && row.publishedRoute !== filters.classification) {
      return false;
    }
    if (filters.operationalStatus !== 'all' && row.operationalStatusLabel !== filters.operationalStatus) {
      return false;
    }
    if (filters.analyst !== 'all' && row.responsible !== filters.analyst) return false;
    if (filters.attention === 'pending' && row.pendingCount === 0) return false;
    if (filters.attention === 'critical' && row.criticalPendingCount === 0) return false;
    if (filters.attention === 'noeval' && row.publishedScore !== null) return false;
    if (filters.attention === 'activePlans' && row.activePlans === 0) return false;
    return true;
  });

  const sorted = [...filtered];
  if (filters.sort === 'score') {
    sorted.sort((a, b) => (b.publishedScore ?? -1) - (a.publishedScore ?? -1));
  } else if (filters.sort === 'pending') {
    sorted.sort((a, b) => b.pendingCount - a.pendingCount || a.name.localeCompare(b.name, 'pt-BR'));
  } else if (filters.sort === 'newest') {
    sorted.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  } else {
    sorted.sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
  }
  return sorted;
}

export function summarizePortfolio(rows: readonly PortfolioCompanyRow[]): PortfolioSummaryStats {
  const byClassification: Record<DisecRouteName | 'Sem classificação', number> = {
    Converter: 0,
    Desenvolver: 0,
    Conectar: 0,
    Nutrir: 0,
    'Sem classificação': 0,
  };
  const byVertical: Record<PortfolioVerticalCode, number> = {
    V1: 0,
    V2: 0,
    V3: 0,
    V4: 0,
    V5: 0,
    V6: 0,
    V0: 0,
  };

  let published = 0;
  let withActivePlans = 0;
  let withPending = 0;
  let criticalPending = 0;
  let unassigned = 0;

  for (const row of rows) {
    byClassification[row.publishedRoute] += 1;
    byVertical[row.vertical] += 1;
    if (row.publishedScore !== null) published += 1;
    if (row.activePlans > 0) withActivePlans += 1;
    if (row.pendingCount > 0) withPending += 1;
    criticalPending += row.criticalPendingCount;
    if (row.responsible === 'Não atribuído') unassigned += 1;
  }

  return {
    total: rows.length,
    published,
    unpublished: rows.length - published,
    withActivePlans,
    withPending,
    criticalPending,
    unassigned,
    byClassification,
    byVertical,
  };
}

export function safeCsvCell(value: unknown): string {
  const raw = String(value ?? '');
  const sanitized = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${sanitized.replace(/"/g, '""')}"`;
}

export function buildPortfolioCsv(rows: readonly PortfolioCompanyRow[]): string {
  const header = [
    'Empresa',
    'ID',
    'Vertical',
    'Setor',
    'Município',
    'Classificação DISEC',
    'Nota DISEC',
    'Situação de avaliação',
    'Acompanhamento',
    'Planos ativos',
    'Pendências',
    'Responsável',
    'Cadastro',
  ];
  const lines = rows.map((r) => [
    r.name,
    r.id,
    `${r.vertical} · ${VERTICAL_INFO[r.vertical].label}`,
    r.sector,
    r.city,
    r.publishedRoute,
    r.publishedScore === null ? 'Não publicada' : formatScoreNumber(r.publishedScore),
    r.evalStatusLabel,
    r.operationalStatusLabel,
    r.activePlans,
    r.pendingCount,
    r.responsible,
    r.createdAt,
  ]);
  return `\ufeff${[header, ...lines].map((row) => row.map(safeCsvCell).join(';')).join('\r\n')}`;
}
