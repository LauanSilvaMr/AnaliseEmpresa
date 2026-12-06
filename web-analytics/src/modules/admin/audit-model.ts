export interface AuditFilters {
  user: string;
  event: string;
  source: string;
  since: string;
  until: string;
}
const eventLabels: Record<string, string> = {
  ACCOUNT_EDITED: "Conta atualizada",
  TEAM_CHANGED: "Equipe alterada",
  PERMISSION_GROUP_CREATED: "Grupo de permissões criado",
  EVALUATOR_ASSIGNED: "Avaliador atribuído",
  REVIEWER_ASSIGNED: "Revisor atribuído",
  RESULT_PUBLISHED: "Resultado publicado",
  COMPANY_PROFILE_UPDATED: "Cadastro da empresa atualizado",
  COLLABORATOR_REVOKED: "Acesso de colaborador revogado",
  LOGIN_SUCCEEDED: "Autenticação bem-sucedida",
  REQUEST_DENIED: "Requisição negada",
  LOGIN_SUCCESS: "Acesso autenticado",
  LOGIN_FAILED: "Tentativa de acesso recusada",
  SESSION_REVOKED: "Sessão revogada",
  MFA_ENABLED: "Segundo fator ativado",
  MFA_DISABLED: "Segundo fator desativado",
  PASSWORD_CHANGED: "Senha alterada",
};
export function auditEventLabel(action: unknown) {
  const code = String(action || "");
  return (
    eventLabels[code.toUpperCase()] ||
    code.replace(/[_.-]+/g, " ").toLocaleLowerCase("pt-BR") ||
    "Evento sem identificação"
  );
}
export function filterAuditEvents(items: any[], filters: AuditFilters) {
  const user = filters.user.trim().toLocaleLowerCase("pt-BR");
  // Date controls describe the institutional timezone, while persisted timestamps stay UTC.
  const since = filters.since
    ? Date.parse(filters.since + "T00:00:00-03:00")
    : -Infinity;
  const until = filters.until
    ? Date.parse(filters.until + "T23:59:59.999-03:00")
    : Infinity;
  return items.filter((item) => {
    const timestamp = Date.parse(item.created_at);
    return (
      (!user ||
        [item.actor_name, item.actor_id].some((value) =>
          String(value || "")
            .toLocaleLowerCase("pt-BR")
            .includes(user),
        )) &&
      (!filters.event || item.action === filters.event) &&
      (!filters.source || item.source === filters.source) &&
      ((!filters.since && !filters.until) ||
        (timestamp >= since && timestamp <= until))
    );
  });
}
