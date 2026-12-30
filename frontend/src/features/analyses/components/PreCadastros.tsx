import { useState } from "react";
import type { PreCadastro } from "../api";
import { ETAPAS } from "../config";

export function PreCadastros({ itens }: { itens: PreCadastro[] }) {
  const [fase, filtrar] = useState(0);
  const [aberto, mostrar] = useState(true);
  const [aviso, avisar] = useState("");
  function completar(item: PreCadastro) {
    if (window.parent === window) {
      avisar("Abra a Central pelo painel ADTIS para completar o cadastro.");
      return;
    }
    window.parent.postMessage(
      {
        tipo: "adtis:completar-cadastro",
        nome: item.nome,
        solucao: item.solucao,
        obs: item.obs,
      },
      location.origin,
    );
  }
  return (
    <section className="pre-cadastros" aria-label="Pré-cadastros">
      <button
        className="pre-titulo"
        aria-expanded={aberto}
        onClick={() => mostrar(!aberto)}
      >
        Pré-cadastros ({itens.length}){" "}
        <span>{aberto ? "Recolher ↑" : "Mostrar ↓"}</span>
      </button>
      {aberto && (
        <>
          <p>
            Selecione um nome para completar o cadastro. As fases são sugestões
            de planejamento. Não alteram a fila ou o ranking.
          </p>
          <div className="pre-filtros">
            <button aria-pressed={!fase} onClick={() => filtrar(0)}>
              Todas
            </button>
            {ETAPAS.map((e) => (
              <button
                key={e.id}
                aria-pressed={fase === e.id}
                onClick={() => filtrar(e.id)}
              >
                {e.nome} ({itens.filter((x) => x.fase === e.id).length})
              </button>
            ))}
          </div>
          {aviso && <p role="alert">{aviso}</p>}
          <div className="pre-lista">
            {itens
              .filter((x) => !fase || x.fase === fase)
              .map((x) => (
                <button
                  key={x.nome}
                  onClick={() => completar(x)}
                  disabled={x.encontrado}
                >
                  <b>{x.nome}</b>
                  <span>{x.solucao}</span>
                  <small>
                    {x.encontrado
                      ? "Nome já cadastrado · confira a empresa"
                      : "Fase sugerida · " + ETAPAS[x.fase - 1].nome}
                  </small>
                </button>
              ))}
          </div>
        </>
      )}
    </section>
  );
}
