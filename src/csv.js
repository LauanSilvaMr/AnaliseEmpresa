/**
 * GUIA DE LEITURA — src/csv.js
 * Função: Exportação CSV com proteção contra fórmulas de planilha.
 * Efeitos: Cria um arquivo no navegador a partir das colunas e linhas recebidas.
 * Manutenção: Colunas, separador e nomes dos arquivos; preservar aspas e neutralização de fórmulas.
 * Mapa completo e limites: docs/GUIA-DO-CODIGO.md.
 */
// Quoting alone does not prevent spreadsheet formula injection.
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
