import { useMemo, useState } from 'react';
import { ApiClientError } from '../../../services/apiClient';
import { formatBrDate, formatScoreNumber } from '../portfolioMetrics';
import { saveStrategicRecord } from '../portfolioService';
import type {
  CompanyDetailData,
  PortfolioCompanyRow,
  PublishedEvaluationRow,
  StrategicAssessment,
  StrategicRecord,
} from '../types';

export interface DisecTrlPanelProps {
  readonly company: PortfolioCompanyRow;
  readonly detail: CompanyDetailData;
  readonly mode: 'avaliacoes' | 'comparativo' | 'trl';
  readonly canManageTrl: boolean;
  readonly onRefreshDetail: () => Promise<void>;
}

const TRL_STATES: Readonly<Record<string, string>> = {
  DECLARED: 'Declarado',
  ANALYZED: 'Em análise',
  VALIDATED: 'Validado com evidência',
  INVALIDATED: 'Invalidado',
  UNAVAILABLE: 'Evidência sem acesso',
};

function validPublishedRows(rows: readonly PublishedEvaluationRow[]): readonly PublishedEvaluationRow[] {
  return rows
    .filter(
      (r) =>
        Boolean(r.published_at) &&
        r.result?.complete === true &&
        typeof r.result.final === 'number' &&
        Number.isFinite(r.result.final),
    )
    .sort((a, b) =>
      String(a.published_at ?? '').localeCompare(String(b.published_at ?? '')) ||
      a.id.localeCompare(b.id),
    );
}

/**
 * DISEC Evaluations, Historical Comparison, Ranking History, and TRL (1-9) Panel (Subphase 360.4).
 */
