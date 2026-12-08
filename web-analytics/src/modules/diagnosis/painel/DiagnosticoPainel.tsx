/** Painel do Diagnóstico Empresarial: layout do modelo ADTIS ligado aos dados reais do Sistema Filho. */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { hasInternalCapability } from '../../../../../shared/hub-access.mjs';
import { useModuleFetch } from '../../shared/useModuleFetch';
import { useDomainRealtime } from '../../shared/useDomainRealtime';
import { childPeriodQuery } from '../child-period.mjs';
import type { ContextoDiag } from './contexto';
import { ElegibilidadeModal, EncaminharModal, LeadDetalhe } from './Elegibilidade';
import { Empresas, Leads } from './Leads';
import { AoVivo, WebForms } from './Operacao';
import { Alertas } from './Alertas';
import { CentralCaptacao } from './Captacao';
import { montarLinhas } from './dadosCaptacao';
import { Perguntas } from './Perguntas';
import { VisaoAnalitica } from './VisaoAnalitica';
import {
  chaveDiag, lerJson, type AlertaFilho, type Aba, type Analitica, type DiagnosticoResumo, type Filtros, type LeadPontuado, type Periodo,
} from './formato';
import './diagnostico.css';

const FILTROS_VAZIOS: Filtros = { setor: '', etapa: '', nivel: '', oportunidade: '' };

const DESCRICAO: Record<Aba, string> = {
  visao: 'Tráfego, funil, tempo por pergunta e oportunidades captadas pelo formulário público.',
  captacao: 'Central de captação: todas as empresas registradas e em que ponto da triagem cada uma está.',
  leads: 'Empresas que preencheram o formulário e tudo o que responderam em cada etapa.',
  empresas: 'Empresas encaminhadas: diagnósticos convertidos em empresa na Central de Análise.',
  vivo: 'Sessões com presença agora no formulário público.',
  alertas: 'Avisos de novas conclusões do diagnóstico no Web-Forms.',
  perguntas: 'Catálogo versionado das perguntas exibidas no formulário.',
  forms: 'Formulário público em funcionamento e gerador de links com UTM.',
};

/** Garante a forma esperada mesmo quando o servidor omite blocos (ex.: período sem dados). */
function normalizar(d: any): Analitica {
  return {
    metricas: d?.metricas && typeof d.metricas === 'object' ? d.metricas : {},
    funil: Array.isArray(d?.funil) ? d.funil : [],
    origens: Array.isArray(d?.origens) ? d.origens : [],
    picos: Array.isArray(d?.picos) ? d.picos : [],
    perguntas: Array.isArray(d?.perguntas) ? d.perguntas : [],
    oportunidades: d?.oportunidades && typeof d.oportunidades === 'object' ? d.oportunidades : {},
    comparacao: d?.comparacao && typeof d.comparacao === 'object' ? d.comparacao : null,
    periodo: d?.periodo,
    janela_presenca: d?.janela_presenca,
    janela_abandono: d?.janela_abandono,
    diagnosticos: {
      items: Array.isArray(d?.diagnosticos?.items) ? d.diagnosticos.items : [],
      nextCursor: typeof d?.diagnosticos?.nextCursor === 'string' ? d.diagnosticos.nextCursor : null,
    },
  };
}

