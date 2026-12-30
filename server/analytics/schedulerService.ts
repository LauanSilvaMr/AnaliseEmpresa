import crypto from 'node:crypto';
import { contarPrazos, PRAZOS_PADRAO, PRAZOS_VERSAO, validarPrazos } from '../../shared/prazos.mjs';
import { conferirEvidencias, evidenciaPublicaAtiva } from '../evidencia-publica.mjs';
import type { PgPoolLike } from './pgRealtimeBridge.ts';
import type { AnalyticsStore } from './analyticsStore.ts';
import type { ChildAlertsService } from './childAlertsService.ts';
import type { MakerCheckerService, OutboundWebhooksService } from './enterpriseOpsService.ts';
import type { EmailCenterService } from './emailCenterService.ts';

export type JobStatus = 'IDLE' | 'RUNNING' | 'SUCCESS' | 'FAILED';
export type TriggerMode = 'SCHEDULED' | 'MANUAL';

export interface ScheduledJobRecord {
  job_key: string;
  name: string;
  description: string;
  interval_minutes: number;
  enabled: boolean;
  last_status: JobStatus;
  last_run_at: string | null;
  next_run_at: string;
  last_summary: string;
  last_duration_ms: number | null;
  updated_by: string;
  updated_at: string;
}

export interface JobRunRecord {
  run_id: string;
  job_key: string;
  trigger_mode: TriggerMode;
  status: 'SUCCESS' | 'FAILED';
  duration_ms: number;
  summary: string;
  metrics: Record<string, unknown>;
  triggered_by: string;
  started_at: string;
  finished_at: string;
}

const DEFAULT_JOBS: ScheduledJobRecord[] = [
  {
    job_key: 'hourly_sla_scan',
    name: 'Varredura Horária de Gargalos (SLA)',
    description:
      'Verifica startups paradas além de 7 dias em triagem/DISEC/revisão e os prazos por etapa (dias úteis), atualiza indicadores SLA e notifica webhooks.',
    interval_minutes: 60,
    enabled: true,
    last_status: 'IDLE',
    last_run_at: null,
    next_run_at: new Date(Date.now() + 60 * 60_000).toISOString(),
    last_summary: 'Aguardando primeira execução.',
    last_duration_ms: null,
    updated_by: 'system',
    updated_at: new Date().toISOString(),
  },
  {
    job_key: 'hourly_rollup_refresh',
    name: 'Atualização Horária de Rollups Analíticos',
    description:
      'Executa analytics.refresh_metrics_1m() no PostgreSQL 16 mantendo painéis e séries temporais prontos para leitura instantânea.',
    interval_minutes: 60,
    enabled: true,
    last_status: 'IDLE',
    last_run_at: null,
    next_run_at: new Date(Date.now() + 60 * 60_000).toISOString(),
    last_summary: 'Aguardando primeira execução.',
    last_duration_ms: null,
    updated_by: 'system',
    updated_at: new Date().toISOString(),
  },
  {
    job_key: 'hourly_abandonment_check',
    name: 'Detecção Horária de Abandonos (Sistema Filho)',
    description:
      'Identifica diagnósticos incompletos sem avanço recente e consolida alertas operacionais deduplicados.',
    interval_minutes: 60,
    enabled: true,
    last_status: 'IDLE',
    last_run_at: null,
    next_run_at: new Date(Date.now() + 60 * 60_000).toISOString(),
    last_summary: 'Aguardando primeira execução.',
    last_duration_ms: null,
    updated_by: 'system',
    updated_at: new Date().toISOString(),
  },
  {
    job_key: 'hourly_webhook_health',
    name: 'Consolidação Horária de Webhooks & Entregas',
    description:
      'Apura taxa de sucesso/erro dos disparos HMAC e fila de entregas transacionais das últimas 24 horas.',
    interval_minutes: 60,
    enabled: true,
    last_status: 'IDLE',
    last_run_at: null,
    next_run_at: new Date(Date.now() + 60 * 60_000).toISOString(),
    last_summary: 'Aguardando primeira execução.',
    last_duration_ms: null,
    updated_by: 'system',
    updated_at: new Date().toISOString(),
  },
  {
    job_key: 'daily_health_digest',
    name: 'Resumo Executivo Diário do Ecossistema',
    description:
      'Consolida métricas totais de eventos, alertas, aprovações Maker-Checker pendentes e templates ativos.',
    interval_minutes: 1440,
    enabled: true,
    last_status: 'IDLE',
    last_run_at: null,
    next_run_at: new Date(Date.now() + 24 * 60 * 60_000).toISOString(),
    last_summary: 'Aguardando primeira execução.',
    last_duration_ms: null,
    updated_by: 'system',
    updated_at: new Date().toISOString(),
  },
];