export function DisecTrlPanel({
  company,
  detail,
  mode,
  canManageTrl,
  onRefreshDetail,
}: DisecTrlPanelProps) {
  const published = useMemo(() => validPublishedRows(detail.evaluations), [detail.evaluations]);
  const latest = published.at(-1) ?? null;

  const [compareLeftId, setCompareLeftId] = useState<string>('');
  const [compareRightId, setCompareRightId] = useState<string>('');

  const trlRecords = useMemo(
    () => (detail.intelligence?.items ?? []).filter((item) => item.kind === 'TRL'),
    [detail.intelligence],
  );
  const approvedDocs = useMemo(
    () => detail.documents.filter((doc) => doc.state === 'APPROVED'),
    [detail.documents],
  );

  const [editingTrl, setEditingTrl] = useState<StrategicRecord | null>(null);
  const [showTrlForm, setShowTrlForm] = useState(false);
  const [trlTitle, setTrlTitle] = useState('Aferição de maturidade tecnológica TRL');
  const [trlLevel, setTrlLevel] = useState('3');
  const [trlMethodVersion, setTrlMethodVersion] = useState('DISEC-TRL-v1');
  const [trlSource, setTrlSource] = useState('Análise técnica com evidência');
  const [trlAssessment, setTrlAssessment] = useState<StrategicAssessment>('DECLARED');
  const [trlEvidenceId, setTrlEvidenceId] = useState('');
  const [trlDescription, setTrlDescription] = useState('');
  const [trlReason, setTrlReason] = useState('');
  const [trlSubmitting, setTrlSubmitting] = useState(false);
  const [trlFeedback, setTrlFeedback] = useState<string | null>(null);

  function openNewTrl() {
    setEditingTrl(null);
    setTrlTitle('Aferição de maturidade tecnológica TRL');
    setTrlLevel('3');
    setTrlMethodVersion('DISEC-TRL-v1');
    setTrlSource('Análise técnica com evidência');
    setTrlAssessment('DECLARED');
    setTrlEvidenceId('');
    setTrlDescription('');
    setTrlReason('');
    setTrlFeedback(null);
    setShowTrlForm(true);
  }

  function openEditTrl(record: StrategicRecord) {
    setEditingTrl(record);
    setTrlTitle(record.title);
    setTrlLevel(String(record.trl_level ?? 1));
    setTrlMethodVersion(record.method_version || 'DISEC-TRL-v1');
    setTrlSource(record.source || '');
    setTrlAssessment(record.assessment);
    setTrlEvidenceId(record.evidence_id || '');
    setTrlDescription(record.description || '');
    setTrlReason('');
    setTrlFeedback(null);
    setShowTrlForm(true);
  }

  async function handleSaveTrl(e: React.FormEvent) {
    e.preventDefault();
    setTrlFeedback(null);
    const level = Number(trlLevel);
    if (!Number.isInteger(level) || level < 1 || level > 9) {
      setTrlFeedback('Informe um nível TRL inteiro entre 1 e 9.');
      return;
    }
    if (trlAssessment === 'VALIDATED' && !trlEvidenceId) {
      setTrlFeedback('TRL validado exige um documento aprovado vinculado.');
      return;
    }
    if (editingTrl && trlReason.trim().length < 8) {
      setTrlFeedback('Edições de TRL exigem justificativa de pelo menos 8 caracteres.');
      return;
    }

    setTrlSubmitting(true);
    try {
      await saveStrategicRecord(company.id, editingTrl?.id ?? null, {
        kind: 'TRL',
        category: 'TRL',
        title: trlTitle.trim(),
        description: trlDescription.trim(),
        source: trlSource.trim(),
        priority: 'NORMAL',
        state: editingTrl?.state ?? 'OPEN',
        assessment: trlAssessment,
        evidenceId: trlEvidenceId || undefined,
        trlLevel: level,
        methodVersion: trlMethodVersion.trim(),
        revision: editingTrl?.revision,
        reason: editingTrl ? trlReason.trim() : undefined,
      });
      setShowTrlForm(false);
      setEditingTrl(null);
      await onRefreshDetail();
    } catch (err: unknown) {
      const message =
        err instanceof ApiClientError && err.status === 409
          ? 'Conflito de revisão (409): o registro TRL foi alterado por outro usuário. Atualize e tente novamente.'
          : err instanceof Error
            ? err.message
            : 'Falha ao salvar avaliação TRL.';
      setTrlFeedback(message);
    } finally {
      setTrlSubmitting(false);
    }
  }

  const trlSection = (
    <section className="panel section-gap" aria-labelledby="p360-trl-heading">
      <div className="panel-head">
        <div>
          <h2 id="p360-trl-heading">Maturidade tecnológica · TRL (escala 1 a 9)</h2>
          <p>
            Somente a avaliação validada mais recente com documento aprovado vigente define o TRL
            atual.
          </p>
        </div>
        {canManageTrl ? (
          <button type="button" className="btn primary sm" onClick={openNewTrl}>
            Registrar avaliação TRL
          </button>
        ) : null}
      </div>

      <div className="panel-body">
        <div className="notice-line">
          {detail.intelligence?.trl ? (
            <>
              <strong>TRL vigente: TRL {detail.intelligence.trl.level}</strong> ·{' '}
              {detail.intelligence.trl.source} · Versão {detail.intelligence.trl.version}
            </>
          ) : (
            'TRL atual: não aferido com evidência autorizada.'
          )}
        </div>

        {showTrlForm ? (
          <form className="adtis-p360-form-card section-gap" onSubmit={handleSaveTrl}>
            <h3>{editingTrl ? 'Editar registro TRL' : 'Novo registro TRL'}</h3>
            <div className="field-grid">
              <div className="field">
                <label htmlFor="p360-trl-title">Título</label>
                <input
                  id="p360-trl-title"
                  required
                  minLength={3}
                  maxLength={180}
                  value={trlTitle}
                  onChange={(e) => setTrlTitle(e.target.value)}
                />
              </div>
              <div className="field">
                <label htmlFor="p360-trl-level">Nível TRL (1 a 9)</label>
                <input
                  id="p360-trl-level"
                  type="number"
                  min={1}
                  max={9}
                  required
                  value={trlLevel}
                  onChange={(e) => setTrlLevel(e.target.value)}
                />
              </div>
              <div className="field">
                <label htmlFor="p360-trl-ver">Versão metodológica</label>
                <input
                  id="p360-trl-ver"
                  required
                  maxLength={140}
                  value={trlMethodVersion}
                  onChange={(e) => setTrlMethodVersion(e.target.value)}
                />
              </div>
              <div className="field">
                <label htmlFor="p360-trl-assess">Validação</label>
                <select
                  id="p360-trl-assess"
                  value={trlAssessment}
                  onChange={(e) => setTrlAssessment(e.target.value as StrategicAssessment)}
                >
                  <option value="DECLARED">Declarada</option>
                  <option value="ANALYZED">Analisada</option>
                  <option value="VALIDATED">Validada com evidência</option>
                </select>
              </div>
              <div className="field">
                <label htmlFor="p360-trl-source">Origem / fonte</label>
                <input
                  id="p360-trl-source"
                  required
                  minLength={3}
                  maxLength={2000}
                  value={trlSource}
                  onChange={(e) => setTrlSource(e.target.value)}
                />
              </div>
              <div className="field">
                <label htmlFor="p360-trl-doc">Documento aprovado (obrigatório se validada)</label>
                <select
                  id="p360-trl-doc"
                  value={trlEvidenceId}
                  onChange={(e) => setTrlEvidenceId(e.target.value)}
                >
                  <option value="">Sem documento</option>
                  {approvedDocs.map((doc) => (
                    <option key={doc.id} value={doc.id}>
                      {doc.title}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="field">
              <label htmlFor="p360-trl-desc">Descrição técnica</label>
              <textarea
                id="p360-trl-desc"
                maxLength={2000}
                value={trlDescription}
                onChange={(e) => setTrlDescription(e.target.value)}
              />
            </div>
            {editingTrl ? (
              <div className="field">
                <label htmlFor="p360-trl-reason">Justificativa da edição (mín. 8 caracteres)</label>
                <input
                  id="p360-trl-reason"
                  required
                  minLength={8}
                  maxLength={1000}
                  value={trlReason}
                  onChange={(e) => setTrlReason(e.target.value)}
                />
              </div>
            ) : null}
            {trlFeedback ? (
              <p role="alert" className="adtis-p360-error-text">
                {trlFeedback}
              </p>
            ) : null}
            <div className="flex-wrap">
              <button type="submit" className="btn primary sm" disabled={trlSubmitting}>
                {trlSubmitting ? 'Salvando…' : 'Salvar avaliação TRL'}
              </button>
              <button
                type="button"
                className="btn sm"
                onClick={() => {
                  setShowTrlForm(false);
                  setEditingTrl(null);
                }}
              >
                Cancelar
              </button>
            </div>
          </form>
        ) : null}

        <div className="grid-two section-gap">
          <div>
            <h3>Histórico de avaliações TRL</h3>
            {(detail.insights?.trlHistory ?? []).length === 0 ? (
              <p className="mini-note">Nenhuma avaliação TRL registrada.</p>
            ) : (
              <div className="data-list adtis-p360-mt-sm">
                {(detail.insights?.trlHistory ?? []).map((item, idx) => (
                  <article key={`${item.updated_at}-${idx}`} className="data-item">
                    <div>
                      <h4>
                        TRL {item.trl_level} ·{' '}
                        {TRL_STATES[item.effective_assessment] || item.effective_assessment}
                      </h4>
                      <p>
                        {item.method_version} · {formatBrDate(item.updated_at)} · {item.source}
                      </p>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </div>

          <div>
            <h3>Evolução registrada (1 a 9)</h3>
            {(detail.insights?.trlEvents ?? []).length === 0 ? (
              <p className="mini-note">Sem eventos evolutivos de TRL.</p>
            ) : (
              <div className="adtis-p360-mt-sm">
                {(detail.insights?.trlEvents ?? []).map((ev, idx) => (
                  <div key={`${ev.at}-${idx}`} className="adtis-p360-trl-row">
                    <div className="flex-between">
                      <strong>
                        TRL {ev.level} · {TRL_STATES[ev.assessment] || ev.assessment}
                      </strong>
                      <small className="mini-note">
                        {formatBrDate(ev.at)}
                        {ev.delta != null
                          ? ` · variação ${ev.delta > 0 ? `+${ev.delta}` : ev.delta}`
                          : ''}
                      </small>
                    </div>
                    <div className="bar-rail">
                      <div
                        className="bar-fill"
                        style={{
                          width: `${Math.max(0, Math.min(100, (Number(ev.level) / 9) * 100))}%`,
                        }}
                      />
                    </div>
                    <small className="mini-note">{ev.reason}</small>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {trlRecords.length > 0 ? (
          <div className="section-gap">
            <h3>Registros TRL vinculados</h3>
            <div className="data-list adtis-p360-mt-sm">
              {trlRecords.map((record) => (
                <article key={record.id} className="data-item">
                  <div>
                    <h4>
                      {record.title} · TRL {record.trl_level ?? '—'}
                    </h4>
                    <p>
                      {TRL_STATES[record.assessment] || record.assessment} ·{' '}
                      {record.method_version || 'Versão não informada'} · {record.source}
                    </p>
                  </div>
                  {canManageTrl ? (
                    <button
                      type="button"
                      className="btn sm"
                      onClick={() => openEditTrl(record)}
                    >
                      Editar TRL
                    </button>
                  ) : null}
                </article>
              ))}
            </div>
          </div>
        ) : null}
      </div>
    </section>
  );

  if (mode === 'trl') {
    return trlSection;
  }

  if (mode === 'comparativo') {
    if (published.length < 2) {
      return (
        <section className="ops-detail-page">
          <div className="ops-page-top">
            <div>
              <h2>Comparador histórico DISEC</h2>
              <p>Comparação entre duas avaliações oficialmente publicadas.</p>
            </div>
          </div>
          <div className="ops-empty">
            {published.length === 1
              ? 'Existe apenas uma avaliação publicada. Uma segunda publicação será necessária para comparar variações.'
              : 'Nenhuma avaliação publicada. O sistema não gera notas fictícias.'}
          </div>
        </section>
      );
    }

    const left = published.find((r) => r.id === compareLeftId) ?? published[0];
    const right = published.find((r) => r.id === compareRightId) ?? published[published.length - 1];
    if (!left || !right) return null;

    const differ = left.method_version !== right.method_version;
    const items: readonly [string, number | null | undefined, number | null | undefined, string][] = [
      ['Maturidade', left.result?.notes?.maturity, right.result?.notes?.maturity, '#0A8F74'],
      ['Alinhamento', left.result?.notes?.alignment, right.result?.notes?.alignment, '#4569CF'],
      ['Prontidão', left.result?.notes?.readiness, right.result?.notes?.readiness, '#C88A32'],
    ];

    return (
      <section className="ops-detail-page">
        <div className="ops-page-top">
          <div>
            <h2>Comparador histórico DISEC</h2>
            <p>
              Resultados publicados, diferenças dos pilares e mudanças de classificação entre duas
              avaliações.
            </p>
          </div>
        </div>

        <div className="ops-compare-controls">
          <div className="field">
            <label htmlFor="p360-cmp-a">Avaliação inicial</label>
            <select
              id="p360-cmp-a"
              value={left.id}
              onChange={(e) => setCompareLeftId(e.target.value)}
            >
              {published.map((ev) => (
                <option key={ev.id} value={ev.id}>
                  {formatBrDate(ev.published_at)} · DISEC v{ev.method_version}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="p360-cmp-b">Avaliação posterior</label>
            <select
              id="p360-cmp-b"
              value={right.id}
              onChange={(e) => setCompareRightId(e.target.value)}
            >
              {published.map((ev) => (
                <option key={ev.id} value={ev.id}>
                  {formatBrDate(ev.published_at)} · DISEC v{ev.method_version}
                </option>
              ))}
            </select>
          </div>
        </div>

        {differ ? (
          <div className="ops-comparison-warning">
            As avaliações utilizam versões metodológicas diferentes (v{left.method_version} vs. v
            {right.method_version}). Interprete diferenças com cautela.
          </div>
        ) : null}

        <div className="ops-compare-kpis">
          <div>
            <small>Classificação inicial</small>
            <strong>{left.result?.status || 'Sem classificação'}</strong>
          </div>
          <div>
            <small>Classificação posterior</small>
            <strong>{right.result?.status || 'Sem classificação'}</strong>
          </div>
          <div>
            <small>Nota ponderada inicial</small>
            <strong>{formatScoreNumber(left.result?.final)}</strong>
            <small>DISEC v{left.method_version}{left.method_version !== right.method_version ? ' · versão diferente da posterior' : ''}</small>
          </div>
          <div>
            <small>Nota ponderada posterior</small>
            <strong>{formatScoreNumber(right.result?.final)}</strong>
            <small>DISEC v{right.method_version}</small>
          </div>
        </div>

        <div className="ops-comparison-chart">
          {items.map(([label, oldVal, newVal, color]) => {
            const delta =
              typeof oldVal === 'number' && typeof newVal === 'number' ? newVal - oldVal : null;
            return (
              <div key={label} className="ops-comp-line">
                <div>
                  <b>{label}</b>
                  <span>
                    Variação:{' '}
                    <strong
                      className={
                        delta !== null && delta < 0
                          ? 'ops-bad'
                          : delta !== null && delta > 0
                            ? 'ops-good'
                            : ''
                      }
                    >
                      {delta === null
                        ? '—'
                        : `${delta > 0 ? '+' : ''}${formatScoreNumber(delta)} pontos`}
                    </strong>
                  </span>
                </div>
                <div className="ops-comp-bars">
                  <div>
                    <span>Antes {formatScoreNumber(oldVal)}</span>
                    <i style={{ width: `${Math.max(0, Math.min(100, oldVal ?? 0))}%`, background: '#AEBFBA' }} />
                  </div>
                  <div>
                    <span>Depois {formatScoreNumber(newVal)}</span>
                    <i style={{ width: `${Math.max(0, Math.min(100, newVal ?? 0))}%`, background: color }} />
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>
    );
  }

  // mode === 'avaliacoes'
  return (
    <div>
      {!latest ? (
        <div className="panel">
          <div className="empty">
            <strong>
              {company.evalStatusLabel === 'Em análise'
                ? 'Avaliação em análise'
                : 'Sem avaliação DISEC publicada'}
            </strong>
            <p>
              Não existem notas ou classificações oficiais publicadas para {company.name}. Dados
              ausentes não são tratados como zero.
            </p>
          </div>
        </div>
      ) : (
        <>
          <div className="page-head">
            <div>
              <h2 className="topic-title">Avaliações DISEC e evolução histórica</h2>
              <p className="section-description">
                Notas publicadas, justificativas, critérios da versão DISEC v{latest.method_version}{' '}
                e histórico de posições no Ranking.
              </p>
            </div>
          </div>

          <div className="flex-wrap adtis-p360-mb-md">
            <span className="pill convert">{latest.result?.status || 'Sem classificação'}</span>
            <span className="pill active">
              Última publicação {formatBrDate(latest.published_at)}
            </span>
            <span className="pill info">
              Nota ponderada {formatScoreNumber(latest.result?.final)}/100
            </span>
          </div>

          <div className="score-columns">
            {(
              [
                ['Maturidade', 'maturity', '#188a77'],
                ['Alinhamento DISEC', 'alignment', '#6375bf'],
                ['Prontidão', 'readiness', '#be8a45'],
              ] as const
            ).map(([title, pillar, color]) => {
              const score = latest.result?.notes?.[pillar];
              const weight = latest.method?.weights?.[pillar];
              const criteria = (latest.method?.criteria ?? []).filter((c) => c.pillar === pillar);
              return (
                <div key={pillar} className="score-panel">
                  <header>
                    <h3>{title}</h3>
                    <span>PESO {typeof weight === 'number' ? `${weight}%` : '—'}</span>
                  </header>
                  <strong>
                    {formatScoreNumber(score)}{' '}
                    <span className="adtis-p360-score-denom">/ 100</span>
                  </strong>
                  <div className="bar-rail">
                    <div
                      className="bar-fill"
                      style={{
                        width: `${Math.max(0, Math.min(100, score ?? 0))}%`,
                        background: color,
                      }}
                    />
                  </div>
                  {criteria.map((c) => {
                    const entry = (latest.payload?.scores ?? []).find((s) => s.id === c.id);
                    return (
                      <details key={c.id} className="criterion">
                        <summary>
                          {c.name} · {entry?.value == null ? 'Pendente' : formatScoreNumber(entry.value)}
                        </summary>
                        <p>Peso do critério: {formatScoreNumber(c.weight)}</p>
                        <p>{entry?.justification || 'Justificativa indisponível.'}</p>
                        <p>{entry?.evidence || 'Evidência indisponível.'}</p>
                      </details>
                    );
                  })}
                </div>
              );
            })}
          </div>

          <section className="panel section-gap">
            <div className="panel-head">
              <div>
                <h2>Registro de publicações DISEC</h2>
                <p>Versões e classificações preservadas historicamente</p>
              </div>
            </div>
            <div className="panel-body scroll-x">
              <table className="simple-table">
                <thead>
                  <tr>
                    <th>Publicação</th>
                    <th>Versão</th>
                    <th>Maturidade</th>
                    <th>Alinhamento</th>
                    <th>Prontidão</th>
                    <th>Nota ponderada</th>
                    <th>Classificação</th>
                  </tr>
                </thead>
                <tbody>
                  {[...published].reverse().map((row) => (
                    <tr key={row.id}>
                      <td>{formatBrDate(row.published_at)}</td>
                      <td>DISEC v{row.method_version}</td>
                      <td>{formatScoreNumber(row.result?.notes?.maturity)}</td>
                      <td>{formatScoreNumber(row.result?.notes?.alignment)}</td>
                      <td>{formatScoreNumber(row.result?.notes?.readiness)}</td>
                      <td>
                        <b>{formatScoreNumber(row.result?.final)}</b>
                      </td>
                      <td>
                        <span className="pill slate">
                          {row.result?.status || 'Sem classificação'}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}

      {detail.rankingHistory !== null ? (
        <section className="panel section-gap">
          <div className="panel-head">
            <div>
              <h2>Histórico de posições no Ranking</h2>
              <p>Posições reconstruídas a partir das publicações da carteira autorizada</p>
            </div>
          </div>
          <div className="panel-body scroll-x">
            {detail.rankingHistory.length === 0 ? (
              <p className="mini-note">Nenhuma posição registrada nas publicações disponíveis.</p>
            ) : (
              <table className="simple-table">
                <thead>
                  <tr>
                    <th>Data</th>
                    <th>Versão</th>
                    <th>Posição</th>
                    <th>Nota</th>
                  </tr>
                </thead>
                <tbody>
                  {detail.rankingHistory.map((row, idx) => (
                    <tr key={`${row.date}-${idx}`}>
                      <td>{formatBrDate(row.date)}</td>
                      <td>DISEC v{row.methodVersion}</td>
                      <td>{row.position}º</td>
                      <td>{formatScoreNumber(row.score)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </section>
      ) : null}

      {trlSection}
    </div>
  );
}
