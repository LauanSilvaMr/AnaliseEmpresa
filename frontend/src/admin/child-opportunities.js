export const opportunityStates = {
  IDENTIFIED: "Identificada", TRIAGE: "Em triagem", CONTACT: "Em contato", ANALYSIS: "Em análise",
  CONVERTED: "Convertida", DISCARDED: "Descartada",
};

const priorities = { HIGH: "Alta", NORMAL: "Média", LOW: "Baixa" };
const transitions = {
  IDENTIFIED: ["TRIAGE","DISCARDED"], TRIAGE: ["CONTACT","DISCARDED"], CONTACT: ["ANALYSIS","DISCARDED"],
  ANALYSIS: ["CONVERTED","DISCARDED"], DISCARDED: ["TRIAGE"], CONVERTED: [],
};
const channels = { EMAIL: "E-mail", PHONE: "Telefone", WHATSAPP: "WhatsApp", MEETING: "Reunião", OTHER: "Outro" };

export async function renderChildOpportunity({ root, record, api, node, label, button, can, when }) {
  const region = node("section", undefined, "item");
  root.append(region);
  const url = "/api/filho/oportunidades/" + encodeURIComponent(record.instancia) + "/" + encodeURIComponent(record.id);

  function option(control, value, name) {
    const item = node("option", name);
    item.value = value;
    control.append(item);
  }
  function field(parent, name, type, value = "") {
    const item = node("input");
    item.type = type;
    item.value = value ?? "";
    parent.append(label(name, item));
    return item;
  }
  function select(parent, name, choices, selected) {
    const control = node("select");
    for (const [value, title] of choices) option(control, value, title);
    control.value = selected;
    parent.append(label(name, control));
    return control;
  }

  async function draw(opportunity) {
    region.replaceChildren(node("h3", "Oportunidade do diagnóstico"));
    if (!opportunity) {
      region.append(node("p", "A oportunidade é registrada após a conclusão do diagnóstico."));
      return;
    }
    const { state, priority } = opportunity;
    region.append(node("p", opportunityStates[state] + " · Prioridade " + priorities[priority]));
    region.append(node("p", opportunity.priorityReason));
    const details = node("dl", undefined, "integration-stats");
    for (const [title,value] of [
      ["Responsável", opportunity.ownerName], ["Prazo", opportunity.dueOn],
      ["Próxima ação", opportunity.nextAction], ["Empresa vinculada", opportunity.companyName],
      ["Revisão de origem", opportunity.sourceRevision],
      ["Interesse", opportunity.interested == null ? null : opportunity.interested ? "Confirmado" : "Sem interesse"],
    ]) {
      const item = node("div");
      item.append(node("dt", title), node("dd", value ?? "—"));
      details.append(item);
    }
    region.append(details);
    const history = node("details");
    history.append(node("summary", "Histórico da oportunidade"));
    for (const event of opportunity.history) {
      const status = opportunityStates[event.beforeState] && event.beforeState !== event.afterState
        ? opportunityStates[event.beforeState] + " → " + opportunityStates[event.afterState] : opportunityStates[event.afterState];
      history.append(node("p", [when(event.occurredAt), status, channels[event.channel], event.reason, event.actor].filter(Boolean).join(" · ")));
    }
    region.append(history);
    if (!can("captacao.assign") || state === "CONVERTED") return;

    const editor = node("details", undefined, "item");
    editor.append(node("summary", "Registrar encaminhamento"));
    const form = node("form");
    const grid = node("div", undefined, "field-grid");
    const permitted = transitions[state].filter(status => !["CONVERTED","DISCARDED"].includes(status) || can("captacao.decide"));
    const nextState = select(grid, "Etapa da oportunidade",
      [state, ...permitted].map(status => [status, opportunityStates[status]]), state);
    const owner = select(grid, "Responsável da oportunidade", [["", "Sem responsável"]], "");
    if (opportunity.ownerId) {
      option(owner, opportunity.ownerId, opportunity.ownerName ?? opportunity.ownerId);
      owner.value = opportunity.ownerId;
    }
    const interest = select(grid, "Interesse da organização", [["","Não informado"],["true","Confirmado"],["false","Sem interesse"]],
      opportunity.interested == null ? "" : String(opportunity.interested));
    const channel = select(grid, "Canal de contato", [["","Não registrado"],...Object.entries(channels)], "");
    const due = field(grid, "Prazo da oportunidade", "date", opportunity.dueOn);
    const next = field(grid, "Próxima ação da oportunidade", "text", opportunity.nextAction);
    next.maxLength = 500;

    const companySearch = field(grid, "Buscar empresa cadastrada", "search");
    companySearch.maxLength = 120;
    const companies = select(grid, "Empresa para vínculo", [["","Sem empresa"]], "");
    if (opportunity.companyId) {
      option(companies, opportunity.companyId, opportunity.companyName ?? "Empresa vinculada");
      companies.value = opportunity.companyId;
    }
    const find = button("Buscar empresas", async () => {
      if (companySearch.value.trim().length < 2) {
        feedback.textContent = "Informe pelo menos dois caracteres para buscar uma empresa.";
        return;
      }
      find.disabled = true;
      try {
        const { items } = await api("/api/filho/empresas?busca=" + encodeURIComponent(companySearch.value.trim()));
        const current = companies.value;
        const existing = new Set(Array.from(companies.options, choice => choice.value));
        for (const item of items) {
          if (!existing.has(item.id)) option(companies, item.id, [item.name,item.city,item.sector].filter(Boolean).join(" · "));
        }
        companies.value = current;
        feedback.textContent = items.length ? "Selecione a empresa para vínculo." : "Nenhuma empresa autorizada corresponde à busca.";
      } catch (error) {
        feedback.textContent = error.message;
      } finally {
        find.disabled = false;
      }
    });
    grid.append(find);
    const reason = node("textarea");
    reason.minLength = 8;
    reason.maxLength = 1000;
    reason.required = true;
    grid.append(label("Justificativa do encaminhamento", reason));
    const password = field(grid, "Confirme sua senha para encaminhar", "password");
    password.required = true;
    password.autocomplete = "current-password";
    const feedback = node("p");
    feedback.setAttribute("role", "status");
    const save = node("button", "Salvar encaminhamento");
    save.type = "submit";
    form.append(grid, save, feedback);
    editor.append(form);
    region.append(editor);
    form.onsubmit = async (event) => {
      event.preventDefault();
      const patch = {
        revision: opportunity.revision, reason: reason.value.trim(), state: nextState.value,
        ownerId: owner.value || null, nextAction: next.value, dueOn: due.value || null,
        interested: interest.value ? interest.value === "true" : null, contactChannel: channel.value || null,
      };
      if (companies.value !== (opportunity.companyId ?? "")) patch.companyId = companies.value || null;
      save.disabled = true;
      try {
        await api("/api/auth/reauthenticate", { password: password.value });
        const updated = await api(url, patch);
        await draw(updated);
        region.append(node("p", "Encaminhamento salvo."));
      } catch (error) {
        feedback.textContent = error.message;
      } finally {
        password.value = "";
        save.disabled = false;
      }
    };
    void api("/api/filho/responsaveis").then(({ items }) => {
      for (const item of items) if (item.id !== opportunity.ownerId) option(owner, item.id, item.name);
    }).catch(error => { feedback.textContent = error.message; });
  }
  try {
    await draw(await api(url));
  } catch {
    region.append(node("p", "Oportunidade indisponível."));
  }
}
