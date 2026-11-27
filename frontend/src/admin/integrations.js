import { deliveryDiagnosticCopy } from './delivery-diagnostic.js';
import { renderEmailPreflight } from './email-preflight.js';
import { renderRegistrationMetrics } from './registration-metrics.js';
const endpoint = "/api/environment/integrations";
const providers = { resend: "Resend", brevo: "Brevo", smtp: "SMTP" };
const queries = {
  cnpj: { label: "CNPJ", max: 18, inputMode: "numeric", field: "document" },
  cep: { label: "CEP", max: 9, pattern: "[0-9]{5}-?[0-9]{3}", inputMode: "numeric", field: "cep" },
  search: { label: "Nome empresarial", min: 3, max: 100, field: "query" },
};
const unavailable = {
  UNVERIFIED: "Ainda sem consultas",
  SUCCESS_OBSERVED: "Última consulta bem-sucedida",
  ERROR_OBSERVED: "Falha na última consulta",
};

function date(value) {
  return value ? new Date(value).toLocaleString("pt-BR") : "Ainda sem registro";
}

function lastQueryStats(integration) {
  return [
    integration.requests + " consultas",
    integration.success + " sucessos",
    integration.failures + " falhas",
    integration.rateLimited + " limites atingidos",
    integration.rejected + " rejeitadas",
  ].join(" · ");
}

export async function renderIntegrations({ api, panel, node, label, button, can, isCurrent, refresh, notify, setBusy }) {
  const list = panel("APIs e integrações");
  const loading = node("p", "Consultando integrações…");
  loading.setAttribute("role", "status");
  list.append(loading);
  const data = await api(endpoint);
  if (!isCurrent()) return;
  if (!data.management || !Array.isArray(data.items)) throw Error("Diagnóstico de integrações indisponível.");
  loading.remove();
  const { enabled, revision, delivery } = data.management;

  for (const integration of data.items.filter(item => Object.hasOwn(queries, item.id))) {
    const active = enabled[integration.id] === true;
    const article = node("article", undefined, "integration-row");
    const heading = node("div", undefined, "integration-heading");
    const summary = node("div");
    summary.append(node("h3", integration.name), node("p", integration.purpose, "meta"));
    const state = node("span", active ? "Ativa" : "Pausada", "integration-state");
    state.dataset.active = String(active);
    heading.append(summary, state);
    article.append(heading);
    article.append(node("p", unavailable[integration.status] || "Estado indisponível"));
    article.append(node("p", lastQueryStats(integration), "meta"));
    article.append(node("p", "Último sucesso · " + date(integration.lastSuccessAt), "meta"));

    if (active && can("registry.lookup")) {
      appendLookup(article, integration.id, { api, node, label });
    }
    if (can("superadmin.manage")) {
      appendToggle(article, integration, active, revision, { api, node, label, button, refresh, notify, setBusy });
    }
    list.append(article);
  }

  await renderRegistrationMetrics({api,panel,node,label,can,isCurrent});
  if(!isCurrent())return;
  const email = data.items.find(item => item.id === "email");
  const mail = panel("E-mail transacional");
  mail.append(node("p", "Convites, verificação de e-mail e recuperação de acesso."));
  const stats = node("dl", undefined, "integration-stats");
  for (const [term, value] of [
    ["Worker", delivery.online ? "Em execução" : "Sem sinal recente"],
    ["Provedor", providers[delivery.provider] || (email?.status === "CONFIG_PRESENT" ? email.provider : "Não configurado neste processo")],
    ["Aguardando envio", delivery.pending],
    ["Em envio", delivery.sending],
    ["Aguardando nova tentativa", delivery.retrying],
    ["Tentativas esgotadas", delivery.failed],
    ["Último sinal do worker", date(delivery.lastCheckAt)],
    ["Último aceite do transporte", date(delivery.lastAcceptedAt)],
    ["Última falha de envio", date(delivery.lastFailureAt)],
  ]) {
    const entry = node("div");
    entry.append(node("dt", term), node("dd", value ?? "Indisponível"));
    stats.append(entry);
  }
  mail.append(stats);
  if(Array.isArray(delivery.diagnostics)){
    mail.append(node('h4','Diagnóstico dos últimos 30 dias'));
    if(!delivery.diagnostics.length)mail.append(node('p','Nenhuma falha registrada nesse período.'));
    for(const diagnostic of delivery.diagnostics){
      const copy=deliveryDiagnosticCopy(diagnostic.category),entry=node('article');
      entry.append(node('h5',copy.cause+' · '+diagnostic.count+' ocorrência(s)'),
        node('p',diagnostic.transient?'Há falhas transitórias com novas tentativas controladas.':'Falhas permanentes ou tentativas encerradas; o envio requer revisão.'),
        node('p',copy.resolution),node('p','Último registro · '+date(diagnostic.lastOccurredAt),'meta'));
      if(diagnostic.acceptanceUncertain)entry.append(node('p','Aceite incerto: confira o provedor antes de solicitar novo envio.'));
      mail.append(entry);
    }
  }else mail.append(node('p','Diagnóstico persistente indisponível nesta revisão do banco.'));

  renderEmailPreflight({root: mail, node, report: email?.preflight, privileged: can('superadmin.manage')});
  if(delivery.webhookHistory){
    const history=node('section'),stats=node('dl',undefined,'integration-stats');
    history.setAttribute('aria-label','Histórico de eventos Resend');
    history.append(node('h4','Histórico de eventos Resend'));
    for(const [label,value] of [
      ['Aguardando registro do transporte',delivery.webhookHistory.pending],
      ['Eventos aplicados',delivery.webhookHistory.applied],
      ['Eventos sem alteração de estado',delivery.webhookHistory.ignored],
      ['Último evento recebido',date(delivery.webhookHistory.lastReceivedAt)],
    ]){const entry=node('div');entry.append(node('dt',label),node('dd',value??'Indisponível'));stats.append(entry);}
    history.append(stats,node('p','Histórico dos últimos 30 dias. Repetições do mesmo evento são reconhecidas sem duplicar efeitos.','meta'));
    mail.append(history);
  }
  if (delivery.resendReceipts && (delivery.provider === "resend" || email?.provider === "Resend" ||
      Object.values(delivery.resendReceipts).some(count => count > 0))) {
    const receipts = node("dl", undefined, "integration-stats");
    for (const [label, field] of [
      ["Aceitos pelo provedor", "accepted"], ["Entrega adiada", "deferred"],
      ["Entregues ao servidor destinatário", "delivered"], ["Devolvidos", "bounced"],
      ["Reclamações", "complained"], ["Suprimidos", "suppressed"], ["Falhas do provedor", "providerFailed"],
    ]) {
      const entry = node("div");
      entry.append(node("dt", label), node("dd", delivery.resendReceipts[field] ?? "Indisponível"));
      receipts.append(entry);
    }
    mail.append(node("h4", "Recibos Resend dos últimos 30 dias"), receipts);
  }
  mail.append(node("p", "Confirme o recebimento na caixa de homologação. A escolha do provedor e suas credenciais são configuradas no serviço de entrega.", "meta"));
}

