import { formatBrDate, formatScoreNumber } from '../portfolioMetrics';
import type { CompanyDetailData, PortfolioCompanyRow, PortfolioTabId } from '../types';

export interface Summary360ViewProps {
  readonly company: PortfolioCompanyRow;
  readonly detail: CompanyDetailData;
  readonly onSelectTab: (tabId: PortfolioTabId) => void;
}

/**
 * Individual 360° Executive Overview Tab ("resumo") (Subphase 360.9).
 */
export function Summary360View({ company, detail, onSelectTab }: Summary360ViewProps) {
  const trl = detail.intelligence?.trl;
  const openNeeds =
    detail.intelligence?.metrics?.openNeeds ??
    (detail.intelligence?.items ?? []).filter(
      (i) => i.kind === 'NEED' && i.state !== 'RESOLVED' && i.state !== 'CLOSED',
    ).length;
  const potentialsCount = (detail.intelligence?.items ?? []).filter(
    (i) => i.kind === 'POTENTIAL',
  ).length;
  const oppTotal = detail.opportunities?.metrics?.total ?? detail.opportunities?.items.length ?? 0;
  const pendingDocs = detail.documents.filter(
    (d) =>
      d.state === 'REQUESTED' ||
      d.state === 'SENT' ||
      d.state === 'REVIEWING' ||
      d.state === 'CORRECTION',
  ).length;

  const activePlan = detail.plans.find((p) => p.state === 'ACTIVE') ?? detail.plans[0] ?? null;
  const totalTasks = detail.plans.reduce((acc, p) => acc + (p.tasks?.length ?? 0), 0);
  const completedTasks = detail.plans.reduce(
    (acc, p) => acc + (p.tasks?.filter((t) => t.state === 'DONE').length ?? 0),
    0,
  );
  const nextMeeting = detail.plans
    .flatMap((p) => p.meetings ?? [])
    .filter((m) => m.state === 'SCHEDULED')
    .sort((a, b) => String(a.starts_at).localeCompare(String(b.starts_at)))[0];

  return (
    <div className="adtis-p360-stack">
      <div className="kpi-grid kpi-grid--4">
        <div className="kpi">
          <span className="kpi-label">Diagnóstico DISEC</span>
          <strong className="kpi-value">{formatScoreNumber(company.publishedScore)}</strong>
          <span className="kpi-note">{company.publishedRoute}</span>
        </div>
        <div className="kpi">
          <span className="kpi-label">Maturidade TRL</span>
          <strong className="kpi-value">{trl ? `TRL ${trl.level}` : '—'}</strong>
          <span className="kpi-note">{trl ? trl.version : 'Não aferido'}</span>
        </div>
        <div className="kpi">
          <span className="kpi-label">Necessidades & Potenciais</span>
          <strong className="kpi-value">
            {openNeeds} / {potentialsCount}
          </strong>
          <span className="kpi-note">Necessidades abertas / Potencialidades</span>
        </div>
        <div className="kpi">
          <span className="kpi-label">Oportunidades & Docs</span>
          <strong className="kpi-value">
            {oppTotal} / {pendingDocs}
          </strong>
          <span className="kpi-note">Funil ativo / Docs pendentes</span>
        </div>
      </div>

      <div className="score-columns">
        <div className="panel">
          <div className="panel-head">
            <div>
              <h3>Pilares DISEC publicados</h3>
              <div className="sub">
                {company.publishedAt
                  ? `Publicado em ${formatBrDate(company.publishedAt)}`
                  : 'Sem avaliação publicada'}
              </div>
            </div>
            <button
              type="button"
              className="btn ghost sm"
              onClick={() => onSelectTab('avaliacoes')}
            >
              Ver avaliações
            </button>
          </div>
          {company.pillars ? (
            <div className="activity-list">
              <div className="activity-item">
                <span>Maturidade</span>{' '}
                <strong>{formatScoreNumber(company.pillars.maturity)}</strong>
              </div>
              <div className="activity-item">
                <span>Alinhamento</span>{' '}
                <strong>{formatScoreNumber(company.pillars.alignment)}</strong>
              </div>
              <div className="activity-item">
                <span>Prontidão</span>{' '}
                <strong>{formatScoreNumber(company.pillars.readiness)}</strong>
              </div>
            </div>
          ) : (
            <div className="empty">Esta empresa ainda não possui publicação DISEC vigente.</div>
          )}
        </div>

        <div className="panel">
          <div className="panel-head">
            <div>
              <h3>Plano e entregas em execução</h3>
              <div className="sub">Progresso operacional e metas</div>
            </div>
            <button type="button" className="btn ghost sm" onClick={() => onSelectTab('plano')}>
              Abrir plano
            </button>
          </div>
          {activePlan ? (
            <div className="activity-list">
              <div className="activity-item">
                <strong>{activePlan.title}</strong>
                <div className="sub">Rota: {activePlan.route}</div>
              </div>
              <div className="activity-item">
                <span>Atividades concluídas</span>{' '}
                <strong>
                  {completedTasks} de {totalTasks}
                </strong>
              </div>
              <div className="activity-item">
                <span>Metas mensuráveis</span>{' '}
                <strong>{activePlan.goals?.length ?? 0}</strong>
              </div>
            </div>
          ) : (
            <div className="empty">Nenhum plano de desenvolvimento ativo registrado.</div>
          )}
        </div>
      </div>

      <div className="score-columns">
        <div className="panel">
          <div className="panel-head">
            <div>
              <h3>Recomendações e aderências</h3>
              <div className="sub">Insights automáticos e parceiros compatíveis</div>
            </div>
            <button
              type="button"
              className="btn ghost sm"
              onClick={() => onSelectTab('inteligencia')}
            >
              Abrir inteligência
            </button>
          </div>
          {detail.insights && detail.insights.recommendations.length > 0 ? (
            <div className="activity-list">
              {detail.insights.recommendations.slice(0, 3).map((rec, idx) => (
                <div key={`sum-rec-${idx}`} className="activity-item">
                  <strong>{rec.reason}</strong>
                  <div className="sub">{rec.nextAction}</div>
                </div>
              ))}
            </div>
          ) : (
            <div className="empty">Nenhuma recomendação imediata no momento.</div>
          )}
        </div>

        <div className="panel">
          <div className="panel-head">
            <div>
              <h3>Pendências e agenda</h3>
              <div className="sub">Alertas recentes e próxima sessão agendada</div>
            </div>
            <button
              type="button"
              className="btn ghost sm"
              onClick={() => onSelectTab('pendencias')}
            >
              Ver pendências
            </button>
          </div>
          <div className="activity-list">
            <div className="activity-item">
              <span>Alertas sinalizados</span>{' '}
              <strong>{company.pendingItems.length}</strong>
            </div>
            <div className="activity-item">
              <span>Próxima reunião / mentoria</span>{' '}
              <strong>
                {nextMeeting
                  ? `${nextMeeting.title} (${formatBrDate(nextMeeting.starts_at)})`
                  : 'Nenhuma agendada'}
              </strong>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
