/**
 * Regras do fluxo da Central de Análises (Dados → N1 → Agenda → N2 · DISEC → Revisão → Validação →
 * Confirmação → Publicação), compartilhadas entre o servidor (server/analysis-flow-api.mjs) e a tela
 * React (frontend/src/features/analyses). Funções puras: sem rede, sem banco, sem DOM.
 *
 * A nota oficial e a regra de aprovação continuam as do método DISEC (shared/disec-method.mjs).
 * Coleta e notas dos participantes são registros da reunião, exibidos no painel.
 */
import { SETORES_ADTIS, segmentosDoSetor } from "./setores-adtis.mjs";

export const FLOW_STAGE_MIN = 1;
export const FLOW_STAGE_MAX = 8;

export const SITUACOES = ["Ativa", "Suspensa", "Inapta", "Baixada", "Nula"];
export const VERTICAIS = ["V1", "V2", "V3", "V4", "V5", "V6"];
/** Dados da metodologia DISEC Meta 4: porte, natureza jurídica, município/UF e confirmação LGPD. */
export const PORTES = ["MEI", "Microempresa (ME)", "Empresa de pequeno porte (EPP)", "Média", "Grande"];
export const UFS = ["AC", "AL", "AP", "AM", "BA", "CE", "DF", "ES", "GO", "MA", "MT", "MS", "MG", "PA", "PB", "PR", "PE", "PI", "RJ", "RN", "RS", "RO", "RR", "SC", "SP", "SE", "TO"];
export const LGPD_CONFIRMADO = "sim";

/** Campos da etapa Dados. r = obrigatório. */
export const CAMPOS = [
  { k: "cnpj", r: true, t: "cnpj" },
  { k: "nome", r: true },
  { k: "responsavel", r: true },
  { k: "data_dados", r: true, t: "date" },
  { k: "razao", r: true },
  { k: "contato", r: true },
  { k: "contato_obs", r: false },
  { k: "doc", r: true },
  { k: "data_abertura", r: true, t: "date" },
  { k: "situacao", r: true, t: "sel" },
  { k: "score", r: false, t: "num" }, // fora da tela de Dados; mantido para ler análises antigas
  { k: "just", r: true, t: "area" },
  { k: "setor", r: true, t: "sel" },
  { k: "segmento", r: true, t: "sel" }, // segmento da empresa no setor (shared/setores-adtis.mjs), não o CNAE
  { k: "vert1", r: false, t: "vert" }, // a vertical é avaliada na N1 (B1); mantida para ler registros antigos
  { k: "vert2", r: false, t: "sel" },
  { k: "cep", r: true, t: "cep" },
  { k: "endereco", r: true },
  { k: "porte", r: true, t: "sel" },
  { k: "natureza", r: true },
  { k: "municipio", r: true },
  { k: "uf", r: true, t: "sel" },
  { k: "lgpd", r: true, t: "lgpd" }, // confirmação de que a empresa conhece e aceita o tratamento dos dados (LGPD)
];
export const CHAVES_CAMPOS = CAMPOS.map((c) => c.k);

function dataValida(v, hoje) {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(v);
  if (!m) return false;
  const t = new Date(+m[3], +m[2] - 1, +m[1]);
  return t.getDate() === +m[1] && t.getMonth() === +m[2] - 1 && +m[3] >= 1900 && t <= hoje;
}

/**
 * Justificativa dos Dados: motivo escolhido em lista + complemento quando o motivo pede, ou texto livre com
 * palavras de verdade (ao menos 2 palavras com vogal, 10 caracteres e 4 letras diferentes). Barra textos como
 * "dfsfsdfsfsf". Formato gravado: "<motivo>." ou "<motivo>: <complemento>".
 */
