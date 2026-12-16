// Tela de Dados: justificativa concreta (motivo da lista ou frase com palavras) e motivo de cada campo inválido.
import test from "node:test";
import assert from "node:assert/strict";
import { MOTIVOS_JUSTIFICATIVA, campoValido, justificativaValida, lerJustificativa, motivoInvalido } from "../shared/analysis-flow.mjs";

test("justificativa: barra texto sem palavras e aceita motivo da lista", () => {
  for (const t of ["dfsfsdfsfsfsfss", "aaaaaaaaaaaa", "asdf", "Divergência corrigida.", "Outro motivo: x"]) assert.equal(justificativaValida(t), false, t);
  for (const t of ["Dados conferidos.", "Cadastro sintético conferido.", "Dados conferidos na Receita.", "Dado informado pela startup, sem fonte pública.",
    "Divergência corrigida: razão social atualizada pela Receita"]) assert.equal(justificativaValida(t), true, t);
  assert.deepEqual(lerJustificativa("Divergência corrigida: CEP atualizado"), { motivo: "divergencia", complemento: "CEP atualizado" });
  assert.deepEqual(lerJustificativa("Texto livre qualquer"), { motivo: "", complemento: "Texto livre qualquer" });
  assert.equal(MOTIVOS_JUSTIFICATIVA.filter((m) => m.complemento).map((m) => m.id).join(), "divergencia,outro");
  assert.equal(campoValido("just", "dfsfsdfsfsfsfss"), false, "a regra vale também no servidor (campoValido)");
});

test("motivo de cada campo inválido, inclusive data no futuro", () => {
  const hoje = new Date(2026, 11, 13, 21, 52); // 21h52 em Fortaleza: em UTC já é 14/12
  assert.equal(motivoInvalido("data_dados", "14/12/2026", {}, hoje), "Data no futuro: use até 13/12/2026.");
  assert.equal(motivoInvalido("data_dados", "13/12/2026", {}, hoje), null);
  assert.equal(motivoInvalido("data_abertura", "31/02/2020", {}, hoje), "Data inexistente.");
  assert.equal(motivoInvalido("cnpj", "11.222.333/0001", {}, hoje), "CNPJ precisa de 14 dígitos.");
  assert.match(motivoInvalido("just", "dfsfsdfsf", {}, hoje), /Escolha um motivo/);
  assert.match(motivoInvalido("just", "Divergência corrigida.", {}, hoje), /Complete o motivo/);
  assert.equal(motivoInvalido("contato_obs", "", {}, hoje), null, "opcional vazio é válido");
});
