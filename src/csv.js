// Quoting alone does not prevent spreadsheet formula injection.
export function csvCell(value) {
  const text = String(value ?? "");
  const safe = /^(?:\s*[=+\-@]|[\t\r\n])/.test(text) ? "'" + text : text;
  return '"' + safe.replaceAll('"', '""') + '"';
}
