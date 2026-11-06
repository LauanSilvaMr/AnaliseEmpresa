/**
 * GUIA DE LEITURA — shared/file-preflight.mjs
 * Função: Pré-verificação local de arquivos e validação dos metadados enviados à API.
 * Efeitos: Verifica tamanho, extensão, assinatura e SHA-256; não armazena conteúdo no servidor.
 * Manutenção: MAX_FILE_BYTES e formatos aceitos; não apresentar metadados do navegador como verificação
 *   independente do servidor.
 * Mapa completo e limites: docs/GUIA-DO-CODIGO.md.
 */
export const MAX_FILE_BYTES = 10 * 1024 * 1024;
// Inspeciona arquivo no navegador e calcula sua impressão SHA-256; não envia o conteúdo para
// armazenamento.
export async function verifyLocalFile(file, cryptoApi = globalThis.crypto) {
  if (
    !file ||
    !Number.isSafeInteger(file.size) ||
    file.size <= 0 ||
    file.size > MAX_FILE_BYTES
  )
    throw Error("Escolha um arquivo não vazio de até 10 MB.");
  const name = String(file.name || "");
  if (!name || name.length > 255 || /[\x00-\x1f\x7f]/.test(name))
    throw Error("Nome de arquivo inválido.");
  const ext = name.split(".").at(-1).toLowerCase(),
    expected = {
      pdf: "application/pdf",
      png: "image/png",
      jpg: "image/jpeg",
      jpeg: "image/jpeg",
    }[ext];
  if (!expected) throw Error("Formato não permitido. Use PDF, PNG ou JPEG.");
  if (
    file.type &&
    file.type !== "application/octet-stream" &&
    file.type !== expected
  )
    throw Error("O tipo declarado não corresponde à extensão do arquivo.");
  const buffer = await file.arrayBuffer();
  if (buffer.byteLength !== file.size)
    throw Error("Tamanho do arquivo inconsistente.");
  const b = new Uint8Array(buffer),
    head = new TextDecoder("latin1").decode(b.slice(0, 8));
  const valid =
    expected === "application/pdf"
      ? head.startsWith("%PDF-") &&
        new TextDecoder("latin1").decode(b.slice(-1024)).includes("%%EOF")
      : expected === "image/png"
        ? b.length >= 33 &&
          [137, 80, 78, 71, 13, 10, 26, 10].every((v, i) => b[i] === v) &&
          String.fromCharCode(...b.slice(12, 16)) === "IHDR" &&
          String.fromCharCode(...b.slice(-8, -4)) === "IEND"
        : b.length >= 4 &&
          b[0] === 255 &&
          b[1] === 216 &&
          b.at(-2) === 255 &&
          b.at(-1) === 217;
  if (!valid)
    throw Error("Assinatura do arquivo inválida ou arquivo incompleto.");
  if (!cryptoApi?.subtle)
    throw Error(
      "Use localhost ou HTTPS para calcular a integridade do arquivo.",
    );
  const hash = await cryptoApi.subtle.digest("SHA-256", buffer);
  return {
    name,
    size: file.size,
    type: expected,
    sha256: [...new Uint8Array(hash)]
      .map((v) => v.toString(16).padStart(2, "0"))
      .join(""),
    verification: "LOCAL_FORMAT_AND_HASH",
    checkedAt: new Date().toISOString(),
  };
}
// Verifica os metadados recebidos. Um hash informado pelo cliente não prova autenticidade nem validação
// do arquivo no servidor.
export function validateFileMetadata(files) {
  if (!Array.isArray(files) || files.length > 5)
    throw Error("São permitidas até cinco referências de arquivos.");
  return files.map((f) => {
    const expected = {
      pdf: "application/pdf",
      png: "image/png",
      jpg: "image/jpeg",
      jpeg: "image/jpeg",
    }[
      String(f?.name || "")
        .split(".")
        .at(-1)
        .toLowerCase()
    ];
    if (
      !f ||
      typeof f.name !== "string" ||
      !f.name ||
      f.name.length > 255 ||
      /[\x00-\x1f\x7f]/.test(f.name) ||
      !Number.isSafeInteger(f.size) ||
      f.size < 1 ||
      f.size > MAX_FILE_BYTES ||
      !expected ||
      expected !== f.type ||
      !/^[a-f0-9]{64}$/.test(f.sha256)
    )
      throw Error("Metadados de arquivo inválidos.");
    return {
      name: f.name,
      size: f.size,
      type: f.type,
      sha256: f.sha256,
      verification: "CLIENT_METADATA_NOT_SERVER_VERIFIED",
    };
  });
}
