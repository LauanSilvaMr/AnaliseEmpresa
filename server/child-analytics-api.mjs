import { childScoredVersionFilter, childUuid, childVersion } from "./child-payload.mjs";
import { insist } from "./domain.mjs";
import { transaction } from "./repository.mjs";
import { strategicCsv } from "../shared/intelligence-csv.mjs";

const instancePattern = /^[a-z0-9][a-z0-9_-]{0,39}$/;
const DAY = 86_400_000;
const filtersByParameter = {
  instancia: "instance", versao: "version", etapa: "stage", setor: "sector", porte: "size",
  origem: "origin", campanha: "campaign", dispositivo: "device", nivel: "level",
  oportunidade: "opportunityState", responsavel: "owner",
};
const metricLabels = {
  anonimos: "Visitas anônimas", identificados: "Visitantes identificados", pessoas: "Pessoas identificadas",
  sessoes: "Sessões com entrada", retornos: "Sessões de retorno", online: "Sessões online",
  iniciados: "Diagnósticos iniciados", concluidos: "Diagnósticos concluídos", incompletos: "Diagnósticos incompletos",
  taxa_conclusao: "Taxa de conclusão (%)", taxa_desistencia: "Taxa de desistência (%)",
  tempo_medio: "Tempo ativo médio (s)", tempo_mediano: "Tempo ativo mediano (s)", contatos: "Solicitações de contato", oportunidades: "Oportunidades identificadas",
};

function validDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const time = Date.parse(value + "T00:00:00-03:00");
  if (!Number.isFinite(time) || new Date(time).toISOString().slice(0, 10) !== value) return null;
  return time;
}

function visibleFilters(query) {
  const validators = {
    instance: (value) => instancePattern.test(value),
    version: (value) => childVersion.test(value),
    stage: (value) => /^[1-5]$/.test(value),
    sector: (value) => value.length <= 180 && !/[\x00-\x1f]/.test(value),
    size: (value) => value.length <= 80 && !/[\x00-\x1f]/.test(value),
    origin: (value) => /^[a-zA-Z0-9_.-]{1,60}$/.test(value),
    campaign: (value) => /^[a-zA-Z0-9_.-]{1,60}$/.test(value),
    device: (value) => ["celular", "computador"].includes(value),
    level: (value) => ["Inicial", "Em desenvolvimento", "Estruturada", "Avançada"].includes(value),
    opportunityState: (value) => ["IDENTIFIED","TRIAGE","CONTACT","ANALYSIS","CONVERTED","DISCARDED"].includes(value),
    owner: (value) => /^[A-Za-z0-9._@-]{1,200}$/.test(value),
  };
  const filters = {};
  for (const [name, key] of Object.entries(filtersByParameter)) {
    const value = query.get(name)?.trim();
    if (!value) continue;
    insist(validators[key](value), 400, "INVALID_CHILD_FILTER", "Confira os filtros da analítica.");
    filters[key] = value;
  }
  // Opportunities belong to scored diagnostics. This also excludes anonymous sessions from these filters.
  if ((filters.opportunityState || filters.owner) && !filters.version) filters.version = childScoredVersionFilter;
  return filters;
}

function period(query, currentTime) {
  const from = query.get("inicio");
  const until = query.get("fim");
  const end = until ? validDate(until) : currentTime;
  const since = from ? validDate(from) : end === null ? null : end - 7 * DAY;
  const exclusiveEnd = until && end !== null ? Math.min(end + DAY, currentTime) : end;
  insist(since !== null && exclusiveEnd !== null && exclusiveEnd > since &&
    since >= currentTime - 31 * DAY && exclusiveEnd - since <= 31 * DAY,
  400, "INVALID_CHILD_PERIOD", "Use um período de até 30 dias.");
  return {
    start: new Date(since).toISOString(),
    end: new Date(exclusiveEnd).toISOString(),
    previous: since - (exclusiveEnd - since) >= currentTime - 30 * DAY
      ? new Date(since - (exclusiveEnd - since)).toISOString() : null,
  };
}

function setting(name, fallback, min, max) {
  const raw = process.env[name];
  if (!raw) return fallback;
  const value = Number(raw);
  if (!Number.isSafeInteger(value) || value < min || value > max) throw Error("INVALID_CHILD_PRESENCE_SETTINGS");
  return value;
}

function cursor(value) {
  if (value === null) return [null, null, null];
  let parsed;
  try {
    if (!/^[A-Za-z0-9_-]{1,260}$/.test(value)) throw Error();
    parsed = JSON.parse(Buffer.from(value, "base64url").toString("utf8"));
  } catch {
    insist(false, 400, "INVALID_CHILD_CURSOR", "Atualize a lista de diagnósticos.");
  }
  insist(Array.isArray(parsed) && parsed.length === 3 && typeof parsed[0] === "string" &&
    Number.isFinite(Date.parse(parsed[0])) && typeof parsed[1] === "string" && instancePattern.test(parsed[1]) &&
    typeof parsed[2] === "string" && childUuid.test(parsed[2]), 400, "INVALID_CHILD_CURSOR", "Atualize a lista de diagnósticos.");
  return parsed;
}

