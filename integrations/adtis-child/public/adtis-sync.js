/* Save and synchronize the approved diagnostic form through the external service. */
(() => {
  "use strict";
  // Versão do catálogo ativo, informada pelo serviço (/progresso); 2026.11.1 até a primeira resposta.
  let formVersion = "2026.11.1";
  // 2026.12.1 · bloco DISEC: uma seção por tela na etapa 1, com progresso, tempo estimado e rascunho automático.
  let blocoDisec = null;
  let secao = -1;
  let consent = false;
  let revision = 0;
  let session = crypto.randomUUID();
  let completing = false;
  let initialized = false;
  let resumeToken = /^#retomar=([A-Za-z0-9_-]{43})$/.exec(location.hash)?.[1] ?? null;
  if (resumeToken) history.replaceState(null, "", location.pathname + location.search);

  const style = document.createElement("style");
  style.textContent = [
    ".adtis-sync{position:fixed;bottom:16px;left:16px;z-index:70;max-width:calc(100vw - 32px);background:#0a2026;color:#fff;border:1px solid #478079;border-radius:12px;padding:8px 12px;font:.8rem Poppins,system-ui,sans-serif}",
    ".adtis-sync button,.adtis-sync-dialog button{font:inherit;border:0;border-radius:8px;padding:7px 10px;background:#f4a340;color:#1a1a1a;cursor:pointer}",
    ".adtis-sync [role=status]{margin:0 0 4px}.adtis-sync [role=status]:empty{display:none}",
    ".adtis-sync-dialog{width:min(420px,calc(100vw - 32px));border:1px solid #478079;border-radius:16px;padding:20px;background:#0a2026;color:white}",
    ".adtis-sync-dialog::backdrop{background:#0a2026b0}.adtis-sync-dialog label{display:block;margin:12px 0}",
    ".adtis-sync-actions{display:flex;gap:8px;flex-wrap:wrap;margin-top:8px}.adtis-sync-dialog input{width:100%}",
    "@media print{.adtis-sync,.adtis-sync-dialog{display:none}}",
  ].join("");
  document.head.append(style);

  const notice = document.createElement("div");
  notice.className = "adtis-sync";
  notice.hidden = true;
  const status = document.createElement("p");
  status.setAttribute("role", "status");
  const privacy = document.createElement("button");
  privacy.type = "button";
  privacy.textContent = "Meus dados";
  privacy.hidden = true;
  notice.append(status, privacy);
  document.body.append(notice);
  // O cliente não vê o andamento das etapas aqui: o quadro de "Meus dados" mostra só erros e avisos de ação.
  function announce(message) {
    status.textContent = message;
    notice.hidden = !message && privacy.hidden;
  }

  async function request(path, data, method = "POST") {
    const response = await fetch("/api" + path, data === undefined ? {
      credentials: "same-origin", cache: "no-store",
    } : {
      method, credentials: "same-origin", headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data), keepalive: true,
    });
    const result = await response.json();
    if (!response.ok) {
      const error = new Error(result.erro ?? "Não foi possível salvar.");
      error.code = result.codigo;
      throw error;
    }
    return result;
  }

  function dialog(title) {
    const element = document.createElement("dialog");
    const heading = document.createElement("h3");
    heading.textContent = title;
    element.className = "adtis-sync-dialog";
    element.append(heading);
    element.addEventListener("close", () => element.remove(), { once: true });
    document.body.append(element);
    return element;
  }
  function action(label, listener) {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = label;
    button.onclick = listener;
    return button;
  }

  const fields = {
    emp: "organizacao", resp: "responsavel", email: "email", tel: "telefone",
    tipo: "tipo", setor: "setor", porte: "porte", tempo: "tempo",
  };
  const readProfile = () => ({
    ...Object.fromEntries(Object.entries(fields).map(([id, name]) => [name, $(id).value.trim()])),
    aceite_termo: $("aceite").checked, declaracao_veracidade: $("veraz").checked,
  });
  /* ------------------------------------------------ bloco DISEC (formulário 2026.12.1) */
  const disecRaiz = document.createElement("section");
  disecRaiz.id = "disecSecoes";
  disecRaiz.hidden = true;
  disecRaiz.setAttribute("aria-label", "Perguntas sobre a solução");
  const secoes = () => (blocoDisec ? [...new Set(blocoDisec.map((q) => q.bloco))] : []);
  const pulada = (q) => q.pulaSe && document.querySelector(`input[name="d_${q.pulaSe.id}"]:checked`)?.value === q.pulaSe.valor;
  function disecAnswers() {
    if (!blocoDisec) return [];
    return blocoDisec.flatMap((q) => {
      if (pulada(q)) return [];
      const valores = Array.from(document.querySelectorAll(`input[name="d_${q.id}"]:checked`), (i) => i.value);
      return valores.length ? [{ id: q.id, valores }] : [];
    });
  }
  const faltando = (nome) => blocoDisec.filter((q) => q.bloco === nome && q.tipo === "ancora" && !pulada(q) &&
    !document.querySelector(`input[name="d_${q.id}"]:checked`));
  function atualizarPuladas() {
    for (const q of blocoDisec || []) {
      const el = disecRaiz.querySelector(`[data-pergunta="${q.id}"]`);
      if (!el) continue;
      el.hidden = Boolean(pulada(q));
      mostrar(el, !el.hidden);
      if (el.hidden) el.querySelectorAll("input").forEach((i) => { i.checked = false; });
    }
  }
  function montarDisec(bloco) {
    blocoDisec = bloco;
    const nomes = secoes();
    const total = nomes.length;
    disecRaiz.innerHTML = "";
    const topo = document.createElement("div");
    topo.className = "mcnote";
    topo.innerHTML = '<div><b>Sobre a sua solução · cerca de 15 minutos no total</b><p data-disec-progresso></p>' +
      '<div role="progressbar" aria-label="Progresso do bloco sobre a solução" aria-valuemin="0" aria-valuemax="' + total + '" style="height:6px;background:#ffffff33;border-radius:4px"><i style="display:block;height:6px;border-radius:4px;background:#f4a340;width:0"></i></div>' +
      '<p class="hint">Suas respostas são salvas sozinhas a cada clique. Pode parar e voltar depois.</p></div>';
    disecRaiz.append(topo);
    nomes.forEach((nome, i) => {
      const fs = document.createElement("fieldset");
      fs.dataset.secao = String(i);
      fs.hidden = true;
      fs.innerHTML = `<legend class="kicker">${esc(nome)}</legend>` + bloco.filter((q) => q.bloco === nome).map((q) => {
        const multipla = q.tipo === "marcar";
        const opcoes = q.opcoes.map(([v, t]) => `<label><input type="${multipla ? "checkbox" : "radio"}" name="d_${q.id}" value="${esc(v)}"><span>${esc(t)}</span></label>`).join("");
        return `<div class="q" data-pergunta="${q.id}"><p>${esc(q.texto)}${multipla ? ' <span class="mcb">Marque todas que se aplicam</span>' : ""}</p><div class="ctl${multipla ? " ck" : ""}">${opcoes}</div></div>`;
      }).join("");
      disecRaiz.append(fs);
    });
    const nav = document.createElement("div");
    nav.className = "adtis-sync-actions";
    nav.append(action("← Seção anterior", () => irSecao(secao - 1)));
    disecRaiz.append(nav);
    disecRaiz.addEventListener("change", atualizarPuladas);
    document.querySelector('.step[data-step="0"]').append(disecRaiz);
  }
  function irSecao(n) {
    const passo0 = document.querySelector('.step[data-step="0"]');
    secao = Math.max(-1, Math.min(n, secoes().length - 1));
    // O CSS da página pode sobrepor `hidden`: o bloco e a organização se alternam por `display`.
    for (const el of passo0.children) if (el !== disecRaiz) mostrar(el, secao < 0);
    disecRaiz.hidden = secao < 0;
    mostrar(disecRaiz, secao >= 0);
    disecRaiz.querySelectorAll("fieldset").forEach((fs) => { fs.hidden = Number(fs.dataset.secao) !== secao; mostrar(fs, !fs.hidden); });
    const total = secoes().length;
    const barra = disecRaiz.querySelector("[role=progressbar]");
    if (barra) {
      barra.setAttribute("aria-valuenow", String(secao + 1));
      barra.querySelector("i").style.width = `${((secao + 1) / total) * 100}%`;
    }
    const texto = disecRaiz.querySelector("[data-disec-progresso]");
    if (texto) texto.textContent = secao >= 0 ? `Seção ${secao + 1} de ${total}: ${secoes()[secao]}` : "";
    atualizarPuladas();
    scrollTo({ top: 0, behavior: "smooth" });
  }
  function restaurarDisec(lista) {
    if (!blocoDisec) return;
    const marcas = new Map((lista || []).map((r) => [r.id, r.valores]));
    for (const input of disecRaiz.querySelectorAll("input[name^=d_]")) input.checked = marcas.get(input.name.slice(2))?.includes(input.value) ?? false;
    atualizarPuladas();
  }
  /** Mostra ou esconde vencendo regras `!important` do CSS da página. */
  const mostrar = (el, visivel) => (visivel ? el.style.removeProperty("display") : el.style.setProperty("display", "none", "important"));
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

  function answers(stage) {
    return Q.flatMap((_, indice) => {
      if (stage && !PG[stage - 2].every((boundary, i) => i === 0 ? indice >= boundary : indice < boundary)) return [];
      const valores = Array.from(document.querySelectorAll(`input[name=q${indice}]:checked`), input => input.value);
      return valores.length ? [{ indice, valores }] : [];
    });
  }

  let eventBuffer = [];
  let ticks = [];
  let questionTimes = {};
  let interactionAt = Date.now();
  let lastTickAt = 0;
  function currentStage() { return step + 1; }
  function event(type, value, stage = currentStage()) {
    if (consent && eventBuffer.length < 50) eventBuffer.push({ tipo: type, etapa: stage, valor: value });
  }
  function clearTelemetry() {
    eventBuffer = [];
    ticks = [];
    questionTimes = {};
  }

  const entry = () => {
    const query = new URLSearchParams(location.search);
    const campaign = query.get("utm_campaign") ?? "";
    const source = query.get("utm_source") ?? "";
    const short = (value) => /^[A-Za-z0-9_.-]{1,60}$/.test(value) ? value : undefined;
    event("entrada", {
      dispositivo: matchMedia("(max-width:820px)").matches ? "celular" : "computador",
      origem: short(source), campanha: short(campaign),
    });
    event("etapa_vista");
  };
  async function flush() {
    if (!consent || !initialized) return;
    const items = eventBuffer;
    const samples = ticks;
    const questions = questionTimes;
    const sid = session;
    clearTelemetry();
    if (items.length) {
      await request("/eventos", { sessao_id: sid, itens: items }).catch(() => {
        if (consent && session === sid) eventBuffer = [...items, ...eventBuffer].slice(-50);
      });
    }
    if (samples.length && consent && session === sid) {
      await request("/presenca", { sessao_id: sid, ticks: samples, perguntas: questions }).catch(() => {});
    }
  }

  for (const type of ["pointermove", "keydown", "scroll", "touchstart", "click"]) {
    addEventListener(type, () => { interactionAt = Date.now(); }, { passive: true });
  }
  setInterval(() => {
    const now = Date.now();
    if (!initialized || !consent || now - lastTickAt < 850 || ticks.length >= 60) return;
    const active = document.visibilityState === "visible" && now - interactionAt < 60000;
    lastTickAt = now;
    ticks.push([currentStage(), Number(active)]);
    if (!active) return;
    const centered = Array.from(document.querySelectorAll(".step.show .q")).find((question) => {
      const rect = question.getBoundingClientRect();
      return rect.top <= innerHeight / 2 && rect.bottom >= innerHeight / 2;
    });
    const id = centered?.querySelector("input[name^=q]")?.name.slice(1);
    if (id != null) questionTimes[id] = (questionTimes[id] ?? 0) + 1;
  }, 1000);
  setInterval(flush, 5000);
  document.addEventListener("visibilitychange", () => {
    event(document.hidden ? "saida" : "retorno");
    if (document.hidden) void flush();
  });

  const originalShow = window.show;
  window.show = function () {
    originalShow();
    if (initialized) event("etapa_vista");
    const resultButton = $("go");
    if (step === 4 && !cong && resultButton) {
      resultButton.onclick = async () => {
        if (completing) return;
        completing = true;
        resultButton.disabled = true;
        try {
          await saveStage(5, null);
          cong = true;
          window.show();
          announce("");
        } catch (error) {
          await reconcile(error);
          announce(error.message);
          resultButton.disabled = false;
        } finally {
          completing = false;
        }
      };
    }
  };

  function applyState(data) {
    consent = data.consentimento;
    privacy.hidden = !consent && !data.tem_registros;
    notice.hidden = privacy.hidden && !status.textContent;
    revision = data.versao || 0;
    $("aceite").checked = consent;
    const saved = data.etapas ?? {};
    const profile = data.rascunho?.perfil ?? saved[1]?.dados;
    if (profile) {
      for (const [id, field] of Object.entries(fields)) $(id).value = profile[field] ?? "";
      $("veraz").checked = !!profile.declaracao_veracidade;
    }
    const restored = new Map([2, 3, 4].flatMap((stage) =>
      (saved[stage]?.dados ?? []).map((answer) => [answer.indice, answer.valores])
    ));
    for (const answer of data.rascunho?.respostas ?? []) restored.set(answer.indice, answer.valores);
    for (const input of document.querySelectorAll("input[name^=q]")) {
      input.checked = restored.get(Number(input.name.slice(1)))?.includes(input.value) ?? false;
    }
    step = Math.min(data.etapa_concluida || 0, 4);
    cong = data.etapa_concluida === 5;
    if (data.form_versao) formVersion = data.form_versao;
    if (data.bloco_disec && !blocoDisec) montarDisec(data.bloco_disec);
    restaurarDisec(data.rascunho?.disec ?? saved[1]?.disec);
    window.show();
    // Retomada no meio do bloco DISEC: volta na primeira seção com pergunta em aberto.
    if (blocoDisec && step === 0 && data.rascunho?.disec?.length) {
      const nomes = secoes();
      const aberta = nomes.findIndex((nome) => faltando(nome).length > 0);
      irSecao(aberta < 0 ? nomes.length - 1 : aberta);
    } else if (blocoDisec) irSecao(-1);
  }

  let authorization = Promise.resolve();
  function syncConsent() {
    const checked = $("aceite").checked;
    const hadConsent = consent;
    const sid = session;
    if (!checked) {
      consent = false;
      clearTelemetry();
      if (hadConsent) {
        try { localStorage.setItem("adtis_filho_revogacao", "pendente"); } catch {}
      }
    }
    authorization = authorization.catch(() => {}).then(async () => {
      if (!checked) {
        if (hadConsent) {
          await request("/consentimento/revogar", { sessao_id: sid, etapa: currentStage() });
          try { localStorage.removeItem("adtis_filho_revogacao"); } catch {}
        }
        return;
      }
      if (consent) return;
      await request("/consentimento", { aceite: true });
      try { localStorage.removeItem("adtis_filho_revogacao"); } catch {}
      if (resumeToken && $("aceite").checked) {
        const token = resumeToken;
        resumeToken = null;
        await request("/retomada", { token }).then(applyState).catch((error) => announce(error.message));
      } else if ($("aceite").checked) {
        const current = await request("/progresso");
        if (current.versao > revision) applyState(current);
      }
      if (!$("aceite").checked) {
        await request("/consentimento/revogar", { sessao_id: sid, etapa: currentStage() });
        return;
      }
      session = crypto.randomUUID();
      consent = true;
      privacy.hidden = false;
      entry();
      announce("");
    }).catch((error) => { announce(error.message); throw error; });
    void authorization.catch(() => {});
  }
  $("aceite").addEventListener("change", syncConsent);
  $("aceite").closest(".consent-card").addEventListener("click", (e) => {
    if (!e.target.closest("label,input")) syncConsent();
  });

  let draftTimer;
  function draft() {
    if ((!consent && !$("aceite").checked) || !initialized) return;
    clearTimeout(draftTimer);
    draftTimer = setTimeout(async () => {
      try {
        await authorization;
        if (consent && !completing) await request("/rascunho", { perfil: readProfile(), respostas: answers(), ...(blocoDisec ? { disec: disecAnswers() } : {}) }, "PUT");
      } catch {}
    }, 800);
  }
  document.querySelector(".panel").addEventListener("input", draft);

  async function saveStage(stage, data) {
    await authorization;
    const next = await request("/progresso", { etapa: stage, form_versao: formVersion, versao: revision, dados: data });
    revision = next.versao;
    event("etapa_concluida", undefined, stage);
    return next;
  }

  async function verifyAddress(email) {
    const send = () => request("/email/solicitar", { email });
    await send();
    const element = dialog("Verificar e-mail");
    const prompt = document.createElement("p");
    prompt.textContent = "Digite o código de oito dígitos enviado para o seu e-mail.";
    const input = document.createElement("input");
    input.inputMode = "numeric";
    input.autocomplete = "one-time-code";
    input.maxLength = 8;
    input.setAttribute("aria-label", "Código de verificação");
    const feedback = document.createElement("p");
    feedback.setAttribute("role", "status");
    const actions = document.createElement("div");
    actions.className = "adtis-sync-actions";
    return new Promise((resolve) => {
      let verified = false;
      const submit = action("Verificar código", async () => {
        submit.disabled = true;
        try {
          await request("/email/verificar", { email, codigo: input.value.trim() });
          verified = true;
          element.close();
        } catch (error) {
          feedback.textContent = error.message;
          submit.disabled = false;
        }
      });
      actions.append(submit, action("Reenviar código", () => {
        void send().then(() => { feedback.textContent = "Solicitação registrada."; })
          .catch((error) => { feedback.textContent = error.message; });
      }), action("Cancelar", () => element.close()));
      element.append(prompt, input, feedback, actions);
      element.addEventListener("close", () => resolve(verified), { once: true });
      element.showModal();
      input.focus();
    });
  }

  async function reconcile(error) {
    if (error.code && error.code !== "STALE_PROGRESS") return;
    const latest = await request("/progresso").catch(() => null);
    if (latest?.versao > revision) {
      applyState(latest);
      announce("");
    } else {
      draft();
    }
  }

  $("next").onclick = async () => {
    if (completing || !initialized) return;
    if (!validate()) {
      event("validacao_falhou");
      return;
    }
    // 2026.12.1 · Etapa 1 com o bloco DISEC: depois da organização, uma seção por tela.
    if (blocoDisec && currentStage() === 1) {
      const nomes = secoes();
      if (secao >= 0) {
        const falta = faltando(nomes[secao]);
        if (falta.length) {
          $("err").textContent = `Responda as perguntas desta seção (vale "Não sei"). Faltam ${falta.length}.`;
          event("validacao_falhou");
          return;
        }
      }
      if (secao < nomes.length - 1) {
        $("err").textContent = "";
        irSecao(secao + 1);
        draft();
        return;
      }
    }
    completing = true;
    $("next").disabled = true;
    clearTimeout(draftTimer);
    const stage = currentStage();
    const data = stage === 1 ? { ...readProfile(), ...(blocoDisec ? { disec: disecAnswers() } : {}) } : answers(stage);
    try {
      try {
        await saveStage(stage, data);
      } catch (error) {
        if (error.code !== "EMAIL_REQUIRED" || !data.email || !(await verifyAddress(data.email))) throw error;
        await saveStage(stage, data);
      }
      step++;
      if (blocoDisec && stage === 1) irSecao(-1);
      window.show();
      announce("");
    } catch (error) {
      await reconcile(error);
      $("err").textContent = error.message;
    } finally {
      completing = false;
      $("next").disabled = false;
    }
  };
  $("back").addEventListener("click", () => event("voltar"));
  document.addEventListener("click", (ev) => {
    const link = ev.target.closest("#lure a, #contactStrip a, #cpRes, #pdf");
    if (!link) return;
    const kind = link.id === "pdf" ? "pdf" : link.id === "cpRes" ? "copiar_resumo" :
      link.href.startsWith("mailto:") ? "contato_email" : "contato_whatsapp";
    event("clique", kind);
  });

  privacy.onclick = () => {
    const element = dialog("Meus dados do diagnóstico");
    const actions = document.createElement("div");
    actions.className = "adtis-sync-actions";
    const feedback = document.createElement("p");
    feedback.setAttribute("role", "status");
    async function copy() {
      const { token } = await request("/retomada/link", {});
      const link = location.origin + location.pathname + "#retomar=" + token;
      await navigator.clipboard.writeText(link);
      feedback.textContent = "Link copiado. Ele pode ser usado uma vez, em até 24 horas.";
    }
    async function download() {
      feedback.textContent = "Reunindo seus dados. Aguarde a conclusão para baixar o arquivo.";
      const data = await request("/lgpd/exportar", {});
      const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
      const a = document.createElement("a");
      a.href = url;
      a.download = "meus-dados-adtis.json";
      a.click();
      feedback.textContent = data.alcance === "pai_e_filho"
        ? "Arquivo gerado com os dados retidos no formulário e no sistema institucional."
        : "Arquivo gerado com os dados locais. Este formulário está sem integração com o sistema institucional.";
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
    const handle = (operation) => () => void operation().catch((error) => { feedback.textContent = error.message; });
    if (consent && revision === 0) {
      const email = document.createElement("input");
      email.type = "email";
      email.autocomplete = "email";
      email.setAttribute("aria-label", "E-mail do diagnóstico");
      actions.append(email, action("Recuperar por e-mail", handle(async () => {
        const address = email.value.trim();
        if (!address || !email.checkValidity()) {
          feedback.textContent = "Informe o e-mail do diagnóstico.";
          return;
        }
        element.close();
        if (!(await verifyAddress(address))) return;
        const records = await request("/retomada/email", { email: address });
        const selection = dialog("Diagnósticos disponíveis");
        const list = document.createElement("div");
        list.className = "adtis-sync-actions";
        if (!records.length) list.textContent = "Nenhum registro vinculado a este e-mail.";
        for (const record of records) {
          list.append(action(record.organizacao, () => {
            void request("/retomada/email", { email: address, id: record.id }).then((state) => {
              applyState(state);
              selection.close();
              announce("");
            }).catch((error) => announce(error.message));
          }));
        }
        list.append(action("Fechar", () => selection.close()));
        selection.append(list);
        selection.showModal();
      })));
    }
    if (consent) {
      if (revision > 0) actions.append(action("Copiar link para continuar", handle(copy)));
      actions.append(action("Revogar consentimento", () => {
        $("aceite").checked = false;
        syncConsent();
        void authorization.then(() => { feedback.textContent = "Registro de navegação interrompido."; })
          .catch((error) => { feedback.textContent = error.message; });
      }));
    } else {
      actions.append(action("Aceitar o termo novamente", () => {
        $("aceite").checked = true;
        syncConsent();
        void authorization.then(() => element.close()).catch((error) => { feedback.textContent = error.message; });
      }));
    }
    actions.append(action("Exportar meus dados", handle(download)), action("Excluir diagnóstico", () => {
      feedback.textContent = "A exclusão remove o progresso e invalida seus links de retomada.";
      const confirm = action("Confirmar exclusão", handle(async () => {
        await request("/lgpd/excluir", {});
        consent = false;
        clearTelemetry();
        location.reload();
      }));
      actions.replaceChildren(confirm, action("Cancelar", () => element.close()));
    }), action("Fechar", () => element.close()));
    element.append(actions, feedback);
    element.showModal();
  };

  $("next").disabled = true;
  request("/progresso").then(async (data) => {
    let pendingRevocation = false;
    try { pendingRevocation = localStorage.getItem("adtis_filho_revogacao") === "pendente"; } catch {}
    if (pendingRevocation && data.consentimento) {
      try {
        await request("/consentimento/revogar", { sessao_id: session, etapa: 1 });
        try { localStorage.removeItem("adtis_filho_revogacao"); } catch {}
      } catch (error) {
        announce(error.message);
      }
      data = { ...data, consentimento: false, tem_registros: true };
    }
    if (resumeToken && data.consentimento) {
      const token = resumeToken;
      resumeToken = null;
      data = await request("/retomada", { token }).catch((error) => {
        announce(error.message);
        return data;
      });
    }
    applyState(data);
    initialized = true;
    if (consent) entry();
    else {
      void request("/visita", {}).catch(() => {});
      if (resumeToken) announce("Aceite o termo para retomar o diagnóstico.");
    }
  }).catch(() => announce("Não foi possível carregar seu progresso. Recarregue a página."))
    .finally(() => { $("next").disabled = !initialized; });
})();
