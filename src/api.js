export class ApiError extends Error {
  constructor(message, code, status) {
    super(message);
    this.code = code;
    this.status = status;
  }
}
export async function api(path, options = {}) {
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