function csv(report) {
  return strategicCsv(["Seção", "Item", "Indicador", "Valor"], [
    ...Object.entries(report.metricas).map(([key, value]) => ["Resumo", "", metricLabels[key], value]),
    ...report.funil.flatMap((stage) => [
      ["Funil", stage.etapa, "Entradas", stage.entradas],
      ["Funil", stage.etapa, "Conclusões", stage.conclusoes],
      ["Funil", stage.etapa, "Abandonos", stage.abandonos],
      ["Funil", stage.etapa, "Conversão (%)", stage.conversao],
      ["Funil", stage.etapa, "Média ativa (s)", stage.media],
      ["Funil", stage.etapa, "Mediana ativa (s)", stage.mediana],
    ]),
    ...report.origens.map(({ origem, sessoes }) => ["Origens", origem, "Sessões", sessoes]),
    ...report.picos.map(({ momento, sessoes }) => ["Evolução", momento, "Sessões", sessoes]),
    ...report.perguntas.flatMap(({ texto, versao, respondidas, em_branco_pct, media, mediana, trava }) => [
      ["Perguntas " + versao, texto, "Respondidas", respondidas],
      ["Perguntas " + versao, texto, "Em branco (%)", em_branco_pct],
      ["Perguntas " + versao, texto, "Média ativa (s)", media],
      ["Perguntas " + versao, texto, "Mediana ativa (s)", mediana],
      ["Perguntas " + versao, texto, "Possível trava", trava ? "Sim" : "Não"],
    ]),
  ]);
}

export async function handleChildAnalytics({ path, req, res, actor, reply, requestId }) {
  if (!path.startsWith("/api/filho/")) return false;
  const detail = /^\/api\/filho\/diagnosticos\/([^/]+)\/([^/]+)$/.exec(path);
  if (!detail && path !== "/api/filho/analitica") return false;
  insist(req.method === "GET", 405, "METHOD_NOT_ALLOWED", "Método não permitido.");
  if (detail) {
    const [, instance, person] = detail;
    insist(instancePattern.test(instance) && childUuid.test(person), 404, "NOT_FOUND", "Diagnóstico indisponível.");
    const data = await transaction(actor, async (client) =>
      (await client.query("SELECT captacao.child_diagnostic_detail($1,$2,$3) data", [instance, person, requestId])).rows[0].data
    );
    insist(data, 404, "NOT_FOUND", "Diagnóstico indisponível.");
    reply(res, 200, data);
    return true;
  }
  if (path !== "/api/filho/analitica") return false;
  const query = new URL(req.url, "http://localhost").searchParams;
  const filters = {
    ...visibleFilters(query),
    onlineSeconds: setting("ADTIS_CHILD_LIVE_SECONDS", 15, 5, 60),
    idleSeconds: setting("ADTIS_CHILD_IDLE_SECONDS", 120, 60, 600),
  };
  const times = period(query, Date.now());
  const format = query.get("formato");
  const pageSize = Number(query.get("limite") ?? 25);
  insist((format === null || format === "csv" || format === "ao-vivo") && Number.isSafeInteger(pageSize) && pageSize >= 1 && pageSize <= 100,
    400, "INVALID_CHILD_FILTER", "Confira os filtros da analítica.");
  const marker = cursor(query.get("cursor"));
  const args = [times.start, times.end, filters];
  const data = await transaction(actor, async (client) => {
    if (format === "ao-vivo") {
      const online = await client.query("SELECT captacao.child_live($1,$2,$3) data", args);
      return { ao_vivo: online.rows[0].data, janela_presenca: filters.onlineSeconds };
    }
    const load = async (values) =>
      (await client.query("SELECT captacao.child_analytics($1,$2,$3) data", values)).rows[0].data;
    const report = await load(args);
    const opportunities = (await client.query("SELECT captacao.child_opportunity_rollup($1,$2,$3) data", args)).rows[0].data;
    report.metricas.oportunidades = Object.values(opportunities).reduce((sum, count) => sum + count, 0);
    report.oportunidades = opportunities;
    if (format === "csv") {
      await client.query("SELECT identity.record_api_event('CHILD_ANALYTICS_EXPORTED','CHILD_ANALYTICS',$1)", [requestId]);
      return { csv: csv(report), filename: "adtis-analitica-do-sistema-filho.csv" };
    }
    const page = (await client.query("SELECT captacao.child_diagnostic_page($1,$2,$3,$4,$5,$6,$7) data",
      [...args, ...marker, pageSize + 1])).rows[0].data;
    const items = page.slice(0, pageSize);
    const last = items.at(-1);
    const previous = times.previous ? await load([times.previous, times.start, filters]) : null;
    return {
      ...report,
      janela_presenca: filters.onlineSeconds,
      janela_abandono: filters.idleSeconds,
      periodo: { inicio: times.start, fim: times.end, anterior: times.previous },
      comparacao: previous ? { metricas: previous.metricas, funil: previous.funil } : null,
      diagnosticos: {
        items, nextCursor: page.length > pageSize ?
          Buffer.from(JSON.stringify([last.atualizado_em, last.instancia, last.id])).toString("base64url") : null,
      },
    };
  });
  reply(res, 200, data);
  return true;
}
