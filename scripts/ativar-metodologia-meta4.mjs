/**
 * GUIA DE LEITURA — scripts/ativar-metodologia-meta4.mjs
 * Função: Ativa a "DISEC — metodologia Meta 4" pela rota oficial POST /api/disec/methods (nova versão
 *   imutável, com justificativa, controle de concorrência por baseVersion e idempotência). É o mesmo
 *   caminho do editor "Metodologia DISEC"; nada é gravado direto no banco.
 * Efeitos: Cria uma versão de metodologia (passa a ser a ativa) e o aviso interno DISEC_METHOD_CHANGED.
 *   Não altera avaliações existentes nem envia e-mail por si.
 * Uso: node scripts/ativar-metodologia-meta4.mjs  (ADTIS_URL padrão http://localhost:3000)
 *   Pede login e senha de um administrador no terminal (ou ADTIS_LOGIN / ADTIS_PASSWORD / ADTIS_MFA).
 *   Se a versão ativa já for Meta 4, não faz nada.
 */
import { createInterface } from "node:readline";
import { randomUUID } from "node:crypto";
import { pathToFileURL } from "node:url";
import { defaultMethod, isMeta4, validateMethod } from "../shared/disec-method.mjs";

export const MOTIVO =
  "Ativação da metodologia DISEC Meta 4 (escala 1 a 5, pesos A/B/C em pontos, régua do B1, triagem de mesa N1 e entrevista N2), aprovada pelo responsável.";

/** Ativa a Meta 4 com `api(path, body?) → {status, json}`. Devolve {ativada, versao}. */
export async function ativarMeta4(api, config = defaultMethod) {
  validateMethod(structuredClone(config));
  const lista = await api("/disec/methods");
  if (lista.status !== 200) throw Error(`Leitura das metodologias: HTTP ${lista.status} ${lista.json?.detail ?? ""}`);
  const versoes = lista.json.items ?? [];
  const atual = versoes.reduce((a, v) => (!a || v.version > a.version ? v : a), null);
  if (atual && isMeta4(atual.config)) return { ativada: false, versao: atual.version };
  const r = await api("/disec/methods", { config, reason: MOTIVO, baseVersion: atual?.version ?? 0 });
  if (r.status !== 201) throw Error(`Ativação: HTTP ${r.status} ${r.json?.detail ?? r.json?.code ?? ""}`);
  return { ativada: true, versao: r.json?.version ?? (atual?.version ?? 0) + 1 };
}

async function perguntar(texto, oculto = false) {
  const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
  if (oculto) rl._writeToOutput = (s) => { if (s.includes(texto)) process.stdout.write(s); };
  const resposta = await new Promise((r) => rl.question(texto, r));
  rl.close();
  if (oculto) process.stdout.write("\n");
  return resposta;
}

async function principal() {
  const base = (process.env.ADTIS_URL || "http://localhost:3000").replace(/\/$/, "");
  let cookie = "";
  const api = async (path, body) => {
    const r = await fetch(base + "/api" + path, {
      method: body === undefined ? "GET" : "POST",
      headers: { origin: base, cookie, ...(body !== undefined ? { "Content-Type": "application/json", "Idempotency-Key": randomUUID() } : {}) },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
    const set = r.headers.get("set-cookie");
    if (set && /adtis_session=([^;]+)/.test(set)) cookie = "adtis_session=" + set.match(/adtis_session=([^;]+)/)[1];
    return { status: r.status, json: await r.json().catch(() => ({})) };
  };
  const login = process.env.ADTIS_LOGIN || (await perguntar("Login do administrador: "));
  const senha = process.env.ADTIS_PASSWORD || (await perguntar(`Senha de ${login}: `, true));
  const r = await api("/auth/login", { username: login, password: senha });
  if (r.status !== 200) throw Error(`Login: HTTP ${r.status} ${r.json?.detail ?? ""}`);
  if (r.json.mfaRequired) {
    const m = await api("/auth/mfa/verify", { code: process.env.ADTIS_MFA || (await perguntar("Código MFA: ")) });
    if (m.status !== 200) throw Error(`MFA: HTTP ${m.status}`);
  }
  const re = await api("/auth/reauthenticate", { password: senha });
  if (re.status !== 200) throw Error(`Reautenticação: HTTP ${re.status}`);
  const { ativada, versao } = await ativarMeta4(api);
  console.log(ativada ? `Metodologia DISEC Meta 4 ativada como versão ${versao}.` : `A versão ativa (${versao}) já é a Meta 4. Nada foi alterado.`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  principal().catch((e) => {
    console.error(e.message);
    process.exitCode = 1;
  });
}
