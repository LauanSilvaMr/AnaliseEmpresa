import { useState } from 'react';
import { ApiClientError } from '../../../services/apiClient';
import { formatBrDate } from '../portfolioMetrics';
import {
  patchCompanyProfile,
  reauthenticatePassword,
  transferCompanyOwner,
} from '../portfolioService';
import type { CompanyDetailData, PortfolioCompanyRow } from '../types';

interface ProfileFieldMeta {
  readonly label: string;
  readonly max: number;
  readonly multiline?: boolean;
  readonly type?: string;
  readonly options?: readonly string[];
}

const EDITABLE_PROFILE_FIELDS: Readonly<Record<string, ProfileFieldMeta>> = {
  name: { label: 'Nome da empresa', max: 80 },
  city: { label: 'Cidade', max: 80 },
  sector: { label: 'Setor', max: 80 },
  legalName: { label: 'Razão social', max: 160 },
  contactName: { label: 'Responsável', max: 100 },
  contactRole: { label: 'Cargo do responsável', max: 100 },
  email: { label: 'E-mail', max: 160, type: 'email' },
  phone: { label: 'Telefone', max: 30, type: 'tel' },
  website: { label: 'Site', max: 250, type: 'url' },
  address: { label: 'Endereço', max: 300 },
  postalCode: { label: 'CEP', max: 9 },
  state: { label: 'UF', max: 2 },
  foundationDate: { label: 'Data de abertura', max: 10, type: 'date' },
  stage: {
    label: 'Estágio',
    max: 40,
    options: ['Ideação', 'Validação', 'Operação', 'Tração', 'Escala'],
  },
  summaryMode: {
    label: 'Preenchimento da descrição',
    max: 20,
    options: ['DESCRIBED', 'OMITTED'],
  },
  summary: { label: 'Descrição da solução', max: 2000, multiline: true },
  technology: { label: 'Tecnologia e maturidade', max: 4000, multiline: true },
  traction: { label: 'Tração e clientes', max: 4000, multiline: true },
  team: { label: 'Equipe e competências', max: 4000, multiline: true },
  regulatory: { label: 'Regulatório e PI', max: 4000, multiline: true },
  capital: { label: 'Capital e financiamento', max: 4000, multiline: true },
  businessModel: { label: 'Modelo de negócio', max: 4000, multiline: true },
  market: { label: 'Mercado e público', max: 4000, multiline: true },
  verticals: { label: 'Verticais', max: 2000, multiline: true },
  anchorSynergy: { label: 'Sinergia com a âncora', max: 2000, multiline: true },
  susImpact: { label: 'Impacto no SUS', max: 2000, multiline: true },
  persona: { label: 'Persona', max: 2000, multiline: true },
  territory: { label: 'Território', max: 2000, multiline: true },
  intention: { label: 'Intenção declarada', max: 2000, multiline: true },
  agenda: { label: 'Agenda e disponibilidade', max: 2000, multiline: true },
  decisionMaker: { label: 'Decisor envolvido', max: 100 },
  secondaryContact: { label: 'Contato adicional', max: 300 },
};

export interface EditProfileModalProps {
  readonly company: PortfolioCompanyRow;
  readonly detail: CompanyDetailData;
  readonly onClose: () => void;
  readonly onSaved: (message: string) => Promise<void>;
}

