/**
 * GUIA DE LEITURA — tests/contact-rules.test.mjs
 * Função: Verificações de regressão: telefone e e-mail do formulário público (formatação automática,
 *   números e domínios reais) e a conferência de domínio (MX) no servidor.
 * Efeitos: Sem rede: o DNS é simulado.
 * Manutenção: Acrescentar cenários de comportamento e falha. Não relaxar expectativas para esconder
 *   regressão.
 * Mapa completo e limites: docs/GUIA-DO-CODIGO.md.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { checkEmail, checkPhoneBR, formatPhoneBR, normalizeEmail } from "../shared/contact-rules.mjs";
import { createEmailDomainChecker } from "../server/email-domain-check.mjs";

test("telefone é formatado enquanto a pessoa digita", () => {
  assert.equal(formatPhoneBR("1"), "(1");
  assert.equal(formatPhoneBR("119"), "(11) 9");
  assert.equal(formatPhoneBR("1198765"), "(11) 9876-5");
  assert.equal(formatPhoneBR("1132345678"), "(11) 3234-5678");
  assert.equal(formatPhoneBR("11987654321"), "(11) 98765-4321");
  assert.equal(formatPhoneBR("+55 11 98765-4321"), "(11) 98765-4321");
  assert.equal(formatPhoneBR("119876543219999"), "(11) 98765-4321");
});

test("só aceita telefones brasileiros reais", () => {
  assert.equal(checkPhoneBR("(85) 98123-4567").e164, "+5585981234567");
  assert.equal(checkPhoneBR("+55 (21) 3456-7890").ok, true);
  assert.equal(checkPhoneBR("011 98123-4567").ok, true);
  for (const [value, motivo] of [
    ["(11) 9876-543", "incompleto"],
    ["(20) 98123-4567", "DDD inexistente"],
    ["(11) 88123-4567", "celular sem 9"],
    ["(11) 8123-4567", "fixo com 8 inicial"],
    ["(11) 99999-9999", "repetido"],
    ["(11) 3333-3333", "repetido"],
    ["(11) 91234-5678", "sequência"],
  ]) assert.equal(checkPhoneBR(value).ok, false, motivo);
});

test("e-mail é normalizado e aceita qualquer provedor real", () => {
  assert.equal(normalizeEmail("  Maria.Silva @Outlook.COM "), "maria.silva@outlook.com");
  for (const email of ["ana@gmail.com", "joao@outlook.com.br", "x@hotmail.com", "y@yahoo.com.br", "z@icloud.com",
    "contato@empresa.com.br", "c+tag@bol.com.br", "nome.sobrenome@uol.com.br", "a@live.com", "b@proton.me"]) {
    assert.equal(checkEmail(email).ok, true, email);
  }
});

test("e-mail inválido, temporário ou com erro de digitação é recusado", () => {
  for (const email of ["", "ana", "ana@", "@gmail.com", "ana@gmail", "ana..b@gmail.com", "ana@-x.com", "ana@x.c0m"]) {
    assert.equal(checkEmail(email).ok, false, email);
  }
  assert.match(checkEmail("x@mailinator.com").message, /temporários/);
  assert.equal(checkEmail("x@yopmail.com").ok, false);
  assert.equal(checkEmail("x@empresa.test").ok, false);
  assert.equal(checkEmail("ana@gmial.com").suggestion, "ana@gmail.com");
  assert.equal(checkEmail("ana@gmail.con").suggestion, "ana@gmail.com");
  assert.equal(checkEmail("ana@hotmial.com.br").suggestion, "ana@hotmail.com.br");
  assert.equal(checkEmail("ana@outlok.com").ok, false);
  // Distância pequena de um provedor sem ser erro conhecido: só sugere, não bloqueia (pode ser empresa real).
  const serra = checkEmail("contato@serra.com.br");
  assert.equal(serra.ok, true);
});

test("servidor confere MX, recusa domínio sem e-mail e não bloqueia quando o DNS falha", async () => {
  const calls = [];
  const resolveMx = async (domain) => {
    calls.push(domain);
    if (domain === "gmail.com") return [{ exchange: "gmail-smtp-in.l.google.com", priority: 5 }];
    if (domain === "nullmx.com.br") return [{ exchange: ".", priority: 0 }];
    if (domain === "lento.com.br") return new Promise(() => {});
    if (domain === "falha.com.br") throw Object.assign(Error("servfail"), { code: "ESERVFAIL" });
    throw Object.assign(Error("nx"), { code: "ENOTFOUND" });
  };
  const check = createEmailDomainChecker({ resolveMx, timeoutMs: 20 });
  assert.equal(await check("gmail.com"), "ok");
  assert.equal(await check("gmail.com"), "ok");
  assert.equal(calls.filter((d) => d === "gmail.com").length, 1, "resultado em cache");
  assert.equal(await check("naoexiste-xyz.com.br"), "no-mail");
  assert.equal(await check("nullmx.com.br"), "no-mail");
  assert.equal(await check("lento.com.br"), "unknown");
  assert.equal(await check("falha.com.br"), "unknown");
});

test("formulário usa a cópia gerada das regras e valida telefone e e-mail", async () => {
  const [shared, copy, page, app] = await Promise.all([
    readFile(new URL("../shared/contact-rules.mjs", import.meta.url), "utf8"),
    readFile(new URL("../frontend/src/child/contact-rules.js", import.meta.url), "utf8"),
    readFile(new URL("../frontend/pages/sistema-filho.html", import.meta.url), "utf8"),
    readFile(new URL("../server/app.mjs", import.meta.url), "utf8"),
  ]);
  assert.equal(copy, "// Generated from shared/contact-rules.mjs by npm run build.\n" + shared, "rode npm run build");
  assert.ok(page.includes('from "/src/child/contact-rules.js"'));
  assert.ok(page.includes("/api/public/email-check"));
  assert.ok(page.includes('id="telHint"') && page.includes('id="emailHint"'));
  assert.ok(app.includes('"INVALID_CHILD_EMAIL"') && app.includes('"INVALID_CHILD_PHONE"'));
});
