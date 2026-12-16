/**
 * GUIA DE LEITURA — shared/n2-roteiro.mjs
 * Função: itens 3.4, 3.5 e 5.3 da fase "Melhoria geral". Regras puras, escritas e versionadas (sem IA).
 *   - pontosAConfirmar: ao concluir a N1, monta a lista "Confirmar na reunião" com os critérios de mesa em
 *     branco, as notas apoiadas só no que a startup declarou, os alertas de coerência e os pilares na zona
 *     de revisão. A N2 abre com essa lista no topo e o analista marca cada ponto como confirmado ou ajustado.
 *   - roteiroDaReuniao: a N2 (a única reunião) em partes com tempo sugerido. A ordem é a do item 5.3, que
 *     ajusta a do 3.5: pontos a confirmar → por dentro da empresa (A1 a A5) → contribuição ao DISEC (B2, B4,
 *     C1, C2) → fechamento (C3). Configurável no método pelo campo `meetingScript`; sem ele, vale o padrão.
 * Regras: a lista só aponta; a nota continua sendo do analista (LGPD art. 20). Uma eventual transcrição da
 *   reunião entra só como anexo, nunca como nota.
 */
import { forcaDaNota } from "./disec-evidence-strength.mjs";
import { DESK_RESEARCH_GUIDE } from './disec-desk-research.mjs';

export const ROTEIRO_VERSAO = "2026.12.2";
export const ESTADOS_PONTO = Object.freeze(["confirmado", "ajustado"]);

/** Roteiro padrão da N2a (5.3): 60 minutos em quatro partes. Os critérios são os códigos do método. */
export const ROTEIRO_PADRAO = Object.freeze([
  Object.freeze({ id: "pontos", titulo: "Pontos a confirmar", minutos: 10, conteudo: "Lista gerada no fim da N1 e o que a N1 já marcou (vertical, B1, B3, B5)", criterios: Object.freeze(["B1", "B3", "B5"]), pontos: true }),
  Object.freeze({ id: "interna", titulo: "Por dentro da empresa", minutos: 20, conteudo: "Demonstração, equipe, clientes e pilotos, regulatório e finanças: confirma A1 a A5", criterios: Object.freeze(["A1", "A2", "A3", "A4", "A5"]) }),
  Object.freeze({ id: "disec", titulo: "Contribuição ao DISEC", minutos: 25, conteudo: "Âncora, persona, intenção e disponibilidade", criterios: Object.freeze(["B2", "B4", "C1", "C2"]) }),
  Object.freeze({ id: "fechamento", titulo: "Fechamento", minutos: 5, conteudo: "Decisor, próximos passos e se haverá N2b", criterios: Object.freeze(["C3"]) }),
]);

const PILAR = { maturity: "Maturidade", alignment: "Alinhamento" };

/**
 * Lista "Confirmar na reunião" a partir da N1 concluída.
 * @param {{ payload: object, method: object, alertas?: Array<{code:string,criterion:string,level:string,message:string}>, notas?: Record<string, number|null> }} e
 * @returns {Array<{ id: string, tipo: 'branco'|'declarada'|'incerteza'|'coerencia'|'revisao', criterio: string|null, texto: string }>}
 */