export function EditProfileModal({
  company,
  detail,
  onClose,
  onSaved,
}: EditProfileModalProps) {
  const profile = detail.profile;
  const editableEntries = Object.entries(EDITABLE_PROFILE_FIELDS).filter(
    ([key]) => profile?.fields?.[key]?.read && profile.fields[key].write,
  );

  const [values, setValues] = useState<Record<string, string>>(() => {
    const initial: Record<string, string> = {};
    for (const [key] of editableEntries) {
      const raw = profile?.data?.[key];
      initial[key] = typeof raw === 'string' ? raw : '';
    }
    return initial;
  });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!profile) return;
    setError(null);
    const patch: Record<string, unknown> = {};
    for (const [key] of editableEntries) {
      const nextVal = (values[key] ?? '').trim();
      const prevVal = String(profile.data?.[key] ?? '').trim();
      if (nextVal !== prevVal) {
        patch[key] = nextVal;
      }
    }
    if (Object.keys(patch).length === 0) {
      setError('Nenhuma alteração para salvar.');
      return;
    }
    if (patch.summary === '' && profile.fields?.summaryMode?.write) {
      patch.summaryMode = 'OMITTED';
    } else if (patch.summary && profile.fields?.summaryMode?.write) {
      patch.summaryMode = 'DESCRIBED';
    }

    setSubmitting(true);
    try {
      await patchCompanyProfile(company.id, patch, profile.revision);
      await onSaved('Cadastro empresarial atualizado no servidor.');
      onClose();
    } catch (err: unknown) {
      const message =
        err instanceof ApiClientError && err.status === 409
          ? 'Conflito de revisão (409): o cadastro foi alterado por outro usuário. Recarregue antes de tentar novamente.'
          : err instanceof Error
            ? err.message
            : 'Falha ao salvar alterações.';
      setError(message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="modal-backdrop" role="presentation">
      <section
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="p360-edit-profile-title"
      >
        <div className="modal-header">
          <div>
            <h2 id="p360-edit-profile-title">Editar cadastro empresarial</h2>
            <p>
              {company.name} · Revisão {profile?.revision ?? 0}
            </p>
          </div>
          <button type="button" className="close" aria-label="Fechar" onClick={onClose}>
            ×
          </button>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="modal-body">
            {editableEntries.length === 0 ? (
              <p className="mini-note">
                Seu perfil não possui campos cadastrais com permissão de edição.
              </p>
            ) : (
              editableEntries.map(([key, meta]) => (
                <div key={key} className="field">
                  <label htmlFor={`p360-prof-${key}`}>{meta.label}</label>
                  {meta.options ? (
                    <select
                      id={`p360-prof-${key}`}
                      value={values[key] ?? ''}
                      onChange={(e) =>
                        setValues((prev) => ({ ...prev, [key]: e.target.value }))
                      }
                    >
                      <option value="">Selecione</option>
                      {meta.options.map((opt) => (
                        <option key={opt} value={opt}>
                          {opt === 'DESCRIBED'
                            ? 'Descrição informada'
                            : opt === 'OMITTED'
                              ? 'Descrição omitida'
                              : opt}
                        </option>
                      ))}
                    </select>
                  ) : meta.multiline ? (
                    <textarea
                      id={`p360-prof-${key}`}
                      maxLength={meta.max}
                      value={values[key] ?? ''}
                      onChange={(e) =>
                        setValues((prev) => ({ ...prev, [key]: e.target.value }))
                      }
                    />
                  ) : (
                    <input
                      id={`p360-prof-${key}`}
                      type={meta.type ?? 'text'}
                      maxLength={meta.max}
                      value={values[key] ?? ''}
                      onChange={(e) =>
                        setValues((prev) => ({ ...prev, [key]: e.target.value }))
                      }
                    />
                  )}
                </div>
              ))
            )}
            {error ? (
              <p role="alert" className="adtis-p360-error-text">
                {error}
              </p>
            ) : null}
          </div>
          <div className="modal-footer">
            <button type="button" className="btn" onClick={onClose}>
              Cancelar
            </button>
            <button
              type="submit"
              className="btn primary"
              disabled={submitting || editableEntries.length === 0}
            >
              {submitting ? 'Salvando…' : 'Salvar alterações'}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}

export interface TransferOwnerModalProps {
  readonly company: PortfolioCompanyRow;
  readonly detail: CompanyDetailData;
  readonly onClose: () => void;
  readonly onSaved: (message: string) => Promise<void>;
}

export function TransferOwnerModal({
  company,
  detail,
  onClose,
  onSaved,
}: TransferOwnerModalProps) {
  const [userId, setUserId] = useState(detail.people[0]?.id ?? '');
  const [reason, setReason] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!userId) {
      setError('Selecione um responsável autorizado.');
      return;
    }
    if (reason.trim().length < 8) {
      setError('Informe uma justificativa com pelo menos 8 caracteres.');
      return;
    }
    if (!password) {
      setError('Confirme sua senha atual para autorizar a transferência.');
      return;
    }

    setSubmitting(true);
    try {
      await reauthenticatePassword(password);
      await transferCompanyOwner(company.id, userId, reason.trim());
      await onSaved('Responsável pela empresa atualizado no servidor.');
      onClose();
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : 'Não foi possível transferir o acompanhamento.',
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="modal-backdrop" role="presentation">
      <section
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="p360-transfer-title"
      >
        <div className="modal-header">
          <div>
            <h2 id="p360-transfer-title">Transferir acompanhamento</h2>
            <p>
              {company.name} · Atual: {company.responsible}
            </p>
          </div>
          <button type="button" className="close" aria-label="Fechar" onClick={onClose}>
            ×
          </button>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="modal-body">
            <div className="field">
              <label htmlFor="p360-transfer-user">Novo responsável</label>
              <select
                id="p360-transfer-user"
                value={userId}
                onChange={(e) => setUserId(e.target.value)}
              >
                <option value="">Selecione um profissional</option>
                {detail.people.map((person) => (
                  <option key={person.id} value={person.id}>
                    {person.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="p360-transfer-reason">Justificativa (8 a 2.000 caracteres)</label>
              <textarea
                id="p360-transfer-reason"
                value={reason}
                minLength={8}
                maxLength={2000}
                required
                onChange={(e) => setReason(e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="p360-transfer-password">Confirme sua senha atual</label>
              <input
                id="p360-transfer-password"
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </div>
            {error ? (
              <p role="alert" className="adtis-p360-error-text">
                {error}
              </p>
            ) : null}
          </div>
          <div className="modal-footer">
            <button type="button" className="btn" onClick={onClose}>
              Cancelar
            </button>
            <button type="submit" className="btn primary" disabled={submitting}>
              {submitting ? 'Confirmando…' : 'Confirmar transferência'}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}

export interface CompanyContextTabProps {
  readonly company: PortfolioCompanyRow;
  readonly detail: CompanyDetailData;
  readonly canTransferOwner: boolean;
  readonly onOpenEditProfile: () => void;
  readonly onOpenTransferOwner: () => void;
}

/**
 * Governance / Context & Owner tab (`gestao`, Subphase 360.3).
 */
export function CompanyContextTab({
  company,
  detail,
  canTransferOwner,
  onOpenEditProfile,
  onOpenTransferOwner,
}: CompanyContextTabProps) {
  const profileEditable = Boolean(
    detail.profile?.fields &&
      Object.values(detail.profile.fields).some((f) => f.read && f.write),
  );
  const history = detail.profile?.history ?? [];

  return (
    <div className="management-page">
      <div className="ops-section-intro">
        <div>
          <h2>Contexto empresarial e responsabilidade</h2>
          <p>
            Gerencie os dados cadastrais autorizados e o profissional responsável pelo
            acompanhamento. Alterações cadastrais não modificam notas DISEC publicadas.
          </p>
        </div>
      </div>

      <div className="management-grid">
        <section className="management-card">
          <div className="management-card-head">
            <div>
              <span className="management-eyebrow">SITUAÇÃO OPERACIONAL</span>
              <h3>Estado atual</h3>
            </div>
            <span className="pill active">{company.operationalStatusLabel}</span>
          </div>
          <div className="stat-row">
            <span>Avaliação DISEC</span>
            <b>{company.evalStatusLabel}</b>
          </div>
          <div className="stat-row">
            <span>Classificação publicada</span>
            <b>{company.publishedRoute}</b>
          </div>
          <div className="stat-row">
            <span>Planos ativos</span>
            <b>{company.activePlans}</b>
          </div>
          {profileEditable ? (
            <div className="management-commands">
              <button type="button" className="btn primary" onClick={onOpenEditProfile}>
                Editar cadastro empresarial
              </button>
              <small>Edição auditada com controle otimista de revisão.</small>
            </div>
          ) : null}
        </section>

        <section className="management-card">
          <div className="management-card-head">
            <div>
              <span className="management-eyebrow">RESPONSABILIDADE</span>
              <h3>Analista responsável</h3>
            </div>
          </div>
          <div className="management-owner">
            <strong>{company.responsible}</strong>
            <p>
              {company.responsible === 'Não atribuído'
                ? 'Esta empresa ainda não possui analista responsável atribuído.'
                : 'Profissional designado para conduzir o acompanhamento.'}
            </p>
          </div>
          {canTransferOwner ? (
            <button type="button" className="btn" onClick={onOpenTransferOwner}>
              {company.responsible === 'Não atribuído'
                ? 'Atribuir responsável'
                : 'Transferir responsabilidade'}
            </button>
          ) : null}
          <div className="management-owner-summary">
            <div>
              <b>{company.pendingCount}</b>
              <span>Pendências abertas</span>
            </div>
            <div>
              <b>{company.criticalPendingCount}</b>
              <span>Críticas</span>
            </div>
            <div>
              <b>{company.activePlans}</b>
              <span>Planos ativos</span>
            </div>
          </div>
        </section>
      </div>

      <section className="management-card management-history">
        <div className="management-card-head">
          <div>
            <h3>Histórico cadastral registrado</h3>
            <p>Alterações persistidas no perfil empresarial.</p>
          </div>
        </div>
        {history.length === 0 ? (
          <div className="ops-queue-empty">
            Nenhuma alteração cadastral recente registrada nesta consulta.
          </div>
        ) : (
          history.map((entry) => (
            <div key={entry.id} className="management-log">
              <div>
                <b>{(entry.fields ?? []).join(', ') || 'Atualização cadastral'}</b>
                <small>
                  {formatBrDate(entry.created_at)} · {entry.actor_id || 'Usuário autorizado'}
                </small>
              </div>
            </div>
          ))
        )}
      </section>
    </div>
  );
}
