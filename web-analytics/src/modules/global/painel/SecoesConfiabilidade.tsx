/** Seções 08–11: saúde de APIs, infraestrutura, incidentes e logs — com as ações oficiais. */
import { useState } from 'react';
import type { IncidentStatus, ServiceHealthRecord } from '../../../../../shared/analyticsTypes';
import { Cartao, Estat, Kpi, Retorno, Secao, Selo, Tabela } from './Base';
import { Barras, GraficoColunas, Legenda } from './Graficos';
import type { ContextoPainel } from './contexto';
import { CORES, curtoSistema, dataHora, duracao, nomeSistema, num, parte, pct, somar } from './formato';

const ESTADO_SERVICO: Record<ServiceHealthRecord['status'], [string, 'ok' | 'warn' | 'err']> = {
  operacional: ['Online', 'ok'],
  degradado: ['Atenção', 'warn'],
  indisponivel: ['Indisponível', 'err'],
  sem_dados: ['Sem dados', 'warn'],
};

export function S08Apis({ c }: { c: ContextoPainel }) {
  const { snap } = c;
  const servicos = snap.services ?? [];
  const comP95 = servicos.filter((s) => s.p95_ms !== null);
  const http = [
    { rotulo: '2xx', valor: somar(servicos, (s) => s.http_2xx), cor: '#14574b' },
    { rotulo: '3xx', valor: somar(servicos, (s) => s.http_3xx), cor: '#2f9b83' },
    { rotulo: '4xx', valor: somar(servicos, (s) => s.http_4xx), cor: '#387fbe' },
    { rotulo: '5xx', valor: somar(servicos, (s) => s.http_5xx), cor: '#c64e50' },
  ];
  const totalHttp = somar(http, (h) => h.valor);
  return (
    <Secao id="s08" numero="08" area="reliability" titulo="Saúde de APIs e endpoints" descricao="Percentis de latência, respostas HTTP e matriz de serviços." natureza={{ texto: 'Medido' }} paineis={4}
      stats={[{ rotulo: 'Req / min', valor: num(snap?.kpis?.requests_per_minute), nota: 'todos os serviços' }, { rotulo: 'Serviços online', valor: `${servicos.filter((s) => s.status === 'operacional').length} / ${servicos.length}`, nota: 'última verificação' }, { rotulo: 'Respostas 5xx', valor: num(http[3].valor), nota: totalHttp ? pct(parte(http[3].valor, totalHttp), 1) + ' das respostas' : 'sem requisições' }]}>
      <div className="row">
        <Cartao titulo="Latência p95 por serviço" sub="ms" col={6} tipo="chart">
          <GraficoColunas rotulos={comP95.map((s) => s.name)} valores={comP95.map((s) => Math.round(s.p95_ms ?? 0))} cores={CORES} unidade=" ms" aria="Latência p95 por serviço" />
        </Cartao>
        <Cartao titulo="Distribuição HTTP 2xx / 3xx / 4xx / 5xx" sub="respostas no período" col={6} tipo="chart">
          <Barras itens={http.map((h) => ({ rotulo: h.rotulo, valor: h.valor, exibir: totalHttp ? pct(parte(h.valor, totalHttp), 1) : '—' }))} vazio="Nenhuma resposta HTTP registrada." />
          <Legenda itens={http.map((h) => [h.cor, h.rotulo, num(h.valor)])}><span className="muted">{num(totalHttp)} respostas registradas</span></Legenda>
        </Cartao>
      </div>
      <div className="row">
        <Cartao titulo="Matriz operacional de serviços" col={6} tipo="table">
          <Tabela
            linhas={servicos}
            chave={(s) => s.service_id}
            colunas={[
              { titulo: 'Serviço', valor: (s) => <span title={s.dependencies.join(', ')}>{s.name}<small className="sub"> {curtoSistema(s.system)}</small></span> },
              { titulo: 'p50', num: true, valor: (s) => num(s.p50_ms) },
              { titulo: 'p95', num: true, valor: (s) => num(s.p95_ms) },
              { titulo: 'p99', num: true, valor: (s) => num(s.p99_ms) },
              { titulo: 'Erro %', num: true, valor: (s) => pct(s.error_rate_percent, 1) },
              { titulo: 'Estado', valor: (s) => <Selo tom={ESTADO_SERVICO[s.status][1]}>{ESTADO_SERVICO[s.status][0]}</Selo> },
            ]}
          />
        </Cartao>
        <Cartao titulo="Endpoints mais lentos e com mais falhas" col={6} tipo="table">
          <Tabela
            linhas={snap.slow_endpoints ?? []}
            chave={(e) => e.system + e.endpoint}
            colunas={[
              { titulo: 'Endpoint', valor: (e) => e.endpoint },
              { titulo: 'Req.', num: true, valor: (e) => num(e.requests) },
              { titulo: 'p95', num: true, valor: (e) => num(Math.round(e.p95_ms)) },
              { titulo: 'Falhas', num: true, valor: (e) => num(e.errors) },
            ]}
          />
        </Cartao>
      </div>
    </Secao>
  );
}

