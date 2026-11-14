import { loginGuidance } from "../shared/access-experience.mjs";
import React, { useEffect, useRef, useState } from "react";
import {
  api,
  loginAdmin,
  registerRecentConfirmation,
  ApiError,
} from "./api.js";
export default function SecurityDialogs() {
  const [mode, setMode] = useState(""),
    [password, setPassword] = useState(""),
    [login, setLogin] = useState(""),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [busy, setBusy] = useState(false);
  const inFlight = useRef(false);
  const pending = useRef(null);
  useEffect(
    () =>
      registerRecentConfirmation(
        () =>
          new Promise((resolve, reject) => {
            pending.current = { resolve, reject };
            setError("");
            setNotice("");
            setPassword("");
            setMode("recent");
          }),
      ),
    [],
  );
  useEffect(() => {
    const open = () => {
      setError("");
      setNotice("");
      setPassword("");
      setMode("login");
    };
    const add = () => {open();setLogin("");setMode("add");};
    addEventListener("adtis:session-required", open);
    addEventListener("adtis:add-account", add);
    return () => {removeEventListener("adtis:session-required", open);removeEventListener("adtis:add-account", add);};
  }, []);
  useEffect(() => {
    const open = (event) => {
      setError("");
      setNotice("");
      setPassword("");
      setLogin(typeof event.detail?.login === "string" ? event.detail.login.slice(0, 100) : "");
      setMode("recovery");
    };
    addEventListener("adtis:recovery-required", open);
    return () => removeEventListener("adtis:recovery-required", open);
  }, []);
  function close() {
    if (inFlight.current) return;
    pending.current?.reject(
      new ApiError("Confirmação cancelada.", "REAUTH_REQUIRED", 403),
    );
    pending.current = null;
    setPassword("");
    setMode("");
  }
  async function submit(e) {
    e.preventDefault();
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      if (mode === "recovery") {
        await api("/identity/recovery", { method: "POST", body: { login: login.trim() } });
        setNotice(
          "Se a conta estiver habilitada, você receberá um link de recuperação no e-mail cadastrado.",
        );
        return;
      }
      if (mode === "recent") {
        await api("/auth/reauthenticate", {
          method: "POST",
          body: { password },
          reauthenticated: true,
        });
        pending.current?.resolve();
        pending.current = null;
      } else {
        await loginAdmin(login.trim(), password);
        const session = await api("/session");
        await new Promise((resolve, reject) =>
          dispatchEvent(
            new CustomEvent("adtis:session-restored", {
              detail: { session, resolve, reject },
            }),
          ),
        );
      }
      setPassword("");
      setMode("");
    } catch (e) {
      setPassword("");
      setError(e.message);
      setNotice(loginGuidance(e.code));
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }
  if (!mode) return null;
  return (
    <div className="modal-backdrop">
      <section
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="security-title"
      >
        <div className="modal-header">
          <h2 id="security-title">
            {mode === "add" ? "Adicionar outra conta" : mode === "recovery"
              ? "Recuperar acesso"
              : mode === "recent"
                ? "Confirme seu acesso"
                : "Entre novamente"}
          </h2>
          <button
            className="icon-button"
            aria-label="Fechar confirmação"
            onClick={close}
            disabled={busy}
          >
            ×
          </button>
        </div>
        <form className="modal-body" onSubmit={submit}>
          <p>
            {mode === "add" ? "Entre nesta aba com outra conta. As demais sessões continuarão abertas." : mode === "recent"
              ? "Confirme sua senha para continuar esta ação."
              : mode === "recovery" ? "Informe o e-mail cadastrado. O pedido não altera sua senha nem confirma se uma conta existe."
              : "Entre com seu e-mail e senha próprios. Seu preenchimento permanece nesta página."}
          </p>
          {mode !== "recent" && (
            <label>
              {mode === "recovery" ? "E-mail cadastrado" : "Usuário"}
              <input
                type={mode === "recovery" ? "email" : "text"}
                maxLength={100}
                disabled={busy}
                value={login}
                onChange={(e) => setLogin(e.target.value)}
                autoComplete="username"
                required
              />
            </label>
          )}
          {mode !== "recovery" && (
            <label>
              Senha
              <input
                type="password"
                disabled={busy}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="current-password"
                required
                autoFocus
              />
            </label>
          )}
          {error && <p role="alert">{error}</p>}
          {notice && <p role="status">{notice}</p>}
          <div className="modal-actions">
            <button type="button" className="button secondary" onClick={close} disabled={busy}>
              Cancelar
            </button>
            <button className="button primary" disabled={busy || (mode === "recovery" && !!notice)}>{busy ? "Aguarde…" : mode === "recovery" ? "Enviar recuperação" : "Confirmar"}</button>
          </div>
        </form>
      </section>
    </div>
  );
}
