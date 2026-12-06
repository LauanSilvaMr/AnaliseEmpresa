/**
 * GUIA DE LEITURA — server/frontend.mjs
 * Função: Entrega dos arquivos compilados e fallback de navegação da interface integrada.
 * Efeitos: Lê dist com proteção de caminhos; mantém respostas de erro da API separadas do HTML.
 * Manutenção: Tipos de arquivo e regras de entrega; preservar bloqueios de travessia, links simbólicos e
 *   arquivos internos.
 * Mapa completo e limites: docs/GUIA-DO-CODIGO.md.
 */
import { readFile, realpath, stat } from "node:fs/promises";
import { extname, isAbsolute, relative, resolve, sep } from "node:path";

import {DASHBOARDS,resolveDashboardRoute,dashboardHash} from "../frontend/src/shell/dashboard-registry.js";

const types = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".ico": "image/x-icon",
  ".webp": "image/webp",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".pdf": "application/pdf",
  ".webmanifest": "application/manifest+json; charset=utf-8",
};
function inside(root, file) {
  const path = relative(root, file);
  return path !== ".." && !path.startsWith(`..${sep}`) && !isAbsolute(path);
}
// Recusa uma pasta compilada em modo estático ou sem marcador de integração.
export async function requireIntegratedBuild(directory) {
  try {
    const manifest = JSON.parse(
      await readFile(resolve(directory, ".adtis-build.json"), "utf8"),
    );
    if (manifest.mode !== "integrated") throw Error();
    await stat(resolve(directory, "index.html"));
  } catch {
    throw Error(
      "Interface integrada ausente. Execute npm run build antes de npm start; build:preview é uma demonstração estática.",
    );
  }
}

// Serve only compiled files. API routes always continue to the API handler.
// Resolve caminhos seguros e entrega assets ou a página da aplicação; não converte falhas de /api em
// HTML.
export function frontendHandler(directory) {
  const root = realpath(directory);
  return async function serveFrontend(req, res, pathname) {
    if (pathname === "/api" || pathname.startsWith("/api/")) return false;
    const send = (status, message) => {
      res.writeHead(status, {
        "Content-Type": "text/plain; charset=utf-8",
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
        ...(status === 405 ? { Allow: "GET, HEAD" } : {}),
      });
      res.end(req.method === "HEAD" ? undefined : message);
      return true;
    };
    if (!["GET", "HEAD"].includes(req.method))
      return send(405, "Método não permitido.");
    let path;
    try {
      path = decodeURIComponent(pathname);
    } catch {
      return send(400, "Endereço inválido.");
    }
    if (
      path.includes("\0") ||
      path.includes("\\") ||
      path.split("/").some((part) => part.startsWith("."))
    )
      return send(404, "Arquivo não encontrado.");
    // Known module URLs converge on the institutional shell. Authorization is
    // independently checked by the shell, React route gate, API and PostgreSQL.
    const normalized=path.length>1?path.replace(/\/$/,''):path;
    if(DASHBOARDS.some(d=>!d.protected&&d.path===normalized)||normalized==='/pages/administracao-avancada.html'){
      const query=new URL(req.url,'http://localhost').search;
      const target=resolveDashboardRoute(normalized+query);
      if(target){
        res.writeHead(302,{'Location':'/'+dashboardHash(target.id,target),'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});
        res.end();return true;
      }
    }
    const mappedPath =
      path === "/"
        ? "/index.html"
        : path === "/diagnostico" || path === "/diagnostico/"
          ? "/pages/sistema-filho.html"
          : path === "/cliente" || /^\/cliente\/[a-z0-9-]+$/i.test(path)
            ? "/pages/painel-cliente.html"
            : path === "/web-analytics" || path === "/web-analytics/"
              ? "/web-analytics/index.html"
              : path;
    const base = await root;
    let file = resolve(base, `.${mappedPath}`);
    if (!inside(base, file)) return send(404, "Arquivo não encontrado.");
    try {
      file = await realpath(file);
      if (!inside(base, file) || !(await stat(file)).isFile())
        return send(404, "Arquivo não encontrado.");
    } catch (error) {
      if (!["ENOENT", "ENOTDIR"].includes(error.code)) throw error;
      // Missing assets stay 404 instead of receiving the SPA's HTML.
      if (
        extname(path) ||
        path.startsWith("/assets/") ||
        !(req.headers.accept || "").includes("text/html")
      )
        return send(404, "Arquivo não encontrado.");
      file = await realpath(resolve(base, "index.html"));
      if (!inside(base, file)) return send(404, "Arquivo não encontrado.");
    }
    const isHead = req.method === "HEAD";
    const metadata = isHead ? await stat(file) : null;
    if (metadata && !metadata.isFile()) return send(404, "Arquivo não encontrado.");
    const content = isHead ? undefined : await readFile(file);
    res.writeHead(200, {
      "Content-Type": types[extname(file)] || "application/octet-stream",
      "Content-Length": isHead ? metadata.size : content.length,
      "Cache-Control": path.startsWith("/assets/") || path.startsWith("/web-analytics/assets/")
        ? "public, max-age=31536000, immutable"
        : "no-cache",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer",
      "X-Frame-Options": "SAMEORIGIN",
      "Content-Security-Policy": "frame-ancestors 'self'; object-src 'none'; base-uri 'self'",
    });
    res.end(content);
    return true;
  };
}