export const MOTIVOS_JUSTIFICATIVA = Object.freeze([
  Object.freeze({ id: "receita", texto: "Dados conferidos na Receita", complemento: false }),
  Object.freeze({ id: "divergencia", texto: "Divergência corrigida", complemento: true }),
  Object.freeze({ id: "startup", texto: "Dado informado pela startup, sem fonte pública", complemento: false }),
  Object.freeze({ id: "outro", texto: "Outro motivo", complemento: true }),
]);
/** Texto com palavras reais (não um amontoado de letras). */
export function textoComPalavras(t, minPalavras = 2) {
  const v = String(t ?? "").trim();
  const palavras = v.split(/\s+/).filter((w) => /[a-zà-ú]{2,}/i.test(w) && /[aeiouáéíóúâêôãõà]/i.test(w));
  const letras = new Set(v.toLowerCase().replace(/[^a-zà-ú]/g, ""));
  return v.length >= 10 && palavras.length >= minPalavras && letras.size >= 4;
}
/** Separa a justificativa gravada em motivo da lista (se houver) e complemento. */
export function lerJustificativa(v) {
  const t = String(v ?? "").trim();
  const m = MOTIVOS_JUSTIFICATIVA.find((x) => t === x.texto + "." || t.startsWith(x.texto + ":"));
  return m ? { motivo: m.id, complemento: t.startsWith(m.texto + ":") ? t.slice(m.texto.length + 1).trim() : "" } : { motivo: "", complemento: t };
}
export function justificativaValida(v) {
  const { motivo, complemento } = lerJustificativa(v);
  const m = MOTIVOS_JUSTIFICATIVA.find((x) => x.id === motivo);
  if (m) return !m.complemento || textoComPalavras(complemento);
  return textoComPalavras(complemento);
}

/** Por que o campo está inválido, em uma frase (null se válido). Mostrado ao lado do campo e no rodapé. */
export function motivoInvalido(k, valor, todos = {}, hoje = new Date()) {
  if (campoValido(k, valor, todos, hoje)) return null;
  const v = String(valor ?? "").trim();
  const f = CAMPOS.find((x) => x.k === k);
  if (!v) return f?.r ? "Campo obrigatório." : null;
  if (k === "cnpj") return "CNPJ precisa de 14 dígitos.";
  if (k === "cep") return "CEP precisa de 8 dígitos.";
  if (k === "contato") return "Informe um e-mail ou um telefone com DDD.";
  if (k === "data_abertura" || k === "data_dados") {
    const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(v);
    if (!m) return "Use o formato dd/mm/aaaa.";
    const t = new Date(+m[3], +m[2] - 1, +m[1]);
    if (t.getDate() !== +m[1] || t.getMonth() !== +m[2] - 1) return "Data inexistente.";
    const d = (x) => String(x).padStart(2, "0");
    if (t > hoje) return `Data no futuro: use até ${d(hoje.getDate())}/${d(hoje.getMonth() + 1)}/${hoje.getFullYear()}.`;
    return "Data inválida.";
  }
  if (k === "just") {
    const { motivo } = lerJustificativa(v);
    return motivo ? "Complete o motivo com uma frase (o que foi corrigido ou por quê)." : "Escolha um motivo ou escreva uma frase com palavras (ex.: o que foi conferido e onde).";
  }
  if (k === "doc") return "Pelo menos 3 caracteres.";
  if (k === "endereco") return "Endereço incompleto.";
  if (k === "segmento") return "Escolha um segmento do setor marcado.";
  if (k === "vert2") return "A secundária não pode ser igual à primária.";
  return "Escolha uma opção da lista.";
}

