// In-memory mail capture for the explicitly disposable local session only.
import { createServer } from "node:http";
import { randomBytes } from "node:crypto";
const escape = value => String(value ?? "").replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
export async function createSyntheticMailbox({ getOrigin }) {
  const messages = [], path = "/" + randomBytes(24).toString("hex");
  let authority;
  const server = createServer((req, res) => {
    const headers = { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "Referrer-Policy": "no-referrer", "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'" };
    if (req.headers.host !== authority || req.url !== path) {
      res.writeHead(404, headers);
      return res.end("Abra o endereço completo pelo link Caixa de e-mail de testes na Gestão de Pessoas da sessão sintética. A caixa só existe enquanto essa sessão estiver aberta.");
    }
    if (!["GET", "HEAD"].includes(req.method)) { res.writeHead(405, { ...headers, Allow: "GET, HEAD" }); return res.end(); }
    res.writeHead(200, headers);
    if (req.method === "HEAD") return res.end();
    res.end('<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>E-mails sintéticos ADTIS</title><main><h1>Caixa de e-mail local descartável</h1><p>Somente dados sintéticos desta sessão. Nenhuma mensagem é enviada para a internet. Atualize esta página para receber novos convites. Ao encerrar o ambiente, esta caixa e seu endereço deixam de existir.</p><a href="' + escape(getOrigin()) + '">Voltar à aplicação</a>' + (messages.length ? messages.map(m => '<article><h2>' + escape(m.subject) + '</h2><p>Para: ' + escape(m.to) + '</p>' + (m.code ? '<p>Código de verificação de e-mail: <code data-verification-code>' + escape(m.code) + '</code></p><p>Use o código no convite antes de definir sua senha. A palavra-chave opcional é fornecida separadamente pelo administrador.</p>' : '') + '<a href="' + escape(m.url) + '">Abrir convite ou recuperação</a></article>').join('') : '<p>Nenhuma mensagem entregue nesta sessão. Crie um convite e aguarde a fila.</p>') + '</main></html>');
  });
  await new Promise((resolve, reject) => { server.once("error", reject); server.listen(0, "127.0.0.1", resolve); });
  authority = "127.0.0.1:" + server.address().port;
  return {
    url: "http://" + authority + path,
    deliver: async message => {
      const destination = new URL(message.url);
      if (destination.origin !== getOrigin() || !/^#acesso\/(invite|recovery)\/[a-f0-9]{64}$/.test(destination.hash)) throw Error("INVALID_SYNTHETIC_MAIL_ORIGIN");
      // Dedupe a retry after local acceptance; secrets never leave this closure.
      if (!messages.some(m => m.dedupe === message.dedupe)) messages.unshift({ ...message });
      messages.splice(100);
    },
    close: async () => { messages.splice(0); await new Promise(resolve => server.close(resolve)); },
  };
}
