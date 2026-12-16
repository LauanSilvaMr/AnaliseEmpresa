/**
 * Acompanhamento do resultado e painel de equidade (item 2.7, versão 2026.12.2). Só contagens, sem modelo
 * estatístico e sem IA.
 *
 * Marcos depois da avaliação: piloto, registro, contrato, investimento e admissão, com data e fonte. Vêm da
 * equipe (lançados na Central) ou do radar (evidência pública CONFIRMADA: ANVISA → registro, PNCP → contrato).
 * O cruzamento conta, por trilha DISEC publicada, quantas empresas tiveram ao menos um marco em até 6 e 12 meses
 * depois da publicação (só entram empresas cuja janela já terminou). O painel de equidade mostra a distribuição de
 * notas e trilhas por vertical, município e porte. Grupos com menos de 5 empresas aparecem como "menos de 5".
 */
import { GRUPO_MINIMO, MENOS_DE_5 } from "./motivos-saida.mjs";
import { somarMeses } from "./disec-validade.mjs";

export const ACOMPANHAMENTO_VERSAO = "2026.12.2";
export const TIPOS_MARCO = Object.freeze({
  PILOTO: "Piloto",
  REGISTRO: "Registro",
  CONTRATO: "Contrato",
  INVESTIMENTO: "Investimento",
  ADMISSAO: "Admissão",
});
export const MARCO_DO_RADAR = Object.freeze({ ANVISA: "REGISTRO", INPI: "REGISTRO", PNCP: "CONTRATO" });
export const TRILHAS = Object.freeze(["Converter", "Desenvolver", "Conectar", "Nutrir"]);
const JANELAS = [6, 12];

const ms = (v) => (typeof v === "number" ? v : Date.parse(v));
/** Aplica a supressão: abaixo de 5 vira { total: null, rotulo: "menos de 5" }. */
export const suprimir = (n) => (n >= GRUPO_MINIMO ? { total: n, rotulo: String(n) } : { total: null, rotulo: MENOS_DE_5 });

/**
 * Cruzamento trilha × marcos. `publicadas`: [{ startupId, trilha, publicadaEm }]; `marcos`: [{ startupId, tipo, data }].
 * Para cada trilha e janela (6 e 12 meses): empresas com a janela completa e quantas tiveram marco nela.
 */
export function cruzarTrilhaMarcos({ publicadas, marcos, agora = Date.now() }) {
  const hoje = ms(agora);
  const porEmpresa = new Map();
  for (const m of marcos || []) {
    if (!TIPOS_MARCO[m?.tipo] || !Number.isFinite(ms(m.data))) continue;
    if (!porEmpresa.has(m.startupId)) porEmpresa.set(m.startupId, []);
    porEmpresa.get(m.startupId).push(ms(m.data));
  }
  return TRILHAS.map((trilha) => {
    const grupo = (publicadas || []).filter((p) => p.trilha === trilha && Number.isFinite(ms(p.publicadaEm)));
    const janelas = Object.fromEntries(
      JANELAS.map((meses) => {
        const completas = grupo.filter((p) => ms(somarMeses(p.publicadaEm, meses)) <= hoje);
        const comMarco = completas.filter((p) => {
          const ini = ms(p.publicadaEm), fim = ms(somarMeses(p.publicadaEm, meses));
          return (porEmpresa.get(p.startupId) || []).some((d) => d > ini && d <= fim);
        });
        const elegiveis = suprimir(completas.length);
        return [`meses${meses}`, { elegiveis, comMarco: elegiveis.total === null ? { total: null, rotulo: MENOS_DE_5 } : suprimir(comMarco.length) }];
      }),
    );
    return { trilha, empresas: suprimir(grupo.length), ...janelas };
  });
}

/**
 * Painel de equidade. `linhas`: [{ vertical, municipio, porte, nota, trilha }] (uma por empresa com trilha
 * publicada). Para cada dimensão, grupos com total, nota média e contagem por trilha; abaixo de 5, só "menos de 5".
 */
export function painelEquidade(linhas) {
  const dimensao = (campo) => {
    const grupos = new Map();
    for (const l of linhas || []) {
      const k = (typeof l[campo] === "string" && l[campo].trim()) || "Não informado";
      if (!grupos.has(k)) grupos.set(k, []);
      grupos.get(k).push(l);
    }
    return [...grupos.entries()]
      .map(([grupo, ls]) => {
        if (ls.length < GRUPO_MINIMO) return { grupo, total: null, rotulo: MENOS_DE_5, notaMedia: null, porTrilha: null };
        const notas = ls.map((l) => l.nota).filter((n) => typeof n === "number");
        return {
          grupo,
          total: ls.length,
          rotulo: String(ls.length),
          notaMedia: notas.length ? Math.round((notas.reduce((s, n) => s + n, 0) / notas.length) * 10) / 10 : null,
          porTrilha: Object.fromEntries(TRILHAS.map((t) => [t, ls.filter((l) => l.trilha === t).length])),
        };
      })
      .sort((a, b) => (b.total ?? -1) - (a.total ?? -1) || a.grupo.localeCompare(b.grupo));
  };
  return { versao: ACOMPANHAMENTO_VERSAO, vertical: dimensao("vertical"), municipio: dimensao("municipio"), porte: dimensao("porte") };
}

/** Valida um marco lançado pela equipe: tipo da lista, data AAAA-MM-DD não futura e fonte curta (sem dados pessoais). */
export function validarMarco(m, agora = Date.now()) {
  const erro = (msg) => Object.assign(new Error(msg), { code: "INVALID_MILESTONE" });
  if (!m || typeof m !== "object") throw erro("Informe o marco.");
  if (!TIPOS_MARCO[m.kind]) throw erro(`Tipo de marco: ${Object.values(TIPOS_MARCO).join(", ")}.`);
  if (typeof m.occurredOn !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(m.occurredOn) || new Date(m.occurredOn).toISOString().slice(0, 10) !== m.occurredOn)
    throw erro("Data do marco inválida (AAAA-MM-DD).");
  if (Date.parse(m.occurredOn) > ms(agora)) throw erro("A data do marco não pode estar no futuro.");
  const fonte = typeof m.source === "string" ? m.source.trim() : "";
  if (fonte.length < 3 || fonte.length > 500) throw erro("Informe a fonte do marco (link ou documento), de 3 a 500 caracteres.");
  return { kind: m.kind, occurredOn: m.occurredOn, source: fonte };
}