/** Valida um campo de Dados. Vazio só é válido quando o campo é opcional. */
export function campoValido(k, valor, todos = {}, hoje = new Date()) {
  const v = String(valor ?? "").trim();
  const f = CAMPOS.find((x) => x.k === k);
  if (!f) return false;
  if (!v) return !f.r;
  if (k === "cnpj") return v.replace(/\D/g, "").length === 14;
  if (k === "cep") return v.replace(/\D/g, "").length === 8;
  if (k === "contato") return /^\S+@\S+\.\S+$/.test(v) || v.replace(/\D/g, "").length >= 10;
  if (k === "data_abertura" || k === "data_dados") return dataValida(v, hoje);
  if (k === "score") return /^\d{1,3}$/.test(v) && +v >= 0 && +v <= 100;
  if (k === "just") return justificativaValida(v);
  if (k === "doc") return v.length >= 3;
  if (k === "endereco") return v.length >= 5;
  if (k === "situacao") return SITUACOES.includes(v);
  if (k === "setor") return SETORES_ADTIS.includes(v);
  if (k === "segmento") return segmentosDoSetor(String(todos.setor ?? "")).includes(v);
  if (k === "vert1") return VERTICAIS.includes(v);
  if (k === "vert2") return VERTICAIS.includes(v) && v !== String(todos.vert1 ?? "");
  if (k === "porte") return PORTES.includes(v);
  if (k === "uf") return UFS.includes(v);
  if (k === "lgpd") return v === LGPD_CONFIRMADO;
  return v.length >= 2;
}

/**
 * Situação da conferência: campos recebidos da origem precisam de "Conferido"; os demais obrigatórios
 * precisam estar preenchidos. Concluir exige tudo conferido e nenhum campo inválido.
 */
export function progressoDados(campos = {}, recebidos = [], conferidos = [], hoje = new Date()) {
  let feitos = 0, total = 0, invalidos = 0, tudoValido = true;
  for (const f of CAMPOS) {
    const v = String(campos[f.k] ?? "").trim();
    const ok = campoValido(f.k, v, campos, hoje);
    if (!ok) tudoValido = false;
    if (v && !ok) invalidos++;
    if (recebidos.includes(f.k)) {
      total++;
      if (conferidos.includes(f.k) && ok) feitos++;
    } else if (f.r) {
      total++;
      if (v && ok) feitos++;
    }
  }
  const conferidosOk = recebidos.every((k) => conferidos.includes(k));
  return {
    feitos,
    total,
    pct: total ? Math.round((feitos / total) * 100) : 100,
    invalidos,
    conferidos: conferidos.filter((k) => recebidos.includes(k)).length,
    aConferir: recebidos.length,
    concluivel: conferidosOk && tudoValido,
  };
}

/** Itens da coleta da N2: chave, rótulo, pontos. Somam 100. */
export const COLETA = [
  ["pitch", "Apresentação / pitch", 10],
  ["plano", "Plano de negócio", 20],
  ["fin", "Dados financeiros", 24],
  ["equipe", "Estrutura da equipe", 16],
  ["tec", "Documentação técnica e regulatória", 20],
  ["traca", "Evidências de tração (clientes e contratos)", 10],
];
/** Marcações de qualidade da coleta e o desconto (%) de cada uma. */
export const COLETA_MARCAS = [
  ["Conteúdo bom", 0],
  ["Leve", 5],
  ["Moderado", 10],
  ["Médio", 15],
  ["Incompleto", 20],
  ["Falta evidência", 20],
  ["Raso", 25],
];
export const COLETA_ESTADOS = ["ok", "pa", "no"];

export function descontoColeta(item = {}) {
  return Math.min(100, (item.tags || []).reduce((a, t) => a + (COLETA_MARCAS.find((x) => x[0] === t)?.[1] ?? 0), 0));
}
export function pontosItemColeta(coleta = {}, k, peso) {
  const c = coleta[k] || {};
  const base = c.st === "ok" ? peso : c.st === "pa" ? peso / 2 : 0;
  return Math.round(((base * (100 - descontoColeta(c))) / 100) * 10) / 10;
}
export function totalColeta(coleta = {}) {
  return Math.round(COLETA.reduce((a, [k, , w]) => a + pontosItemColeta(coleta, k, w), 0) * 10) / 10;
}
export function coletaCompleta(coleta = {}) {
  return COLETA.every(([k]) => COLETA_ESTADOS.includes(coleta[k]?.st));
}

