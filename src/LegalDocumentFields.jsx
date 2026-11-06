/**
 * GUIA DE LEITURA — src/LegalDocumentFields.jsx
 * Função: Campos de entrada e máscara do CPF/CNPJ no formulário.
 * Efeitos: Mantém valor de entrada e comunica mudanças ao componente responsável.
 * Manutenção: Textos e acessibilidade; algoritmos de validação ficam em shared e no PostgreSQL.
 * Mapa completo e limites: docs/GUIA-DO-CODIGO.md.
 */
import { formatLegalDocument } from "../shared/input-masks.mjs";
import React, { useState } from "react";
import { CheckCircle2, AlertTriangle, ShieldCheck } from "lucide-react";
import { checkLegalDocument } from "../shared/legal-document.mjs";
export default function LegalDocumentFields({
  disabled = false,
  onDocumentChange,
}) {
  const [type, setType] = useState("CNPJ"),
    [value, setValue] = useState(""),
    [touched, setTouched] = useState(false);
  const valid = !!checkLegalDocument(type, value);
  return (
    <fieldset className="legal-document-fields" disabled={disabled}>
      <legend>Identificação para a triagem</legend>
      <label>
        Tipo de documento
        <select
          name="documentType"
          value={type}
          onChange={(e) => {
            onDocumentChange?.({ type: e.target.value, value: "" });
            setType(e.target.value);
            setValue("");
            setTouched(false);
          }}
          required
        >
          <option value="CNPJ">CNPJ da startup</option>
          <option value="CPF">CPF do responsável legal</option>
        </select>
      </label>
      <label>
        {type === "CNPJ" ? "CNPJ da startup" : "CPF do responsável legal"}
        <input
          name="document"
          required
          maxLength={type === "CPF" ? 14 : 18}
          autoComplete="off"
          spellCheck={false}
          autoCapitalize="characters"
          inputMode={type === "CPF" ? "numeric" : "text"}
          placeholder={
            type === "CPF"
              ? "000.000.000-00"
              : "00.000.000/0000-00 ou alfanumérico"
          }
          value={value}
          onBlur={() => setTouched(true)}
          onChange={(e) => {
            const formatted = formatLegalDocument(type, e.target.value);
            setValue(formatted);
            onDocumentChange?.({ type, value: formatted });
          }}
          aria-invalid={touched && !!value && !valid}
          aria-describedby="legal-document-help"
        />
      </label>
      {value && (valid || touched) && (
        <p
          className={"legal-format " + (valid ? "valid" : "invalid")}
          role="status"
        >
          {valid ? <CheckCircle2 size={16} /> : <AlertTriangle size={16} />}{" "}
          {valid
            ? "Formato e dígitos verificadores conferidos."
            : "Confira o documento: formato ou dígitos verificadores inválidos."}
        </p>
      )}
      <p id="legal-document-help" className="legal-document-help">
        <ShieldCheck size={16} />
        {type === "CPF"
          ? "CPF identifica uma pessoa. Sua validade cadastral e o vínculo com a startup ainda precisam de verificação."
          : "Aceita CNPJ numérico e alfanumérico. Conferir os dígitos não confirma situação ativa na Receita Federal."}
      </p>
    </fieldset>
  );
}