const estadoTexto = (s: string) => (s === 'connected' || s === 'online' || s === 'conectado' ? 'Online' : s === 'not_configured' || s === 'nao_configurado' ? 'Não configurado' : s);

export function S09Infra({ c }: { c: ContextoPainel }) {
  const { snap } = c;
  const inf = snap.infra;
  const servicos = (snap.services ?? []).filter((s) => s.cpu_percent !== null || s.memory_mb !== null);
  const so = inf?.self_observability;
  return (
    <Secao id="s09" numero="09" area="reliability" titulo="Infraestrutura e integrações" descricao="Processo Node.js, PostgreSQL, Redis, filas e integrações externas." natureza={{ texto: 'Depende de configuração', alerta: true }} paineis={3}
      stats={[{ rotulo: 'Memória RSS', valor: `${num(inf?.host_memory_rss_mb)} MB`, nota: `heap ${num(inf?.host_memory_heap_used_mb)} MB` }, { rotulo: 'PostgreSQL', valor: estadoTexto(inf?.postgres_status ?? '—'), nota: inf?.postgres_connections_used != null ? `${inf.postgres_connections_used}/${inf.postgres_connections_max ?? '—'} conexões` : 'conexões sem medição' }, { rotulo: 'Uptime', valor: duracao(inf?.host_uptime_sec), nota: 'processo atual' }]}>
      <div className="smallstats">
        <Kpi rotulo="CPU Node.js" valor={inf?.host_cpu_percent == null ? '—' : pct(inf.host_cpu_percent)} nota={inf?.host_cpu_percent == null ? 'Sem medição' : 'Processo'} cor="#14574b" />
        <Kpi rotulo="Memória" valor={`${num(inf?.host_memory_rss_mb)} MB`} nota="RSS do processo" cor="#2f9b83" />
        <Kpi rotulo="PostgreSQL" valor={estadoTexto(inf?.postgres_status ?? '—')} nota={inf?.postgres_slow_queries != null ? `${inf.postgres_slow_queries} consultas lentas` : 'Consultas lentas sem medição'} cor="#387fbe" />
        <Kpi rotulo="Fila / DLQ" valor={`${num(inf?.bullmq_pending)} / ${num(inf?.bullmq_dlq ?? snap?.counts?.dlq_events)}`} nota={`Redis: ${estadoTexto(inf?.redis_status ?? '—')}`} cor="#8170ba" />
      </div>
      <div className="row">
        <Cartao titulo="Consumo de CPU por serviço" sub="%" col={5}>
          <Barras itens={servicos.filter((s) => s.cpu_percent !== null).map((s) => ({ rotulo: s.name, valor: s.cpu_percent ?? 0, exibir: pct(s.cpu_percent) }))} vazio="Nenhum serviço reporta CPU." />
        </Cartao>
        <Cartao titulo="Recursos por serviço / contêiner" col={4} tipo="table">
          <Tabela
            linhas={servicos}
            chave={(s) => s.service_id}
            vazio="Nenhum serviço reporta CPU ou memória."
            colunas={[
              { titulo: 'Serviço', valor: (s) => s.name },
              { titulo: 'CPU', num: true, valor: (s) => pct(s.cpu_percent) },
              { titulo: 'RAM', num: true, valor: (s) => (s.memory_mb === null ? '—' : `${num(Math.round(s.memory_mb))} MB`) },
            ]}
          />
        </Cartao>
        <Cartao titulo="Integrações externas" col={3} tipo="table">
          <Tabela
            linhas={[...(inf?.external_integrations ?? []).map((i) => ({ nome: i.name, estado: i.status === 'operacional' ? 'Operacional' : 'Degradado', tom: i.status === 'operacional' ? 'ok' : 'warn', det: `${num(i.latency_ms)} ms · ${num(i.failures)} falhas` })), { nome: 'Redis', estado: estadoTexto(inf?.redis_status ?? '—'), tom: inf?.redis_status === 'connected' ? 'ok' : 'warn', det: inf?.redis_memory_mb != null ? `${num(inf.redis_memory_mb)} MB` : 'sem medição' }]}
            chave={(i) => i.nome}
            colunas={[
              { titulo: 'Integração', valor: (i) => <span title={i.det}>{i.nome}</span> },
              { titulo: 'Estado', valor: (i) => <Selo tom={i.tom as 'ok' | 'warn'}>{i.estado}</Selo> },
            ]}
          />
        </Cartao>
      </div>
      {so && (
        <div className="session-summary">
          <Estat rotulo="Rejeição na ingestão" valor={pct(so.rejection_rate_percent, 1)} nota={`${num(snap?.counts?.rejected_events)} eventos rejeitados`} cor="#c64e50" />
          <Estat rotulo="Buffer de eventos" valor={`${num(so.buffer_events_count)} / ${num(so.buffer_capacity)}`} nota="Ocupação atual" cor="#387fbe" />
          <Estat rotulo="Agregação média" valor={so.avg_aggregation_ms == null ? '—' : `${num(Math.round(so.avg_aggregation_ms))} ms`} nota="Por snapshot" cor="#2f9b83" />
          <Estat rotulo="Atraso de ingestão" valor={`${num(snap?.counts?.ingestion_lag_ms)} ms`} nota="Último evento recebido" cor="#8170ba" />
        </div>
      )}
    </Secao>
  );
}

