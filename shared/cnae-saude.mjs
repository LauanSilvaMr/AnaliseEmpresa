/**
 * Pistas do cadastro CNPJ para a N1 (regra escrita e versionada, sem IA).
 *
 * 1. CNAE → verticais candidatas do DISEC. O CNAE é o que a empresa declarou à Receita, não o que ela faz
 *    hoje: as candidatas são só dica para o analista e nunca decidem a vertical sozinhas.
 * 2. Município IBGE → nota sugerida de B5 (território). Fortaleza → 4; outro município do Ceará → 3;
 *    fora do Ceará → sem sugestão. A nota segue o fluxo de confirmação do analista (LGPD art. 20,
 *    ver shared/disec-suggestion.mjs).
 *
 * Dados usados: só códigos e descrições de CNAE e o código IBGE do município da sede (dados públicos da
 * pessoa jurídica). Sem QSA, contatos ou dados de pessoas.
 */
import { PREFIXO_JUSTIFICATIVA_CADASTRO, registroSugestao } from "./disec-suggestion.mjs";

export const CNAE_SAUDE_VERSAO = "2026.12.1";

/** Subclasses CNAE 2.3 (7 dígitos) → verticais candidatas. Fora da tabela: sem pista. */
export const CNAE_SAUDE = Object.freeze({
  // V1 · Insumos farmacêuticos e medicamentos
  "2110600": ["V1"], // Fabricação de produtos farmoquímicos
  "2121101": ["V1"], // Fabricação de medicamentos alopáticos para uso humano
  "2121102": ["V1"], // Fabricação de medicamentos homeopáticos para uso humano
  "2121103": ["V1"], // Fabricação de medicamentos fitoterápicos para uso humano
  "2123800": ["V1"], // Fabricação de preparações farmacêuticas
  // V2 · Diagnóstico
  "8640201": ["V2"], // Laboratórios de anatomia patológica e citológica
  "8640202": ["V2"], // Laboratórios clínicos
  "8640204": ["V2"], // Serviços de tomografia
  "8640205": ["V2"], // Diagnóstico por imagem com radiação ionizante, exceto tomografia
  "8640206": ["V2"], // Serviços de ressonância magnética
  "8640207": ["V2"], // Diagnóstico por imagem sem radiação ionizante, exceto ressonância
  // V3 · Equipamentos, dispositivos e materiais
  "2660400": ["V3"], // Fabricação de aparelhos eletromédicos e eletroterapêuticos
  "3250701": ["V3"], // Instrumentos não eletrônicos para uso médico, cirúrgico e odontológico
  "3250702": ["V3"], // Mobiliário para uso médico, cirúrgico, odontológico e de laboratório
  "3250703": ["V3"], // Aparelhos ortopédicos sob encomenda
  "3250704": ["V3"], // Aparelhos ortopédicos, exceto sob encomenda
  "3250705": ["V3"], // Materiais para medicina e odontologia
  // V4 · Saúde digital: software só vira candidata junto com setor de saúde (ver CNAE_EXIGE_SAUDE)
  "6201501": ["V4"], // Desenvolvimento de programas de computador sob encomenda
  "6202300": ["V4"], // Desenvolvimento e licenciamento de programas customizáveis
  "6203100": ["V4"], // Desenvolvimento e licenciamento de programas não customizáveis
  "6311900": ["V4"], // Tratamento de dados, provedores de aplicação e hospedagem
  // V5 · Impacto social
  "8800600": ["V5"], // Serviços de assistência social sem alojamento
  // V6 · Pesquisa e tecnologias de fronteira
  "7210000": ["V6"], // Pesquisa e desenvolvimento experimental em ciências físicas e naturais
});

/** CNAEs genéricos (software e dados) que só contam com contexto de saúde. */
export const CNAE_EXIGE_SAUDE = Object.freeze(["6201501", "6202300", "6203100", "6311900"]);
const SETOR_SAUDE = /\b(saude|health|medic|hospital|clinic|farma|odonto|vacina|oncolog|terapia|paciente|enfermag|diagnost|sus\b)/;
const normal = (t) => String(t ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

const codigoCnae = (v) => {
  const s = String(v ?? "").replace(/\D/g, "");
  return /^\d{7}$/.test(s) ? s : "";
};

/**
 * Verticais candidatas pelo CNAE principal e secundários do cadastro.
 * Software e dados (CNAE_EXIGE_SAUDE) só contam com contexto de saúde: outro CNAE de saúde no cadastro ou
 * `setor` (texto livre, ex.: setor declarado no formulário) que fale de saúde.
 * → `{ candidatas, origem: [{ codigo, verticais, principal }], versao }`.
 */
export function verticaisPorCnae(registry, { setor = "" } = {}) {
  const todos = [
    { codigo: codigoCnae(registry?.cnae), principal: true },
    ...(Array.isArray(registry?.cnaesSecundarios) ? registry.cnaesSecundarios : []).map((c) => ({ codigo: codigoCnae(c?.codigo), principal: false })),
  ].filter((c) => c.codigo && CNAE_SAUDE[c.codigo]);
  const saude = todos.some((c) => !CNAE_EXIGE_SAUDE.includes(c.codigo)) || SETOR_SAUDE.test(normal(setor));
  const lista = todos.filter((c) => saude || !CNAE_EXIGE_SAUDE.includes(c.codigo));
  const origem = lista.map((c) => ({ ...c, verticais: [...CNAE_SAUDE[c.codigo]] }));
  const candidatas = ["V1", "V2", "V3", "V4", "V5", "V6"].filter((v) => origem.some((o) => o.verticais.includes(v)));
  return { candidatas, origem, versao: CNAE_SAUDE_VERSAO };
}

export const MUNICIPIO_FORTALEZA = "2304400";
export const SUGESTAO_B5_MUNICIPIO = Object.freeze({
  rule: "b5-municipio-ibge",
  version: CNAE_SAUDE_VERSAO,
  source: "Cadastro CNPJ (Receita Federal via BrasilAPI) · código IBGE do município da sede",
});
/** Texto automático da sugestão de B5 (não conta como justificativa do analista). */
export { PREFIXO_JUSTIFICATIVA_CADASTRO };

/**
 * Nota sugerida de B5 pelo município da sede: `{ value, justification, suggested }` ou null.
 * `at` é a data da consulta à fonte (registry.queriedAt).
 */
export function sugestaoB5PorMunicipio(municipioIbge, at) {
  const cod = String(municipioIbge ?? "");
  if (!/^\d{7}$/.test(cod)) return null;
  const value = cod === MUNICIPIO_FORTALEZA ? 4 : cod.startsWith("23") ? 3 : null;
  if (value === null) return null;
  const onde = value === 4 ? "sede em Fortaleza" : "sede em outro município do Ceará";
  return {
    value,
    justification: `${PREFIXO_JUSTIFICATIVA_CADASTRO}: ${onde} (IBGE ${cod}). Confira o vínculo com o território antes de confirmar.`,
    suggested: registroSugestao(value, SUGESTAO_B5_MUNICIPIO, at && Number.isFinite(Date.parse(at)) ? at : undefined),
  };
}
