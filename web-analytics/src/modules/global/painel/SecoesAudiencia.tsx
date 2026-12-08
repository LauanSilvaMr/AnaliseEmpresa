/** Seções 01–04: visão executiva, tráfego, sessões ao vivo e território (dados do snapshot real). */
import { useMemo, useState } from 'react';
import type { ActiveSessionRecord } from '../../../../../shared/analyticsTypes';
import { Cartao, Estat, Kpi, Secao, Selo, Tabela } from './Base';
import { Barras, GraficoLinhas, Legenda, MapaCalor } from './Graficos';
import type { ContextoPainel } from './contexto';
import { agrupar, corSistema, curtoSistema, dataHora, duracao, horaNoFuso, nomeSistema, num, parte, pct, REGIOES, somar, UF_REGIAO } from './formato';

const delta = (v: number | undefined) => (typeof v === 'number' && Number.isFinite(v) && v !== 0 ? `${v > 0 ? '▲' : '▼'} ${pct(Math.abs(v))} vs. período anterior` : 'sem variação');

export function S01Executiva({ c }: { c: ContextoPainel }) {
  const { snap, rotulos, comparar } = c;
  const k = snap.kpis;
  const ts = snap.timeseries ?? [];
  const sessoes = snap.traffic_breakdown;
  const conclusao = k.forms_started ? Math.round((k.forms_completed / k.forms_started) * 100) : null;
  const emAnalise = (snap.incidents ?? []).filter((i) => i.status === 'reconhecido' || i.status === 'investigando').length;
  const series = [{ n: 'Pageviews', c: '#14574b', v: ts.map((p) => p.pageviews) }];
  if (comparar) series.push({ n: 'Período anterior', c: '#9bb5ab', v: ts.map((p) => p.prev_pageviews) });
  return (
    <Secao id="s01" numero="01" area="overview" titulo="Visão Global Executiva" descricao="Indicadores de uso, formulários, disponibilidade e comparativo dos sistemas." natureza={{ texto: 'Medido no servidor' }} paineis={2}
      stats={[{ rotulo: 'Usuários online', valor: num(k.online_users), nota: `${num(k.sessions_active)} sessões ativas` }, { rotulo: 'Pageviews', valor: num(k.pageviews), nota: delta(snap.kpi_deltas?.pageviews_percent) }, { rotulo: 'Erros críticos', valor: num(k.critical_errors), nota: delta(snap.kpi_deltas?.errors_percent) }]}>
      <div className="kpis">
        <Kpi rotulo="Usuários online" valor={num(k.online_users)} nota={`${num(k.sessions_active)} sessões ativas`} cor="#14574b" />
        <Kpi rotulo="Únicos est." valor={num(k.estimated_unique_visitors)} nota={delta(snap.kpi_deltas?.visitors_percent)} cor="#2f9b83" />
        <Kpi rotulo="Pageviews" valor={num(k.pageviews)} nota={`${num(sessoes?.avg_pages_per_session)} pág./sessão`} cor="#387fbe" serie={ts.map((p) => p.pageviews)} rotulosSerie={rotulos} />
        <Kpi rotulo="Eventos / min" valor={num(k.events_per_minute)} nota={delta(snap.kpi_deltas?.events_percent)} cor="#8170ba" serie={ts.map((p) => p.events)} rotulosSerie={rotulos} />
        <Kpi rotulo="Formulários" valor={`${num(k.forms_started)} / ${num(k.forms_completed)}`} nota={conclusao === null ? 'Nenhum iniciado' : `${conclusao}% concluídos`} cor="#be8428" />
        <Kpi rotulo="Disponib. APIs" valor={k.service_availability_percent === null ? '—' : pct(k.service_availability_percent, 1)} nota={k.service_availability_percent === null ? 'Sem verificação' : 'Serviços monitorados'} cor="#2f9b83" />
        <Kpi rotulo="Erros críticos" valor={num(k.critical_errors)} nota="HTTP / JS / cálculo" cor="#c64e50" serie={ts.map((p) => p.errors)} rotulosSerie={rotulos} />
        <Kpi rotulo="Incidentes" valor={num(k.open_incidents)} nota={`${emAnalise} em análise`} cor="#b67a20" />
      </div>
      <div className="row">
        <Cartao titulo="Volume de pageviews" sub={comparar ? 'período atual vs. anterior' : 'ao longo do período'} col={12} tipo="chart">
          <GraficoLinhas rotulos={rotulos} series={series} altura={210} area="primeira" aria="Pageviews ao longo do período" />
          <Legenda itens={(snap.system_summary ?? []).map((s) => [corSistema(s.system), nomeSistema(s.system), num(s.pageviews)])} />
        </Cartao>
        <Cartao titulo="Comparativo operacional por sistema" col={12} tipo="table">
          <Tabela
            linhas={snap.system_summary ?? []}
            chave={(s) => s.system}
            colunas={[
              { titulo: 'Sistema', valor: (s) => nomeSistema(s.system) },
              { titulo: 'Sessões', num: true, valor: (s) => num(s.sessions) },
              { titulo: 'Pageviews', num: true, valor: (s) => num(s.pageviews) },
              { titulo: 'Eventos', num: true, valor: (s) => num(s.events) },
              { titulo: 'Disp. %', num: true, valor: (s) => (s.availability_percent === null ? '—' : pct(s.availability_percent, 1)) },
              { titulo: 'Erros', num: true, valor: (s) => num(s.errors) },
            ]}
          />
        </Cartao>
      </div>
    </Secao>
  );
}