const SEVERIDADE: Record<string, [string, 'ok' | 'warn' | 'err']> = { low: ['Baixa', 'ok'], medium: ['Média', 'warn'], high: ['Alta', 'err'], critical: ['Crítica', 'err'] };
const STATUS_INC: Array<[IncidentStatus, string]> = [['novo', 'Novo'], ['reconhecido', 'Reconhecido'], ['investigando', 'Investigando'], ['resolvido', 'Resolvido']];

export function S10Incidentes({ c }: { c: ContextoPainel }) {
  const { snap, tz } = c;
  const [msg, setMsg] = useState<string | null>(null);
  const incidentes = [...(snap.incidents ?? [])].sort((a, b) => Number(a.status === 'resolvido') - Number(b.status === 'resolvido') || Date.parse(b.last_seen_at) - Date.parse(a.last_seen_at));
  const abertos = incidentes.filter((i) => i.status !== 'resolvido');
  return (
    <Secao id="s10" numero="10" area="reliability" titulo="Erros e incidentes" descricao="Assinaturas agrupadas, responsáveis, histórico e correlação por trace_id." natureza={{ texto: 'Medido' }} paineis={1} meia
      stats={[{ rotulo: 'Abertos', valor: num(abertos.length), nota: `${incidentes.filter((i) => i.status === 'novo').length} novos` }, { rotulo: 'Ocorrências', valor: num(somar(abertos, (i) => i.occurrences)), nota: 'incidentes abertos' }, { rotulo: 'Sessões afetadas', valor: num(somar(abertos, (i) => i.affected_sessions)), nota: 'incidentes abertos' }]}>
      <div className="row">
        <Cartao titulo="Incidentes prioritários" col={12}>
          <Retorno msg={msg} />
          {incidentes.length ? (
            incidentes.slice(0, 8).map((i) => (
              <div className="incident" key={i.incident_id}>
                <b>{i.title} · {i.service}</b>
                <p>{num(i.occurrences)} ocorrências · {nomeSistema(i.system)} · {num(i.affected_sessions)} sessões · visto {dataHora(i.last_seen_at, tz)}{i.origin === 'prototype_simulator' ? ' · protótipo' : ''}</p>
                <p className="trace">trace {i.trace_id}{i.assignee ? ` · ${i.assignee}` : ''}</p>
                <span className="incident-acoes">
                  <Selo tom={SEVERIDADE[i.severity]?.[1] ?? 'warn'}>{SEVERIDADE[i.severity]?.[0] ?? i.severity}</Selo>
                  <select aria-label={`Status do incidente ${i.title}`} className="tiny" value={i.status} onChange={(e) => c.alterarIncidente(i.incident_id, e.target.value as IncidentStatus)}>
                    {STATUS_INC.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
                  </select>
                  {i.status === 'novo' && (
                    <button type="button" className="tiny" onClick={() => setMsg(c.reconhecerIncidente(i.incident_id) ? `Reconhecimento de "${i.title}" enviado pelo canal em tempo real.` : 'Canal em tempo real indisponível; use o seletor de status.')}>Reconhecer</button>
                  )}
                </span>
              </div>
            ))
          ) : (
            <div className="placeholder">Nenhum incidente registrado neste período.</div>
          )}
        </Cartao>
      </div>
    </Secao>
  );
}

const RESULTADO: Record<string, 'ok' | 'warn' | 'err'> = { sucesso: 'ok', negado: 'warn', erro: 'err' };

export function S11Logs({ c }: { c: ContextoPainel }) {
  const { snap, tz } = c;
  const [busca, setBusca] = useState('');
  const [tipo, setTipo] = useState<'eventos' | 'auditoria' | 'tempo_real'>('eventos');
  const [nota, setNota] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const q = busca.trim().toLowerCase();
  const eventos = (snap?.recent_events ?? []).filter((e) => !q || [e.event_name, e.trace_id, e.page_id, e.service].join(' ').toLowerCase().includes(q));
  const auditoria = (snap?.audit_logs ?? []).filter((a) => !q || [a.action, a.trace_id, a.resource, a.sanitized_detail, a.actor_email].join(' ').toLowerCase().includes(q));
  const enviar = () => {
    const t = nota.trim();
    if (!t) return;
    const ok = c.enviarNota(t);
    setMsg(ok ? 'Nota operacional enviada aos operadores conectados.' : 'Canal em tempo real indisponível. Nota não enviada.');
    if (ok) setNota('');
  };
  return (
    <Secao id="s11" numero="11" area="reliability" titulo="Logs globais e auditoria" descricao="Eventos sanitizados, auditoria e canal operacional em tempo real." natureza={{ texto: 'Medido' }} paineis={1} meia
      stats={[{ rotulo: 'Eventos recentes', valor: num(snap?.recent_events?.length), nota: `${num(snap?.counts?.real_events)} reais no período` }, { rotulo: 'Registros de auditoria', valor: num(snap?.audit_logs?.length), nota: 'mais recentes' }, { rotulo: 'Mensagens ao vivo', valor: num(c.feedWs.length), nota: 'WebSocket' }]}>
      <div className="row">
        <Cartao titulo="Timeline de eventos" col={12} tipo="table">
          <div className="formrow">
            <input aria-label="Buscar evento ou trace_id" placeholder="Buscar evento ou trace_id" value={busca} onChange={(e) => setBusca(e.target.value)} />
            <select aria-label="Tipo de registro" value={tipo} onChange={(e) => setTipo(e.target.value as typeof tipo)}>
              <option value="eventos">Eventos</option><option value="auditoria">Auditoria</option><option value="tempo_real">Tempo real</option>
            </select>
          </div>
          {tipo === 'eventos' && (
            <Tabela
              linhas={eventos.slice(0, 50)}
              chave={(e) => e.event_id}
              colunas={[
                { titulo: 'Horário', valor: (e) => dataHora(e.occurred_at, tz, 'hora') },
                { titulo: 'Sistema', valor: (e) => curtoSistema(e.system) },
                { titulo: 'Evento', valor: (e) => <span title={`trace ${e.trace_id}`}>{e.event_name}</span> },
                { titulo: 'Rota', valor: (e) => e.page_id },
                { titulo: 'Status', num: true, valor: (e) => String(e.properties?.http_status ?? e.properties?.status_code ?? e.properties?.status ?? '—') },
              ]}
            />
          )}
          {tipo === 'auditoria' && (
            <Tabela
              linhas={auditoria.slice(0, 50)}
              chave={(a) => a.audit_id}
              colunas={[
                { titulo: 'Horário', valor: (a) => dataHora(a.occurred_at, tz) },
                { titulo: 'Ator', valor: (a) => <span title={a.actor_role}>{a.actor_email}</span> },
                { titulo: 'Ação', valor: (a) => <span title={a.sanitized_detail}>{a.action}</span> },
                { titulo: 'Resultado', valor: (a) => <Selo tom={RESULTADO[a.result] ?? 'warn'}>{a.result}</Selo> },
              ]}
            />
          )}
          {tipo === 'tempo_real' && (
            <>
              <div className="formrow">
                <input aria-label="Nota operacional" placeholder="Nota para os operadores conectados" maxLength={280} value={nota} onChange={(e) => setNota(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') enviar(); }} />
                <button type="button" onClick={enviar} disabled={!nota.trim() || c.pausado}>Enviar nota</button>
              </div>
              <Retorno msg={msg} />
              <Tabela
                linhas={c.feedWs.map((m, i) => ({ m, i }))}
                chave={({ i }) => String(i)}
                vazio={c.pausado ? 'Fluxo pausado.' : 'Aguardando mensagens do canal em tempo real.'}
                colunas={[
                  { titulo: 'Tipo', valor: ({ m }) => m.type },
                  { titulo: 'Conteúdo', valor: ({ m }) => String(m.message ?? m.event_name ?? m.incidentId ?? m.title ?? '—') },
                  { titulo: 'Origem', valor: ({ m }) => String(m.actor ?? m.system ?? '—') },
                ]}
              />
            </>
          )}
        </Cartao>
      </div>
    </Secao>
  );
}
