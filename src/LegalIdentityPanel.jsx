/**
 * GUIA DE LEITURA — src/LegalIdentityPanel.jsx
 * Função: Resumo da identidade e complemento de documento na triagem.
 * Efeitos: Exibe identidade mascarada e permite cadastro quando o fluxo autoriza.
 * Manutenção: Apresentação e mensagens; não retirar máscara do CPF nem permitir edição de registro
 *   inativo.
 * Mapa completo e limites: docs/GUIA-DO-CODIGO.md.
 */
import React, { useState } from "react";
import { ShieldCheck, Clock3 } from "lucide-react";
import LegalDocumentFields from "./LegalDocumentFields";
import { api } from "./api";
export default function LegalIdentityPanel({ analysis, canRegister, onSaved }) {
  const identity = analysis.legalIdentity || { registered: false };
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  async function save(e) {
    e.preventDefault();
    setBusy(true);
    setError("");
    const f = new FormData(e.currentTarget);
    try {
      await api(`/startups/${analysis.startup_id}/identity`, {
        method: "POST",
        body: {
          documentType: f.get("documentType"),
          document: f.get("document"),
        },
      });
      await onSaved();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="card legal-identity-panel">
      <div className="card-heading">
        <div>
          <h2>
            <ShieldCheck size={20} />
            Identificação e pré-triagem
          </h2>
          <p>
            Verificações automáticas de cadastro, separadas da consulta
            cadastral externa.
          </p>
        </div>
      </div>
      {identity.registered ? (
        <div className="identity-summary">
          <strong>
            {identity.type} · {identity.masked}
          </strong>
          <span className="badge green">Formato conferido</span>
          <p>
            <Clock3 size={16} />{" "}
            {analysis.onboarding?.registry
              ? `Consulta cadastral registrada: ${analysis.onboarding.registry.status}. Vínculo e documentos exigem revisão.`
              : "Situação cadastral e vínculo legal ainda não consultados."}
          </p>
          {identity.type === "CPF" && (
            <p>
              O CPF do responsável não substitui comprovação da situação
              jurídica da startup.
            </p>
          )}
        </div>
      ) : analysis.state === "EM_TRIAGEM" && canRegister ? (
        <form onSubmit={save} className="identity-completion">
          <p>
            Este cadastro antigo ainda não possui CPF ou CNPJ. Complete-o antes
            de aprovar a triagem.
          </p>
          <LegalDocumentFields disabled={busy} />
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          <button className="button primary" disabled={busy}>
            {busy ? "Salvando…" : "Salvar identificação"}
          </button>
        </form>
      ) : (
        <div className="identity-summary">
          <span className="badge orange">
            Identificação pendente no cadastro anterior
          </span>
          <p>
            O histórico foi preservado. A identificação precisa ser completada
            pelo responsável durante a triagem ou por um fluxo de revisão.
          </p>
        </div>
      )}
    </section>
  );
}
