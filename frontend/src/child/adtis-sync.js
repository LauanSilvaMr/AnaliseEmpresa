/* ADTIS V4 · Ponte segura do Sistema Filho (formulário de diagnóstico público em 5 etapas).
   Sem tokens em parâmetros de URL, sem dados fictícios; persiste no PostgreSQL via /api/filho/public-diagnostic
   e envia telemetria real para /api/analytics/events. */
(() => {
  'use strict';

  const FV = '2026.11.1';
  const DRAFT_KEY = 'adtis_filho_draft_v1';
  const PERSON_KEY = 'adtis_filho_person_v1';
  const CONSENT_KEY = 'adtis_filho_consent_at_v1';
  const REV_KEY = 'adtis_filho_rev_v1';

  const uuid = () =>
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, (c) =>
          (Number(c) ^ ((Math.random() * 16) >> (Number(c) / 4))).toString(16),
        );

  const storage = {
    get(key) {
      try {
        return localStorage.getItem(key);
      } catch {
        return null;
      }
    },
    set(key, value) {
      try {
        localStorage.setItem(key, value);
      } catch {
        // Ignora bloqueio de armazenamento
      }
    },
    remove(key) {
      try {
        localStorage.removeItem(key);
      } catch {
        // Ignora bloqueio de armazenamento
      }
    },
  };

  let sessionId = (() => {
    try {
      const existing = sessionStorage.getItem('adtis_filho_sid_v1');
      if (existing) return existing;
      const created = uuid();
      sessionStorage.setItem('adtis_filho_sid_v1', created);
      return created;
    } catch {
      return uuid();
    }
  })();

  let personId = storage.get(PERSON_KEY) || uuid();
  let consentAt = storage.get(CONSENT_KEY) || '';
  let revision = Number(storage.get(REV_KEY) || '0') || 0;
  let stageTimes = {};
  let restoring = false;
  let catalogSent = false;
  let fullCatalogQuestions = [];

  const utmProps = (() => {
    try {
      const qs = new URLSearchParams(window.location.search);
      const out = {};
      for (const k of ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content']) {
        const v = qs.get(k);
        if (v) out[k] = v.slice(0, 60);
      }
      return out;
    } catch {
      return {};
    }
  })();

  // Chip visual discreto de status (preserva o layout do formulário)
  const style = document.createElement('style');
  style.textContent =
    '.sync-chip{position:fixed;left:16px;bottom:16px;z-index:70;display:flex;gap:10px;align-items:center;padding:8px 14px;border-radius:999px;background:rgba(10,32,38,.94);border:1px solid rgba(255,255,255,.2);color:#fff;font:600 .8rem Poppins,system-ui,sans-serif;opacity:0;transform:translateY(8px);transition:.3s;pointer-events:none;max-width:calc(100vw - 32px)}.sync-chip.on{opacity:1;transform:none;pointer-events:auto}.sync-chip.err{border-color:#ff9f99}@media print{.sync-chip{display:none}}';
  document.head.appendChild(style);
  const chip = document.createElement('div');
  chip.className = 'sync-chip';
  chip.setAttribute('role', 'status');
  chip.setAttribute('aria-live', 'polite');
  document.body.appendChild(chip);
  let chipTimer = null;
  function aviso(texto, err = false) {
    chip.className = 'sync-chip on' + (err ? ' err' : '');
    chip.textContent = texto;
    clearTimeout(chipTimer);
    chipTimer = setTimeout(() => chip.classList.remove('on'), 3500);
  }

  function clientMeta() {
    try {
      const ua = navigator.userAgent || '';
      const os = ua.includes('Win') ? 'Windows' : ua.includes('Mac') ? 'macOS' : ua.includes('Linux') ? 'Linux' : ua.includes('Android') ? 'Android' : (ua.includes('iPhone') || ua.includes('iPad')) ? 'iOS' : '';
      let browser = '';
      let bv = '';
      let m;
      if ((m = ua.match(/Firefox\/([\d.]+)/))) { browser = 'Firefox'; bv = m[1]; }
      else if ((m = ua.match(/Edg\/([\d.]+)/))) { browser = 'Edge'; bv = m[1]; }
      else if ((m = ua.match(/Chrome\/([\d.]+)/))) { browser = 'Chrome'; bv = m[1]; }
      else if ((m = ua.match(/Version\/([\d.]+).*Safari/))) { browser = 'Safari'; bv = m[1]; }
      else if (ua.includes('Safari')) { browser = 'Safari'; }
      const w = window.innerWidth || 0;
      const h = window.innerHeight || 0;
      const device_type = w > 0 ? (w < 640 ? 'mobile' : w < 1024 ? 'tablet' : 'desktop') : '';
      const viewport = w > 0 && h > 0 ? `${w}x${h}` : '';
      let acquisition_source = 'direto';
      if (utmProps.utm_source || utmProps.utm_campaign) acquisition_source = 'utm_campanha';
      else if (document.referrer) {
        try {
          const ref = new URL(document.referrer);
          if (ref.origin === window.location.origin) acquisition_source = 'interno';
          else if (/google\.|bing\.|duckduckgo\.|yahoo\./i.test(ref.hostname)) acquisition_source = 'busca_organica';
          else acquisition_source = 'referencia';
        } catch { acquisition_source = 'referencia'; }
      }
      return {
        ...(device_type ? { device_type } : {}),
        ...(os ? { os } : {}),
        ...(browser ? { browser } : {}),
        ...(bv ? { browser_version: bv } : {}),
        ...(viewport ? { viewport } : {}),
        acquisition_source,
      };
    } catch {
      return {};
    }
  }

  function sendAnalytics(eventName, etapa, props = {}) {
    try {
      fetch('/api/analytics/events', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        keepalive: true,
        body: JSON.stringify({
          event_id: 'evt_' + uuid(),
          event_name: eventName,
          schema_version: '1.0',
          occurred_at: new Date().toISOString(),
          system: 'sistema_filho',
          service: 'adtis-filho-web',
          environment: 'production',
          session_id: sessionId,
          page_id: '/diagnostico',
          trace_id: 'tr_' + uuid().slice(0, 10),
          origin: 'real_telemetry',
          properties: { stage: etapa, ...clientMeta(), ...utmProps, ...props },
        }),
      }).catch(() => {});
    } catch {
      // Silencioso
    }
  }

  const val = (id) => {
    const el = document.getElementById(id);
    return el ? el.value.trim() : '';
  };

  function perfil() {
    const aceiteEl = document.getElementById('aceite');
    const verazEl = document.getElementById('veraz');
    return {
      organizacao: val('emp'),
      responsavel: val('resp'),
      email: val('email'),
      telefone: val('tel'),
      tipo: val('tipo'),
      setor: val('setor'),
      porte: val('porte'),
      tempo: val('tempo'),
      aceite_termo: Boolean(aceiteEl && aceiteEl.checked),
      declaracao_veracidade: Boolean(verazEl && verazEl.checked),
    };
  }

  function respostasDaEtapa(n) {
    const [a, b] = window.PG[n - 2];
    const out = [];
    for (let i = a; i < b; i++) {
      const sel = [...document.querySelectorAll(`input[name=q${i}]:checked`)];
      if (sel.length) {
        out.push({
          indice: i,
          valores: sel.map((x) => x.value),
        });
      }
    }
    return out;
  }

  function todasRespostas() {
    const out = [];
    for (let i = 0; i < window.Q.length; i++) {
      const sel = [...document.querySelectorAll(`input[name=q${i}]:checked`)];
      if (sel.length) {
        out.push({
          indice: i,
          valores: sel.map((x) => x.value),
        });
      }
    }
    return out;
  }

  function saveLocalDraft() {
    const aceiteEl = document.getElementById('aceite');
    if (restoring || !aceiteEl || !aceiteEl.checked) return;
    storage.set(PERSON_KEY, personId);
    storage.set(CONSENT_KEY, consentAt || new Date().toISOString());
    storage.set(
      DRAFT_KEY,
      JSON.stringify({
        step: typeof window.step === 'number' ? window.step : 0,
        cong: Boolean(window.cong),
        perfil: perfil(),
        respostas: todasRespostas(),
        stageTimes,
      }),
    );
  }

  function restoreLocalDraft() {
    const raw = storage.get(DRAFT_KEY);
    if (!raw) return;
    try {
      const draft = JSON.parse(raw);
      restoring = true;
      const p = draft.perfil || {};
      for (const [elId, key] of [
        ['emp', 'organizacao'],
        ['resp', 'responsavel'],
        ['email', 'email'],
        ['tel', 'telefone'],
        ['tipo', 'tipo'],
        ['setor', 'setor'],
        ['porte', 'porte'],
        ['tempo', 'tempo'],
      ]) {
        const el = document.getElementById(elId);
        if (el && p[key] != null) el.value = p[key];
      }
      const aceiteEl = document.getElementById('aceite');
      const verazEl = document.getElementById('veraz');
      if (aceiteEl) aceiteEl.checked = Boolean(p.aceite_termo);
      if (verazEl) verazEl.checked = Boolean(p.declaracao_veracidade);
      // As perguntas dependem do tipo e do setor: desenha o mesmo conjunto que o respondente via antes de
      // remarcar as respostas, para que cada índice volte para a pergunta certa.
      const etapa = Number(draft.step);
      if (!draft.cong && etapa >= 1) applyConditionalQuestions();
      for (const r of draft.respostas || []) {
        for (const v of r.valores || []) {
          const opt = document.querySelector(`input[name=q${r.indice}][value="${v}"]`);
          if (opt) opt.checked = true;
        }
      }
      if (draft.stageTimes && typeof draft.stageTimes === 'object') {
        stageTimes = draft.stageTimes;
      }
      // Volta para a etapa em que o respondente parou (diagnóstico ainda não concluído).
      if (!draft.cong && etapa >= 1 && etapa <= 3 && typeof window.adtisIrParaEtapa === 'function') {
        window.adtisIrParaEtapa(etapa);
        aviso('Respostas recuperadas: continue de onde parou.');
      }
      restoring = false;
    } catch {
      restoring = false;
    }
  }

  function buildCatalog() {
    return {
      form_versao: FV,
      perguntas: window.Q.map((q, idx) => ({
        indice: idx,
        etapa: window.PG.findIndex(([x, y]) => idx >= x && idx < y) + 2,
        dimensao: window.DIMS[q.d],
        texto: q.t,
        tipo: q.k,
      })),
    };
  }

  async function persistStage(completedStage) {
    const aceiteEl = document.getElementById('aceite');
    if (!aceiteEl || !aceiteEl.checked) return;

    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    if (!consentAt) {
      consentAt = new Date(nowMs - 2000).toISOString();
      storage.set(CONSENT_KEY, consentAt);
    }

    // Garante timestamps estritamente crescentes entre consentimento e etapas 1..completedStage
    let prevMs = Date.parse(consentAt) || nowMs - 2000;
    const etapas = {};
    for (let s = 1; s <= completedStage; s++) {
      let sMs = stageTimes[s] ? Date.parse(stageTimes[s]) : nowMs - (completedStage - s) * 100;
      if (!Number.isFinite(sMs) || sMs < prevMs) sMs = prevMs + 50;
      if (s === completedStage && sMs < nowMs) sMs = Math.max(prevMs + 50, nowMs);
      const sIso = new Date(sMs).toISOString();
      stageTimes[s] = sIso;
      prevMs = sMs;
      if (s === 1) {
        etapas[1] = { concluida_em: sIso, dados: perfil() };
      } else if (s < 5) {
        etapas[s] = { concluida_em: sIso, dados: respostasDaEtapa(s) };
      } else {
        etapas[5] = { concluida_em: sIso };
      }
    }

    const updatedIso = new Date(Math.max(Date.now(), prevMs + 50)).toISOString();
    revision += 1;
    storage.set(REV_KEY, String(revision));
    saveLocalDraft();

    const payload = {
      id_pessoa: personId,
      versao: revision,
      form_versao: FV,
      etapa_concluida: completedStage,
      consentimento: { versao: FV, em: consentAt },
      etapas,
      atualizado_em: updatedIso,
      catalog: catalogSent ? undefined : buildCatalog(),
    };

    try {
      const res = await fetch('/api/filho/public-diagnostic', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (res.ok) {
        catalogSent = true;
        aviso(completedStage === 5 ? 'Diagnóstico salvo no ADTIS ✓' : `Etapa ${completedStage}/5 salva ✓`);
        if (window.parent && window.parent !== window) {
          try {
            window.parent.postMessage(
              { type: 'adtis:child-diagnostic-saved', stage: completedStage },
              window.location.origin,
            );
          } catch {
            // Ignora erro cross-origin
          }
        }
        sendAnalytics(completedStage === 5 ? 'diagnostic_completed' : 'step_completed', completedStage, {
          organization: perfil().organizacao,
          sector: perfil().setor,
        });
        if (completedStage === 5) {
          sendAnalytics('form_submit', 5, { form_id: 'diagnostico_maturidade', step_number: 5 });
          sendAnalytics('maturity_calculation_complete', 5, { form_id: 'diagnostico_maturidade', step_number: 5 });
        } else {
          sendAnalytics('form_step_complete', completedStage, { form_id: 'diagnostico_maturidade', step_number: completedStage });
        }
      } else {
        // 422 traz o motivo (ex.: e-mail ou telefone obrigatório); mostra ao respondente em vez de um aviso genérico.
        const erro = res.status === 422 ? await res.json().catch(() => null) : null;
        const motivo = erro && erro.detail;
        aviso(motivo ? `Etapa não salva: ${motivo}` : 'Não foi possível sincronizar esta etapa agora.', true);
      }
    } catch {
      aviso('Falha de rede ao salvar etapa.', true);
    }
  }

  // Hooks no fluxo original sem modificar o visual do formulário
  let renderedQuestionsKey = '';
  function applyConditionalQuestions() {
    if (!fullCatalogQuestions.length || typeof window.adtisRenderQuestions !== 'function') return;
    const p = perfil();
    const selType = (p.tipo || '').toLowerCase();
    const selSector = (p.setor || '').toLowerCase();
    const filtered = fullCatalogQuestions.filter((q) => {
      const types = Array.isArray(q.target_types) ? q.target_types.map((v) => String(v).toLowerCase()) : [];
      const sectors = Array.isArray(q.target_sectors) ? q.target_sectors.map((v) => String(v).toLowerCase()) : [];
      const typeOk = !types.length || (selType && types.includes(selType));
      const sectorOk = !sectors.length || (selSector && sectors.includes(selSector));
      return typeOk && sectorOk;
    });
    // Redesenhar apaga as respostas marcadas: só redesenha quando o conjunto de perguntas muda.
    const key = filtered.map((q) => q.id ?? q.prompt).join('|');
    if (filtered.length > 0 && key !== renderedQuestionsKey) {
      renderedQuestionsKey = key;
      window.adtisRenderQuestions(filtered);
    }
  }

  const nextBtn = document.getElementById('next');
  if (nextBtn && typeof nextBtn.onclick === 'function') {
    const nextOrig = nextBtn.onclick;
    nextBtn.onclick = function () {
      const before = typeof window.step === 'number' ? window.step : 0;
      if (before === 0) {
        applyConditionalQuestions();
      }
      nextOrig.apply(this, arguments);
      const after = typeof window.step === 'number' ? window.step : 0;
      if (after > before) {
        void persistStage(before + 1);
      }
    };
  }

  if (typeof window.show === 'function') {
    const showOrig = window.show;
    window.show = function () {
      showOrig.apply(this, arguments);
      if (restoring) return;
      // Avançar ou voltar não dispara "input": grava a etapa atual no rascunho a cada troca.
      saveLocalDraft();
      if (window.step === 4 && window.cong) {
        void persistStage(5);
      }
    };
  }

  document.addEventListener('change', (e) => {
    if (e.target && e.target.id === 'aceite') {
      if (e.target.checked) {
        if (!consentAt) {
          consentAt = new Date().toISOString();
          storage.set(CONSENT_KEY, consentAt);
        }
        saveLocalDraft();
        sendAnalytics('consent_accepted', 1);
        sendAnalytics('form_start', 1, { form_id: 'diagnostico_maturidade', step_number: 1 });
      } else {
        storage.remove(DRAFT_KEY);
        storage.remove(CONSENT_KEY);
        consentAt = '';
      }
    } else {
      saveLocalDraft();
    }
  });
  document.addEventListener('input', saveLocalDraft);

  document.addEventListener('click', (e) => {
    const contactEl = e.target.closest('#lure a, #stickyBtn, #cpRes, #pdf, #again, #cpPri');
    if (contactEl) {
      sendAnalytics('contact_request', 5, { button_id: contactEl.id || 'cta' });
    }
  });

  if (typeof window.setInterval === 'function') {
    window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        const curStage = window.step === 4 && window.cong ? 5 : Math.min(Number(window.step || 0), 3) + 1;
        sendAnalytics('session_heartbeat', curStage);
      }
    }, 45000);
  }
  window.addEventListener('pagehide', () => {
    const curStage = window.step === 4 && window.cong ? 5 : Math.min(Number(window.step || 0), 3) + 1;
    sendAnalytics('page_exit', curStage);
  });

  async function loadDynamicQuestions() {
    try {
      const [qRes, instRes] = await Promise.all([
        fetch('/api/filho/questions', { credentials: 'same-origin' }),
        fetch('/api/public/institution', { credentials: 'same-origin' }).catch(() => null),
      ]);
      if (instRes && instRes.ok) {
        const inst = await instRes.json().catch(() => null);
        if (inst && inst.name) {
          document.title = `${inst.name} — Diagnóstico`;
        }
      }
      if (qRes.ok) {
        const data = await qRes.json();
        if (Array.isArray(data?.items) && data.items.length > 0 && typeof window.adtisRenderQuestions === 'function') {
          fullCatalogQuestions = data.items;
          renderedQuestionsKey = data.items.map((q) => q.id ?? q.prompt).join('|');
          window.adtisRenderQuestions(data.items);
        }
      }
    } catch {
      // Mantém perguntas embutidas se houver falha de rede
    } finally {
      restoreLocalDraft();
      sendAnalytics('page_view', 1);
      sendAnalytics('form_view', 1, { form_id: 'diagnostico_maturidade' });
    }
  }

  void loadDynamicQuestions();
})();
