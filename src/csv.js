/**
 * GUIA DE LEITURA — src/csv.js
 * Função: Exportação CSV com proteção contra fórmulas de planilha.
 * Efeitos: Cria um arquivo no navegador a partir das colunas e linhas recebidas.
 * Manutenção: Colunas, separador e nomes dos arquivos; preservar aspas e neutralização de fórmulas.
 * Mapa completo e limites: docs/GUIA-DO-CODIGO.md.
 */
// Quoting alone does not prevent spreadsheet formula injection.
import { approvedScore, dimensionNames, disecDimensionNames } from "./data.js";

// Keep historical results visible without presenting them as the approved DISEC score.
export function rankingExport(
  items,
  { detailed = false, positions = {} } = {},
) {
  const columns = [
    "Startup",
    "Setor",
    "Nota DISEC",
    "Trilha DISEC",
    "Aprovação DISEC",
    "Versão DISEC",
    "Índice legado",
    "Faixa legada",
    "Data legada",
  ];
  if (detailed) {
    columns.unshift("Posição original");
    columns.push(
      ...Object.values(disecDimensionNames),
      ...dimensionNames.map((n) => n + " (legado)"),
      "Alertas",
    );
  }
  const rows = items.map((s) => {
    const approved = approvedScore(s) !== null ? s.disecApproved : null;
    const row = [
      s.name,
      s.sector,
      approved?.result.final,
      approved?.result.status,
      approved?.approvedAt,
      approved?.methodVersion,
      s.index,
      s.maturity,
      s.date,
    ];
    if (detailed) {
      row.unshift(positions[s.id] || "");
      row.push(
        ...Object.keys(disecDimensionNames).map(
          (key) => approved?.result.notes?.[key] ?? "",
        ),
        ...dimensionNames.map((_, i) => s.dimensions?.[i] ?? ""),
        s.flags || 0,
      );
    }
    return row;
  });
  return { columns, rows };
}
export function rankingCsv(items) {
  const { columns, rows } = rankingExport(items);
  return (
    "\ufeff" +
    [columns, ...rows].map((row) => row.map(csvCell).join(";")).join("\n")
  );
}

// Escapa aspas e neutraliza prefixos interpretáveis como fórmulas por planilhas.
export function csvCell(value) {
  const text = String(value ?? "");
  const safe = /^(?:\s*[=+\-@]|[\t\r\n])/.test(text) ? "'" + text : text;
  return '"' + safe.replaceAll('"', '""') + '"';
}
// Gera e baixa CSV com BOM e separador definido; não envia os dados para outro serviço.
export function downloadCsv(filename, columns, rows) {
  const content =
    "\ufeff" +
    [columns, ...rows].map((row) => row.map(csvCell).join(";")).join("\n");
  const url = URL.createObjectURL(
    new Blob([content], { type: "text/csv;charset=utf-8" }),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
