import React from "react";
import { stateNames } from "./data";

export function WorkspaceMetric({
  icon: Icon,
  label,
  value,
  detail,
  tone = "teal",
}) {
  return (
    <article className={"workspace-metric tone-" + tone}>
      <div className="workspace-metric-label">
        <span>{label}</span>
        {Icon && <Icon size={18} aria-hidden="true" />}
      </div>
      <strong>{value}</strong>
      {detail && <p>{detail}</p>}
    </article>
  );
}

export function StageBadge({ state }) {
  const tone =
    {
      EM_TRIAGEM: "neutral",
      EM_AUDITORIA: "teal",
      EM_REVISAO: "amber",
      CONCLUIDA: "teal",
      PUBLICADA: "teal",
      REPROVADA_TRIAGEM: "red",
    }[state] || "neutral";
  return (
    <span className={"stage-badge tone-" + tone}>
      <i aria-hidden="true" />
      {stateNames[state] ||
        { CONCLUIDA: "Concluída", REPROVADA_TRIAGEM: "Reprovada na triagem" }[
          state
        ] ||
        state}
    </span>
  );
}

export function CompletionMeter({ value, label }) {
  const amount = Math.min(100, Math.max(0, Number(value) || 0));
  return (
    <div
      className="completion-meter"
      role="meter"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={amount}
    >
      <span>
        <small>{label}</small>
        <b>{amount.toLocaleString("pt-BR")}%</b>
      </span>
      <div className="completion-track">
        <i style={{ width: amount + "%" }} />
      </div>
    </div>
  );
}
