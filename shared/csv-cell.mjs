/** Spreadsheet-safe CSV quoting, shared by the backend and future frontend. */
export function csvCell(value) {
  const text = String(value ?? "");
  const safe = /^(?:\\s*[=+\\-@]|[\\t\\r\\n])/.test(text) ? "'" + text : text;
  return '"' + safe.replaceAll('"', '""') + '"';
}
