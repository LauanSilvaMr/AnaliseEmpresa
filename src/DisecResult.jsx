/**
 * GUIA DE LEITURA — src/DisecResult.jsx
 * Função: Apresentação das notas, contribuições, trilha e pendências de uma avaliação DISEC.
 * Efeitos: Exibe o resultado e a metodologia recebidos, sem gravar ou redefinir o status.
 * Manutenção: Formatação e explicações visuais; preservar valores originais e regras de exibição da
 *   nota.
 * Mapa completo e limites: docs/GUIA-DO-CODIGO.md.
 */
import React from "react";
import { pillars, displayScore } from "../shared/disec-method.mjs";
export default function DisecResult({ result, method }) {
  if (!result) return null;
  return (
    <section className="card disec-result">
      <div className="card-heading">
        <h3>Resultado da avaliação</h3>
        <span className="badge blue">{result.status}</span>
      </div>
      <div className="report-kpis">
        {pillars.map(([p, name]) => (
          <span key={p}>
            {name} · peso {method.weights[p]}%
            <b>{displayScore(result.notes[p], method.decimals)}</b>
            {result.contributions
              ? `${displayScore(result.contributions[p], method.decimals)} pontos na nota final`
              : "Resultado ainda não concluído"}
          </span>
        ))}
        <span>
          Nota final<b>{displayScore(result.final, method.decimals)}</b>de 100
        </span>
      </div>
      <div className="disec-body">
        {result.final !== null ? (
          <>
            <p>{result.explanation}</p>
            <p>
              <strong>Encaminhamento:</strong> {result.route}
            </p>
          </>
        ) : (
          <p>
            Em avaliação. Não há classificação definitiva enquanto a avaliação
            não for concluída.
          </p>
        )}
        {result.requiredPending?.length > 0 && (
          <p>
            {result.requiredPending.length} critérios obrigatórios pendentes de
            nota, justificativa ou evidência.
          </p>
        )}
        {result.missingContext?.length > 0 && (
          <p>Falta registrar: {result.missingContext.join("; ")}.</p>
        )}
        <small>
          Valores exibidos são truncados; a classificação utiliza os valores
          completos, antes da apresentação.
        </small>
      </div>
    </section>
  );
}
