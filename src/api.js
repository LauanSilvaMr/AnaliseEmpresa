import { generateUUID } from "./utils/uuid.js";
/**
 * GUIA DE LEITURA — src/api.js
 * Função: Cliente da API e simulação explícita da prévia estática.
 * Efeitos: Na aplicação integrada chama /api; na prévia utiliza exemplos e armazenamento local.
 * Manutenção: Tratamento de respostas e contratos. Nunca confundir dados locais de demonstração com
 *   persistência PostgreSQL.
 * Mapa completo e limites: docs/GUIA-DO-CODIGO.md.
 */
import { defaultCriteria, validateCriteria } from "../shared/criteria.mjs";
export class ApiError extends Error {
  constructor(message, code, status) {
    super(message);
    this.code = code;
    this.status = status;
  }
}
export const staticPreview = import.meta.env.VITE_STATIC_DEMO === "true";
let previewArchive;
// Renova apenas sessões demonstrativas expiradas, nunca contas revogadas.
// Uma única renovação atende requisições simultâneas e preserva a chave de gravação.
// Non-secret selector only. Session tokens remain exclusively in HttpOnly cookies.
const selectorKey = "adtis-account-tab-v1";
let selectedAccount = "legacy";
try { const saved = globalThis.sessionStorage?.getItem(selectorKey); if (saved === "legacy" || /^[a-f0-9]{32}$/.test(saved || "")) selectedAccount = saved; } catch {}
export const currentAccount = () => selectedAccount;
export function selectAccount(slot) {
  if (slot !== "legacy" && !/^[a-f0-9]{32}$/.test(slot || "")) throw new Error("Seleção de conta inválida.");
  authenticationEpoch++;
  selectedAccount = slot;
  sessionProfile = null;
  try { globalThis.sessionStorage?.setItem(selectorKey, slot); } catch {}
}
export function detachAccount() { selectAccount(generateUUID().replaceAll("-", "")); }
export function accountURL(path) {
  const url = new URL(path, globalThis.location?.origin || "http://localhost");
  url.searchParams.set("account", selectedAccount);
  return url.pathname + url.search + url.hash;
}
let sessionProfile = null;
let authenticationEpoch = 0;
let sessionRenewal = null;
let confirmRecent;
let recentRequest;
export function registerRecentConfirmation(handler) {confirmRecent=handler;return ()=>{confirmRecent=undefined;};}
export async function reconnectSession() {
  if (!sessionProfile)
    throw new ApiError(
      "Sua sessão terminou. Abra novamente o sistema para entrar.",
      "SESSION_REQUIRED",
      401,
    );
  if (!sessionRenewal)
    sessionRenewal = api("/demo/session", {
      method: "POST",
      body: { profile: sessionProfile },
    }).finally(() => {
      sessionRenewal = null;
    });
  return sessionRenewal;
}
let localEvents = [];
function archiveState() {
  if (previewArchive) return previewArchive;
  try {
    const value = JSON.parse(
      globalThis.localStorage?.getItem("adtis-archive-demo-v1") || "{}",
    );
    previewArchive = Object.fromEntries(
      Object.entries(value || {})
        .filter(
          ([id, x]) =>
            /^s[0-9]+$/.test(id) &&
            x &&
            typeof x.archived === "boolean" &&
            Number.isInteger(x.revision) &&
            x.revision >= 0 &&
            x.revision < 100000 &&
            typeof x.time === "string",
        )
        .slice(0, 100),
    );
  } catch {
    previewArchive = {};
  }
  return previewArchive;
}
function storeArchive(value) {
  previewArchive = value;
  try {
    globalThis.localStorage?.setItem(
      "adtis-archive-demo-v1",
      JSON.stringify(value),
    );
  } catch {
    /* Current tab still works when storage is blocked. */
  }
}
export async function api(path, options = {}) {
  if (staticPreview) {
    if (path === "/criteria") {
      let versions;
      try {
        const stored = JSON.parse(
          globalThis.localStorage?.getItem("adtis-criteria-demo-v1") || "null",
        );
        if (
          stored &&
          Array.isArray(stored) &&
          stored.length <= 50 &&
          stored.every(
            (v) =>
              typeof v.version === "string" &&
              Number.isInteger(v.revision) &&
              validateCriteria(v.items),
          )
        )
          versions = stored;
      } catch {}
      versions ||= [
        {
          version: "demo-1.0",
          revision: 1,
          items: defaultCriteria,
          reason: "Catálogo inicial demonstrativo.",
          created_at: "2026-10-28T12:00:00Z",
        },
      ];
      if (!options.method || options.method === "GET")
        return { versions: structuredClone(versions) };
      if (options.method !== "POST")
        throw new ApiError("Método não permitido.", "METHOD_NOT_ALLOWED", 405);
      const body = options.body || {};
      if (body.baseVersion !== versions[0].version)
        throw new ApiError(
          "O catálogo mudou. Recarregue antes de salvar.",
          "STALE_CATALOG",
          409,
        );
      if (
        typeof body.reason !== "string" ||
        body.reason.trim().length < 10 ||
        body.reason.length > 1000
      )
        throw new ApiError(
          "Informe uma justificativa de 10 a 1000 caracteres.",
          "INVALID_FIELD",
          422,
        );
      let items;
      try {
        items = validateCriteria(body.items);
      } catch (e) {
        throw new ApiError(e.message, "INVALID_CRITERIA", 422);
      }
      if (versions.length >= 50)
        throw new ApiError(
          "Limite da demonstração: 50 versões locais.",
          "DEMO_LIMIT",
          422,
        );
      const revision = versions[0].revision + 1;
      const version = {
        version: "catalog-" + revision,
        revision,
        items,
        reason: body.reason.trim(),
        created_at: new Date().toISOString(),
      };
      try {
        globalThis.localStorage.setItem(
          "adtis-criteria-demo-v1",
          JSON.stringify([version, ...versions]),
        );
      } catch {
        throw new ApiError(
          "O navegador não permitiu salvar. Habilite o armazenamento local.",
          "STORAGE_UNAVAILABLE",
          503,
        );
      }
      return structuredClone(version);
    }
    if (path === "/environment/database") {
      const response = await fetch("/database-status.json");
      if (!response.ok)
        throw new ApiError(
          "Não foi possível carregar a configuração.",
          "PREVIEW_ERROR",
          503,
        );
      return response.json();
    }
    if (path === "/demo/session") {
      if (options.body?.profile !== "ADMIN")
        throw new ApiError(
          "Somente Administrador está disponível nesta etapa.",
          "ADMIN_ONLY",
          403,
        );
      return {
        actor: { id: "marina", name: "Marina Costa", role: "ADMIN" },
        mode: "PREVIA_LOCAL_ADMIN",
      };
    }
    const response = await fetch("/demo-data.json");
    if (!response.ok)
      throw new ApiError("Prévia indisponível.", "PREVIEW_ERROR", 503);
    const data = await response.json();
    const states = archiveState();
    const all = data.internal.items
      .filter((s) => !states[s.id]?.purged)
      .map((s) => ({
        ...s,
        archiveRevision: states[s.id]?.revision || 0,
        archivedAt: states[s.id]?.archived
          ? states[s.id].archiveTime || states[s.id].time
          : null,
        deletedAt: states[s.id]?.archived
          ? states[s.id].deletedAt || null
          : null,
      }));
    for (const s of all) {
      s.vaultAt = s.archivedAt
        ? new Date(
            new Date(s.deletedAt || s.archivedAt).getTime() +
              (s.deletedAt ? 15 : 30) * 86400000,
          ).toISOString()
        : null;
      s.storageState = !s.archivedAt
        ? "ACTIVE"
        : Date.now() >= new Date(s.vaultAt).getTime()
          ? "VAULT"
          : s.deletedAt
            ? "TRASH"
            : "ARCHIVED";
      s.vaultOrigin = s.deletedAt ? "DELETED" : "ARCHIVED";
    }
    const match = path.match(
      /^\/startups\/([^/]+)\/(archive|delete|restore|restore-trash|restore-vault|permanent-delete)$/,
    );
    if (match && options.method === "POST") {
      const s = all.find((x) => x.id === match[1]);
      if (!s) throw new ApiError("Startup não encontrada.", "NOT_FOUND", 404);
      const body = options.body || {};
      if (body.confirmation !== s.name)
        throw new ApiError(
          "Digite o nome exato da startup.",
          "CONFIRMATION_REQUIRED",
          422,
        );
      if (
        typeof body.reason !== "string" ||
        body.reason.trim().length < 8 ||
        body.reason.length > 500
      )
        throw new ApiError(
          "Informe uma justificativa de 8 a 500 caracteres.",
          "INVALID_INPUT",
          422,
        );
      if (body.revision !== s.archiveRevision)
        throw new ApiError(
          "O registro mudou. Atualize a lista.",
          "STALE_REVISION",
          409,
        );
      const action = match[2];
      if (action === "permanent-delete") {
        if (body.permanentConfirmation !== "EXCLUIR DEFINITIVAMENTE")
          throw new ApiError(
            "Confirme a exclusão definitiva.",
            "PERMANENT_CONFIRMATION_REQUIRED",
            422,
          );
        if (!["TRASH", "VAULT"].includes(s.storageState))
          throw new ApiError(
            "Somente cópias na Lixeira ou no Baú podem ser apagadas definitivamente.",
            "PURGE_STATE",
            409,
          );
        storeArchive({ ...states, [s.id]: { ...states[s.id], purged: true } });
        localEvents.unshift({
          id: generateUUID(),
          actor_id: "marina",
          actor_name: "Marina Costa",
          action: "STARTUP_PERMANENTLY_DELETED",
          target: s.id,
          created_at: new Date().toISOString(),
        });
        return { id: s.id, purged: true, localOnly: true };
      }
      const archived = action === "archive" || action === "delete";
      if (
        (action === "archive" && s.storageState !== "ACTIVE") ||
        (action === "delete" &&
          !["ACTIVE", "ARCHIVED"].includes(s.storageState))
      )
        throw new ApiError(
          "O registro já está neste estado.",
          "ARCHIVE_STATE",
          409,
        );
      if (!archived) {
        if (s.storageState === "VAULT" && s.deletedAt)
          throw new ApiError(
            "Empresa excluída no Baú é somente para consulta.",
            "VAULT_READ_ONLY",
            409,
          );
        const expected =
          s.storageState === "VAULT"
            ? "restore-vault"
            : s.storageState === "TRASH"
              ? "restore-trash"
              : "restore";
        if (s.storageState === "ACTIVE" || action !== expected)
          throw new ApiError(
            "O registro mudou de lista. Atualize antes de recuperar.",
            "STORAGE_STATE_CHANGED",
            409,
          );
      }
      const time = new Date().toISOString();
      storeArchive({
        ...states,
        [s.id]: {
          archived,
          revision: s.archiveRevision + 1,
          time,
          archiveTime: archived ? s.archivedAt || time : null,
          deletedAt: action === "delete" ? time : null,
        },
      });
      localEvents.unshift({
        id: generateUUID(),
        actor_id: "marina",
        actor_name: "Marina Costa",
        action:
          action === "delete"
            ? "STARTUP_TRASHED"
            : archived
              ? "STARTUP_ARCHIVED"
              : s.storageState === "VAULT"
                ? "STARTUP_RECOVERED_FROM_VAULT"
                : "STARTUP_RESTORED",
        target: s.id,
        created_at: time,
      });
      return {
        id: s.id,
        archived,
        archiveRevision: s.archiveRevision + 1,
        localOnly: true,
      };
    }
    if (options.method && options.method !== "GET")
      throw new ApiError(
        "Esta ação exige a aplicação local com PostgreSQL.",
        "READ_ONLY_PREVIEW",
        403,
      );
    const items = all.filter((s) => !s.archivedAt);
    if (path === "/startups") return { items };
    if (path === "/startups/archived")
      return { items: all.filter((s) => s.storageState === "ARCHIVED") };
    if (path === "/startups/trash")
      return { items: all.filter((s) => s.storageState === "TRASH") };
    if (path === "/startups/vault")
      return { items: all.filter((s) => s.storageState === "VAULT") };
    if (path === "/metrics" || path.startsWith("/metrics?")) {
      const metrics = structuredClone(
        data.metricScopes[
          items
            .map((s) => s.id)
            .sort()
            .join(",")
        ],
      );
      // Empty evaluation fixtures carry the requested period; no results are fabricated.
      metrics.evaluation.months =
        new URL(path, "http://localhost").searchParams.get("months") === "12"
          ? 12
          : 6;
      return metrics;
    }
    if (path === "/audit-events") return { items: localEvents };
    throw new ApiError(
      "Recurso disponível na aplicação local com PostgreSQL.",
      "LOCAL_ONLY",
      404,
    );
  }
  const requestEpoch = authenticationEpoch;
  const method = options.method || "GET";
  const requestKey = options.key || generateUUID();
  let response;
  try {
    response = await fetch("/api" + path, {
      credentials: "same-origin",
      ...options,
      headers: {
        ...(options.body ? { "Content-Type": "application/json" } : {}),
        ...(!["GET", "HEAD"].includes(method) && path !== "/demo/session"
          ? { "Idempotency-Key": requestKey }
          : {}),
        "X-ADTIS-Account": options.account || selectedAccount,
        ...options.headers,
      },
      ...(options.body ? { body: JSON.stringify(options.body) } : {}),
    });
  } catch {
    throw new ApiError(
      "Não foi possível conectar ao sistema. Verifique sua conexão e tente novamente.",
      "NETWORK_ERROR",
      0,
    );
  }
  let data;
  try {
    data = await response.json();
  } catch {
    throw new ApiError(
      "O serviço do sistema está indisponível. Tente novamente em instantes.",
      "INVALID_RESPONSE",
      response.status,
    );
  }
  if (requestEpoch !== authenticationEpoch) throw new ApiError("A sessão mudou. Reabra a ação com a conta atual.", "SESSION_CHANGED", 401);
  if (
    response.status === 401 &&
    data.code === "SESSION_REQUIRED" &&
    sessionProfile &&
    path !== "/demo/session" &&
    !options.reconnected
  ) {
    await reconnectSession();
    return api(path, { ...options, key: requestKey, reconnected: true });
  }
  if (!response.ok)
    {
      if(response.status===403 && data.code==='REAUTH_REQUIRED' && !options.reauthenticated && confirmRecent) {
        recentRequest ||= Promise.resolve().then(()=>confirmRecent()).finally(()=>{recentRequest=null;});
        await recentRequest;
        if (requestEpoch !== authenticationEpoch) throw new ApiError("A sessão mudou. Reabra a ação com a conta atual.", "SESSION_CHANGED", 401);
        return api(path,{...options,key:requestKey,reauthenticated:true});
      }
      if(response.status===403 && path!=='/session') globalThis.dispatchEvent?.(new CustomEvent('adtis:authorization-changed'));
      if(response.status===401 && !path.startsWith('/auth/') && path!=='/session') globalThis.dispatchEvent?.(new CustomEvent('adtis:session-required'));
    throw new ApiError(
      data.detail || "Não foi possível concluir a operação.",
      data.code,
      response.status,
    );
    }
  return data;
}
export async function startSession(profile) {
  const result = await api("/demo/session", {
    method: "POST",
    body: { profile },
  });
  sessionProfile = profile;
  return result;
}

export async function loginAdmin(username, password) {
  authenticationEpoch++;
  sessionProfile = null;
  const slot = generateUUID().replaceAll("-", "");
  const result = await api("/auth/login", { method: "POST", body: { username, password }, account: slot });
  selectAccount(slot);
  return result;
}
export async function logoutAdmin() {
  authenticationEpoch++;
  sessionProfile = null;
  return api("/auth/logout", { method: "POST" });
}
