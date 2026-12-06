/**
 * Seções 12–16 e apêndice: segurança, operações controladas, relatórios, personalização,
 * inteligência (reservada) e arquitetura em execução. As ações usam os endpoints oficiais;
 * o servidor continua decidindo permissão, auditoria e confirmação.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { AlertRuleRecord, ReportExportRecord } from '../../../../../shared/analyticsTypes';
import { withAccountParam } from '../../../utils/apiClient';
import { Aviso, Cartao, Retorno, Secao, Selo, Tabela } from './Base';
import { respostaAcao, type ContextoPainel } from './contexto';
import { dataHora, num } from './formato';

interface DadosSeguranca {
  active_sessions: Array<{ token_preview: string; email: string; role: string; mfa_verified: boolean; issued_at: string; expires_at: string }>;
  denied_attempts: Array<{ audit_id: string; occurred_at: string; actor_email: string; actor_role: string; action: string; sanitized_detail: string }>;
}

export function S12Seguranca({ c, visivel }: { c: ContextoPainel; visivel: boolean }) {
  const { api, tz, pausado } = c;
  const [dados, setDados] = useState<DadosSeguranca | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [confirmar, setConfirmar] = useState(false);
  const pedido = useRef<AbortController | null>(null);
  const carregar = useCallback(() => {
    pedido.current?.abort();
    const ctrl = new AbortController();
    pedido.current = ctrl;
    api('/api/analytics/security', { signal: ctrl.signal })
      .then((r) => { if (!r.ok) throw new Error('Monitoramento de segurança indisponível para esta sessão.'); return r.json(); })
      .then((d) => {
        if (ctrl.signal.aborted) return;
        // Normaliza: listas ausentes viram vazias em vez de quebrar a seção.
        setDados({ ...d, active_sessions: Array.isArray(d?.active_sessions) ? d.active_sessions : [], denied_attempts: Array.isArray(d?.denied_attempts) ? d.denied_attempts : [] });
      })
      .catch((e) => { if (!ctrl.signal.aborted && e.name !== 'AbortError') setMsg(e.message); });
  }, [api]);
  // Só consulta enquanto a seção está visível e o fluxo não está pausado (30 s).
  useEffect(() => {
    if (!visivel || pausado) return;
    carregar();
    const t = window.setInterval(() => { if (!document.hidden) carregar(); }, 30_000);
    return () => { window.clearInterval(t); pedido.current?.abort(); };
  }, [visivel, pausado, carregar]);
  const revogar = async () => {
    if (!confirmar) { setConfirmar(true); setMsg('Confirme para encerrar as outras sessões administrativas.'); return; }
    setConfirmar(false);
    const r = await respostaAcao(await api('/api/analytics/revoke-others', { method: 'POST' }));
    setMsg(r.ok ? `${num(r.data?.revoked_count ?? 0)} sessão(ões) paralela(s) revogada(s) e registrada(s) em auditoria.` : r.erro);
    if (r.ok) { carregar(); c.atualizar(); }
  };
  const negadas = dados?.denied_attempts ?? [];
  return (
    <Secao id="s12" numero="12" area="governance" titulo="Segurança e RBAC" descricao="Sessões administrativas, tentativas negadas e auditoria." natureza={{ texto: 'Medido' }} paineis={1} meia
      stats={[{ rotulo: 'Sessões administrativas', valor: dados ? num(dados.active_sessions.length) : '—', nota: 'ativas agora' }, { rotulo: 'Tentativas negadas', valor: dados ? num(negadas.length) : '—', nota: 'HTTP 403' }, { rotulo: 'MFA verificado', valor: dados ? num(dados.active_sessions.filter((s) => s.mfa_verified).length) : '—', nota: 'das sessões ativas' }]}>
      <div className="row">
        <Cartao titulo="Sessões Super Admin e tentativas negadas" col={12} tipo="table" acoes={<button type="button" className="tiny" onClick={revogar}>{confirmar ? 'Confirmar revogação' : 'Revogar outras sessões'}</button>}>
          <Retorno msg={msg} />
          <Tabela
            linhas={dados?.active_sessions ?? []}
            chave={(s, i) => s.token_preview + i}
            vazio={dados ? 'Nenhuma sessão administrativa ativa.' : 'Carregando sessões administrativas…'}
            colunas={[
              { titulo: 'Sessão', valor: (s) => <code>{s.token_preview}</code> },
              { titulo: 'Conta', valor: (s) => <span title={s.role}>{s.email}</span> },
              { titulo: 'MFA', valor: (s) => (s.mfa_verified ? <Selo>Verificado</Selo> : <Selo tom="warn">Pendente</Selo>) },
              { titulo: 'Expira', valor: (s) => dataHora(s.expires_at, tz) },
            ]}
          />
          <p className="muted">HTTP 403 · Tentativas negadas</p>
          <Tabela
            linhas={negadas.slice(0, 20)}
            chave={(d) => d.audit_id}
            vazio="Nenhum bloqueio RBAC registrado."
            colunas={[
              { titulo: 'Hora', valor: (d) => dataHora(d.occurred_at, tz) },
              { titulo: 'Ação', valor: (d) => <span title={d.sanitized_detail}>{d.action}</span> },
              { titulo: 'Perfil', valor: (d) => d.actor_role },
              { titulo: 'Resultado', valor: () => <Selo tom="err">Negado</Selo> },
            ]}
          />
        </Cartao>
      </div>
    </Secao>
  );
}

export function S13Operacoes({ c }: { c: ContextoPainel }) {
  const { snap, api, tz } = c;
  const servicos = snap.services ?? [];
  const [alvo, setAlvo] = useState(servicos[0]?.service_id ?? '');
  const [reiniciar, setReiniciar] = useState(servicos[0]?.service_id ?? '');
  const [confirmado, setConfirmado] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const executar = async (fn: () => Promise<void>) => { if (ocupado) return; setOcupado(true); try { await fn(); } catch (e: any) { if (e?.name !== 'AbortError') setMsg('Falha de rede na operação.'); } finally { setOcupado(false); } };
  const testar = () => executar(async () => {
    const r = await respostaAcao(await api('/api/analytics/operations/connectivity-test', { method: 'POST', body: JSON.stringify({ target: alvo }) }));
    setMsg(r.ok ? `Conectividade OK para ${r.data.target}: ${num(r.data.latency_ms)} ms (${dataHora(r.data.checked_at_utc, tz, 'hora')}).` : r.erro);
  });
  const reinicio = () => executar(async () => {
    if (!confirmado) { setMsg('Marque a confirmação explícita antes de executar o reinício controlado.'); return; }
    const r = await respostaAcao(await api('/api/analytics/operations/restart-service', { method: 'POST', body: JSON.stringify({ service_id: reiniciar, confirmed: true }) }));
    setMsg(r.data?.message || (r.ok ? 'Operação registrada em auditoria.' : r.erro));
    setConfirmado(false);
  });
  const alertaTeste = () => executar(async () => {
    const r = await respostaAcao(await api('/api/analytics/operations/test-alert', { method: 'POST', body: JSON.stringify({ rule_id: 'rule_err_rate' }) }));
    setMsg(r.ok && r.data?.delivery ? `Alerta "${r.data.delivery.rule_name}": ${r.data.delivery.status} (${r.data.delivery.recipient}).` : r.erro || 'Alerta não disparado.');
    if (r.ok) c.atualizar();
  });
  const silenciar = (regra: AlertRuleRecord, minutos: number) => executar(async () => {
    const r = await respostaAcao(await api(`/api/analytics/alerts/${encodeURIComponent(regra.rule_id)}/mute`, { method: 'POST', body: JSON.stringify({ minutes: minutos }) }));
    setMsg(r.ok ? (minutos > 0 ? `"${regra.name}" silenciada por ${minutos} min (auditado).` : `Silenciamento de "${regra.name}" removido.`) : r.erro);
    if (r.ok) c.atualizar();
  });
  const silenciada = (r: AlertRuleRecord) => !!r.silenced_until && Date.parse(r.silenced_until) > Date.now();
  return (
    <Secao id="s13" numero="13" area="governance" titulo="Operações controladas" descricao="Conectividade, reinício predefinido com confirmação e alertas." natureza={{ texto: 'Ações auditadas', alerta: true }} paineis={1} meia
      stats={[{ rotulo: 'Regras de alerta', valor: num(snap.alert_rules?.length), nota: `${(snap.alert_rules ?? []).filter((r) => r.enabled).length} ativas` }, { rotulo: 'Entregas de alerta', valor: num(snap.alert_deliveries?.length), nota: 'mais recentes' }, { rotulo: 'Serviços monitorados', valor: num(servicos.length), nota: 'alvos de operação' }]}>
      <div className="row">
        <Cartao titulo="Operações e alertas" col={12} tipo="table">
          <div className="formrow">
            <select aria-label="Serviço para teste de conectividade" value={alvo} onChange={(e) => setAlvo(e.target.value)}>
              {servicos.map((s) => <option key={s.service_id} value={s.service_id}>{s.name}</option>)}
            </select>
            <button type="button" onClick={testar} disabled={!alvo || ocupado}>Testar conectividade</button>
            <button type="button" onClick={alertaTeste} disabled={ocupado}>Disparar alerta de teste</button>
          </div>
          <div className="formrow">
            <select aria-label="Serviço para reinício controlado" value={reiniciar} onChange={(e) => setReiniciar(e.target.value)}>
              {servicos.map((s) => <option key={s.service_id} value={s.service_id}>{s.name}</option>)}
            </select>
            <label className="confirma"><input type="checkbox" checked={confirmado} onChange={(e) => setConfirmado(e.target.checked)} /> Confirmo o reinício controlado</label>
            <button type="button" onClick={reinicio} disabled={!reiniciar || ocupado}>Reiniciar serviço</button>
          </div>
          <Retorno msg={msg} />
          <Tabela
            linhas={snap.alert_rules ?? []}
            chave={(r) => r.rule_id}
            colunas={[
              { titulo: 'Regra', valor: (r) => <span title={r.metric}>{r.name}</span> },
              { titulo: 'Limiar', num: true, valor: (r) => `${num(r.threshold)}${r.unit}` },
              { titulo: 'Estado', valor: (r) => (!r.enabled ? <Selo tom="warn">Desligada</Selo> : silenciada(r) ? <Selo tom="warn">Silenciada até {dataHora(r.silenced_until, tz, 'hora')}</Selo> : <Selo>Ativa</Selo>) },
              { titulo: 'Silenciar', valor: (r) => (silenciada(r) ? <button type="button" className="tiny" onClick={() => silenciar(r, 0)}>Reativar</button> : <button type="button" className="tiny" onClick={() => silenciar(r, 60)} disabled={!r.enabled}>60 min</button>) },
            ]}
          />
          <p className="muted">Entregas recentes</p>
          <Tabela
            linhas={(snap.alert_deliveries ?? []).slice(0, 10)}
            chave={(d) => d.delivery_id}
            vazio="Nenhum alerta entregue."
            colunas={[
              { titulo: 'Quando', valor: (d) => dataHora(d.sent_at, tz) },
              { titulo: 'Regra', valor: (d) => d.rule_name },
              { titulo: 'Situação', valor: (d) => <Selo tom={d.status === 'enviado_simulado' ? 'ok' : 'warn'}>{d.status === 'enviado_simulado' ? 'Enviado (simulado)' : d.status === 'suprimido_dedup' ? 'Suprimido' : 'Silenciado'}</Selo> },
            ]}
          />
        </Cartao>
      </div>
    </Secao>
  );
}

// Mesmos escopos aceitos pelo servidor (server/analytics/analyticsHandler.ts).
const ESCOPOS: Array<[string, string]> = [['visao_global_completa', 'Visão global completa'], ['trafego_e_visitantes', 'Tráfego e visitantes'], ['produto_e_funis', 'Produto e funis'], ['saude_apis_incidentes', 'Saúde e incidentes']];
const nomeEscopo = (s: string) => ESCOPOS.find(([id]) => id === s)?.[1] ?? s;

export function S14Relatorios({ c }: { c: ContextoPainel }) {
  const { snap, api, tz } = c;
  const [escopo, setEscopo] = useState('visao_global_completa');
  const [formato, setFormato] = useState<ReportExportRecord['format']>('CSV');
  const [nome, setNome] = useState('');
  const [freq, setFreq] = useState('semanal');
  const [formatoAg, setFormatoAg] = useState<ReportExportRecord['format']>('CSV');
  const [destino, setDestino] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const gerar = async () => {
    setOcupado(true);
    try {
      const r = await respostaAcao(await api('/api/analytics/reports', { method: 'POST', body: JSON.stringify({ scope: escopo, format: formato, filters: { includePrototype: snap.has_prototype_data } }) }));
      setMsg(r.ok ? `Relatório "${nomeEscopo(escopo)}" (${formato}) gerado e auditado.` : r.erro);
      if (r.ok) { c.atualizar(); if (formato === 'PDF') window.print(); }
    } finally { setOcupado(false); }
  };
  const agendar = async () => {
    const r = await respostaAcao(await api('/api/analytics/reports/schedule', { method: 'POST', body: JSON.stringify({ name: nome.trim(), scope: escopo, format: formatoAg, frequency: freq, recipient: destino.trim() }) }));
    setMsg(r.ok ? `Agendamento "${nome.trim()}" criado.` : r.erro);
    if (r.ok) { setNome(''); c.atualizar(); }
  };
  const remover = async (id: string) => {
    const r = await respostaAcao(await api(`/api/analytics/reports/schedule/${encodeURIComponent(id)}`, { method: 'DELETE' }));
    setMsg(r.ok ? 'Agendamento removido.' : r.erro);
    if (r.ok) c.atualizar();
  };
  return (
    <Secao id="s14" numero="14" area="governance" titulo="Relatórios e agendamentos" descricao="Exportação auditada no servidor e programação automática." natureza={{ texto: 'Auditado' }} paineis={2}
      stats={[{ rotulo: 'Relatórios gerados', valor: num(snap.reports?.length), nota: 'histórico recente' }, { rotulo: 'Agendamentos', valor: num(snap.scheduled_reports?.length), nota: `${(snap.scheduled_reports ?? []).filter((s) => s.active).length} ativos` }, { rotulo: 'Origem', valor: snap.has_prototype_data ? 'Mista' : 'Real', nota: snap.has_prototype_data ? 'inclui protótipo' : 'somente telemetria real' }]}>
      <Retorno msg={msg} />
      <div className="row">
        <Cartao titulo="Gerar relatório" col={6} tipo="table">
          <div className="formrow">
            <select aria-label="Escopo do relatório" value={escopo} onChange={(e) => setEscopo(e.target.value)}>{ESCOPOS.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select>
            <select aria-label="Formato do relatório" value={formato} onChange={(e) => setFormato(e.target.value as ReportExportRecord['format'])}><option>CSV</option><option>XLSX</option><option>PDF</option></select>
            <button type="button" onClick={gerar} disabled={ocupado}>{ocupado ? 'Gerando…' : 'Gerar no servidor'}</button>
          </div>
          <Tabela
            linhas={snap.reports ?? []}
            chave={(r) => r.report_id}
            vazio="Nenhum relatório gerado ainda."
            colunas={[
              { titulo: 'Relatório', valor: (r) => <span title={r.filters_summary}>{nomeEscopo(r.scope)}<small className="sub"> {dataHora(r.created_at, tz)}</small></span> },
              { titulo: 'Formato', valor: (r) => r.format },
              { titulo: 'Linhas', num: true, valor: (r) => num(r.row_count) },
              { titulo: 'Estado', valor: (r) => (r.status === 'concluido' ? <a href={withAccountParam(`/api/analytics/reports/${encodeURIComponent(r.report_id)}/download`)}>Baixar</a> : <Selo tom="warn">Processando</Selo>) },
            ]}
          />
        </Cartao>
        <Cartao titulo="Agendamentos" col={6} tipo="table">
          <div className="formrow">
            <input aria-label="Nome do agendamento" placeholder="Nome do relatório" value={nome} onChange={(e) => setNome(e.target.value)} />
            <select aria-label="Frequência" value={freq} onChange={(e) => setFreq(e.target.value)}><option value="semanal">Semanal</option><option value="diario">Diário</option><option value="mensal">Mensal</option></select>
            <select aria-label="Formato do agendamento" value={formatoAg} onChange={(e) => setFormatoAg(e.target.value as ReportExportRecord['format'])}><option>CSV</option><option>XLSX</option><option>PDF</option></select>
            <input aria-label="Destinatário" type="email" placeholder="destinatario@instituicao" value={destino} onChange={(e) => setDestino(e.target.value)} />
            <button type="button" onClick={agendar} disabled={!nome.trim() || !destino.trim()}>Agendar</button>
          </div>
          <Tabela
            linhas={snap.scheduled_reports ?? []}
            chave={(s) => s.schedule_id}
            vazio="Nenhum agendamento cadastrado."
            colunas={[
              { titulo: 'Nome', valor: (s) => <span title={s.recipient}>{s.name}</span> },
              { titulo: 'Frequência', valor: (s) => s.frequency },
              { titulo: 'Próxima', valor: (s) => dataHora(s.next_run_at, tz) },
              { titulo: '', valor: (s) => <button type="button" className="tiny" onClick={() => remover(s.schedule_id)}>Remover</button> },
            ]}
          />
          <p className="muted">O envio por e-mail segue a configuração de entrega do servidor.</p>
        </Cartao>
      </div>
    </Secao>
  );
}

export function S15Personalizacao({ c }: { c: ContextoPainel }) {
  const { snap, api, widgets, definicoes } = c;
  const [limiares, setLimiares] = useState<Record<string, number>>({});
  const [nomeVisao, setNomeVisao] = useState('');
  const [retencao, setRetencao] = useState(90);
  const [amostra, setAmostra] = useState(100);
  const [msg, setMsg] = useState<string | null>(null);
  const alternar = (id: string) => c.aoAlterarWidgets(widgets.map((w) => (w.id === id ? { ...w, visible: !w.visible } : w)));
  const salvarRegra = async (r: AlertRuleRecord) => {
    const limiar = limiares[r.rule_id] ?? r.threshold;
    const res = await respostaAcao(await api(`/api/analytics/alerts/${encodeURIComponent(r.rule_id)}`, { method: 'PATCH', body: JSON.stringify({ threshold: limiar, enabled: r.enabled }) }));
    setMsg(res.ok ? `Regra "${r.name}" salva com limiar ${limiar}${r.unit}.` : res.erro);
    if (res.ok) c.atualizar();
  };
  const ligarRegra = async (r: AlertRuleRecord) => {
    const res = await respostaAcao(await api(`/api/analytics/alerts/${encodeURIComponent(r.rule_id)}`, { method: 'PATCH', body: JSON.stringify({ enabled: !r.enabled }) }));
    setMsg(res.ok ? `Regra "${r.name}" ${r.enabled ? 'desligada' : 'ligada'}.` : res.erro);
    if (res.ok) c.atualizar();
  };
  const salvarVisao = async () => {
    const res = await respostaAcao(await api('/api/analytics/views', { method: 'POST', body: JSON.stringify({ name: nomeVisao.trim(), widgets: [...widgets].sort((a, b) => a.order - b.order) }) }));
    setMsg(res.ok ? `Visão "${res.data?.view?.name ?? nomeVisao.trim()}" salva e auditada.` : res.erro);
    if (res.ok) { c.aoSalvarVisao(res.data.views ?? c.visoes); setNomeVisao(''); }
  };
  const salvarPolitica = async () => {
    const res = await respostaAcao(await api('/api/analytics/config', { method: 'POST', body: JSON.stringify({ retentionDays: { events: retencao, sessions: 30, logs: 180, audit: 365 }, samplingRatePercent: amostra }) }));
    setMsg(res.ok ? 'Política de retenção e amostragem atualizada com auditoria.' : res.erro);
  };
  return (
    <Secao id="s15" numero="15" area="governance" titulo="Personalização e regras" descricao="Blocos visíveis, visões salvas, limiares de alerta, retenção e catálogo de métricas." natureza={{ texto: 'Auditado' }} paineis={2}
      stats={[{ rotulo: 'Blocos visíveis', valor: `${widgets.filter((w) => w.visible).length} / ${widgets.length}`, nota: 'neste navegador' }, { rotulo: 'Visões salvas', valor: num(c.visoes.length), nota: 'no servidor' }, { rotulo: 'Métricas catalogadas', valor: num(definicoes.length), nota: 'fórmulas documentadas' }]}>
      <Retorno msg={msg} />
      <div className="row">
        <Cartao titulo="Blocos do painel" col={7}>
          <div id="widgetList">
            {[...widgets].sort((a, b) => a.order - b.order).map((w) => (
              <div className="labelrow" key={w.id}>
                <label><input type="checkbox" checked={w.visible} onChange={() => alternar(w.id)} /> {w.title.replace(/^\d+\.\s*/, '')}</label>
              </div>
            ))}
          </div>
          <div className="formrow">
            <button type="button" className="tiny" onClick={c.aoRestaurarWidgets}>Restaurar padrão</button>
            <input aria-label="Nome da visão" placeholder="Nome da visão" maxLength={60} value={nomeVisao} onChange={(e) => setNomeVisao(e.target.value)} />
            <button type="button" className="tiny" onClick={salvarVisao} disabled={!nomeVisao.trim()}>Salvar visão</button>
          </div>
          {c.visoes.length > 0 && (
            <div className="formrow">
              {c.visoes.map((v) => <button type="button" className="tiny" key={v.view_id} onClick={() => c.aoAlterarWidgets(v.widgets)} title={`Criada em ${dataHora(v.created_at, c.tz)}`}>Aplicar “{v.name}”</button>)}
            </div>
          )}
        </Cartao>
        <Cartao titulo="Regras de alerta determinísticas" col={5} tipo="table">
          <Tabela
            linhas={snap.alert_rules ?? []}
            chave={(r) => r.rule_id}
            colunas={[
              { titulo: 'Regra', valor: (r) => <label className="confirma"><input type="checkbox" checked={r.enabled} onChange={() => ligarRegra(r)} aria-label={`Ativar ${r.name}`} /> {r.name}</label> },
              { titulo: 'Limiar', num: true, valor: (r) => <span className="limiar"><input type="number" aria-label={`Limiar de ${r.name}`} value={limiares[r.rule_id] ?? r.threshold} onChange={(e) => setLimiares({ ...limiares, [r.rule_id]: Number(e.target.value) })} />{r.unit}</span> },
              { titulo: '', valor: (r) => <button type="button" className="tiny" onClick={() => salvarRegra(r)} disabled={(limiares[r.rule_id] ?? r.threshold) === r.threshold}>Salvar</button> },
            ]}
          />
          <h3 className="subheading">Retenção e amostragem</h3>
          <div className="formrow">
            <label className="confirma">Eventos (dias) <input type="number" min={1} max={365} value={retencao} onChange={(e) => setRetencao(Number(e.target.value))} /></label>
            <label className="confirma">Amostragem % <input type="number" min={0} max={100} value={amostra} onChange={(e) => setAmostra(Number(e.target.value))} /></label>
            <button type="button" className="tiny" onClick={salvarPolitica} disabled={!(retencao >= 1 && retencao <= 365 && amostra >= 0 && amostra <= 100)}>Salvar política</button>
          </div>
          <h3 className="subheading">Catálogo de métricas</h3>
          <Tabela
            linhas={definicoes}
            chave={(d) => d.key}
            vazio="Catálogo indisponível para esta sessão."
            colunas={[
              { titulo: 'Métrica', valor: (d) => <span title={d.formula}>{d.label}</span> },
              { titulo: 'Confiança', valor: (d) => (d.confidence === 'medida_direta' ? 'Medida' : d.confidence === 'estimada' ? 'Estimada' : 'Agregada') },
              { titulo: 'Janela', valor: (d) => d.window },
            ]}
          />
        </Cartao>
      </div>
    </Secao>
  );
}

