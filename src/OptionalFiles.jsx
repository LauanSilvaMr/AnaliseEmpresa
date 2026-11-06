/**
 * GUIA DE LEITURA — src/OptionalFiles.jsx
 * Função: Seleção de arquivos opcionais e verificação local antes do envio de metadados.
 * Efeitos: Lê o arquivo no navegador e comunica seus metadados ao formulário.
 * Manutenção: Ajuda e estados de seleção; este componente não implementa upload ou armazenamento de
 *   arquivos.
 * Mapa completo e limites: docs/GUIA-DO-CODIGO.md.
 */
import React, { useRef, useState } from "react";
import { FileCheck2, Loader2, X } from "lucide-react";
import { verifyLocalFile } from "../shared/file-preflight.mjs";
export default function OptionalFiles({
  onChange,
  disabled = false,
  onCheckingChange,
}) {
  const [files, setFiles] = useState([]),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    input = useRef(null),
    generation = useRef(0);
  async function choose(e) {
    const selected = [...e.target.files];
    const current = ++generation.current;
    setError("");
    setFiles([]);
    onChange([]);
    if (selected.length > 5) {
      setError("Selecione no máximo cinco arquivos.");
      input.current.value = "";
      return;
    }
    setBusy(true);
    onCheckingChange?.(true);
    try {
      const checked = await Promise.all(
        selected.map((f) => verifyLocalFile(f)),
      );
      if (current !== generation.current) return;
      const unique = [...new Map(checked.map((f) => [f.sha256, f])).values()];
      setFiles(unique);
      onChange(unique);
    } catch (e) {
      if (current === generation.current) {
        setError(e.message);
        input.current.value = "";
      }
    } finally {
      if (current === generation.current) {
        setBusy(false);
        onCheckingChange?.(false);
      }
    }
  }
  return (
    <details className="optional-fields">
      <summary>Arquivos complementares — opcionais</summary>
      <p>
        Conferência local de PDF, PNG ou JPEG: tamanho, formato e SHA-256. O
        conteúdo permanece no computador; somente os metadados serão salvos. A
        autenticidade exige revisão.
      </p>
      <input
        ref={input}
        type="file"
        accept=".pdf,.png,.jpg,.jpeg"
        multiple
        disabled={disabled || busy}
        onChange={choose}
        aria-label="Verificar arquivos opcionais"
      />
      {busy && (
        <p role="status">
          <Loader2 size={15} />
          Conferindo arquivos…
        </p>
      )}
      {error && (
        <p role="alert" className="form-error">
          {error}
        </p>
      )}
      <ul>
        {files.map((f) => (
          <li key={f.sha256}>
            <FileCheck2 size={16} />
            <span>
              {f.name}
              <small>
                {(f.size / 1024).toLocaleString("pt-BR", {
                  maximumFractionDigits: 1,
                })}{" "}
                KB · SHA-256: {f.sha256.slice(0, 16)}…
              </small>
            </span>
            <button
              type="button"
              aria-label={"Remover " + f.name}
              disabled={disabled}
              onClick={() => {
                const next = files.filter((v) => v.sha256 !== f.sha256);
                setFiles(next);
                onChange(next);
                if (!next.length) input.current.value = "";
              }}
            >
              <X size={15} />
            </button>
          </li>
        ))}
      </ul>
    </details>
  );
}
