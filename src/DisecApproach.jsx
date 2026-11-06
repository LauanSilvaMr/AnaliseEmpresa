import React, { useEffect, useState } from "react";
import { api } from "./api";
import { displayScore } from "../shared/disec-method.mjs";
export default function DisecApproach() {
  const [data, setData] = useState(null),
    [error, setError] = useState("");
  async function load() {
    try {
      setData(await api("/disec/approach"));
      setError("");
    } catch (e) {
      setError(e.message);
    }
  }
  useEffect(() => {
    load();
  }, []);
  return (
    <details className="card disec-body">
      <summary>Ordem de abordagem DISEC — avaliações concluídas</summary>
      <button className="button secondary" onClick={load}>
        Atualizar carteira
      </button>
      {error && <p role="alert">{error}</p>}
      {data && !data.groups.some((g) => g.items.length) && (
        <p>Nenhuma avaliação DISEC concluída.</p>
      )}
      {data?.groups
        .filter((g) => g.items.length)
        .map((g) => (
          <section key={g.version}>
            <h3>
              {g.config.name} · versão {g.version}
            </h3>
            <p>
              Ordem:{" "}
              {g.config.order
                .map(
                  (r) =>
                    ({
                      readiness: "Prontidão",
                      final: "Nota final",
                      completedAt: "Data da conclusão",
                    })[r.field] + (r.direction === "desc" ? " ↓" : " ↑"),
                )
                .join(" → ")}
              . Versões diferentes são apresentadas separadamente.
            </p>
            {["Converter", "Desenvolver", "Conectar", "Nutrir"].map(
              (status) => (
                <div key={status}>
                  <h4>{status}</h4>
                  <ol>
                    {g.items
                      .filter((e) => e.result.status === status)
                      .map((e) => (
                        <li key={e.id}>
                          {e.name} — prontidão{" "}
                          {displayScore(
                            e.result.notes.readiness,
                            g.config.decimals,
                          )}{" "}
                          · nota final{" "}
                          {displayScore(e.result.final, g.config.decimals)} ·{" "}
                          {new Date(e.completed_at).toLocaleString("pt-BR")}
                        </li>
                      ))}
                  </ol>
                </div>
              ),
            )}
          </section>
        ))}
    </details>
  );
}
