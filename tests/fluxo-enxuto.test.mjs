// BLOCO 5 · Fluxo enxuto: regras puras (5.1 coleta em paralelo).
import test from "node:test";
import assert from "node:assert/strict";
import { defaultMethod } from "../shared/disec-method.mjs";
import { metodoVersao2026122 } from "../shared/disec-metodo-2026-12-2.mjs";
import { DOCUMENTOS_PADRAO, PREFIXO_DOCUMENTO, documentosDoMetodo, documentosValidos, pedidosACriar, situacaoDocumentos } from "../shared/fluxo-enxuto.mjs";

test("5.1 · lista curta de documentos opcionais, configurável no método e pedida uma vez só", () => {
  assert.deepEqual(DOCUMENTOS_PADRAO.map((d) => d.id), ["apresentacao", "clientes", "registro", "fomento"]);
  const metodo = metodoVersao2026122(defaultMethod);
  assert.ok(documentosValidos(metodo.documentList, metodo));
  assert.equal(documentosDoMetodo(defaultMethod), DOCUMENTOS_PADRAO, "sem lista no método, vale a padrão");
  const outra = [{ id: "deck", titulo: "Deck", motivo: "Apresentação curta.", criterios: ["A1"] }];
  assert.deepEqual(documentosDoMetodo({ ...metodo, documentList: outra }), outra);
  assert.ok(!documentosValidos([{ id: "x", titulo: "X", motivo: "curto", criterios: [] }]), "motivo curto");
  assert.ok(!documentosValidos([{ id: "x", titulo: "X", motivo: "Motivo suficiente.", criterios: ["Z9"] }], metodo));
  const novos = pedidosACriar(DOCUMENTOS_PADRAO);
  assert.equal(novos.length, 4);
  assert.ok(novos.every((p) => p.title.startsWith(PREFIXO_DOCUMENTO) && /opcional/.test(p.reason)));
  assert.deepEqual(pedidosACriar(DOCUMENTOS_PADRAO, novos.map((p) => ({ title: p.title }))), [], "não repete");
});

test("5.1 · N1 com formulário recebido e documentos pendentes: 'documentos a receber'", () => {
  const t = (nome) => PREFIXO_DOCUMENTO + nome;
  const s = situacaoDocumentos([
    { title: t("Apresentação da empresa"), state: "APPROVED" },
    { title: t("Prova de clientes ou pilotos"), state: "REQUESTED" },
    { title: t("Comprovante de fomento"), state: "SENT" },
    { title: t("Comprovante de protocolo ou registro"), state: "UNLINKED" },
    { title: "Outro pedido", state: "REQUESTED" },
  ]);
  assert.deepEqual(s, { recebidos: ["Apresentação da empresa", "Comprovante de fomento"], aReceber: ["Prova de clientes ou pilotos"] });
});
