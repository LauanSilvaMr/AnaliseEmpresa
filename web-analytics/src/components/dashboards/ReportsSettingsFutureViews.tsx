import { useState } from 'react';
import { Download, Printer, ArrowUp, ArrowDown, RotateCcw, Save, Layers } from 'lucide-react';
import type {
  DashboardWidgetConfig,
  OverviewSnapshot,
  SavedDashboardView,
  TimezoneOption,
} from '../../../../shared/analyticsTypes';
import {
  DATA_MODEL_ENTITIES,
  GOVERNANCE_DECISIONS,
  MICROSERVICES_ARCHITECTURE,
  RBAC_MATRIX,
  REPO_STRUCTURE_TEXT,
} from '../../data/architectureBlueprint';
import { formatTimestamp } from '../../utils/formatters';
import { analyticsFetch, withAccountParam } from '../../utils/apiClient';

export function ReportsHistoryView({
  snapshot,
  timezone,
  onReportCreated,
}: {
  authToken?: string;
  snapshot: OverviewSnapshot;
  timezone: TimezoneOption;
  onReportCreated: () => void;
}) {
  const [scope, setScope] = useState('visao_global_completa');
  const [format, setFormat] = useState<'CSV' | 'XLSX' | 'PDF'>('CSV');
  const [creating, setCreating] = useState(false);

  const handleGenerate = async () => {
    setCreating(true);
    try {
      const res = await analyticsFetch('/api/analytics/reports', {
        method: 'POST',
        body: JSON.stringify({
          scope,
          format,
          filters: { includePrototype: snapshot.has_prototype_data },
        }),
      });
      if (res.ok) {
        onReportCreated();
        if (format === 'PDF') {
          window.print();
        }
      }
    } finally {
      setCreating(false);
    }
  };

  const handleDownload = (reportId: string) => {
    window.location.href = withAccountParam(`/api/analytics/reports/${reportId}/download`);
  };

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-lg font-bold text-[#0D2925]">14. Relatórios, Exportações e Histórico Auditado</h2>
        <p className="text-xs text-[#4A6560]">
          Exportação estruturada em CSV, XLSX e PDF visual · Toda exportação registra autor, escopo, filtros e origem dos dados
        </p>
      </div>

      <section className="bg-white border border-[#E1EAE6] rounded-lg p-5 grid grid-cols-1 md:grid-cols-4 gap-4 items-end">
        <div>
          <label htmlFor="rep-scope" className="block text-xs font-semibold text-[#0D2925] mb-1.5">
            Escopo do Relatório
          </label>
          <select
            id="rep-scope"
            value={scope}
            onChange={(e) => setScope(e.target.value)}
            className="w-full px-3 py-2 text-xs border border-[#E1EAE6] rounded-md bg-white text-[#0D2925]"
          >
            <option value="visao_global_completa">Visão Global Completa</option>
            <option value="trafego_e_visitantes">Tráfego e Visitantes (P1)</option>
            <option value="produto_e_funis">Produto, Funis e Retenção (P2)</option>
            <option value="saude_apis_incidentes">Saúde de APIs e Incidentes (P3)</option>
            <option value="auditoria_e_seguranca">Logs e Auditoria de Segurança</option>
          </select>
        </div>

        <div>
          <label htmlFor="rep-format" className="block text-xs font-semibold text-[#0D2925] mb-1.5">
            Formato
          </label>
          <select
            id="rep-format"
            value={format}
            onChange={(e) => setFormat(e.target.value as typeof format)}
            className="w-full px-3 py-2 text-xs border border-[#E1EAE6] rounded-md bg-white text-[#0D2925]"
          >
            <option value="CSV">CSV (Tabular)</option>
            <option value="XLSX">XLSX / Excel Estruturado</option>
            <option value="PDF">PDF Visual (Impressão Institucional)</option>
          </select>
        </div>

        <div className="md:col-span-2 flex items-center gap-3">
          <button
            type="button"
            disabled={creating}
            onClick={handleGenerate}
            className="px-4 py-2 text-xs font-semibold bg-[#14574B] hover:bg-[#0E3A34] text-white rounded-md flex items-center gap-2 whitespace-nowrap"
          >
            {format === 'PDF' ? <Printer className="w-3.5 h-3.5" /> : <Download className="w-3.5 h-3.5" />}
            <span>{creating ? 'Gerando...' : `Gerar Relatório ${format}`}</span>
          </button>
        </div>
      </section>

      <section className="bg-white border border-[#E1EAE6] rounded-lg p-5 space-y-3">
        <h3 className="text-[15px] font-semibold text-[#0D2925]">Histórico Auditado de Exportações</h3>
        <div className="overflow-x-auto border border-[#E1EAE6] rounded-md">
          <table className="w-full text-left border-collapse text-xs">
            <thead className="bg-[#F1F5F3] text-[#0D2925]">
              <tr>
                <th className="py-2.5 px-3 font-semibold border-b border-[#E1EAE6]">ID / Data</th>
                <th className="py-2.5 px-3 font-semibold border-b border-[#E1EAE6]">Escopo</th>
                <th className="py-2.5 px-3 font-semibold border-b border-[#E1EAE6]">Formato</th>
                <th className="py-2.5 px-3 font-semibold border-b border-[#E1EAE6]">Origem dos Dados</th>
                <th className="py-2.5 px-3 font-semibold border-b border-[#E1EAE6] text-right">Linhas</th>
                <th className="py-2.5 px-3 font-semibold border-b border-[#E1EAE6] text-right">Ação</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E1EAE6]">
              {snapshot.reports.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-[#4A6560]">
                    Nenhuma exportação solicitada até o momento.
                  </td>
                </tr>
              ) : (
                snapshot.reports.map((r) => (
                  <tr key={r.report_id} className="hover:bg-[#F1F5F3]/60">
                    <td className="py-2.5 px-3">
                      <div className="font-mono text-[11px]">{r.report_id}</div>
                      <div className="text-[11px] text-[#4A6560] font-mono tabular-nums">
                        {formatTimestamp(r.created_at, timezone)}
                      </div>
                    </td>
                    <td className="py-2.5 px-3">
                      <div className="font-medium text-[#0D2925]">{r.scope}</div>
                      <div className="text-[11px] text-[#4A6560]">{r.filters_summary}</div>
                    </td>
                    <td className="py-2.5 px-3 font-mono font-semibold">{r.format}</td>
                    <td className="py-2.5 px-3 text-[#4A6560]">
                      {r.origin_mode === 'includes_prototype' ? 'Inclui Protótipo' : 'Somente Real'}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums">{r.row_count}</td>
                    <td className="py-2.5 px-3 text-right">
                      {r.format !== 'PDF' && (
                        <button
                          type="button"
                          onClick={() => handleDownload(r.report_id)}
                          className="px-2.5 py-1 text-xs font-medium text-[#14574B] border border-[#E1EAE6] rounded hover:bg-[#F1F5F3]"
                        >
                          Baixar
                        </button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

export function CustomizationSettingsView({
  widgets,
  savedViews,
  onUpdateWidgets,
  onRestoreDefault,
  onViewSaved,
}: {
  authToken?: string;
  widgets: DashboardWidgetConfig[];
  savedViews: SavedDashboardView[];
  onUpdateWidgets: (next: DashboardWidgetConfig[]) => void;
  onRestoreDefault: () => void;
  onViewSaved: (views: SavedDashboardView[]) => void;
}) {
  const [viewName, setViewName] = useState('Minha Visão Executiva');
  const [retentionEvents, setRetentionEvents] = useState(90);
  const [sampling, setSampling] = useState(100);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const sorted = [...widgets].sort((a, b) => a.order - b.order);

  const toggleVisibility = (id: string) => {
    onUpdateWidgets(sorted.map((w) => (w.id === id ? { ...w, visible: !w.visible } : w)));
  };

  const toggleColSpan = (id: string) => {
    onUpdateWidgets(sorted.map((w) => (w.id === id ? { ...w, colSpan: w.colSpan === 2 ? 1 : 2 } : w)));
  };

  const moveWidget = (index: number, dir: -1 | 1) => {
    const target = index + dir;
    if (target < 0 || target >= sorted.length) return;
    const copy = [...sorted];
    const tmp = copy[index];
    copy[index] = copy[target];
    copy[target] = tmp;
    onUpdateWidgets(copy.map((w, idx) => ({ ...w, order: idx + 1 })));
  };

  const handleSaveView = async () => {
    const res = await analyticsFetch('/api/analytics/views', {
      method: 'POST',
      body: JSON.stringify({ name: viewName, widgets: sorted }),
    });
    const data = await res.json();
    if (res.ok) {
      onViewSaved(data.views);
      setStatusMsg(`Visão "${data.view.name}" persistida no backend e auditada.`);
    }
  };

  const handleSaveTechnicalConfig = async () => {
    const res = await analyticsFetch('/api/analytics/config', {
      method: 'POST',
      body: JSON.stringify({
        retentionDays: { events: retentionEvents, sessions: 30, logs: 180, audit: 365 },
        samplingRatePercent: sampling,
      }),
    });
    if (res.ok) {
      setStatusMsg('Configurações técnicas de retenção e amostragem atualizadas com registro em auditoria.');
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-lg font-bold text-[#0D2925]">15. Personalização de Layout e Configurações Técnicas</h2>
        <p className="text-xs text-[#4A6560]">
          Reordene, redimensione (1 ou 2 colunas) e salve visões nomeadas da Visão Global · Configurações técnicas separadas e auditadas
        </p>
      </div>

      {statusMsg && (
        <div className="p-3 bg-white border border-[#14574B] rounded-md text-xs text-[#0D2925]">
          {statusMsg}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <section className="lg:col-span-7 bg-white border border-[#E1EAE6] rounded-lg p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-[15px] font-semibold text-[#0D2925]">Widgets da Visão Global</h3>
            <button
              type="button"
              onClick={onRestoreDefault}
              className="px-3 py-1.5 text-xs font-medium text-[#14574B] border border-[#E1EAE6] rounded-md hover:bg-[#F1F5F3] flex items-center gap-1.5"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Restaurar Padrão</span>
            </button>
          </div>

          <div className="divide-y divide-[#E1EAE6] border border-[#E1EAE6] rounded-md">
            {sorted.map((w, idx) => (
              <div key={w.id} className="p-3 flex flex-wrap items-center justify-between gap-3 text-xs">
                <label className="flex items-center gap-2.5 cursor-pointer font-medium text-[#0D2925]">
                  <input
                    type="checkbox"
                    checked={w.visible}
                    onChange={() => toggleVisibility(w.id)}
                    className="accent-[#14574B]"
                  />
                  <span>{w.title}</span>
                </label>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => toggleColSpan(w.id)}
                    className="px-2.5 py-1 text-[11px] font-mono border border-[#E1EAE6] rounded bg-[#F1F5F3] hover:bg-[#E1EAE6]"
                  >
                    Largura: {w.colSpan} col
                  </button>
                  <button
                    type="button"
                    onClick={() => moveWidget(idx, -1)}
                    disabled={idx === 0}
                    className="p-1 border border-[#E1EAE6] rounded disabled:opacity-30"
                    aria-label="Mover widget para cima"
                  >
                    <ArrowUp className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => moveWidget(idx, 1)}
                    disabled={idx === sorted.length - 1}
                    className="p-1 border border-[#E1EAE6] rounded disabled:opacity-30"
                    aria-label="Mover widget para baixo"
                  >
                    <ArrowDown className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-2">
            <input
              type="text"
              value={viewName}
              onChange={(e) => setViewName(e.target.value)}
              placeholder="Nome da visão personalizada"
              className="flex-1 min-w-[200px] px-3 py-2 text-xs border border-[#E1EAE6] rounded-md"
            />
            <button
              type="button"
              onClick={handleSaveView}
              className="px-4 py-2 text-xs font-semibold bg-[#14574B] hover:bg-[#0E3A34] text-white rounded-md flex items-center gap-1.5"
            >
              <Save className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Salvar Visão</span>
            </button>
          </div>
        </section>

        <div className="lg:col-span-5 space-y-5">
          <section className="bg-white border border-[#E1EAE6] rounded-lg p-5 space-y-3">
            <h3 className="text-[15px] font-semibold text-[#0D2925]">Visões Salvas</h3>
            <div className="divide-y divide-[#E1EAE6] border border-[#E1EAE6] rounded-md">
              {savedViews.map((v) => (
                <div key={v.view_id} className="p-3 flex items-center justify-between gap-2 text-xs">
                  <div>
                    <div className="font-medium text-[#0D2925]">{v.name}</div>
                    <div className="text-[11px] text-[#4A6560]">
                      {v.widgets.filter((w) => w.visible).length} widgets ativos
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onUpdateWidgets(v.widgets)}
                    className="px-2.5 py-1 text-xs font-medium text-[#14574B] border border-[#E1EAE6] rounded hover:bg-[#F1F5F3]"
                  >
                    Aplicar
                  </button>
                </div>
              ))}
            </div>
          </section>

          <section className="bg-white border border-[#E1EAE6] rounded-lg p-5 space-y-4">
            <h3 className="text-[15px] font-semibold text-[#0D2925]">Configurações Técnicas (Auditadas)</h3>
            <div>
              <label htmlFor="cfg-ret" className="block text-xs font-semibold text-[#0D2925] mb-1">
                Retenção de Eventos Brutos (dias)
              </label>
              <input
                id="cfg-ret"
                type="number"
                min={7}
                max={365}
                value={retentionEvents}
                onChange={(e) => setRetentionEvents(Number(e.target.value))}
                className="w-full px-3 py-2 text-xs font-mono border border-[#E1EAE6] rounded-md"
              />
            </div>
            <div>
              <label htmlFor="cfg-samp" className="block text-xs font-semibold text-[#0D2925] mb-1">
                Taxa de Amostragem (%)
              </label>
              <input
                id="cfg-samp"
                type="number"
                min={5}
                max={100}
                value={sampling}
                onChange={(e) => setSampling(Number(e.target.value))}
                className="w-full px-3 py-2 text-xs font-mono border border-[#E1EAE6] rounded-md"
              />
            </div>
            <button
              type="button"
              onClick={handleSaveTechnicalConfig}
              className="w-full py-2 px-4 text-xs font-semibold bg-[#14574B] hover:bg-[#0E3A34] text-white rounded-md"
            >
              Aplicar Política Técnica
            </button>
          </section>
        </div>
      </div>
    </div>
  );
}

export function BusinessIntelligenceFutureView() {
  const reservedContracts = [
    'GET /analytics/business/disec-evolution (fase posterior)',
    'GET /analytics/business/trl-progression (fase posterior)',
    'GET /analytics/business/tracks-distribution (fase posterior)',
    'GET /analytics/business/plans-completion (fase posterior)',
    'GET /analytics/business/opportunities-and-documents (fase posterior)',
  ];

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-lg font-bold text-[#0D2925]">16. Inteligência Empresarial (Fase Posterior — Reservado)</h2>
        <p className="text-xs text-[#4A6560]">
          Conforme diretriz da especificação (Seção 23), este módulo permanece reservado sem implementação na Etapa atual
        </p>
      </div>

      <div className="bg-white border border-[#E1EAE6] rounded-lg p-6 space-y-4">
        <div className="flex items-start gap-3">
          <Layers className="w-5 h-5 text-[#14574B] shrink-0 mt-0.5" aria-hidden="true" />
          <div className="space-y-2 text-xs text-[#0D2925]">
            <h3 className="text-base font-bold">Escopo Reservado para Etapa Posterior</h3>
            <p className="text-[#4A6560] leading-relaxed">
              A prioridade atual cobre: (1) Tráfego e visitantes, (2) Analytics de produto e (3) Saúde e desempenho. Os indicadores institucionais de evolução das empresas, DISEC, distribuição por trilhas, progresso TRL, conclusão de planos, oportunidades geradas e documentos pendentes serão integrados após homologação das três frentes prioritárias.
            </p>
            <p className="font-medium text-[#14574B]">
              Regra de negócio preservada: resultados DISEC somente são exibidos no Portal Empresa após cálculo e liberação administrativa explícita.
            </p>
          </div>
        </div>

        <div className="pt-4 border-t border-[#E1EAE6]">
          <h4 className="text-xs font-bold text-[#0D2925] mb-2">Contratos de Navegação e API Reservados</h4>
          <ul className="space-y-1.5 font-mono text-xs text-[#4A6560]">
            {reservedContracts.map((c) => (
              <li key={c} className="py-1 px-2.5 bg-[#F1F5F3] border border-[#E1EAE6] rounded">
                {c}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}

export function BlueprintsSpecView() {
  const [tab, setTab] = useState<'services' | 'repo' | 'data' | 'rbac' | 'decisions'>('services');

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-lg font-bold text-[#0D2925]">Arquitetura, Contratos e Governança (Seção 31)</h2>
        <p className="text-xs text-[#4A6560]">
          Documentação viva dos entregáveis técnicos, modelo de dados, matriz RBAC, plano LGPD e status de aprovação
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-1 bg-white border border-[#E1EAE6] p-1 rounded-lg w-fit">
        {[
          { id: 'services', label: '1. Microsserviços' },
          { id: 'repo', label: '2. Novo Repositório' },
          { id: 'data', label: '3. Modelo de Dados & APIs' },
          { id: 'rbac', label: '4. Matriz RBAC & LGPD' },
          { id: 'decisions', label: '5. Riscos & Decisões' },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id as typeof tab)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap ${
              tab === t.id ? 'bg-[#14574B] text-white' : 'text-[#4A6560] hover:text-[#0D2925]'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'services' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {MICROSERVICES_ARCHITECTURE.map((m) => (
            <div key={m.name} className="bg-white border border-[#E1EAE6] rounded-lg p-5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-[#0D2925]">{m.name}</h3>
                <span className={`text-xs font-semibold ${m.status === 'Aprovado' ? 'text-[#14574B]' : 'text-[#B45309]'}`}>
                  {m.status}
                </span>
              </div>
              <div className="text-xs font-mono text-[#2F9B83]">{m.stack}</div>
              <p className="text-xs text-[#4A6560] leading-relaxed">{m.responsibilities}</p>
            </div>
          ))}
        </div>
      )}

      {tab === 'repo' && (
        <div className="bg-white border border-[#E1EAE6] rounded-lg p-5 space-y-3">
          <h3 className="text-sm font-bold text-[#0D2925]">Estrutura Monorepo Coordenada (Preservando V3)</h3>
          <pre className="p-4 bg-[#F1F5F3] border border-[#E1EAE6] rounded-md text-xs font-mono text-[#0D2925] overflow-x-auto leading-relaxed">
            {REPO_STRUCTURE_TEXT}
          </pre>
        </div>
      )}

      {tab === 'data' && (
        <div className="bg-white border border-[#E1EAE6] rounded-lg p-5 space-y-3">
          <h3 className="text-sm font-bold text-[#0D2925]">Modelo de Dados Inicial e Retenção</h3>
          <div className="overflow-x-auto border border-[#E1EAE6] rounded-md">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="bg-[#F1F5F3] text-[#0D2925]">
                <tr>
                  <th className="py-2.5 px-3 font-semibold border-b border-[#E1EAE6]">Entidade</th>
                  <th className="py-2.5 px-3 font-semibold border-b border-[#E1EAE6]">Chave</th>
                  <th className="py-2.5 px-3 font-semibold border-b border-[#E1EAE6]">Retenção / TTL</th>
                  <th className="py-2.5 px-3 font-semibold border-b border-[#E1EAE6]">Observações Técnicas</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E1EAE6]">
                {DATA_MODEL_ENTITIES.map((e) => (
                  <tr key={e.entity} className="hover:bg-[#F1F5F3]/60">
                    <td className="py-2 px-3 font-mono font-medium text-[#14574B]">{e.entity}</td>
                    <td className="py-2 px-3 font-mono text-[11px]">{e.pk}</td>
                    <td className="py-2 px-3">{e.retention}</td>
                    <td className="py-2 px-3 text-[#4A6560]">{e.notes}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'rbac' && (
        <div className="bg-white border border-[#E1EAE6] rounded-lg p-5 space-y-3">
          <h3 className="text-sm font-bold text-[#0D2925]">Matriz RBAC (Verificação Obrigatória no Backend)</h3>
          <div className="overflow-x-auto border border-[#E1EAE6] rounded-md">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="bg-[#F1F5F3] text-[#0D2925]">
                <tr>
                  <th className="py-2.5 px-3 font-semibold border-b border-[#E1EAE6]">Capacidade / Rota</th>
                  <th className="py-2.5 px-3 font-semibold border-b border-[#E1EAE6]">Super Administrador</th>
                  <th className="py-2.5 px-3 font-semibold border-b border-[#E1EAE6]">Administrador</th>
                  <th className="py-2.5 px-3 font-semibold border-b border-[#E1EAE6]">Analista Geral</th>
                  <th className="py-2.5 px-3 font-semibold border-b border-[#E1EAE6]">Usuário Empresa</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E1EAE6]">
                {RBAC_MATRIX.map((r) => (
                  <tr key={r.capability} className="hover:bg-[#F1F5F3]/60">
                    <td className="py-2 px-3 font-medium text-[#0D2925]">{r.capability}</td>
                    <td className="py-2 px-3 text-[#14574B] font-semibold">{r.super_admin}</td>
                    <td className="py-2 px-3 text-[#B91C1C]">{r.admin}</td>
                    <td className="py-2 px-3 text-[#B91C1C]">{r.analyst}</td>
                    <td className="py-2 px-3 text-[#4A6560]">{r.company_user}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'decisions' && (
        <div className="bg-white border border-[#E1EAE6] rounded-lg p-5 space-y-3">
          <h3 className="text-sm font-bold text-[#0D2925]">Decisões, Riscos e Pendências</h3>
          <div className="divide-y divide-[#E1EAE6] border border-[#E1EAE6] rounded-md">
            {GOVERNANCE_DECISIONS.map((d) => (
              <div key={d.id} className="p-3.5 flex flex-wrap items-start justify-between gap-3 text-xs">
                <div className="space-y-1 max-w-2xl">
                  <div className="font-bold text-[#0D2925]">
                    {d.id} · {d.topic}
                  </div>
                  <div className="text-[#4A6560]">{d.description}</div>
                </div>
                <span
                  className={`font-semibold shrink-0 ${
                    d.status === 'Aprovado'
                      ? 'text-[#14574B]'
                      : d.status === 'Proposto'
                        ? 'text-[#B45309]'
                        : 'text-[#B91C1C]'
                  }`}
                >
                  {d.status}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
