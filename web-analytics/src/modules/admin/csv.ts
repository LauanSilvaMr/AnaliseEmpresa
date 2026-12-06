/** Read pasted/file CSV without silently dropping records or quoted separators. */
export function parseCsvRows(raw: string) {
  const text = raw.replace(/^\uFEFF/, "");
  let quoted = false;
  let delimiter = ",";
  for (let i = 0; i < text.length; i++) {
    if (text[i] === '"') quoted = !quoted;
    else if (!quoted && text[i] === ";") {
      delimiter = ";";
      break;
    } else if (!quoted && (text[i] === "\n" || text[i] === "\r")) break;
  }
  const records: string[][] = [];
  let row: string[] = [],
    field = "",
    afterQuote = false;
  quoted = false;
  const finish = () => {
    row.push(field.trim());
    field = "";
    afterQuote = false;
  };
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (quoted) {
      if (char === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (char === '"') {
        quoted = false;
        afterQuote = true;
      } else field += char;
    } else if (char === delimiter) finish();
    else if (char === "\n" || char === "\r") {
      finish();
      if (row.some((value) => value)) records.push(row);
      row = [];
      if (char === "\r" && text[i + 1] === "\n") i++;
    } else if (char === '"' && !field.trim() && !afterQuote) {
      quoted = true;
      field = "";
    } else if (afterQuote && char.trim())
      throw new Error("Há conteúdo inválido após um campo entre aspas.");
    else if (!afterQuote) field += char;
  }
  if (quoted)
    throw new Error("O arquivo contém um campo entre aspas sem fechamento.");
  finish();
  if (row.some((value) => value)) records.push(row);
  if (records[0]?.[0].toLocaleLowerCase("pt-BR") === "nome") records.shift();
  if (records.length > 50)
    throw new Error(
      "O limite é de 50 registros por importação. Divida o arquivo em lotes.",
    );
  return records.map((cols) => ({
    name: cols[0] || "",
    sector: cols[1] || "Tecnologia",
    city: cols[2] || "Fortaleza",
    documentType: (cols[3] || "CNPJ").toUpperCase(),
    document: cols[4] || "",
    contactName: cols[5] || "",
    email: cols[6] || "",
    stage: cols[7] || "Operacao",
  }));
}