function appendLookup(article, id, { api, node, label }) {
  const query = queries[id];
  const details = node("details", undefined, "integration-lookup");
  const form = node("form");
  const field = node("input");
  field.required = true;
  field.maxLength = query.max;
  if (query.min) field.minLength = query.min;
  if (query.pattern) field.pattern = query.pattern;
  if (query.inputMode) field.inputMode = query.inputMode;
  const submit = node("button", "Consultar");
  submit.type = "submit";
  const result = node("div", undefined, "integration-result");
  result.setAttribute("role", "status");
  form.append(label(query.label, field), submit, result);
  details.append(node("summary", "Fazer consulta"), form);
  article.append(details);

  form.onsubmit = async event => {
    event.preventDefault();
    submit.disabled = true;
    result.textContent = "Consultando…";
    try {
      const data = await api("/api/registry/" + id, { [query.field]: field.value.trim() });
      result.replaceChildren();
      if (id === "search") {
        const matches = Array.isArray(data.items) ? data.items : [];
        if (!matches.length) result.textContent = "Nenhuma empresa encontrada.";
        const results = node("ul");
        for (const item of matches) {
          results.append(node("li", [item.legalName, item.cnpj, item.city, item.state].filter(Boolean).join(" · ")));
        }
        if (matches.length) result.append(results);
      } else {
        const place = id === "cnpj" ? (data.registry || data) : data;
        const parts = id === "cnpj"
          ? [place.legalName, place.tradeName, place.city, place.state]
          : [place.street, place.neighborhood, place.city, place.state, place.postalCode];
        result.textContent = parts.filter(Boolean).join(" · ") || "Consulta concluída.";
      }
    } catch (error) {
      result.textContent = error.message;
    } finally {
      submit.disabled = false;
    }
  };
}

function appendToggle(article, integration, active, revision, { api, node, label, button, refresh, notify, setBusy }) {
  const action = active ? "Pausar" : "Ativar";
  const form = node("form", undefined, "integration-change");
  const password = node("input");
  password.type = "password";
  password.autocomplete = "current-password";
  password.required = true;
  const trigger = button(action + " " + integration.name, () => {
    form.hidden = false;
    trigger.hidden = true;
    password.focus();
  });
  trigger.id = "integration-toggle-" + integration.id;
  const submit = node("button", "Confirmar");
  submit.type = "submit";
  const cancel = button("Cancelar", () => {
    password.value = "";
    form.hidden = true;
    trigger.hidden = false;
    trigger.focus();
  });
  form.hidden = true;
  form.append(label("Confirme sua senha", password), submit, cancel);
  article.append(trigger, form);

  form.onsubmit = async event => {
    event.preventDefault();
    if (submit.disabled) return;
    setBusy(true);
    submit.disabled = cancel.disabled = true;
    notify("");
    try {
      await api("/api/auth/reauthenticate", { password: password.value });
      password.value = "";
      await api(endpoint, { id: integration.id, enabled: !active, revision });
      notify(integration.name + (active ? " pausada." : " ativada."));
      await refresh();
      document.getElementById(trigger.id)?.focus();
    } catch (error) {
      notify(error.status === 409 ? "A configuração mudou. Atualize a página e tente novamente." : error.message, true);
    } finally {
      password.value = "";
      submit.disabled = cancel.disabled = false;
      setBusy(false);
    }
  };
}