export function S02Trafego({ c }: { c: ContextoPainel }) {
  const { snap, rotulos } = c;
  const ts = snap.timeseries ?? [];
  const tb = snap.traffic_breakdown;
  const dispositivos = agrupar(snap.devices ?? [], (d) => d.device, (d) => d.sessions);
  const totalDisp = somar(dispositivos, (d) => d[1]);
  const totalSessoes = (tb?.new_sessions ?? 0) + (tb?.returning_sessions ?? 0);
  const entradas = new Map((tb?.entry_pages ?? []).map((p) => [p.page_id, p.count]));
  const saidas = new Map((tb?.exit_pages ?? []).map((p) => [p.page_id, p.count]));
  return (
    <Secao id="s02" numero="02" area="audience" titulo="Tráfego, visitantes e horários de pico" descricao="Série temporal, canais, dispositivos, sessões e páginas." natureza={{ texto: 'Medido' }} paineis={7}
      stats={[{ rotulo: 'Sessões', valor: num(snap.kpis.sessions_total), nota: `${num(snap.kpis.sessions_active)} ativas` }, { rotulo: 'Duração média', valor: duracao(tb?.avg_session_duration_sec), nota: 'por sessão' }, { rotulo: 'Pág. por sessão', valor: num(tb?.avg_pages_per_session), nota: 'média do período' }]}>
      <div className="row">
        <Cartao titulo="Série temporal de eventos, pageviews e erros" col={8} tipo="chart">
          <GraficoLinhas rotulos={rotulos} series={[{ n: 'Eventos', c: '#14574b', v: ts.map((p) => p.events) }, { n: 'Pageviews', c: '#2f9b83', v: ts.map((p) => p.pageviews) }, { n: 'Erros', c: '#c64e50', v: ts.map((p) => p.errors) }]} altura={200} aria="Série temporal de eventos, pageviews e erros" />
          <Legenda itens={[['#14574b', 'Eventos'], ['#2f9b83', 'Pageviews'], ['#c64e50', 'Erros']]} />
        </Cartao>
        <Cartao titulo="Mapa de calor: horários de pico" sub={c.tz === 'UTC' ? 'UTC · hora a hora' : 'Fortaleza (UTC−3) · hora a hora'} col={4}>
          <MapaCalor celulas={tb?.peak_hours_heatmap ?? []} />
        </Cartao>
      </div>
      <div className="row">
        <Cartao titulo="Canais de aquisição" col={4}>
          <Barras itens={(snap.acquisition ?? []).map((a) => ({ rotulo: a.source, valor: a.sessions }))} />
        </Cartao>
        <Cartao titulo="Distribuição por dispositivo" col={4}>
          <Barras itens={dispositivos.map(([d, v]) => ({ rotulo: d, valor: v, exibir: pct(parte(v, totalDisp)) }))} />
        </Cartao>
        <Cartao titulo="Composição de sessões" col={4}>
          <Barras
            itens={[
              { rotulo: 'Novas', valor: tb?.new_sessions ?? 0, exibir: pct(parte(tb?.new_sessions ?? 0, totalSessoes)) },
              { rotulo: 'Recorrentes', valor: tb?.returning_sessions ?? 0, exibir: pct(parte(tb?.returning_sessions ?? 0, totalSessoes)) },
              { rotulo: 'Autenticadas', valor: tb?.authenticated_sessions ?? 0, exibir: pct(parte(tb?.authenticated_sessions ?? 0, totalSessoes)) },
              { rotulo: 'Anônimas', valor: tb?.anonymous_sessions ?? 0, exibir: pct(parte(tb?.anonymous_sessions ?? 0, totalSessoes)) },
            ]}
          />
        </Cartao>
      </div>
      <div className="row">
        <Cartao titulo="Páginas mais acessadas" col={7} tipo="table">
          <Tabela
            linhas={snap.top_pages ?? []}
            chave={(p) => p.system + p.page_id}
            colunas={[
              { titulo: 'Rota', valor: (p) => <>{p.page_id}<small className="sub"> {curtoSistema(p.system)}</small></> },
              { titulo: 'Views', num: true, valor: (p) => num(p.views) },
              { titulo: 'Entradas', num: true, valor: (p) => num(entradas.get(p.page_id) ?? 0) },
              { titulo: 'Saídas', num: true, valor: (p) => num(saidas.get(p.page_id) ?? 0) },
              { titulo: 'Únicos', num: true, valor: (p) => num(p.unique_visitors) },
              { titulo: 'Taxa saída', num: true, valor: (p) => pct(p.exit_rate_percent) },
            ]}
          />
        </Cartao>
        <Cartao titulo="Entrada / saída e dispositivos" col={5} tipo="table">
          <Tabela
            linhas={[
              ...dispositivos.map(([d, v]) => ({ dim: d, v, p: parte(v, totalDisp) })),
              ...(tb?.entry_pages ?? []).slice(0, 3).map((p) => ({ dim: `Entrada ${p.page_id}`, v: p.count, p: parte(p.count, snap.kpis.sessions_total) })),
              ...(tb?.exit_pages ?? []).slice(0, 3).map((p) => ({ dim: `Saída ${p.page_id}`, v: p.count, p: parte(p.count, snap.kpis.sessions_total) })),
            ]}
            chave={(x) => x.dim}
            colunas={[
              { titulo: 'Dimensão', valor: (x) => x.dim },
              { titulo: 'Sessões', num: true, valor: (x) => num(x.v) },
              { titulo: '%', num: true, valor: (x) => pct(x.p) },
            ]}
          />
        </Cartao>
      </div>
    </Secao>
  );
}

