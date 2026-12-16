/**
 * Prazos por etapa e fila do dia (item 4.2). Regra escrita e versionada, sem IA.
 *
 * - Dias úteis: segunda a sexta, menos os feriados nacionais de data fixa (Lei 662/1949, Lei 6.802/1980 e
 *   Lei 14.759/2023). Feriados móveis (Carnaval, Sexta-feira Santa, Corpus Christi) e locais não entram:
 *   o prazo é uma referência de gestão, não prazo legal.
 * - Prazos padrão (dias úteis, 5.6 · fluxo enxuto): Dados 3, N1 5, N2 10 (agenda + N2a), publicação 3
 *   (revisão até a publicação). Contam da entrada no grupo de etapas. Com N2b marcada, o prazo da N2 ganha
 *   +5 dias úteis, com o motivo registrado.
 * - Cada análise guarda o prazo com que entrou (`data.prazos` do fluxo): mudanças de padrão ou edições do
 *   Superadmin valem para quem entrar depois. Fluxos sem esse registro entraram antes da 2026.12.2 e seguem
 *   a configuração anterior (`anterior` em adtis.stage_sla_config, gravada pela migração 112).
 * - Status: "atrasada" (passou do vencimento), "vence-hoje", "vence-em-breve" (até 2 dias úteis) e "no-prazo".
 * - Fila: ordena por vencimento, depois trilha provável (Converter, Desenvolver, Conectar, Nutrir) e depois
 *   prioridade (alta, média, baixa).
 */
export const PRAZOS_VERSAO = "2026.12.2";

export const PRAZOS_PADRAO = Object.freeze({ versao: 2, dias: Object.freeze({ DADOS: 3, N1: 5, N2: 10, PUBLICACAO: 3 }) });
/** Padrões anteriores à 2026.12.2 (referência; os fluxos antigos usam o `anterior` gravado no banco). */
export const PRAZOS_ANTERIORES = Object.freeze({ versao: 1, dias: Object.freeze({ DADOS: 5, N1: 10, N2: 15, PUBLICACAO: 5 }) });
/** 5.6 · Acréscimo ao prazo da N2 quando há N2b. */
export const ACRESCIMO_N2B = 5;
export const MOTIVO_ACRESCIMO_N2B = "N2b marcada: +5 dias úteis no prazo da N2.";

/** Etapa do fluxo (1 a 8) → grupo de prazo. A etapa 8 (publicado) não tem prazo. */
export const GRUPO_DA_ETAPA = Object.freeze({ 1: "DADOS", 2: "N1", 3: "N2", 4: "N2", 5: "PUBLICACAO", 6: "PUBLICACAO", 7: "PUBLICACAO" });
export const PRIMEIRA_ETAPA_DO_GRUPO = Object.freeze({ DADOS: 1, N1: 2, N2: 3, PUBLICACAO: 5 });

/** Feriados nacionais de data fixa (MM-DD). */
export const FERIADOS_FIXOS = Object.freeze(["01-01", "04-21", "05-01", "09-07", "10-12", "11-02", "11-15", "11-20", "12-25"]);
export const AVISO_DIAS = 2;

// Datas como dia civil em UTC (AAAA-MM-DD), para o cálculo não depender do fuso do servidor.
const dia = (d) => {
  const x = typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d) ? new Date(d + "T00:00:00Z") : new Date(d);
  if (!Number.isFinite(x.getTime())) throw new TypeError("Data inválida.");
  return new Date(Date.UTC(x.getUTCFullYear(), x.getUTCMonth(), x.getUTCDate()));
};
export const isoDia = (d) => dia(d).toISOString().slice(0, 10);

export function diaUtil(d) {
  const x = dia(d);
  const semana = x.getUTCDay();
  return semana !== 0 && semana !== 6 && !FERIADOS_FIXOS.includes(isoDia(x).slice(5));
}

/** Data após somar `n` dias úteis a `inicio` (o próprio dia de início não conta). */
export function somarDiasUteis(inicio, n) {
  const x = dia(inicio);
  for (let resta = n; resta > 0; ) {
    x.setUTCDate(x.getUTCDate() + 1);
    if (diaUtil(x)) resta--;
  }
  return isoDia(x);
}

/** Dias úteis de `de` (exclusive) até `ate` (inclusive); negativo se `ate` vier antes. */
export function diasUteisEntre(de, ate) {
  const a = dia(de), b = dia(ate);
  if (b.getTime() === a.getTime()) return 0;
  const sinal = b > a ? 1 : -1;
  const x = new Date(a);
  let n = 0;
  while (x.getTime() !== b.getTime()) {
    x.setUTCDate(x.getUTCDate() + sinal);
    if (diaUtil(x)) n++;
  }
  return n * sinal;
}

/**
 * Prazo de quem está na etapa `etapa` desde `entrada`.
 * → `{ grupo, prazoDias, vence, diasRestantes, status }` ou null (etapa sem prazo).
 */