export async function runPublicEvidenceScan(pool?: PgPoolLike) {
  if (!evidenciaPublicaAtiva()) {
    return { ativa: false, candidates: 0, suggestions: 0, inserted: 0, failures: 0 };
  }
  if (!pool) {
    return { ativa: true, candidates: 0, suggestions: 0, inserted: 0, failures: 0 };
  }
  const candRes = await pool.query('SELECT startup_id, document_value FROM adtis.scheduler_public_evidence_candidates()');
  const byCnpj = new Map<string, string[]>();
  for (const row of candRes.rows as Array<{ startup_id: string; document_value: string }>) {
    const clean = String(row.document_value || '').replace(/\D/g, '');
    if (/^\d{14}$/.test(clean)) {
      const ids = byCnpj.get(clean) ?? [];
      ids.push(row.startup_id);
      byCnpj.set(clean, ids);
    }
  }
  const resEv = await conferirEvidencias({ cnpjs: [...byCnpj.keys()] });
  const byStartup = new Map<string, unknown[]>();
  for (const sug of resEv.sugestoes) {
    const ids = byCnpj.get(sug.cnpj) ?? [];
    for (const sid of ids) {
      const arr = byStartup.get(sid) ?? [];
      arr.push(sug);
      byStartup.set(sid, arr);
    }
  }
  let inserted = 0;
  for (const [sid, items] of byStartup.entries()) {
    const synced = await pool.query('SELECT adtis.scheduler_sync_public_evidence($1, $2::jsonb) AS n', [sid, JSON.stringify(items)]);
    inserted += Number(synced.rows[0]?.n || 0);
  }
  return {
    ativa: true,
    candidates: byCnpj.size,
    suggestions: resEv.sugestoes.length,
    inserted,
    failures: resEv.falhas.length,
  };
}

function isMissingSchema(err: any): boolean {
  return err?.code === '42P01' || err?.code === '3F000' || err?.code === '42883';
}

export interface HourlySchedulerDeps {
  pool?: PgPoolLike;
  store?: AnalyticsStore;
  childAlerts?: ChildAlertsService;
  webhooks?: OutboundWebhooksService;
  approvals?: MakerCheckerService;
  emailCenter?: EmailCenterService;
  onJobCompleted?: (run: JobRunRecord) => void;
}

export class HourlySchedulerService {
  private readonly deps: HourlySchedulerDeps;
  private memJobs: ScheduledJobRecord[] = DEFAULT_JOBS.map((j) => ({ ...j }));
  private memRuns: JobRunRecord[] = [];
  private readonly runningKeys = new Set<string>();
  private timer: ReturnType<typeof setInterval> | null = null;
  private startupTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(deps: HourlySchedulerDeps = {}) {
    this.deps = deps;
  }

  start(intervalMs = 60_000): void {
    if (this.timer) return;
    if (process.env.NODE_ENV === 'test' || process.env.ADTIS_DISABLE_SCHEDULER === '1') {
      return;
    }
    this.startupTimer = setTimeout(() => {
      void this.tickDueJobs({ runNeverExecuted: true });
    }, 1500);
    this.startupTimer.unref?.();
    this.timer = setInterval(() => {
      void this.tickDueJobs();
    }, intervalMs);
    this.timer.unref?.();
  }

