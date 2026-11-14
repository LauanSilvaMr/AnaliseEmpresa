/**
 * GUIA DE LEITURA — src/RankingSummary.jsx
 * Função: Resumo visual e distribuição dos dados do ranking.
 * Efeitos: Deriva apresentação da coleção recebida; não publica ou aprova avaliações.
 * Manutenção: Layout e rótulos; não mudar notas para ajustar o gráfico.
 * Mapa completo e limites: docs/GUIA-DO-CODIGO.md.
 */
import React from "react";
import { Layers3, Download, X } from "lucide-react";
import { downloadCsv } from "./csv";
import { dimensionNames } from "./data";
export default function RankingSummary({
  items,
  total,
  favorites,
  selected,
  onSelect,
  onClear,
  positions,
}) {
  function exportDetails() {
    downloadCsv(
      "adtis-ranking-detalhado.csv",
      [
        "Posição original",
        "Startup",
        "Setor",
        "Índice",
        "Maturidade",
        ...dimensionNames,
        "Alertas",
        "Publicação",
      ],
      items.map((s) => [
        positions[s.id] || "",
        s.name,
        s.sector,
        s.index,
        s.maturity,
        ...dimensionNames.map((_, i) => s.dimensions?.[i] ?? ""),
        s.flags || 0,
        (s.rankingReference || s.disecApproved)?.publishedAt || "",
      ]),
    );
  }
  return (
    <div className="ranking-summary">
      <div>
        <span className="section-kicker">EMPRESAS E CLASSIFICAÇÃO</span>
        <strong>
          {items.length} de {total} startups nesta seleção
        </strong>
        <p>
          {items.filter((s) => favorites.includes(s.id)).length} favoritas ·{" "}
          {items.filter((s) => s.flags > 0).length} com pontos de atenção ·{" "}
          {selected.length}/3 selecionadas
        </p>
      </div>
      <div>
        <button
          className="button secondary"
          disabled={items.filter(s=>positions[s.id]).length < 2}
          onClick={() => onSelect(items.filter(s=>positions[s.id]).slice(0, 3).map((s) => s.id))}
        >
          <Layers3 size={15} />
          Selecionar primeiras para comparar
        </button>
        {selected.length > 0 && (
          <button className="button secondary" onClick={onClear}>
            <X size={15} />
            Limpar seleção
          </button>
        )}
        <button
          className="button secondary"
          disabled={!items.length}
          onClick={exportDetails}
        >
          <Download size={15} />
          CSV detalhado
        </button>
      </div>
    </div>
  );
}