export function DiagnosticoPainel({ session }: { session: any }) {
  const api = useModuleFetch();
  const can = useCallback((acao: string) => hasInternalCapability(session, acao), [session]);
  const canQuestions = can('questionnaire.manage');
  const canTriage = can('captacao.triage');
  const canSeed = can('superadmin.manage');
  /** Pontuação/trilha calculadas pelo servidor (workbench), restritas ao Super Administrador. */
  const canPontuar = can('superadmin.manage');

  const [aba, setAba] = useState<Aba>('visao');
  const [periodo, setPeriodo] = useState<Periodo>('7d');
  const [filtros, setFiltros] = useState<Filtros>(FILTROS_VAZIOS);
  const [analitica, setAnalitica] = useState<Analitica | null>(null);
  const [diagnosticos, setDiagnosticos] = useState<DiagnosticoResumo[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [atualizadoEm, setAtualizadoEm] = useState<Date | null>(null);
  const [alertas, setAlertas] = useState<AlertaFilho[]>([]);
  const [workbench, setWorkbench] = useState<any>(null);
  const [estados, setEstados] = useState<Map<string, string>>(new Map());
  /** Falso até a primeira consulta de estados responder: evita oferecer "Encaminhar" a quem já foi encaminhada. */
  const [estadosProntos, setEstadosProntos] = useState(false);
  const [qtdPerguntas, setQtdPerguntas] = useState<number | null>(null);
  const [lead, setLead] = useState<{ instancia: string; id: string } | null>(null);
  const [encaminhar, setEncaminhar] = useState<{ instancia: string; id: string } | null>(null);
  const [porQue, setPorQue] = useState<string | null>(null);
  const [toasts, setToasts] = useState<Array<{ id: number; texto: string; erro: boolean }>>([]);
  const [revisaoForm, setRevisaoForm] = useState(0);
  const [populando, setPopulando] = useState(false);
  const requisicao = useRef<AbortController | null>(null);
  const seqToast = useRef(0);

  const avisar = useCallback((texto: string, erroMsg = false) => {
    const id = ++seqToast.current;
    setToasts((t) => [...t, { id, texto, erro: erroMsg }]);
    window.setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 3200);
  }, []);

  const consulta = useCallback(() => {
    const q = childPeriodQuery(periodo);
    for (const [k, v] of Object.entries(filtros)) if (v) q.set(k, v);
    q.set('limite', '100');
    return q;
  }, [periodo, filtros]);

  const carregar = useCallback(async () => {
    requisicao.current?.abort();
    const ctrl = new AbortController();
    requisicao.current = ctrl;
    setCarregando(true);
    setErro(null);
    try {
      const res = await api(`/api/filho/analitica?${consulta()}`, { signal: ctrl.signal });
      const d = await lerJson(res);
      if (ctrl.signal.aborted) return;
      if (!res.ok) { setErro((d as any)?.detail || 'Não foi possível consultar a analítica do Sistema Filho.'); return; }
      const n = normalizar(d);
      setAnalitica(n);
      setDiagnosticos(n.diagnosticos.items);
      setCursor(n.diagnosticos.nextCursor);
      setAtualizadoEm(new Date());
    } catch (e: any) {
      if (!ctrl.signal.aborted && e?.name !== 'AbortError') setErro('Falha de rede ao consultar a analítica empresarial.');
    } finally {
      if (!ctrl.signal.aborted) setCarregando(false);
    }
  }, [api, consulta]);

  const carregarMais = useCallback(async () => {
    if (!cursor) return;
    try {
      const q = consulta();
      q.set('cursor', cursor);
      const res = await api(`/api/filho/analitica?${q}`);
      const d = await lerJson(res);
      if (!res.ok) { avisar((d as any)?.detail || 'Não foi possível carregar mais diagnósticos.', true); return; }
      const n = normalizar(d);
      setDiagnosticos((atual) => {
        const vistos = new Set(atual.map(chaveDiag));
        return [...atual, ...n.diagnosticos.items.filter((x) => !vistos.has(chaveDiag(x)))];
      });
      setCursor(n.diagnosticos.nextCursor);
    } catch { avisar('Falha de rede ao carregar mais diagnósticos.', true); }
  }, [api, consulta, cursor, avisar]);

  const carregarAlertas = useCallback(async (sincronizar = false) => {
    try {
      if (sincronizar && canTriage) await api('/api/analytics/child-alerts/sync', { method: 'POST' });
      const res = await api('/api/analytics/child-alerts?type=ALL&status=ALL');
      const d: any = await lerJson(res);
      if (res.ok) setAlertas(Array.isArray(d?.items) ? d.items : []);
    } catch { /* alertas são complementares; a falha não bloqueia o painel */ }
  }, [api, canTriage]);

  const carregarWorkbench = useCallback(async () => {
    if (!canPontuar) return;
    try {
      const res = await api('/api/analytics/evaluation/workbench');
      setWorkbench(res.ok ? await res.json() : null);
    } catch { setWorkbench(null); }
  }, [api, canPontuar]);

  /** Estado real de cada oportunidade: uma consulta por estado, no período atual. */
  const carregarEstados = useCallback(async () => {
    try {
      const mapa = new Map<string, string>();
      await Promise.all(['IDENTIFIED', 'TRIAGE', 'CONTACT', 'ANALYSIS', 'CONVERTED', 'DISCARDED'].map(async (estado) => {
        const q = childPeriodQuery(periodo);
        q.set('oportunidade', estado); q.set('limite', '100');
        const res = await api(`/api/filho/analitica?${q}`);
        if (!res.ok) return;
        const d = normalizar(await lerJson(res));
        for (const it of d.diagnosticos.items) mapa.set(chaveDiag(it), estado);
      }));
      setEstados(mapa);
    } catch { /* estados são complementares */ }
    finally { setEstadosProntos(true); }
  }, [api, periodo]);

  const carregarPerguntas = useCallback(async () => {
    if (!canQuestions) return;
    try {
      const res = await api('/api/analytics/child-questions');
      const d: any = await lerJson(res);
      if (res.ok && Array.isArray(d?.items)) setQtdPerguntas(d.items.filter((q: any) => q.active !== false).length);
    } catch { /* contagem opcional */ }
  }, [api, canQuestions]);

  useEffect(() => { void carregar(); return () => requisicao.current?.abort(); }, [carregar]);
  useEffect(() => { void carregarAlertas(canTriage); }, [carregarAlertas, canTriage]);
  useEffect(() => { void carregarWorkbench(); }, [carregarWorkbench]);
  useEffect(() => { void carregarEstados(); }, [carregarEstados]);
  useEffect(() => { void carregarPerguntas(); }, [carregarPerguntas]);

  useDomainRealtime(['child', 'overview', 'analyses'], () => {
    void carregar();
    void carregarAlertas(canTriage);
    void carregarWorkbench();
    void carregarEstados();
    void carregarPerguntas();
  });

  useEffect(() => {
    const aoReceber = (ev: MessageEvent) => {
      if (ev.origin !== window.location.origin) return;
      if ((ev.data as { type?: string } | null)?.type === 'adtis:child-diagnostic-saved') {
        void carregar();
        void carregarAlertas(canTriage);
        void carregarWorkbench();
        void carregarEstados();
      }
    };
    window.addEventListener('message', aoReceber);
    return () => window.removeEventListener('message', aoReceber);
  }, [carregar, carregarAlertas, carregarWorkbench, carregarEstados, canTriage]);

  const pontuados = useMemo(() => {
    const m = new Map<string, LeadPontuado>();
    for (const l of (Array.isArray(workbench?.leads) ? workbench.leads : []) as LeadPontuado[]) m.set(`${l.instance_id}:${l.person_id}`, l);
    return m;
  }, [workbench]);

  const exportarCsv = async () => {
    try {
      const res = await api(`/api/filho/analitica?${childPeriodQuery(periodo)}&formato=csv`);
      const d: any = await lerJson(res);
      if (!res.ok || !d?.csv) { avisar('Não foi possível exportar os diagnósticos.', true); return; }
      const url = URL.createObjectURL(new Blob([d.csv], { type: 'text/csv;charset=utf-8' }));
      const a = document.createElement('a');
      a.href = url; a.download = d.filename || 'adtis-analitica-do-sistema-filho.csv';
      document.body.appendChild(a); a.click(); a.remove();
      URL.revokeObjectURL(url);
      avisar('CSV exportado.');
    } catch { avisar('Falha de rede ao exportar os diagnósticos.', true); }
  };

  const popular = async () => {
    if (!canSeed) return;
    setPopulando(true);
    try {
      const res = await api('/api/analytics/child-seed-local', { method: 'POST' });
      const d: any = await lerJson(res);
      if (!res.ok) { avisar(d?.message || 'Não foi possível popular dados locais.', true); return; }
      avisar(`Dados locais populados (${d?.seeded ?? 0} organizações).`);
      await Promise.all([carregar(), carregarAlertas(true), carregarWorkbench(), carregarEstados()]);
    } catch { avisar('Falha de rede ao popular dados locais.', true); }
    finally { setPopulando(false); }
  };

  const linhas = useMemo(() => montarLinhas(diagnosticos, pontuados, estados), [diagnosticos, pontuados, estados]);

  const c: ContextoDiag = {
    session, can, api, periodo, filtros,
    alterarFiltro: (k, v) => setFiltros((f) => ({ ...f, [k]: v })),
    limparFiltros: () => setFiltros(FILTROS_VAZIOS),
    analitica, carregando, recarregar: () => { void carregar(); void carregarEstados(); },
    diagnosticos, maisDiagnosticos: cursor ? () => void carregarMais() : null,
    abrirLead: (d) => { setEncaminhar(null); setLead({ instancia: d.instancia, id: d.id }); },
    abrirEncaminhar: (d) => { setLead(null); setEncaminhar({ instancia: d.instancia, id: d.id }); },
    abrirElegibilidade: (d) => setPorQue(chaveDiag(d)),
    pontuados, estados, estadosProntos, linhas, alertas,
    recarregarAlertas: (s) => void carregarAlertas(Boolean(s)),
    avisar, irPara: setAba, exportarCsv: () => void exportarCsv(),
  };

  // Como no modelo: o selo de Alertas conta as conclusões das últimas 24 h.
  const novos = diagnosticos.filter((d) => d.etapa >= 5 && Date.now() - Date.parse(d.atualizado_em) < 864e5).length;
  const online = Number(analitica?.metricas?.online) || 0;
  const nEstado = (k: string) => Number(analitica?.oportunidades?.[k]) || 0;
  const abas: Array<{ id: Aba; rotulo: string; badge?: [string | number, string?] }> = [
    { id: 'visao', rotulo: 'Visão analítica & funil' },
    { id: 'captacao', rotulo: 'Inteligência de Captação', badge: [nEstado('ANALYSIS')] },
    { id: 'leads', rotulo: 'Leads', badge: [diagnosticos.length] },
    { id: 'empresas', rotulo: 'Empresas no sistema', badge: [nEstado('CONVERTED')] },
    { id: 'vivo', rotulo: 'Ao vivo', badge: [online, 'live'] },
    { id: 'alertas', rotulo: 'Alertas', badge: novos ? [`${novos} ${novos === 1 ? 'nova' : 'novas'}`, 'warn'] : undefined },
    ...(canQuestions ? [{ id: 'perguntas' as Aba, rotulo: 'Perguntas', badge: qtdPerguntas == null ? undefined : [qtdPerguntas] as [number] }] : []),
    { id: 'forms', rotulo: 'Web-Forms' },
  ];

  return (
    <main className="dg5" data-dashboard="diagnostico">
      <div className="wrap">
        <header className="hdr">
          <div className="hdr-top">
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, minWidth: 0 }}>
              <span className="eyebrow">SISTEMA PAI · ANALYTICS DO WEB-FORMS</span>
              <h1>Diagnóstico Empresarial</h1>
              <p>{DESCRICAO[aba]}</p>
            </div>
            <div className="hdr-actions">
              <span className="status" role="status"><span className="sq" />{carregando ? 'Atualizando…' : atualizadoEm ? `Dados reais · ${atualizadoEm.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}` : 'Dados reais do Sistema Filho'}</span>
              <label className="sr" htmlFor="dg-periodo">Período</label>
              <select id="dg-periodo" className="hsel" value={periodo} onChange={(e) => setPeriodo(e.target.value as Periodo)}>
                <option value="24h">Últimas 24 horas</option>
                <option value="7d">Últimos 7 dias</option>
                <option value="30d">Últimos 30 dias</option>
              </select>
              <button type="button" className="hbtn" disabled={carregando} onClick={() => { void carregar(); void carregarAlertas(canTriage); }}>Atualizar</button>
              {canSeed && <button type="button" className="hbtn" disabled={populando} onClick={() => void popular()}>{populando ? 'Populando…' : 'Popular dados locais'}</button>}
              <button type="button" className="hbtn white" aria-label="Exportar CSV do período" onClick={() => void exportarCsv()}>Exportar CSV</button>
              <button type="button" className="hbtn mint" onClick={() => setAba('forms')}>Abrir Web-Forms ↗</button>
            </div>
          </div>
          <nav className="tabs" role="tablist" aria-label="Seções do diagnóstico">
            {abas.map((t) => (
              <button key={t.id} type="button" role="tab" id={`dg-tab-${t.id}`} aria-controls="dg-view" aria-selected={aba === t.id} className="tab" onClick={() => setAba(t.id)}>
                {t.rotulo}{t.badge && <span className={`badge${t.badge[1] ? ` ${t.badge[1]}` : ''}`}>{t.badge[0]}</span>}
              </button>
            ))}
          </nav>
        </header>

        {erro && <div className="notice err" role="alert" style={{ marginTop: 16 }}>{erro} <button type="button" className="btn sm" onClick={() => void carregar()}>Tentar novamente</button></div>}

        <section className={`dg-view${carregando && !analitica ? ' loading' : ''}`} id="dg-view" role="tabpanel" aria-labelledby={`dg-tab-${aba}`} tabIndex={-1}>
          {aba === 'visao' && <VisaoAnalitica c={c} />}
          {aba === 'captacao' && <CentralCaptacao c={c} />}
          {aba === 'leads' && <Leads c={c} />}
          {aba === 'empresas' && <Empresas c={c} />}
          {aba === 'vivo' && <AoVivo c={c} />}
          {aba === 'alertas' && <Alertas c={c} />}
          {aba === 'perguntas' && canQuestions && <Perguntas c={c} aoMudarFormulario={(n) => { setQtdPerguntas(n); setRevisaoForm((r) => r + 1); }} />}
          {aba === 'forms' && <WebForms revisao={revisaoForm} />}
        </section>
      </div>

      {lead && <LeadDetalhe key={chaveDiag(lead)} c={c} alvo={lead} fechar={() => setLead(null)} />}
      {encaminhar && <EncaminharModal key={chaveDiag(encaminhar)} c={c} alvo={encaminhar} fechar={() => setEncaminhar(null)} />}
      {porQue && (() => { const l = linhas.find((x) => chaveDiag(x.d) === porQue); return l ? <ElegibilidadeModal c={c} l={l} fechar={() => setPorQue(null)} /> : null; })()}
      <div className="toasts" aria-live="polite">
        {toasts.map((t) => <div key={t.id} className={`toast${t.erro ? ' err' : ''}`}>{t.texto}</div>)}
      </div>
    </main>
  );
}
