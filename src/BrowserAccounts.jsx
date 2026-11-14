import React, { useEffect, useState } from "react";
import { api, currentAccount } from "./api.js";
export default function BrowserAccounts({ actor, onSwitch }) {
  const [items, setItems] = useState([]),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  async function load() {
    try {
      const r = await api("/auth/accounts");
      setItems(r.items);
      setError("");
    } catch (e) {
      setError(e.message);
    }
  }
  useEffect(() => {
    let active = true;
    api("/auth/accounts")
      .then((r) => active && setItems(r.items))
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [actor?.id]);
  return (
    <details
      onToggle={(e) => {
        if (e.currentTarget.open) load();
      }}
    >
      <summary>Contas neste navegador</summary>
      <p>
        Cada aba usa sua própria conta. Sair encerra somente a sessão
        selecionada.
      </p>
      {error && <p role="alert">{error}</p>}
      {!items.length && <p>Nenhuma outra sessão ativa.</p>}
      {items.map((item) => (
        <button
          type="button"
          className="button secondary"
          key={item.slot}
          disabled={busy || (actor && item.slot === currentAccount())}
          onClick={async () => {
            setBusy(true);
            try {
              await onSwitch(item.slot);
            } catch (e) {
              setError(e.message);
            } finally {
              setBusy(false);
            }
          }}
        >
          {item.actor.name} ·{" "}
          {item.actor.id === actor?.id && item.slot === currentAccount()
            ? "Conta atual"
            : "Abrir nesta aba"}
        </button>
      ))}
      {actor && (
        <button
          type="button"
          className="button secondary"
          onClick={() => dispatchEvent(new CustomEvent("adtis:add-account"))}
        >
          Adicionar outra conta
        </button>
      )}
    </details>
  );
}
