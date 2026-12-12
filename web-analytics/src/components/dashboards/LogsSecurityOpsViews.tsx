import { useEffect, useState } from 'react';
import { Search, ShieldCheck, RefreshCw, Activity, Mail } from 'lucide-react';
import type { OverviewSnapshot, TimezoneOption } from '../../../../shared/analyticsTypes';
import { formatSystemName, formatTimestamp } from '../../utils/formatters';
import { analyticsFetch } from '../../utils/apiClient';

export function GlobalLogsAuditView({
  snapshot,
  timezone,
  isPaused,
  onTogglePause,
}: {
  snapshot: OverviewSnapshot;
  timezone: TimezoneOption;
  isPaused: boolean;
  onTogglePause: () => void;
}) {
  const [search, setSearch] = useState('');
  const [mode, setMode] = useState<'events' | 'audit'>('events');

  const filteredEvents = snapshot.recent_events.filter((e) => {
    if (!search) return true;
    const q = search.toLowerCase();
    return (
      e.event_name.toLowerCase().includes(q) ||
      e.trace_id.toLowerCase().includes(q) ||
      e.page_id.toLowerCase().includes(q) ||
      e.service.toLowerCase().includes(q)
    );
  });

  const filteredAudits = snapshot.audit_logs.filter((a) => {
    if (!search) return true;
    const q = search.toLowerCase();
    return (
      a.action.toLowerCase().includes(q) ||
      a.actor_email.toLowerCase().includes(q) ||
      a.trace_id.toLowerCase().includes(q) ||
      a.sanitized_detail.toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-[#0D2925]">11. Central Global de Logs e Auditoria</h2>
          <p className="text-xs text-[#4A6560]">
            Timeline unificada com correlação trace_id · Campos sensíveis sanitizados na ingestão · Pausar interface não interrompe coleta
          </p>
        </div>
        <button
          type="button"
          onClick={onTogglePause}
          className="px-3.5 py-2 text-xs font-semibold bg-white border border-[#E1EAE6] hover:bg-[#F1F5F3] text-[#14574B] rounded-md"
        >
          {isPaused ? 'Retomar Stream UI' : 'Pausar Stream UI'}
        </button>
      </div>

      <div className="bg-white border border-[#E1EAE6] rounded-lg p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 bg-[#F1F5F3] border border-[#E1EAE6] p-0.5 rounded-md">
          <button
            type="button"
            onClick={() => setMode('events')}
            className={`px-3 py-1.5 text-xs font-medium rounded ${
              mode === 'events' ? 'bg-white text-[#0D2925] border border-[#E1EAE6]' : 'text-[#4A6560]'
            }`}
          >
            Eventos dos 3 Sistemas ({filteredEvents.length})
          </button>
          <button
            type="button"
            onClick={() => setMode('audit')}
            className={`px-3 py-1.5 text-xs font-medium rounded ${
              mode === 'audit' ? 'bg-white text-[#0D2925] border border-[#E1EAE6]' : 'text-[#4A6560]'
            }`}
          >
            Trilha de Auditoria ({filteredAudits.length})
          </button>
        </div>

        <div className="relative flex-1 min-w-[240px] max-w-md">
          <Search className="w-3.5 h-3.5 text-[#4A6560] absolute left-3 top-2.5" aria-hidden="true" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filtrar por trace_id, evento, rota ou ator..."
            className="w-full pl-8 pr-3 py-1.5 text-xs border border-[#E1EAE6] rounded-md text-[#0D2925]"
          />
        </div>
      </div>

      <div className="bg-white border border-[#E1EAE6] rounded-lg overflow-hidden">
        <div className="overflow-x-auto max-h-[540px]">
          {mode === 'events' ? (
            <table className="w-full text-left border-collapse text-xs">
              <thead className="bg-[#F1F5F3] text-[#0D2925] sticky top-0">
                <tr>
                  <th className="py-2.5 px-3 font-semibold border-b border-[#E1EAE6]">Horário</th>
                  <th className="py-2.5 px-3 font-semibold border-b border-[#E1EAE6]">Sistema / Serviço</th>
                  <th className="py-2.5 px-3 font-semibold border-b border-[#E1EAE6]">Evento</th>
                  <th className="py-2.5 px-3 font-semibold border-b border-[#E1EAE6]">Rota</th>
                  <th className="py-2.5 px-3 font-semibold border-b border-[#E1EAE6]">Trace ID</th>
                  <th className="py-2.5 px-3 font-semibold border-b border-[#E1EAE6]">Origem</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E1EAE6]">
                {filteredEvents.map((ev) => (
                  <tr key={ev.event_id} className="hover:bg-[#F1F5F3]/60">
                    <td className="py-2 px-3 font-mono tabular-nums whitespace-nowrap text-[#4A6560]">
                      {formatTimestamp(ev.occurred_at, timezone)}
                    </td>
                    <td className="py-2 px-3 whitespace-nowrap">
                      <span className="font-medium text-[#0D2925]">{formatSystemName(ev.system)}</span>
                      <span className="text-[#4A6560]"> · {ev.service}</span>
                    </td>
                    <td className="py-2 px-3 font-mono font-medium text-[#14574B]">{ev.event_name}</td>
                    <td className="py-2 px-3 font-mono text-[11px] text-[#0D2925]">{ev.page_id}</td>
                    <td className="py-2 px-3 font-mono text-[11px] text-[#4A6560]">{ev.trace_id}</td>
                    <td className="py-2 px-3 text-[#4A6560]">
                      {ev.origin === 'prototype_simulator' ? 'Protótipo' : 'Real'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <table className="w-full text-left border-collapse text-xs">
              <thead className="bg-[#F1F5F3] text-[#0D2925] sticky top-0">
                <tr>
                  <th className="py-2.5 px-3 font-semibold border-b border-[#E1EAE6]">Horário</th>
                  <th className="py-2.5 px-3 font-semibold border-b border-[#E1EAE6]">Ator / Perfil</th>
                  <th className="py-2.5 px-3 font-semibold border-b border-[#E1EAE6]">Ação</th>
                  <th className="py-2.5 px-3 font-semibold border-b border-[#E1EAE6]">Resultado</th>
                  <th className="py-2.5 px-3 font-semibold border-b border-[#E1EAE6]">Detalhes Sanitizados</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E1EAE6]">
                {filteredAudits.map((a) => (
                  <tr key={a.audit_id} className="hover:bg-[#F1F5F3]/60">
                    <td className="py-2 px-3 font-mono tabular-nums whitespace-nowrap text-[#4A6560]">
                      {formatTimestamp(a.occurred_at, timezone)}
                    </td>
                    <td className="py-2 px-3">
                      <div className="font-medium text-[#0D2925]">{a.actor_email}</div>
                      <div className="text-[11px] text-[#4A6560]">{a.actor_role}</div>
                    </td>
                    <td className="py-2 px-3 font-mono text-[11px] text-[#0D2925]">{a.action}</td>
                    <td className={`py-2 px-3 font-semibold ${a.result === 'negado' ? 'text-[#B91C1C]' : 'text-[#14574B]'}`}>
                      {a.result}
                    </td>
                    <td className="py-2 px-3 text-[#4A6560]">{a.sanitized_detail}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
}

interface SecurityData {
  active_sessions: Array<{
    token_preview: string;
    email: string;
    role: string;
    mfa_verified: boolean;
    issued_at: string;
    expires_at: string;
  }>;
  denied_attempts: Array<{
    audit_id: string;
    occurred_at: string;
    actor_email: string;
    actor_role: string;
    action: string;
    sanitized_detail: string;
  }>;
  alert_rules: Array<{
    rule_id: string;
    name: string;
    metric: string;
    threshold: number;
    unit: string;
    severity: string;
    email_recipient: string;
  }>;
  alert_deliveries: Array<{
    delivery_id: string;
    rule_name: string;
    sent_at: string;
    recipient: string;
    status: string;
  }>;
}

export function SecurityCenterView({
  authToken,
  timezone,
}: {
  authToken?: string;
  timezone: TimezoneOption;
}) {
  const [secData, setSecData] = useState<SecurityData | null>(null);

  useEffect(() => {
    analyticsFetch('/api/analytics/security')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!d) return;
        setSecData({
          ...d,
          active_sessions: Array.isArray(d.active_sessions) ? d.active_sessions : [],
          denied_attempts: Array.isArray(d.denied_attempts) ? d.denied_attempts : [],
        });
      })
      .catch(() => {});
  }, [authToken]);

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-lg font-bold text-[#0D2925]">12. Segurança, Sessões e Bloqueios RBAC</h2>
        <p className="text-xs text-[#4A6560]">
          Monitoramento de acessos negados (HTTP 403), sessões curtas ativas do Super Administrador e proteção contra exposição de IPs/tokens
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <section className="bg-white border border-[#E1EAE6] rounded-lg p-5 space-y-3">
          <div className="flex items-center gap-2 text-[#14574B] text-xs font-semibold">
            <ShieldCheck className="w-4 h-4" aria-hidden="true" />
            <span>Sessões Ativas Autenticadas (Conta Única)</span>
          </div>
          {!secData ? (
            <p className="text-xs text-[#4A6560]">Carregando sessões...</p>
          ) : (
            <div className="divide-y divide-[#E1EAE6] border border-[#E1EAE6] rounded-md">
              {(secData.active_sessions ?? []).map((s, idx) => (
                <div key={idx} className="p-3 text-xs space-y-1">
                  <div className="flex justify-between font-medium text-[#0D2925]">
                    <span>{s.email} (MFA verificado)</span>
                    <span className="font-mono text-[#14574B]">{s.token_preview}</span>
                  </div>
                  <div className="text-[11px] text-[#4A6560] font-mono tabular-nums">
                    Emitido: {formatTimestamp(s.issued_at, timezone)} · Expira: {formatTimestamp(s.expires_at, timezone)}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="bg-white border border-[#E1EAE6] rounded-lg p-5 space-y-3">
          <h3 className="text-sm font-bold text-[#0D2925]">Tentativas Negadas / Violações RBAC</h3>
          {!(secData?.denied_attempts?.length) ? (
            <div className="p-6 bg-[#F1F5F3] border border-[#E1EAE6] rounded-md text-xs text-[#4A6560] text-center">
              Nenhuma tentativa negada registrada nesta sessão. Teste perfis não-Super-Admin na tela de login para auditar o bloqueio 403.
            </div>
          ) : (
            <div className="divide-y divide-[#E1EAE6] border border-[#E1EAE6] rounded-md max-h-[260px] overflow-y-auto">
              {(secData?.denied_attempts ?? []).map((d) => (
                <div key={d.audit_id} className="p-3 text-xs space-y-1">
                  <div className="flex justify-between">
                    <span className="font-semibold text-[#B91C1C]">
                      {d.action} · {d.actor_role}
                    </span>
                    <span className="font-mono tabular-nums text-[11px] text-[#4A6560]">
                      {formatTimestamp(d.occurred_at, timezone)}
                    </span>
                  </div>
                  <div className="text-[#4A6560]">{d.sanitized_detail}</div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

export function OperationsCenterView({
  snapshot,
  timezone,
}: {
  authToken?: string;
  snapshot: OverviewSnapshot;
  timezone: TimezoneOption;
}) {
  const [connResult, setConnResult] = useState<string | null>(null);
  const [restartTarget, setRestartTarget] = useState('svc_ingestion_query');
  const [confirmRestart, setConfirmRestart] = useState(false);
  const [opFeedback, setOpFeedback] = useState<string | null>(null);
  const [alertFeedback, setAlertFeedback] = useState<string | null>(null);

  const runConnectivityTest = async (target: string) => {
    setConnResult(null);
    const res = await analyticsFetch('/api/analytics/operations/connectivity-test', {
      method: 'POST',
      body: JSON.stringify({ target }),
    });
    const data = await res.json();
    if (res.ok) {
      setConnResult(`Conectividade confirmada para ${data.target}: ${data.latency_ms} ms (${formatTimestamp(data.checked_at_utc, timezone)})`);
    } else {
      setConnResult(data.message || 'Falha no teste de conectividade.');
    }
  };

  const triggerControlledRestart = async () => {
    if (!confirmRestart) {
      setOpFeedback('Marque a confirmação explícita antes de executar o reinício controlado.');
      return;
    }
    const res = await analyticsFetch('/api/analytics/operations/restart-service', {
      method: 'POST',
      body: JSON.stringify({ service_id: restartTarget, confirmed: true }),
    });
    const data = await res.json();
    setOpFeedback(data.message || 'Operação registrada.');
    setConfirmRestart(false);
  };

  const triggerTestAlert = async () => {
    const res = await analyticsFetch('/api/analytics/operations/test-alert', {
      method: 'POST',
      body: JSON.stringify({ rule_id: 'rule_err_rate' }),
    });
    const data = await res.json();
    if (res.ok && data.delivery) {
      setAlertFeedback(`Alerta "${data.delivery.rule_name}" processado: ${data.delivery.status} (${data.delivery.recipient}).`);
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-lg font-bold text-[#0D2925]">13. Central de Operações Controladas</h2>
        <p className="text-xs text-[#4A6560]">
          Testes de conectividade, reinício pré-definido de microsserviços com trava anti-concorrência e testes de alerta deduplicado · Sem shell arbitrário
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Connectivity Check */}
        <section className="bg-white border border-[#E1EAE6] rounded-lg p-5 space-y-4">
          <div className="flex items-center gap-2 text-[#14574B] text-sm font-bold">
            <Activity className="w-4 h-4" aria-hidden="true" />
            <span>Testes de Conectividade</span>
          </div>
          <p className="text-xs text-[#4A6560]">
            Valida alcance e tempo de resposta dos alvos permitidos com registro na trilha de auditoria.
          </p>
          <div className="flex flex-wrap gap-2">
            {['adtis_principal', 'sistema_filho', 'portal_empresa', 'postgres_pool', 'redis_presence'].map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => runConnectivityTest(t)}
                className="px-3 py-1.5 text-xs font-medium bg-[#F1F5F3] hover:bg-[#E1EAE6] border border-[#E1EAE6] text-[#0D2925] rounded-md"
              >
                Testar {t}
              </button>
            ))}
          </div>
          {connResult && (
            <div className="p-3 bg-[#F1F5F3] border border-[#14574B] rounded-md text-xs text-[#0D2925]">
              {connResult}
            </div>
          )}
        </section>

        {/* Controlled Service Restart */}
        <section className="bg-white border border-[#E1EAE6] rounded-lg p-5 space-y-4">
          <div className="flex items-center gap-2 text-[#14574B] text-sm font-bold">
            <RefreshCw className="w-4 h-4" aria-hidden="true" />
            <span>Reinício Controlado de Serviço</span>
          </div>
          <p className="text-xs text-[#4A6560]">
            Operação pré-definida e auditada. Bloqueia execuções concorrentes sobre o mesmo serviço.
          </p>
          <div>
            <label htmlFor="restart-svc" className="block text-xs font-semibold text-[#0D2925] mb-1">
              Microsserviço Alvo
            </label>
            <select
              id="restart-svc"
              value={restartTarget}
              onChange={(e) => setRestartTarget(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-[#E1EAE6] rounded-md bg-white text-[#0D2925]"
            >
              {snapshot.services.map((s) => (
                <option key={s.service_id} value={s.service_id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>
          <label className="flex items-start gap-2 text-xs text-[#0D2925] cursor-pointer">
            <input
              type="checkbox"
              checked={confirmRestart}
              onChange={(e) => setConfirmRestart(e.target.checked)}
              className="mt-0.5 accent-[#14574B]"
            />
            <span>Confirmo que desejo executar o procedimento controlado e registrar na auditoria.</span>
          </label>
          <button
            type="button"
            onClick={triggerControlledRestart}
            className="w-full py-2 px-4 text-xs font-semibold bg-[#14574B] hover:bg-[#0E3A34] text-white rounded-md transition-colors"
          >
            Executar Reinício Pré-Definido
          </button>
          {opFeedback && (
            <div className="p-3 bg-[#F1F5F3] border border-[#E1EAE6] rounded-md text-xs text-[#0D2925]">
              {opFeedback}
            </div>
          )}
        </section>

        {/* Alert Deduplication Test */}
        <section className="bg-white border border-[#E1EAE6] rounded-lg p-5 space-y-4">
          <div className="flex items-center gap-2 text-[#14574B] text-sm font-bold">
            <Mail className="w-4 h-4" aria-hidden="true" />
            <span>Alertas por E-mail e Anti-Spam</span>
          </div>
          <p className="text-xs text-[#4A6560]">
            Dispare um teste de alerta determinístico. Disparos repetidos dentro da janela de cooldown são suprimidos automaticamente.
          </p>
          <button
            type="button"
            onClick={triggerTestAlert}
            className="w-full py-2 px-4 text-xs font-semibold bg-white border border-[#14574B] text-[#14574B] hover:bg-[#F1F5F3] rounded-md transition-colors"
          >
            Disparar Teste de Alerta Deduplicado
          </button>
          {alertFeedback && (
            <div className="p-3 bg-[#F1F5F3] border border-[#E1EAE6] rounded-md text-xs text-[#0D2925]">
              {alertFeedback}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
