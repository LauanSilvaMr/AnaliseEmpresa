import React, { useState, useRef } from "react";
import { api } from "./api.js";
export default function RegistrationRequest() {
  const [name, setName] = useState(""),
    [email, setEmail] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [done, setDone] = useState(false);
  const pending = useRef(false);
  return (
    <details>
      <summary>Solicitar cadastro</summary>
      <p>
        Confirme seu e-mail pelo link enviado. Depois, o Superadmin analisa a
        ativação e define seu acesso.
      </p>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (pending.current) return;
          pending.current = true;
          setBusy(true);
          setError("");
          try {
            await api("/identity/register", {
              method: "POST",
              body: { name: name.trim(), email: email.trim() },
            });
            setDone(true);
          } catch (e) {
            setError(e.message);
          } finally {
            pending.current = false;
            setBusy(false);
          }
        }}
      >
        <label>
          Nome completo
          <input
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              setDone(false);
            }}
            maxLength={100}
            autoComplete="name"
            required
            disabled={busy}
          />
        </label>
        <label>
          E-mail
          <input
            type="email"
            value={email}
            onChange={(e) => {
              setEmail(e.target.value);
              setDone(false);
            }}
            maxLength={100}
            autoComplete="email"
            required
            disabled={busy}
          />
        </label>
        {error && <p role="alert">{error}</p>}
        {done && (
          <p role="status">
            Se o endereço estiver disponível para cadastro, você receberá um
            link de confirmação. Para uma conta existente, use Recuperar acesso.
          </p>
        )}
        <button className="button secondary" disabled={busy || done}>
          {busy ? "Enviando…" : "Enviar solicitação"}
        </button>
      </form>
    </details>
  );
}