const STATUS_SESSAO: Record<ActiveSessionRecord['status'], [string, 'ok' | 'warn' | 'err']> = { ativa: ['Ativa', 'ok'], ociosa: ['Ociosa', 'warn'], encerrada: ['Encerrada', 'err'] };
const DISPOSITIVO: Record<string, string> = { desktop: 'Desktop', mobile: 'Mobile', tablet: 'Tablet' };

export function S03Sessoes({ c }: { c: ContextoPainel }) {
  const { snap, tz } = c;
  const todas = snap.sessions ?? [];
  const [busca, setBusca] = useState('');
  const [status, setStatus] = useState('all');
  const [sistema, setSistema] = useState('all');
  const [ordem, setOrdem] = useState('recent');
  const [sel, setSel] = useState<string | null>(null);
  const linhas = useMemo(() => {
    const q = busca.trim().toLocaleLowerCase('pt-BR');
    const r = todas.filter(
      (s) =>
        (!q || [s.session_id, s.current_page, s.geo_city, s.geo_state, nomeSistema(s.system)].join(' ').toLocaleLowerCase('pt-BR').includes(q)) &&
        (status === 'all' || s.status === status) &&
        (sistema === 'all' || s.system === sistema),
    );
    return r.sort((a, b) => (ordem === 'duration' ? b.duration_seconds - a.duration_seconds : ordem === 'entry' ? Date.parse(b.started_at) - Date.parse(a.started_at) : Date.parse(b.last_activity_at) - Date.parse(a.last_activity_at)));
  }, [todas, busca, status, sistema, ordem]);
  const atual = linhas.find((s) => s.session_id === sel) ?? linhas[0];
  const media = todas.length ? Math.round(somar(todas, (s) => s.duration_seconds) / todas.length) : null;
  const marca = (s: ActiveSessionRecord) => <Selo tom={STATUS_SESSAO[s.status][1]}>{STATUS_SESSAO[s.status][0]}</Selo>;
  return (
    <Secao id="s03" numero="03" area="audience" titulo="Sessões ao vivo" descricao="Presença pseudônima, duração, horário de entrada e última atividade." natureza={{ texto: 'Tempo real · pseudônimo' }} paineis={2}
      stats={[{ rotulo: 'Sessões registradas', valor: num(todas.length), nota: 'janela do período' }, { rotulo: 'Ativas', valor: num(todas.filter((s) => s.status === 'ativa').length), nota: 'agora' }, { rotulo: 'Duração média', valor: duracao(media), nota: 'entrada até última atividade' }]}>
      <div className="session-summary">
        <Estat rotulo="Sessões registradas" valor={num(todas.length)} nota="Janela do período" />
        <Estat rotulo="Ativas" valor={num(todas.filter((s) => s.status === 'ativa').length)} nota="Agora" cor="#2f9b83" />
        <Estat rotulo="Ociosas" valor={num(todas.filter((s) => s.status === 'ociosa').length)} nota="Sem atividade recente" cor="#d99a3d" />
        <Estat rotulo="Duração média" valor={duracao(media)} nota="Entrada até última atividade" cor="#387fbe" />
      </div>
      <div className="row live-layout">
        <Cartao titulo="Sessões ativas e recentes" col={8} tipo="table" acoes={<span className="muted">{linhas.length} de {todas.length} registros</span>}>
          <div className="formrow live-filters">
            <input aria-label="Buscar sessão" placeholder="Buscar sessão, rota ou cidade" value={busca} onChange={(e) => setBusca(e.target.value)} />
            <select aria-label="Estado da sessão" value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="all">Todos os estados</option><option value="ativa">Ativa</option><option value="ociosa">Ociosa</option><option value="encerrada">Encerrada</option>
            </select>
            <select aria-label="Sistema da sessão" value={sistema} onChange={(e) => setSistema(e.target.value)}>
              <option value="all">Todos os sistemas</option><option value="adtis_principal">Principal</option><option value="sistema_filho">Filho</option><option value="portal_empresa">Portal</option><option value="adtis_v4_analytics">Console</option>
            </select>
            <select aria-label="Ordenar sessões" value={ordem} onChange={(e) => setOrdem(e.target.value)}>
              <option value="recent">Última atividade</option><option value="duration">Maior duração</option><option value="entry">Entrada recente</option>
            </select>
          </div>
          <Tabela
            classe="live-table"
            linhas={linhas}
            chave={(s) => s.session_id}
            selecionada={(s) => s.session_id === atual?.session_id}
            vazio={todas.length ? 'Nenhuma sessão corresponde aos filtros.' : 'Nenhuma sessão registrada neste período.'}
            colunas={[
              { titulo: 'Sessão / sistema', valor: (s) => <><button type="button" className="session-button" aria-pressed={s.session_id === atual?.session_id} onClick={() => setSel(s.session_id)}>{s.session_id.slice(0, 12)}…</button><small>{curtoSistema(s.system)}{s.origin === 'prototype_simulator' ? ' · protótipo' : ''}</small></> },
              { titulo: 'Rota / dispositivo', valor: (s) => <><strong>{s.current_page}</strong><small>{s.device_type ? (DISPOSITIVO[s.device_type] ?? s.device_type) : '—'}</small></> },
              { titulo: 'Local aproximado', valor: (s) => (s.geo_city || s.geo_state ? <>{s.geo_city || '—'}<small>{s.geo_state || '—'}{s.geo_confidence ? ` · confiança ${s.geo_confidence}` : ''}</small></> : <span className="muted">Não informada</span>) },
              { titulo: 'Entrada', valor: (s) => dataHora(s.started_at, tz) },
              { titulo: 'Última atividade', valor: (s) => dataHora(s.last_activity_at, tz) },
              { titulo: 'Duração', num: true, valor: (s) => <strong>{duracao(s.duration_seconds)}</strong> },
              { titulo: 'Status', valor: marca },
            ]}
          />
          <p className="muted local-note">Selecione uma sessão para inspecionar a timeline. Identificadores pseudônimos; localização aproximada.</p>
        </Cartao>
        <Cartao titulo="Detalhes da sessão" col={4} acoes={<span className="muted">Timeline</span>}>
          {atual ? (
            <>
              <div className="detail-top"><div><strong>{atual.session_id.slice(0, 16)}…</strong><div className="muted">{nomeSistema(atual.system)} · {atual.device_type ? (DISPOSITIVO[atual.device_type] ?? atual.device_type) : '—'} · {atual.browser || '—'}</div></div>{marca(atual)}</div>
              <div className="detail-grid">
                <div><small>Entrada</small><b>{dataHora(atual.started_at, tz)}</b></div>
                <div><small>Última atividade</small><b>{dataHora(atual.last_activity_at, tz)}</b></div>
                <div><small>Tempo de atividade</small><b>{duracao(atual.duration_seconds)}</b></div>
                <div><small>Engajamento</small><b>{duracao(atual.engagement_seconds)}</b></div>
                <div><small>Origem</small><b>{atual.acquisition_source || '—'}</b></div>
                <div><small>Eventos</small><b>{num(atual.events_count)}</b></div>
              </div>
              <div className="session-timeline">
                {atual.timeline.length ? atual.timeline.map((e) => (
                  <div className="time-event" key={e.event_id}><time>{dataHora(e.occurred_at, tz, 'hora')}</time><div><b>{e.summary || e.event_name}</b><small>{e.page_id}</small></div></div>
                )) : <p className="muted">Sem eventos registrados na timeline.</p>}
              </div>
            </>
          ) : (
            <p className="muted">Nenhuma sessão disponível.</p>
          )}
        </Cartao>
      </div>
    </Secao>
  );
}

