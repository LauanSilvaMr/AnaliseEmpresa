export class ApiError extends Error {
  constructor(message, code, status) {
    super(message);
    this.code = code;
    this.status = status;
  }
}
export const staticPreview = import.meta.env.VITE_STATIC_DEMO === "true";
let previewProfile = "ADMIN";
export async function api(path, options = {}) {
  if (staticPreview) {
    if (path === "/demo/session") {
      previewProfile = options.body.profile;
      const actors = {
        ADMIN: ["marina", "Marina Costa", "ADMIN"],
        ANALISTA: ["rafael", "Rafael Almeida", "ANALISTA"],
        REVISOR: ["beatriz", "Beatriz Santos", "ANALISTA"],
        USUÁRIO: ["lucas", "Lucas Oliveira", "USUÁRIO"],
      };
      const [id, name, role] = actors[previewProfile];
      return { actor: { id, name, role }, mode: "PREVIA_SOMENTE_LEITURA" };
    }
    if (options.method && options.method !== "GET")
      throw new ApiError(
        "Esta prévia é somente leitura. Execute o projeto com PostgreSQL para cadastrar e avaliar.",
        "READ_ONLY_PREVIEW",
        403,
      );
    const response = await fetch("/demo-data.json");
    if (!response.ok)
      throw new ApiError("Prévia indisponível.", "PREVIEW_ERROR", 503);
    const data = await response.json();
    const scope = previewProfile === "USUÁRIO" ? data.viewer : data.internal;
    if (path === "/startups") return { items: scope.items };
    if (path === "/metrics") return scope.metrics;
    if (path === "/audit-events") return { items: [] };
    throw new ApiError(
      "Recurso disponível na aplicação local com PostgreSQL.",
      "LOCAL_ONLY",
      404,
    );
  }
  const method = options.method || "GET";
  let response;
  try {
    response = await fetch("/api" + path, {
      credentials: "same-origin",
      ...options,
      headers: {
        ...(options.body ? { "Content-Type": "application/json" } : {}),
        ...(!["GET", "HEAD"].includes(method) && path !== "/demo/session"
          ? { "Idempotency-Key": options.key || crypto.randomUUID() }
          : {}),
        ...options.headers,
      },
      ...(options.body ? { body: JSON.stringify(options.body) } : {}),
    });
  } catch {
    throw new ApiError(
      "Não foi possível conectar à API. Verifique se o backend está iniciado.",
      "NETWORK_ERROR",
      0,
    );
  }
  let data;
  try {
    data = await response.json();
  } catch {
    throw new ApiError(
      "A API não está disponível. Inicie o backend e tente novamente.",
      "INVALID_RESPONSE",
      response.status,
    );
  }
  if (!response.ok)
    throw new ApiError(
      data.detail || "Não foi possível concluir a operação.",
      data.code,
      response.status,
    );
  return data;
}
export const startSession = (profile) =>
  api("/demo/session", { method: "POST", body: { profile } });