export function S16Inteligencia() {
  return (
    <Secao id="s16" numero="16" area="governance" titulo="Inteligência empresarial" descricao="DISEC, TRL, trilhas, planos, oportunidades e documentos." natureza={{ texto: 'Futuro / reservado', alerta: true }} paineis={1} meia>
      <div className="row">
        <Cartao titulo="Área reservada" col={12}>
          <Aviso>Não implementado no módulo Web Analytics. Os resultados empresariais ficam na Central de Análise, no Ranking e no Acompanhamento 360°, que dependem de cálculo e liberação administrativa explícita.</Aviso>
        </Cartao>
      </div>
    </Secao>
  );
}

export function SAArquitetura({ c }: { c: ContextoPainel }) {
  const rt = c.snap.realtime_transport;
  const tel = c.snap.telemetry_summary;
  const itens: Array<[string, string, string]> = [
    ['Barramento de eventos', rt ? (rt.mode === 'postgres_listen_notify' ? 'PostgreSQL LISTEN/NOTIFY' : 'Memória (contingência)') : 'Sem informação', rt?.listening ? `canal ${rt.channel}` : 'não escutando'],
    ['Eventos persistidos', num(rt?.persistedCount), `${num(rt?.notificationsReceived)} notificações recebidas`],
    ['WebSocket', rt?.ws?.enabled ? `${num(rt.ws.activeConnections)} conexões` : 'Desligado', rt?.ws ? `${num(rt.ws.messagesBroadcast)} mensagens difundidas` : '—'],
    ['Redis Streams', rt?.eventBus?.redisStreamsStatus === 'connected' ? 'Conectado' : rt?.eventBus?.redisStreamsStatus === 'configured_disconnected' ? 'Configurado, desconectado' : 'Não configurado', 'escala horizontal'],
    ['Exportador OpenTelemetry', tel ? (tel.exporterMode === 'otlp_http' ? 'OTLP/HTTP' : 'Buffer local') : 'Sem informação', tel ? `${num(tel.totalSpans)} spans` : '—'],
  ];
  return (
    <Secao id="sA" numero="A" area="governance" titulo="Arquitetura em execução" descricao="Transporte em tempo real e telemetria efetivamente ativos neste servidor." natureza={{ texto: 'Medido' }} paineis={1} meia>
      <div className="row">
        <Cartao titulo="Ingestão → processamento → armazenamento → análise" col={12} tipo="table">
          <Tabela linhas={itens} chave={(i) => i[0]} colunas={[{ titulo: 'Componente', valor: (i) => i[0] }, { titulo: 'Estado', valor: (i) => i[1] }, { titulo: 'Detalhe', valor: (i) => i[2] }]} />
          {rt?.lastError && <p className="muted">Último erro do barramento: {rt.lastError}</p>}
        </Cartao>
      </div>
    </Secao>
  );
}
