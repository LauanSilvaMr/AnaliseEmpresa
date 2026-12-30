import type { SystemId, TimezoneOption } from '../../../shared/analyticsTypes';

export function formatSystemName(system: SystemId | 'all'): string {
  switch (system) {
    case 'adtis_principal':
      return 'ADTIS Principal';
    case 'sistema_filho':
      return 'Sistema Filho';
    case 'portal_empresa':
      return 'Portal Empresa';
    case 'adtis_v4_analytics':
      return 'ADTIS V4 Console';
    case 'all':
      return 'Todos os Sistemas';
  }
}

export function formatTimestamp(iso: string, tz: TimezoneOption = 'America/Fortaleza'): string {
  try {
    const d = new Date(iso);
    return new Intl.DateTimeFormat('pt-BR', {
      timeZone: tz,
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    }).format(d);
  } catch {
    return iso;
  }
}

export function formatDuration(seconds: number | null): string {
  if(seconds===null || !Number.isFinite(seconds)) return "Sem medição";
  if (seconds < 60) return `${seconds}s`;
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  if (m < 60) return `${m}m ${s}s`;
  const h = Math.floor(m / 60);
  return `${h}h ${m % 60}m`;
}

export function formatNumber(n: number): string {
  return new Intl.NumberFormat('pt-BR').format(n);
}

export function exportRowsToCsv(filename: string, headers: string[], rows: Array<Array<string | number | boolean | null>>): void {
  const escape = (val: string | number | boolean | null) => `"${String(val ?? "Sem medição").replace(/"/g, '""')}"`;
  const csv = [headers.map(escape).join(','), ...rows.map((r) => r.map(escape).join(','))].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