  stop(): void {
    if (this.startupTimer) {
      clearTimeout(this.startupTimer);
      this.startupTimer = null;
    }
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  async listJobs(): Promise<{
    jobs: ScheduledJobRecord[];
    summary: {
      total: number;
      active: number;
      running: number;
      failedLast: number;
      nextRunAt: string | null;
    };
  }> {
    if (this.deps.pool) {
      try {
        const res = await this.deps.pool.query(
          `SELECT job_key, name, description, interval_minutes, enabled, last_status,
                  last_run_at, next_run_at, last_summary, last_duration_ms, updated_by, updated_at
             FROM analytics.scheduled_jobs
            ORDER BY interval_minutes ASC, job_key ASC`,
        );
          this.memJobs = res.rows.map((r: any) => ({
            job_key: String(r.job_key),
            name: String(r.name),
            description: String(r.description || ''),
            interval_minutes: Number(r.interval_minutes),
            enabled: Boolean(r.enabled),
            last_status: r.last_status as JobStatus,
            last_run_at: r.last_run_at ? new Date(r.last_run_at).toISOString() : null,
            next_run_at: new Date(r.next_run_at).toISOString(),
            last_summary: String(r.last_summary || ''),
            last_duration_ms: r.last_duration_ms === null || r.last_duration_ms === undefined ? null : Number(r.last_duration_ms),
            updated_by: String(r.updated_by || 'system'),
            updated_at: new Date(r.updated_at).toISOString(),
          }));
      } catch (err) {
        throw err;
      }
    }

    const jobs = this.memJobs.map((j) => ({ ...j }));
    const enabledJobs = jobs.filter((j) => j.enabled);
    const nextRunAt =
      enabledJobs.length > 0
        ? enabledJobs
            .map((j) => j.next_run_at)
            .sort((a, b) => Date.parse(a) - Date.parse(b))[0]
        : null;

    return {
      jobs,
      summary: {
        total: jobs.length,
        active: enabledJobs.length,
        running: this.runningKeys.size,
        failedLast: jobs.filter((j) => j.last_status === 'FAILED').length,
        nextRunAt,
      },
    };
  }

  async listRuns(limit = 30, jobKey?: string): Promise<JobRunRecord[]> {
    const safeLimit = Math.min(Math.max(Number(limit) || 30, 1), 100);
    if (this.deps.pool) {
      try {
        const res = jobKey
          ? await this.deps.pool.query(
              `SELECT run_id, job_key, trigger_mode, status, duration_ms, summary, metrics,
                      triggered_by, started_at, finished_at
                 FROM analytics.job_runs
                WHERE job_key = $1
                ORDER BY started_at DESC
                LIMIT $2`,
              [jobKey, safeLimit],
            )
          : await this.deps.pool.query(
              `SELECT run_id, job_key, trigger_mode, status, duration_ms, summary, metrics,
                      triggered_by, started_at, finished_at
                 FROM analytics.job_runs
                ORDER BY started_at DESC
                LIMIT $1`,
              [safeLimit],
            );
        return res.rows.map((r: any) => ({
          run_id: String(r.run_id),
          job_key: String(r.job_key),
          trigger_mode: r.trigger_mode as TriggerMode,
          status: r.status as 'SUCCESS' | 'FAILED',
          duration_ms: Number(r.duration_ms || 0),
          summary: String(r.summary || ''),
          metrics: typeof r.metrics === 'object' && r.metrics ? r.metrics : {},
          triggered_by: String(r.triggered_by || 'scheduler'),
          started_at: new Date(r.started_at).toISOString(),
          finished_at: new Date(r.finished_at).toISOString(),
        }));
      } catch (err) {
        throw err;
      }
    }
    return this.memRuns
      .filter((r) => !jobKey || r.job_key === jobKey)
      .slice(0, safeLimit);
  }

  async updateJob(
    jobKey: string,
    patch: { enabled?: boolean; interval_minutes?: number },
    actorId: string,
  ): Promise<ScheduledJobRecord | null> {
    const normalizedKey = String(jobKey || '').trim().toLowerCase();
    const { jobs } = await this.listJobs();
    const current = jobs.find((j) => j.job_key === normalizedKey);
    if (!current) return null;

    const enabled = patch.enabled !== undefined ? Boolean(patch.enabled) : current.enabled;
    const intervalMinutes =
      patch.interval_minutes !== undefined
        ? Number(patch.interval_minutes)
        : current.interval_minutes;

    if (!Number.isInteger(intervalMinutes) || intervalMinutes < 5 || intervalMinutes > 10080) {
      throw Object.assign(new Error('Intervalo deve ficar entre 5 minutos e 7 dias (10080 min).'), {
        status: 422,
        code: 'INVALID_INTERVAL',
      });
    }

    const updatedAt = new Date().toISOString();
    const nextRunAt = new Date(Date.now() + intervalMinutes * 60_000).toISOString();

    if (this.deps.pool) {
      try {
        await this.deps.pool.query(
          `UPDATE analytics.scheduled_jobs
              SET enabled = $2,
                  interval_minutes = $3,
                  next_run_at = $4,
                  updated_by = $5,
                  updated_at = $6
            WHERE job_key = $1`,
          [normalizedKey, enabled, intervalMinutes, nextRunAt, actorId, updatedAt],
        );
      } catch (err) {
        throw err;
      }
    }

    const updated: ScheduledJobRecord = {
      ...current,
      enabled,
      interval_minutes: intervalMinutes,
      next_run_at: nextRunAt,
      updated_by: actorId,
      updated_at: updatedAt,
    };
    const idx = this.memJobs.findIndex((j) => j.job_key === normalizedKey);
    if (idx >= 0) this.memJobs[idx] = updated;
    return updated;
  }

  async runJob(
    jobKey: string,
    options: { triggerMode?: TriggerMode; triggeredBy?: string } = {},
  ): Promise<JobRunRecord> {
    const normalizedKey = String(jobKey || '').trim().toLowerCase();
    const { jobs } = await this.listJobs();
    const job = jobs.find((j) => j.job_key === normalizedKey);
    if (!job) {
      throw Object.assign(new Error('Rotina agendada não encontrada.'), {
        status: 404,
        code: 'JOB_NOT_FOUND',
      });
    }
    if (this.runningKeys.has(normalizedKey)) {
      throw Object.assign(new Error(`Rotina "${normalizedKey}" já está em execução.`), {
        status: 409,
        code: 'JOB_ALREADY_RUNNING',
      });
    }

    const triggerMode: TriggerMode = options.triggerMode === 'SCHEDULED' ? 'SCHEDULED' : 'MANUAL';
    const triggeredBy = options.triggeredBy || (triggerMode === 'SCHEDULED' ? 'scheduler' : 'superadmin');
    const startedMs = Date.now();
    const startedAt = new Date(startedMs).toISOString();
    this.runningKeys.add(normalizedKey);

    let status: 'SUCCESS' | 'FAILED' = 'SUCCESS';
    let summary = '';
    let metrics: Record<string, unknown> = {};

    try {
      const outcome = await this.executeJobWork(normalizedKey);
      summary = outcome.summary;
      metrics = outcome.metrics;
    } catch (err: any) {
      status = 'FAILED';
      summary = String(err?.message || 'Erro ao executar rotina.').slice(0, 300);
      metrics = { error: summary };
    } finally {
      this.runningKeys.delete(normalizedKey);
    }

    const finishedMs = Date.now();
    const durationMs = Math.max(1, finishedMs - startedMs);
    const finishedAt = new Date(finishedMs).toISOString();
    const nextRunAt = new Date(finishedMs + job.interval_minutes * 60_000).toISOString();
    const runId = crypto.randomUUID();

    if (this.deps.pool) {
      try {
        await this.deps.pool.query(
          `UPDATE analytics.scheduled_jobs
              SET last_status = $2,
                  last_run_at = $3,
                  next_run_at = $4,
                  last_summary = $5,
                  last_duration_ms = $6,
                  updated_at = $7
            WHERE job_key = $1`,
          [normalizedKey, status, finishedAt, nextRunAt, summary, durationMs, finishedAt],
        );
        await this.deps.pool.query(
          `INSERT INTO analytics.job_runs
             (run_id, job_key, trigger_mode, status, duration_ms, summary, metrics, triggered_by, started_at, finished_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8, $9, $10)`,
          [
            runId,
            normalizedKey,
            triggerMode,
            status,
            durationMs,
            summary,
            JSON.stringify(metrics),
            triggeredBy,
            startedAt,
            finishedAt,
          ],
        );
      } catch (err) {
        throw err;
      }
    }

    const idx = this.memJobs.findIndex((j) => j.job_key === normalizedKey);
    if (idx >= 0) {
      this.memJobs[idx] = {
        ...this.memJobs[idx],
        last_status: status,
        last_run_at: finishedAt,
        next_run_at: nextRunAt,
        last_summary: summary,
        last_duration_ms: durationMs,
        updated_at: finishedAt,
      };
    }

    const runRecord: JobRunRecord = {
      run_id: runId,
      job_key: normalizedKey,
      trigger_mode: triggerMode,
      status,
      duration_ms: durationMs,
      summary,
      metrics,
      triggered_by: triggeredBy,
      started_at: startedAt,
      finished_at: finishedAt,
    };
    this.memRuns.unshift(runRecord);
    if (this.memRuns.length > 100) this.memRuns.length = 100;

    this.deps.onJobCompleted?.(runRecord);
    return runRecord;
  }

  async tickDueJobs(options: { runNeverExecuted?: boolean } = {}): Promise<JobRunRecord[]> {
    const { jobs } = await this.listJobs();
    const now = Date.now();
    const results: JobRunRecord[] = [];
    for (const job of jobs) {
      if (!job.enabled || this.runningKeys.has(job.job_key)) continue;
      const isDue = Date.parse(job.next_run_at) <= now;
      const neverRan = Boolean(options.runNeverExecuted) && job.last_run_at === null;
      if (isDue || neverRan) {
        const res = await this.runJob(job.job_key, {
          triggerMode: 'SCHEDULED',
          triggeredBy: neverRan && !isDue ? 'startup_bootstrap' : 'hourly_scheduler',
        });
        results.push(res);
      }
    }
    return results;
  }

  async runAllEnabled(triggeredBy = 'superadmin'): Promise<{
    executed: number;
    failed: number;
    runs: JobRunRecord[];
  }> {
    const { jobs } = await this.listJobs();
    const runs: JobRunRecord[] = [];
    for (const job of jobs) {
      if (!job.enabled || this.runningKeys.has(job.job_key)) continue;
      const run = await this.runJob(job.job_key, {
        triggerMode: 'MANUAL',
        triggeredBy,
      });
      runs.push(run);
    }
    return {
      executed: runs.length,
      failed: runs.filter((r) => r.status === 'FAILED').length,
      runs,
    };
  }

  private async executeJobWork(
    jobKey: string,
  ): Promise<{ summary: string; metrics: Record<string, unknown> }> {
    const pool = this.deps.pool;

    if (jobKey === 'hourly_rollup_refresh') {
      if (pool) {
        try {
          await pool.query('SELECT analytics.refresh_metrics_1m()');
          return {
            summary: 'Rollups analíticos (metrics_1m) recalculados no PostgreSQL 16.',
            metrics: { engine: 'postgres_metrics_1m' },
          };
        } catch (err: any) {
          throw err;
        }
      }
      return {
        summary: `Consolidação em memória concluída (${this.deps.store?.events.length ?? 0} eventos).`,
        metrics: { engine: 'memory', events: this.deps.store?.events.length ?? 0 },
      };
    }

    if (jobKey === 'hourly_sla_scan') {
      let openCount = 0;
      let overSlaCount = 0;
      let prazosConfig = PRAZOS_PADRAO;
      // Prazos por etapa (shared/prazos.mjs): entrada na etapa pelo registro do fluxo da Central.
      let prazos = { atrasada: 0, 'vence-hoje': 0, 'vence-em-breve': 0, 'no-prazo': 0 };
      if (pool) {
        let usedSnapshot = false;
        try {
          const snapRes = await pool.query('SELECT adtis.scheduler_sla_snapshot() AS snap');
          const snap = snapRes.rows[0]?.snap;
          if (snap && typeof snap === 'object') {
            usedSnapshot = true;
            openCount = Number(snap.openCount || 0);
            overSlaCount = Number(snap.overSlaCount || 0);
            try {
              if (snap.config) prazosConfig = validarPrazos(snap.config);
            } catch {}
            const rows = Array.isArray(snap.rows) ? snap.rows : [];
            prazos = contarPrazos(rows, new Date(), prazosConfig);
          }
        } catch {}
        if (!usedSnapshot) {
          try {
            const r = await pool.query(`
              SELECT count(*)::integer AS total_open,
                     count(*) FILTER (WHERE updated_at < now() - interval '7 days')::integer AS over_sla
                FROM adtis.analysis
               WHERE state IN ('EM_TRIAGEM', 'EM_AUDITORIA', 'EM_REVISAO')
            `);
            openCount = Number(r.rows[0]?.total_open || 0);
            overSlaCount = Number(r.rows[0]?.over_sla || 0);
          } catch {}
          try {
            const r = await pool.query(`
              SELECT f.stage, f.stage_log, f.created_at
                FROM adtis.analysis_flow f
                JOIN adtis.analysis a ON a.id = f.analysis_id
               WHERE a.state IN ('EM_TRIAGEM', 'EM_AUDITORIA', 'EM_REVISAO')
            `);
            prazos = contarPrazos(r.rows, new Date(), prazosConfig);
          } catch {}
        }
      }
      const lateCount = prazos.atrasada;
      const dueSoonCount = prazos['vence-hoje'] + prazos['vence-em-breve'];
      if (this.deps.webhooks && (overSlaCount > 0 || lateCount > 0)) {
        void this.deps.webhooks.dispatch('sla_scan_completed', {
          open_analyses: openCount,
          over_sla_count: overSlaCount,
          late_by_stage_count: lateCount,
          due_soon_count: dueSoonCount,
          scanned_at: new Date().toISOString(),
        });
      }
      return {
        summary: `${openCount} análise(s) ativa(s); ${overSlaCount} acima do limite de 7 dias; prazos por etapa: ${lateCount} atrasada(s), ${dueSoonCount} vencem em até 2 dias úteis.`,
        metrics: {
          open_analyses: openCount,
          over_sla_count: overSlaCount,
          late_by_stage_count: lateCount,
          due_soon_count: dueSoonCount,
          deadline_rule_version: PRAZOS_VERSAO,
        },
      };
    }

    if (jobKey === 'hourly_abandonment_check') {
      let stalledCount = 0;
      let openAlerts = 0;
      if (pool) {
        try {
          const r = await pool.query(`
            SELECT count(*)::integer AS stalled
              FROM captacao.child_diagnostic
             WHERE stage < 5
               AND updated_at BETWEEN now() - interval '24 hours' AND now() - interval '1 hour'
          `);
          stalledCount = Number(r.rows[0]?.stalled || 0);
        } catch {}
      }
      if (this.deps.childAlerts) {
        const list = await this.deps.childAlerts.listAlerts({ status: 'NOVO' });
        openAlerts = list.length;
      }
      return {
        summary: `${stalledCount} diagnóstico(s) sem avanço recente; ${openAlerts} alerta(s) em aberto.`,
        metrics: { stalled_diagnostics: stalledCount, open_alerts: openAlerts },
      };
    }

    if (jobKey === 'hourly_webhook_health') {
      const hooks = this.deps.webhooks ? await this.deps.webhooks.list() : [];
      const deliveries = this.deps.webhooks ? await this.deps.webhooks.listDeliveries(50) : [];
      const successCount = deliveries.filter((d) => d.success).length;
      const failCount = deliveries.length - successCount;
      return {
        summary: `${hooks.filter((h) => h.active).length} webhook(s) ativo(s); ${successCount} entrega(s) OK e ${failCount} falha(s).`,
        metrics: {
          active_webhooks: hooks.filter((h) => h.active).length,
          deliveries_ok: successCount,
          deliveries_failed: failCount,
        },
      };
    }

    // daily_health_digest (+ varredura diária de evidências públicas quando EVIDENCIA_PUBLICA_ATIVA=true)
    const publicEvidence = await runPublicEvidenceScan(pool).catch(() => ({
      ativa: evidenciaPublicaAtiva(),
      candidates: 0,
      suggestions: 0,
      inserted: 0,
      failures: 1,
    }));
    const [alertsList, approvalsList, templatesList] = await Promise.all([
      this.deps.childAlerts ? this.deps.childAlerts.listAlerts({}) : Promise.resolve([]),
      this.deps.approvals ? this.deps.approvals.list() : Promise.resolve([]),
      this.deps.emailCenter ? this.deps.emailCenter.listTemplates() : Promise.resolve([]),
    ]);
    const pendingApprovals = approvalsList.filter((a) => a.status === 'PENDING').length;
    const eventsCount = this.deps.store?.events.length ?? 0;

    if (this.deps.webhooks) {
      void this.deps.webhooks.dispatch('daily_digest_ready', {
        events_in_window: eventsCount,
        child_alerts_total: alertsList.length,
        pending_approvals: pendingApprovals,
        active_email_templates: templatesList.filter((t) => t.active).length,
        public_evidence: publicEvidence,
        generated_at: new Date().toISOString(),
      });
    }

    return {
      summary: `Resumo diário: ${eventsCount} evento(s), ${alertsList.length} alerta(s), ${pendingApprovals} aprovação(ões) pendente(s), ${templatesList.length} template(s) de e-mail; evidências públicas: ${publicEvidence.ativa ? `${publicEvidence.inserted} nova(s)` : 'desligadas'}.`,
      metrics: {
        events_in_window: eventsCount,
        child_alerts_total: alertsList.length,
        pending_approvals: pendingApprovals,
        email_templates: templatesList.length,
        public_evidence_active: publicEvidence.ativa,
        public_evidence_candidates: publicEvidence.candidates,
        public_evidence_inserted: publicEvidence.inserted,
        public_evidence_failures: publicEvidence.failures,
      },
    };
  }
}
