/**
 * GUIA DE LEITURA — scripts/ativar-metodo-completo.mjs
 * Função: Cria a versão 2026.12.4 (metodologia completa, esboço de 14/12/2026) do método DISEC
 *   (shared/disec-completo.mjs → metodoCompleto) pela rota oficial POST /api/disec/methods, com justificativa,
 *   baseVersion e idempotência. Nada é gravado direto no banco.
 * Efeitos: vale para avaliações NOVAS (N1 só de Maturidade, N2 única de Alinhamento e Prontidão, quatro olhos,
 *   termos de fase). Avaliações concluídas e métodos anteriores continuam como estão. Pesos 40/40/20, escala 1–5
 *   e corte 60 não mudam. Catálogos de âncora e de persona começam vazios (cadastro do Distrito, em Governança).
 * Ordem: precisa da Meta 4 ativa; as âncoras de 1 a 5 entram na própria versão.
 * Uso: ADTIS_URL=https://endereco node scripts/ativar-metodo-completo.mjs  (padrão http://localhost:3000)
 *   Pede login e senha de um administrador (ou ADTIS_LOGIN / ADTIS_PASSWORD / ADTIS_MFA).
 *   Se a versão ativa já for a 2026.12.4 (metodologia completa), não faz nada.
 */
import { createInterface } from "node:readline";
import { randomUUID } from "node:crypto";
import { pathToFileURL } from "node:url";
import { isMeta4, validateMethod } from "../shared/disec-method.mjs";
import { isMetodoCompleto, metodoCompleto } from "../shared/disec-completo.mjs";

export const MOTIVO_COMPLETO = "Versão 2026.12.4 (metodologia completa): N1 mede só a Maturidade (A1 a A5) por pesquisa, com indícios do Alinhamento, riscos e confiança; a N2, única reunião, mede Alinhamento e Prontidão com evidência verificável; quatro olhos; termos de fase; pendências documentais em 5 dias úteis; validade de 12 meses. Pesos 40/40/20, escala 1 a 5 e corte 60 não mudam.";

/** Cria a versão 2026.12.4 a partir da ativa (Meta 4). Devolve {ativada, versao}. */
export async function ativarMetodoCompleto(api) {
  const lista = await api("/disec/methods");
  if (lista.status !== 200) throw Error(`Leitura das metodologias: HTTP ${lista.status} ${lista.json?.detail ?? ""}`);
  const atual = (lista.json.items ?? []).reduce((a, v) => (!a || v.version > a.version ? v : a), null);
  if (!atual || !isMeta4(atual.config)) throw Error("Ative primeiro a metodologia Meta 4 (scripts/ativar-metodologia-meta4.mjs).");
  if (isMetodoCompleto(atual.config)) return { ativada: false, versao: atual.version };
  const config = metodoCompleto(atual.config);
  validateMethod(structuredClone(config));
  const r = await api("/disec/methods", { config, reason: MOTIVO_COMPLETO, baseVersion: atual.version });
  if (r.status !== 201) throw Error(`Ativação: HTTP ${r.status} ${r.json?.detail ?? r.json?.code ?? ""}`);
  return { ativada: true, versao: r.json?.version ?? atual.version + 1 };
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
  const { ativada, versao } = await ativarMetodoCompleto(api);
  console.log(ativada ? `Versão ${versao} criada (metodologia completa 2026.12.4).` : `A versão ativa (${versao}) já é a 2026.12.4. Nada foi alterado.`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  principal().catch((e) => {
    console.error(e.message);
    process.exitCode = 1;
  });
}
