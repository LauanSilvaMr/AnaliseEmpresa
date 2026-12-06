import { opportunityStates, renderChildOpportunity } from "./child-opportunities.js";

const endpoint = "/api/filho/analitica";
const stages = ["Sobre a organização", "Organização e gestão", "Solução e operação", "Público e finanças", "Resultado"];
const metricLabels = {
  anonimos: "Visitas anônimas", identificados: "Visitantes identificados", pessoas: "Pessoas identificadas",
  sessoes: "Sessões com entrada", retornos: "Sessões de retorno", online: "Sessões online",
  iniciados: "Diagnósticos iniciados", concluidos: "Diagnósticos concluídos", incompletos: "Diagnósticos incompletos",
  taxa_conclusao: "Taxa de conclusão (%)", taxa_desistencia: "Taxa de desistência (%)",
  tempo_medio: "Tempo ativo médio (s)", tempo_mediano: "Tempo ativo mediano (s)", contatos: "Solicitações de contato", oportunidades: "Oportunidades identificadas",
};
const number = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 });
const date = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Fortaleza" });
const show = (value) => value == null ? "—" : typeof value === "number" ? number.format(value) : String(value);
const when = (value) => value && Number.isFinite(Date.parse(value)) ? date.format(new Date(value)) : "—";

export async function renderChildAnalytics({ api, panel, node, label, button, can, isCurrent, signal }) {
  const root = panel("Inteligência analítica do Diagnóstico Empresarial");
  const filters = node("form");
  const grid = node("div", undefined, "field-grid");
  const current = node("div");
  const feedback = node("p");
  feedback.setAttribute("role", "status");
  let params = new URLSearchParams();
  let reportGeneration = 0;
  let pollTimer;
  const stopPolling = () => { clearTimeout(pollTimer); pollTimer = undefined; };
  signal?.addEventListener('abort', stopPolling, { once: true });
  function filter(key, title, type, options) {
    const control = node(options ? "select" : "input");
    control.name = key;
    if (options) {
      const all = node("option", "Todos");
      all.value = "";
      control.append(all);
      for (const [code, name] of options) {
        const option = node("option", name);
        option.value = code;
        control.append(option);
      }
    } else {
      control.type = type;
      if (type === "text") control.maxLength = 180;
    }
    grid.append(label(title, control));
  }

  for (const [key, title, type] of [
    ["inicio", "De", "date"], ["fim", "Até", "date"], ["instancia", "Instância", "text"],
    ["versao", "Versão do formulário", "text"], ["setor", "Setor", "text"], ["porte", "Porte", "text"],
    ["origem", "Origem do acesso", "text"], ["campanha", "Campanha", "text"],
    ["responsavel", "Identificador do responsável", "text"],
  ]) filter(key, title, type);
  filter("etapa", "Etapa concluída", null, stages.map((stage, index) => [index + 1, stage]));
  filter("dispositivo", "Dispositivo", null, [["computador","Computador"],["celular","Celular"]]);
  filter("oportunidade", "Estado da oportunidade", null, Object.entries(opportunityStates));
  filter("nivel", "Nível de diagnóstico", null,
    ["Inicial", "Em desenvolvimento", "Estruturada", "Avançada"].map(value => [value, value]));

  const controls = node("div", undefined, "row");
  const submit = node("button", "Aplicar filtros");
  submit.type = "submit";
  const download = button("Exportar CSV", () => void exportCsv());
  const clear = button("Limpar filtros", () => {
    filters.reset();
    params = new URLSearchParams();
    void refresh();
  });
  controls.append(submit, clear, download);
  filters.append(grid, controls);
  root.append(filters, feedback, current);

  function section(title, parent = current) {
    const region = node("section", undefined, "item");
    region.append(node("h3", title));
    parent.append(region);
    return region;
  }
  function table(title, headings, rows) {
    const scroll = node("div", undefined, "child-analytics-table");
    const table = node("table");
    table.setAttribute("aria-label", title);
    const header = table.createTHead().insertRow();
    for (const name of headings) {
      const heading = node("th", name);
      heading.scope = "col";
      header.append(heading);
    }
    const body = table.createTBody();
    for (const values of rows) {
      const row = body.insertRow();
      for (const value of values) {
        const td = row.insertCell();
        if (value instanceof Node) td.append(value);
        else td.textContent = show(value);
      }
    }
    scroll.append(table);
    return scroll;
  }
  function collapse(title, content) {
    const details = node("details", undefined, "item");
    details.append(node("summary", title), content);
    return details;
  }
  function addTable(region, title, headers, rows, empty = "Nenhum registro no período.") {
    region.append(rows.length ? table(title, headers, rows) : node("p", empty));
  }

  async function exportCsv() {
    download.disabled = true;
    try {
      const query = new URLSearchParams(params);
      query.set("formato", "csv");
      const report = await api(endpoint + "?" + query);
      if (!isCurrent()) return;
      const address = URL.createObjectURL(new Blob([report.csv], { type: "text/csv;charset=utf-8" }));
      const link = node("a");
      link.href = address;
      link.download = report.filename;
      link.click();
      setTimeout(() => URL.revokeObjectURL(address), 1000);
    } catch (error) {
      if (isCurrent()) feedback.textContent = error.message;
    } finally {
      download.disabled = false;
    }
  }

  async function showDiagnostic(record) {
    const dialog = node("dialog", undefined, "child-analytics-dialog");
    dialog.setAttribute("aria-label", "Diagnóstico externo");
    const close = button("Fechar", () => dialog.close());
    const body = node("div");
    dialog.append(close, body);
    body.append(node("p", "Consultando diagnóstico…"));
    dialog.addEventListener("close", () => dialog.remove(), { once: true });
    root.append(dialog);
    dialog.showModal();
    try {
      const recordUrl = "/api/filho/diagnosticos/" + encodeURIComponent(record.instancia) + "/" + encodeURIComponent(record.id);
      const data = await api(recordUrl);
      if (!isCurrent() || !dialog.open) return;
      const { identificacao, resultado, etapas } = data;
      body.replaceChildren(node("h3", identificacao.organizacao));
      const details = node("dl", undefined, "integration-stats");
      for (const [name, value] of [
        ["Responsável", identificacao.nome], ["E-mail", identificacao.email], ["Telefone", identificacao.telefone],
        ["Formulário", data.form_versao], ["Revisão", data.versao], ["Consentimento", when(data.consentimento.em)],
        ["Resultado", resultado ? resultado.nivel + " · " + show(resultado.percentual) + "%" : null],
      ]) {
        const item = node("div");
        item.append(node("dt", name), node("dd", show(value)));
        details.append(item);
      }
      body.append(details);
      if (resultado) {
        body.append(node("p", "Pontos fortes: " + (resultado.pontos_fortes.join(", ") || "Nenhum nesta faixa.")));
        body.append(node("p", "Pontos de atenção: " + (resultado.pontos_atencao.join(", ") || "Nenhum nesta faixa.")));
      }
      const history = Object.entries(etapas).map(([index, info]) => [stages[Number(index) - 1], when(info.concluida_em)]);
      addTable(body, "Etapas concluídas", ["Etapa", "Conclusão"], history);
      const catalog = new Map((data.catalogo || []).map(question => [question.indice, question]));
      const answers = [2, 3, 4].flatMap(stage => (etapas[stage]?.dados ?? []).map(answer => {
        const question = catalog.get(answer.indice);
        const selection = question?.tipo === "sn"
          ? (answer.valores[0] === "1" ? "Sim" : "Não")
          : answer.valores.map(value => "Opção " + (Number(value) + 1)).join(", ");
        return [question?.texto || "Pergunta " + (answer.indice + 1), selection || "Em branco"];
      }));
      const answerSection = node("div");
      addTable(answerSection, "Respostas do diagnóstico", ["Pergunta", "Resposta"], answers);
      body.append(collapse("Respostas", answerSection));
      const activity = node("div");
      addTable(activity, "Sessões do diagnóstico", ["Etapa", "Início", "Último sinal", "Tempo ativo (s)"],
        data.sessoes.map(session => [stages[session.etapa - 1], when(session.inicio), when(session.ultimo_sinal), session.segundos_ativos]));
      addTable(activity, "Solicitações de contato", ["Canal", "Horário"], data.contatos.map(contact =>
        [contact.tipo === "contato_email" ? "E-mail" : "WhatsApp", when(contact.em)]));
      body.append(collapse("Sessões e contatos", activity));
      await renderChildOpportunity({ root:body, record, api, node, label, button, can, when });
    } catch {
      if (dialog.open) body.replaceChildren(node("p", "Diagnóstico indisponível. Atualize a lista."));
    }
  }

  function liveRows(data, region) {
    region.replaceChildren();
    addTable(region, "Sessões ao vivo", ["Etapa", "Última interação", "Tempo ativo na etapa (s)", "Visitante"],
      data.ao_vivo.map(row => [
        stages[row.etapa - 1], when(row.ultima_interacao), row.segundos_ativos,
        row.identificado ? "Identificado" : "Não identificado",
      ]), "Nenhuma sessão com presença nos últimos " + data.janela_presenca + " segundos neste filtro.");
  }

  function render(data, marker, generation) {
    current.replaceChildren();
    const metrics = section("Visão operacional");
    const list = node("dl", undefined, "integration-stats");
    for (const [key, value] of Object.entries(data.metricas)) {
      const item = node("div");
      item.append(node("dt", metricLabels[key]), node("dd", show(value)));
      list.append(item);
    }
    metrics.append(node("p", when(data.periodo.inicio) + " a " + when(data.periodo.fim)), list);
    const opportunities = node("div");
    addTable(opportunities, "Oportunidades por estado", ["Estado", "Oportunidades"],
      Object.entries(data.oportunidades ?? {}).map(([state,count]) => [opportunityStates[state],count]));
    current.append(collapse("Oportunidades do diagnóstico", opportunities));
    const funnel = section("Funil do diagnóstico");
    const prior = new Map(data.comparacao?.funil.map(row => [row.etapa, row.conclusoes]));
    addTable(funnel, "Conversão por etapa", ["Etapa", "Entradas", "Conclusões", "Abandonos", "Conversão (%)", "Média (s)", "Mediana (s)", "Conclusões no período anterior"],
      data.funil.map(row => [stages[row.etapa - 1], row.entradas, row.conclusoes, row.abandonos, row.conversao, row.media, row.mediana, prior.get(row.etapa)]));
    const live = section("Monitoramento ao vivo");
    const liveReport = node("div");
    liveRows(data, liveReport);
    live.append(liveReport);
    let refreshing = false;
    const tick = async () => {
      if (!isCurrent() || generation !== reportGeneration || !live.isConnected || document.hidden || refreshing) return;
      refreshing = true;
      try {
        const query = new URLSearchParams(params);
        query.set("formato", "ao-vivo");
        const result = await api(endpoint + "?" + query);
        if (isCurrent() && generation === reportGeneration) liveRows(result, liveReport);
      } catch {
        if (isCurrent() && generation === reportGeneration) liveReport.replaceChildren(node("p", "Monitoramento temporariamente indisponível."));
      } finally {
        refreshing = false;
      }
    };
    const poll = () => {
      if (!isCurrent() || generation !== reportGeneration) return;
      void tick().finally(() => { if (isCurrent() && generation === reportGeneration) pollTimer = setTimeout(poll, 10_000); });
    };
    pollTimer = setTimeout(poll, 10_000);
    const origins = node("div");
    addTable(origins, "Origens de acesso", ["Origem", "Sessões"], data.origens.map(row => [row.origem, row.sessoes]));
    addTable(origins, "Evolução de sessões", ["Período", "Sessões"], data.picos.map(row => [when(row.momento), row.sessoes]));
    current.append(collapse("Origens e evolução de uso", origins));
    const questions = node("div");
    addTable(questions, "Análise por pergunta", ["Pergunta", "Versão", "Dimensão", "Respostas", "Em branco (%)", "Média (s)", "Mediana (s)", "Possível trava"],
      data.perguntas.map(row => [row.texto,row.versao,row.dimensao,row.respondidas,row.em_branco_pct,row.media,row.mediana,row.trava ? "Sim" : "—"]));
    current.append(collapse("Análise por pergunta", questions));
    const portfolio = section("Diagnósticos registrados");
    addTable(portfolio, "Lista de diagnósticos", ["Organização", "Setor", "Etapa concluída", "Formulário", "Nível", "Atualização"],
      data.diagnosticos.items.map(record => [
        button(record.organizacao, () => void showDiagnostic(record)), record.setor,
        stages[record.etapa - 1], record.versao, record.nivel, when(record.atualizado_em),
      ]));
    const pager = node("div", undefined, "row");
    if (marker) pager.append(button("Início da lista", () => void refresh()));
    if (data.diagnosticos.nextCursor) pager.append(button("Próxima página", () => void refresh(data.diagnosticos.nextCursor)));
    if (pager.childElementCount) portfolio.append(pager);
  }

  async function refresh(marker) {
    stopPolling();
    const generation = ++reportGeneration;
    submit.disabled = download.disabled = true;
    feedback.textContent = "Consultando registros…";
    const query = new URLSearchParams(params);
    if (marker) query.set("cursor", marker);
    try {
      const report = await api(endpoint + "?" + query);
      if (!isCurrent() || generation !== reportGeneration) return;
      render(report, marker, generation);
      feedback.textContent = "";
    } catch (error) {
      if (isCurrent() && generation === reportGeneration) {
        current.replaceChildren();
        feedback.textContent = error.message;
      }
    } finally {
      if (generation === reportGeneration) submit.disabled = download.disabled = false;
    }
  }

  filters.onsubmit = event => {
    event.preventDefault();
    params = new URLSearchParams([...new FormData(filters)].filter(([, value]) => value.trim()));
    void refresh();
  };
  await refresh();
}