const UF_NOME: Record<string, string> = { AC: 'Acre', AL: 'Alagoas', AP: 'Amapá', AM: 'Amazonas', BA: 'Bahia', CE: 'Ceará', DF: 'Distrito Federal', ES: 'Espírito Santo', GO: 'Goiás', MA: 'Maranhão', MT: 'Mato Grosso', MS: 'Mato Grosso do Sul', MG: 'Minas Gerais', PA: 'Pará', PB: 'Paraíba', PR: 'Paraná', PE: 'Pernambuco', PI: 'Piauí', RJ: 'Rio de Janeiro', RN: 'Rio Grande do Norte', RS: 'Rio Grande do Sul', RO: 'Rondônia', RR: 'Roraima', SC: 'Santa Catarina', SP: 'São Paulo', SE: 'Sergipe', TO: 'Tocantins' };

export function S04Territorio({ c }: { c: ContextoPainel }) {
  const { snap, tz } = c;
  const [ordem, setOrdem] = useState('sessions');
  const [uf, setUf] = useState<string | null>(null);
  const regioes = snap.geo_regions ?? [];
  const sessoes = snap.sessions ?? [];
  // Sessões por UF (agregado do servidor) + duração, pico e último acesso calculados das sessões listadas.
  const porUf = useMemo(() => {
    return agrupar(regioes, (g) => g.state, (g) => g.sessions).map(([sigla, total]) => {
      const da = sessoes.filter((s) => s.geo_state === sigla);
      const horas = da.map((s) => horaNoFuso(s.last_activity_at, tz)).filter((h): h is number => h !== null);
      const contagem = agrupar(horas, (h) => String(h), () => 1);
      return {
        uf: sigla,
        nome: UF_NOME[sigla] ?? sigla,
        regiao: UF_REGIAO[sigla] ?? 'Não informada',
        sessoes: total,
        duracao: da.length ? Math.round(somar(da, (s) => s.duration_seconds) / da.length) : null,
        pico: contagem.length ? Number(contagem[0][0]) : null,
        ultimo: da.reduce<string | null>((m, s) => (!m || Date.parse(s.last_activity_at) > Date.parse(m) ? s.last_activity_at : m), null),
      };
    });
  }, [regioes, sessoes, tz]);
  const total = somar(porUf, (t) => t.sessoes);
  const ordenado = [...porUf].sort((a, b) => (ordem === 'duration' ? (b.duracao ?? -1) - (a.duracao ?? -1) : ordem === 'recent' ? Date.parse(b.ultimo ?? '') - Date.parse(a.ultimo ?? '') || 0 : b.sessoes - a.sessoes));
  const faixa = (h: number | null) => (h === null ? '—' : `${String(h).padStart(2, '0')}:00–${String((h + 1) % 24).padStart(2, '0')}:00`);
  const comDuracao = porUf.filter((t) => t.duracao !== null);
  const media = comDuracao.length ? Math.round(somar(comDuracao, (t) => (t.duracao ?? 0) * t.sessoes) / somar(comDuracao, (t) => t.sessoes)) : null;
  const lider = ordenado.length ? [...porUf].sort((a, b) => b.sessoes - a.sessoes)[0] : null;
  const cidades = regioes.filter((g) => !uf || g.state === uf);
  return (
    <Secao id="s04" numero="04" area="audience" titulo="Distribuição territorial e ranking de UFs" descricao="Concentração por estado, participação regional, duração média e horários de maior movimento." natureza={{ texto: 'Aproximado · geolocalização', alerta: true }} paineis={2}
      stats={[{ rotulo: 'Sessões territorializadas', valor: num(total), nota: `${porUf.length} UFs` }, { rotulo: 'UF com maior volume', valor: lider?.uf ?? '—', nota: lider ? `${num(lider.sessoes)} sessões · ${pct(parte(lider.sessoes, total), 1)}` : 'sem dados' }, { rotulo: 'Cobertura territorial', valor: `${porUf.length} / 27`, nota: `${27 - porUf.length} UFs sem sessões` }]}>
      <div className="territory-summary">
        <Estat rotulo="Sessões territorializadas" valor={num(total)} nota={`${porUf.length} UFs com sessões`} />
        <Estat rotulo="UF com maior volume" valor={lider?.uf ?? '—'} nota={lider ? `${num(lider.sessoes)} sessões · ${pct(parte(lider.sessoes, total), 1)}` : 'Sem dados'} cor="#2f9b83" />
        <Estat rotulo="Duração média ponderada" valor={duracao(media)} nota="Sessões listadas com UF" cor="#387fbe" />
        <Estat rotulo="Cobertura territorial" valor={`${porUf.length} / 27`} nota={`${27 - porUf.length} UFs sem sessões`} cor="#8170ba" />
      </div>
      <div className="row territory-layout">
        <Cartao titulo="Ranking de UFs" col={12} tipo="chart" acoes={<div className="row-tools"><button className="tiny" type="button" onClick={() => setUf(null)} disabled={!uf}>Limpar seleção</button><select aria-label="Ordenar ranking de UFs" value={ordem} onChange={(e) => setOrdem(e.target.value)}><option value="sessions">Sessões totais</option><option value="duration">Duração média</option><option value="recent">Última atividade</option></select></div>}>
          <GraficoLinhas rotulos={ordenado.map((t) => t.uf)} series={[{ n: 'Sessões', c: '#14574b', v: ordenado.map((t) => t.sessoes) }]} altura={190} pontos valores aria="Sessões por UF" />
          <Tabela
            classe="territory-rank"
            linhas={ordenado}
            chave={(t) => t.uf}
            selecionada={(t) => t.uf === uf}
            vazio="Nenhuma sessão com UF neste período."
            colunas={[
              { titulo: 'Pos.', valor: (t) => String(ordenado.indexOf(t) + 1).padStart(2, '0') },
              { titulo: 'UF / estado', valor: (t) => <><button type="button" className="uf-button" aria-pressed={uf === t.uf} onClick={() => setUf(uf === t.uf ? null : t.uf)}>{t.uf}</button><small>{t.nome}</small></> },
              { titulo: 'Participação', valor: (t) => <div className="rank-share"><div className="track"><i style={{ width: `${parte(t.sessoes, total)}%`, background: '#2f9b83' }} /></div><b>{pct(parte(t.sessoes, total), 1)}</b></div> },
              { titulo: 'Sessões', num: true, valor: (t) => <strong>{num(t.sessoes)}</strong> },
              { titulo: 'Tempo médio', num: true, valor: (t) => duracao(t.duracao) },
              { titulo: 'Hora de pico', valor: (t) => faixa(t.pico) },
              { titulo: 'Último acesso', valor: (t) => dataHora(t.ultimo, tz) },
            ]}
          />
          <p className="muted local-note">Participação sobre {num(total)} sessões com UF identificada. Tempo médio, pico e último acesso vêm das sessões listadas no período.</p>
          <h3 className="subheading">Distribuição por região</h3>
          {REGIOES.map((r) => {
            const n = somar(porUf.filter((t) => t.regiao === r), (t) => t.sessoes);
            return (
              <div className="region-line" key={r}><span>{r}</span><div className="track"><i style={{ width: `${parte(n, total)}%`, background: '#387fbe' }} /></div><b>{n ? num(n) : '—'}</b><small>{n ? pct(parte(n, total), 1) : '—'}</small></div>
            );
          })}
        </Cartao>
      </div>
      <div className="row">
        <Cartao titulo="UF / cidade, confiança e sessões" col={12} tipo="table" acoes={<span className="muted">{cidades.length} linhas{uf ? ` · ${uf}` : ''}</span>}>
          <Tabela
            linhas={cidades}
            chave={(g, i) => g.state + g.city + i}
            vazio={uf ? 'Sem cidades para a UF selecionada.' : 'Nenhuma localização registrada neste período.'}
            colunas={[
              { titulo: 'UF / cidade', valor: (g) => `${g.state} · ${g.city}` },
              { titulo: 'Região', valor: (g) => UF_REGIAO[g.state] ?? '—' },
              { titulo: 'Confiança', valor: (g) => g.confidence },
              { titulo: 'Sessões', num: true, valor: (g) => num(g.sessions) },
              { titulo: 'Ativas', num: true, valor: (g) => num(g.active_sessions) },
              { titulo: 'LGPD', valor: (g) => (g.suppressed_small_cell ? <Selo tom="warn">Célula suprimida</Selo> : <Selo>Agregado</Selo>) },
            ]}
          />
          <p className="muted local-note">Geolocalização aproximada. Cidades com menos de duas sessões são suprimidas pelo servidor.</p>
        </Cartao>
      </div>
    </Secao>
  );
}