export function statusPrazo({ etapa, entrada, n2b = false }, hoje, prazos = PRAZOS_PADRAO) {
  const grupo = GRUPO_DA_ETAPA[etapa];
  if (!grupo || !entrada) return null;
  const acrescimo = grupo === "N2" && n2b ? ACRESCIMO_N2B : 0;
  const prazoDias = prazos.dias[grupo] + acrescimo;
  const vence = somarDiasUteis(entrada, prazoDias);
  const diasRestantes = diasUteisEntre(hoje, vence);
  const status = isoDia(hoje) > vence ? "atrasada" : isoDia(hoje) === vence ? "vence-hoje" : diasRestantes <= AVISO_DIAS ? "vence-em-breve" : "no-prazo";
  return { grupo, prazoDias, vence, diasRestantes, status, versao: PRAZOS_VERSAO, ...(acrescimo ? { acrescimo, motivo: MOTIVO_ACRESCIMO_N2B } : {}) };
}

/**
 * Configuração de prazos de uma análise: a gravada na entrada (`data.prazos`); sem ela (entrou antes da
 * 2026.12.2), a configuração anterior gravada no banco (`config.anterior`), se houver; senão, a vigente.
 */
export function prazosDoFluxo(prazosGravados, config = PRAZOS_PADRAO) {
  for (const c of [prazosGravados, config?.anterior]) {
    if (!c) continue;
    try { return validarPrazos(c); } catch { /* registro inválido: tenta o próximo */ }
  }
  return config;
}

const ORDEM_TRILHA = ["converter", "desenvolver", "conectar", "nutrir"];
const ORDEM_PRIORIDADE = ["alta", "media", "baixa"];
const chave = (v) => String(v ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
const pos = (lista, v) => {
  const i = lista.indexOf(chave(v));
  return i < 0 ? lista.length : i;
};

/**
 * "Minha fila": itens `{ id, etapa, entrada, trilhaProvavel?, prioridade?, evidenciasAConferir? }`.
 * Devolve os itens com `prazo` e a ordem: vencimento, trilha provável e prioridade (sem prazo vai para o fim).
 */
export function ordenarFila(itens, hoje, prazos = PRAZOS_PADRAO) {
  return itens
    // 5.6 · `config` (opcional) é o prazo com que o item entrou; `n2b` soma o acréscimo da N2.
    .map((i) => ({ ...i, prazo: statusPrazo(i, hoje, i.config ?? prazos) }))
    .sort(
      (a, b) =>
        (a.prazo?.vence ?? "9999-12-31").localeCompare(b.prazo?.vence ?? "9999-12-31") ||
        pos(ORDEM_TRILHA, a.trilhaProvavel) - pos(ORDEM_TRILHA, b.trilhaProvavel) ||
        pos(ORDEM_PRIORIDADE, a.prioridade) - pos(ORDEM_PRIORIDADE, b.prioridade) ||
        String(a.id).localeCompare(String(b.id)),
    );
}

/** Resumo da fila do dia: vence hoje, atrasadas, vencendo em breve e evidências a conferir. */
export function resumoFila(fila) {
  const de = (s) => fila.filter((i) => i.prazo?.status === s);
  return {
    venceHoje: de("vence-hoje"),
    atrasadas: de("atrasada"),
    venceEmBreve: de("vence-em-breve"),
    evidenciasAConferir: fila.filter((i) => (i.evidenciasAConferir ?? 0) > 0),
  };
}

/** Valida uma configuração de prazos (para quando o Superadmin editar). */
export function validarPrazos(cfg) {
  const grupos = Object.keys(PRAZOS_PADRAO.dias);
  if (!cfg || typeof cfg !== "object" || !Number.isInteger(cfg.versao) || cfg.versao < 1) throw new TypeError("Versão de prazos inválida.");
  if (!cfg.dias || Object.keys(cfg.dias).sort().join() !== [...grupos].sort().join()) throw new TypeError("Informe os prazos de Dados, N1, N2 e publicação.");
  for (const g of grupos) if (!Number.isInteger(cfg.dias[g]) || cfg.dias[g] < 1 || cfg.dias[g] > 120) throw new TypeError(`Prazo de ${g} deve ficar entre 1 e 120 dias úteis.`);
  return { versao: cfg.versao, dias: { ...cfg.dias } };
}

/**
 * Entrada no grupo de prazo a partir do registro do fluxo (adtis.analysis_flow): `stageLog[n]` guarda quando
 * a etapa n foi concluída, então a entrada no grupo é a conclusão da etapa anterior ao grupo; na etapa 1
 * (ou sem registro) vale a criação do fluxo.
 */
export function entradaNaEtapa(etapa, stageLog, criadoEm) {
  const grupo = GRUPO_DA_ETAPA[etapa];
  if (!grupo) return null;
  const anterior = PRIMEIRA_ETAPA_DO_GRUPO[grupo] - 1;
  return (anterior >= 1 && stageLog?.[anterior]) || criadoEm || null;
}

/** Contagem por status do prazo para linhas `{ stage, stage_log, created_at }` do fluxo. */
export function contarPrazos(linhas, hoje, prazos = PRAZOS_PADRAO) {
  const total = { atrasada: 0, "vence-hoje": 0, "vence-em-breve": 0, "no-prazo": 0 };
  for (const l of linhas) {
    const entrada = entradaNaEtapa(Number(l.stage), l.stage_log, l.created_at);
    // 5.6 · Cada linha usa o prazo com que entrou (ou o anterior) e o acréscimo da N2b.
    const cfg = l.prazos !== undefined || prazos?.anterior ? prazosDoFluxo(l.prazos, prazos) : prazos;
    const p = entrada ? statusPrazo({ etapa: Number(l.stage), entrada, n2b: l.n2b === true }, hoje, cfg) : null;
    if (p) total[p.status]++;
  }
  return total;
}