/** Notas dos participantes (0–10). */
export function notaParticipante(n2, id) {
  const v = n2?.notas?.[id];
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}
export function mediaParticipantes(n2) {
  const a = (n2?.convidados || []).map((c) => notaParticipante(n2, c)).filter((v) => v != null);
  return a.length ? a.reduce((x, y) => x + y, 0) / a.length : null;
}
export function participantesCompletos(n2) {
  const c = n2?.convidados || [];
  return c.length > 0 && c.every((id) => notaParticipante(n2, id) != null);
}
export function totalParticipantes(n2) {
  return participantesCompletos(n2) ? Math.round(mediaParticipantes(n2) * 10) : null;
}

/** Horários "hh:mm" → minutos do dia; duração entre dois horários. */
export function minutosDoDia(t) {
  const m = /^(\d{2}):(\d{2})$/.exec(t || "");
  return m && +m[1] < 24 && +m[2] < 60 ? +m[1] * 60 + +m[2] : null;
}
export function duracaoMin(a, b) {
  const x = minutosDoDia(a), y = minutosDoDia(b);
  return x == null || y == null ? null : y - x;
}
export function formatarDuracao(m) {
  if (m == null) return "—";
  if (m < 0) return "inválido";
  return m < 60 ? m + " min" : Math.floor(m / 60) + "h" + String(m % 60).padStart(2, "0");
}

/** Blocos de Revisão (7) e de Validação (9), cada um "ok" ou "aj" (ajuste exige comentário). */
export const BLOCOS_REVISAO = 7;
export const BLOCOS_VALIDACAO = 9;
export function blocoOk(b) {
  return !!b && (b.st === "ok" || (b.st === "aj" && String(b.obs || "").trim().length >= 3));
}
export function blocosCompletos(blocos = {}, n) {
  return Array.from({ length: n }, (_, i) => i).every((i) => blocoOk(blocos[i]));
}

/** A N2 só é liberada 1 hora antes da reunião (horário de Fortaleza, UTC−3, sem horário de verão). */
export function liberacaoN2(reuniao) {
  if (!reuniao || !/^\d{4}-\d{2}-\d{2}$/.test(reuniao.data) || minutosDoDia(reuniao.hora) == null) return null;
  return new Date(`${reuniao.data}T${reuniao.hora}:00-03:00`).getTime() - 3600_000;
}

/**
 * Etapa de partida de uma análise que ainda não tem registro de fluxo, a partir do estado oficial.
 * Análises antigas em auditoria já estão na avaliação DISEC (N2).
 */
export function etapaInicial(estado, publicada = false) {
  if (publicada || estado === "PUBLICADA") return 8;
  return { EM_TRIAGEM: 1, REPROVADA_TRIAGEM: 2, EM_AUDITORIA: 4, EM_REVISAO: 5, CONCLUIDA: 7 }[estado] ?? 1;
}

/** Permissão exigida por ação do fluxo (contrato de autorização da rota e tela). */
export const FLOW_ACTIONS = {
  analistas: "role.grant",
  dados: "evaluation.triage",
  n1: "evaluation.triage",
  // N1 · questionário de pesquisa de mesa (TRL + nossa metodologia + prontidão), sem reunião.
  n1q: "evaluation.triage",
  pesquisa: "evaluation.triage",
  entrevista: "evaluation.disec.edit",
  "vincular-pesquisa": "evaluation.disec.edit",
  agenda: "evaluation.triage",
  // Metodologia completa: opinião da startup sobre a reunião (duas perguntas rápidas, registrada pelo analista).
  "revisar-sancao": "superadmin.manage",
  opiniao: "evaluation.triage",
  // Metodologia completa: até três provas de alinhamento enviadas pela startup, registradas na Agenda.
  provas: "evaluation.triage",
  "iniciar-n2": "evaluation.disec.edit",
  n2: "evaluation.disec.edit",
  // 5.4 · N2b condicional: cálculo dos gatilhos ao fim da N2a e dispensa/pedido/registro da N2b.
  n2a: "evaluation.disec.edit",
  n2b: "evaluation.disec.edit",
  revisao: "evaluation.review",
  validacao: "evaluation.review",
  confirmar: "evaluation.approve",
  "nao-publicar": "evaluation.approve",
};
