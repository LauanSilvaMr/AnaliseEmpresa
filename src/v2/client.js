import { useEffect, useState } from "react";

export async function api(path, { method = "GET", body, signal, key } = {}) {
  const response = await fetch(`/api/v2${path}`, {
    method,
    credentials: "same-origin",
    signal,
    headers: {
      Accept: "application/json",
      ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
      ...(method !== "GET"
        ? { "Idempotency-Key": key || crypto.randomUUID() }
        : {}),
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok)
    throw new Error(
      data.error?.message ||
        data.detail ||
        data.message ||
        data.error ||
        `Falha na operação (${response.status}).`,
    );
  return data;
}
export function rows(data, key = "items") {
  return Array.isArray(data) ? data : data?.[key] || data?.items || [];
}
export function allowed(actor, permission) {
  return actor?.permissions?.some((p) => p === "*" || p === permission);
}
export function useResource(path) {
  const [data, setData] = useState(null),
    [error, setError] = useState(""),
    [loading, setLoading] = useState(true),
    [revision, setRevision] = useState(0);
  useEffect(() => {
    if (!path) {
      setLoading(false);
      return;
    }
    const controller = new AbortController();
    setLoading(true);
    setError("");
    api(path, { signal: controller.signal })
      .then(setData)
      .catch((e) => {
        if (e.name !== "AbortError") setError(e.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [path, revision]);
  return { data, error, loading, reload: () => setRevision((v) => v + 1) };
}