export function pontosAConfirmar({ payload, method, alertas = [], notas = {} }) {
  const out = [];
  const vistos = new Set();
  const add = (p) => { if (!vistos.has(p.id)) { vistos.add(p.id); out.push(p); } };
  const desk = new Set(method?.phases?.desk || []);
  const scores = payload?.scores || [];
  for (const c of method?.criteria || []) {
    if (!desk.has(c.id)) continue;
    const s = scores.find((x) => x?.id === c.id);
    if (s?.value === null || s?.value === undefined) {
      const note = s?.deskResearch?.note || 'Sem informação suficiente na N1.';
      const question = DESK_RESEARCH_GUIDE[c.id]?.meetingQuestion || 'Confirme a informação na reunião.';
      add({ id: `branco:${c.code}`, tipo: "branco", criterio: c.code, texto: `${c.code} (${c.name}) — ${note}${note.includes(question) ? '' : ` ${question}`}` });
    }
    else if (forcaDaNota(s, payload) === "declarada") add({ id: `declarada:${c.code}`, tipo: "declarada", criterio: c.code, texto: `${c.code} (${c.name}) com nota ${s.value} apoiada só no que a startup declarou: peça documento ou mostre a fonte.` });
  }
  // Proposta revisada: incerteza descrita na N1 vira ponto a confirmar ("o que falta saber e como verificar").
  for (const c of method?.criteria || []) {
    const s = scores.find((x) => x?.id === c.id);
    if (desk.has(c.id) && typeof s?.incerteza === "string" && s.incerteza.trim())
      add({ id: `incerteza:${c.code}`, tipo: "incerteza", criterio: c.code, texto: `${c.code}: ${s.incerteza.trim()}` });
  }
  for (const a of alertas) add({ id: `coerencia:${a.code}:${a.criterion}`, tipo: "coerencia", criterio: a.criterion ?? null, texto: `${a.code}: ${a.message}` });
  if (Array.isArray(method?.reviewBand)) {
    const [min, max] = method.reviewBand;
    for (const p of ["maturity", "alignment"]) {
      const v = notas?.[p];
      if (typeof v === "number" && v >= min && v <= max) add({ id: `revisao:${p}`, tipo: "revisao", criterio: null, texto: `${PILAR[p]} preliminar ${String(Math.round(v * 10) / 10).replace(".", ",")} na zona de revisão (${min} a ${max}): confirme os critérios do pilar.` });
    }
  }
  return out;
}

/** Valida um `meetingScript` do método: partes com id, título, minutos e códigos de critério sem repetição. */
export function roteiroValido(script, method) {
  if (script === undefined) return true;
  if (!Array.isArray(script) || script.length < 1 || script.length > 8) return false;
  const codigos = new Set((method?.criteria || []).map((c) => c.code));
  const usados = new Set();
  const ids = new Set();
  for (const p of script) {
    if (!p || typeof p !== "object" || typeof p.id !== "string" || !/^[a-z0-9-]{1,30}$/.test(p.id) || ids.has(p.id)) return false;
    ids.add(p.id);
    if (typeof p.titulo !== "string" || !p.titulo.trim() || p.titulo.length > 80) return false;
    if (!Number.isInteger(p.minutos) || p.minutos < 1 || p.minutos > 120) return false;
    if (p.conteudo !== undefined && (typeof p.conteudo !== "string" || p.conteudo.length > 300)) return false;
    if (!Array.isArray(p.criterios)) return false;
    for (const c of p.criterios) {
      if (!codigos.has(c) || usados.has(c)) return false;
      usados.add(c);
    }
  }
  return script.filter((p) => p.pontos === true).length <= 1;
}

/** Partes da reunião com os critérios do método (pergunta-chave e perguntas de apoio vêm do critério). */
export function roteiroDaReuniao(method) {
  const script = Array.isArray(method?.meetingScript) && roteiroValido(method.meetingScript, method) ? method.meetingScript : ROTEIRO_PADRAO;
  const porCodigo = new Map((method?.criteria || []).map((c) => [c.code, c]));
  const partes = script.map((p) => ({ ...p, pontos: p.pontos === true, criterios: p.criterios.map((c) => porCodigo.get(c)).filter(Boolean) }));
  return { partes, minutos: partes.reduce((t, p) => t + p.minutos, 0) };
}

/** Pontos ainda sem marca (confirmado ou ajustado). */
export const pontosPendentes = (pontos = [], marcas = {}) => pontos.filter((p) => !ESTADOS_PONTO.includes(marcas?.[p.id]));

/** Marcas válidas: só ids da lista e estados conhecidos. */
export function marcasValidas(marcas, pontos = []) {
  if (marcas === undefined) return true;
  if (!marcas || typeof marcas !== "object" || Array.isArray(marcas)) return false;
  const ids = new Set(pontos.map((p) => p.id));
  return Object.entries(marcas).every(([k, v]) => ids.has(k) && ESTADOS_PONTO.includes(v));
}
