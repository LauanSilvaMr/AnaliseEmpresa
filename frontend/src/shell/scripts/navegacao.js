/* Navegação entre os painéis internos. */
(function(){
  var map = {
    visao:'visao-geral',
    analises:'central-analise',
    pessoas:'gestao-de-pessoas',
    ranking:'ranking-geral',
    acompanhamento:'acompanhamento-empresarial',
    diagnostico:'web-analytics',
    analytics:'web-analytics',
    administracao:'web-analytics'
  };
  var hashes = {
    visao:'#visao-geral',
    analises:'#central-analise',
    pessoas:'#gestao-de-pessoas',
    ranking:'#ranking-geral',
    acompanhamento:'#acompanhamento-empresarial',
    diagnostico:'#diagnostico-empresarial',
    analytics:'#web-analytics',
    administracao:'#administracao-disec'
  };
  var hubTabs = {
    analytics:'global_analytics',
    diagnostico:'child_diagnostics',
    administracao:'admin_disec'
  };
  // Wait for the authenticated bridge or the explicitly identified static preview.
  var authorizedViews = [];
  function lerRota(){
    if(window.location.hash===hashes.analises)return 'analises';
    if(window.location.hash===hashes.pessoas)return 'pessoas';
    if(window.location.hash===hashes.ranking)return 'ranking';
    if(window.location.hash===hashes.acompanhamento)return 'acompanhamento';
    if(window.location.hash===hashes.diagnostico)return 'diagnostico';
    if(window.location.hash===hashes.analytics)return 'analytics';
    var adminHash=window.location.hash.split('?')[0];
    if(adminHash===hashes.administracao||adminHash==='#administracao')return 'administracao';
    return 'visao';
  }
  function syncHubTab(tab){
    var frame = document.getElementById('adtis-analytics-frame');
    if(!frame||!tab)return;
    frame.dataset.pendingHubTab = tab;
    if(!frame.dataset.hubListenerBound){
      frame.dataset.hubListenerBound = '1';
      frame.addEventListener('load',function(){
        var nextTab = frame.dataset.pendingHubTab;
        if(nextTab && frame.contentWindow){
          frame.contentWindow.postMessage({type:'adtis:set-hub-tab',tab:nextTab},window.location.origin);
        }
      });
    }
    if(frame.contentWindow){
      frame.contentWindow.postMessage({type:'adtis:set-hub-tab',tab:tab},window.location.origin);
    }
  }
  function getSessionId(){
    var sid = sessionStorage.getItem('adtis_v4_sid') || ('sess_' + crypto.randomUUID().slice(0,12));
    sessionStorage.setItem('adtis_v4_sid', sid);
    return sid;
  }
  function sendTelemetry(eventName, pageId, props){
    if(!window.ADTIS_LIVE)return;
    try{
      fetch('/api/analytics/events', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        keepalive: true,
        body: JSON.stringify({
          event_id: 'evt_' + crypto.randomUUID(),
          event_name: eventName,
          schema_version: '1.0',
          occurred_at: new Date().toISOString(),
          system: 'adtis_principal',
          service: 'adtis-shell-web',
          environment: 'production',
          session_id: getSessionId(),
          page_id: String(pageId || '/').split('?')[0].slice(0,160),
          trace_id: 'tr_' + crypto.randomUUID().slice(0,10),
          origin: 'real_telemetry',
          properties: props || {}
        })
      }).catch(function(){});
    }catch(_err){}
  }
  function trackNavigation(view){
    sendTelemetry('page_view', '/' + view, { feature: view });
  }
  if(typeof window.setInterval==='function'){
    window.setInterval(function(){
      if(document.visibilityState==='visible')sendTelemetry('session_heartbeat', '/' + lerRota(), { feature: lerRota() });
    }, 45000);
  }
  if(typeof window.addEventListener==='function'){
    window.addEventListener('error', function(ev){
      var msg = ev && ev.message ? String(ev.message).slice(0,120) : 'Error';
      sendTelemetry('js_exception', '/' + lerRota(), { error_code: 'WINDOW_ERROR', note: msg, error_signature: 'adtis_principal:js_exception:/' + lerRota() });
    });
    window.addEventListener('unhandledrejection', function(ev){
      var reason = ev && ev.reason && ev.reason.name ? String(ev.reason.name).slice(0,80) : 'UnhandledRejection';
      sendTelemetry('js_exception', '/' + lerRota(), { error_code: 'UNHANDLED_REJECTION', note: reason, error_signature: 'adtis_principal:js_exception:/' + lerRota() });
    });
  }
  function mostrar(v, atualizarUrl){
    var view = map[v] ? v : 'visao';
    if(authorizedViews&&!authorizedViews.includes(view))view=authorizedViews[0];
    var activePanelId = map[view];
    var seenPanels = {};
    Object.keys(map).forEach(function(name){
      var panelId = map[name];
      if(!panelId || seenPanels[panelId])return;
      seenPanels[panelId] = true;
      var panel = document.getElementById(panelId);
      if(panel)panel.hidden = panelId !== activePanelId;
    });
    if(hubTabs[view])syncHubTab(hubTabs[view]);
    // Each selected panel obtains a fresh authorized server projection.
    if(view==='visao'&&window.ADTIS_LIVE&&window.ADTIS_BRIDGE_STATUS==='ready')window.adtisApiReal?.refresh();
    if(view==='analises')window.adtisAtualizarAnalises?.();
    if(view==='pessoas')window.adtisAtualizarPessoas?.();
    if(view==='ranking' && window.adtisAtualizarRanking)window.adtisAtualizarRanking();
    trackNavigation(view);
    document.querySelectorAll('.adtis-navigation [data-adtis-view]').forEach(function(a){
      var active = a.dataset.adtisView === view;
      a.classList.toggle('adtis-nav-active',active);
      if(active)a.setAttribute('aria-current','page');
      else a.removeAttribute('aria-current');
    });
    if(atualizarUrl&&view){
      try{history.replaceState(null,'',hashes[view]);}catch(err){}
    }
    window.scrollTo(0,0);
    window.dispatchEvent(new CustomEvent('adtis:panel-changed',{detail:{view:view}}));
  }
  window.adtisMostrarPainel=mostrar;
  window.adtisRevalidateNavigation=function(views){
    authorizedViews=views||null;
    mostrar(lerRota(),false);
  };
  document.addEventListener('click',function(event){
    var link = event.target.closest('.adtis-navigation [data-adtis-view]');
    if(!link)return;
    event.preventDefault();
    mostrar(link.dataset.adtisView,true);
  });
  window.addEventListener('hashchange',function(){mostrar(lerRota(),false);});
  if(document.readyState==='loading'){
    document.addEventListener('DOMContentLoaded',function(){mostrar(lerRota(),false);});
  }else mostrar(lerRota(),false);

  // Sino de Notificações ao vivo conectado aos alertas novos do PostgreSQL
  function refreshAlertBell(){
    if(!window.ADTIS_LIVE || typeof document.querySelector!=='function')return;
    var btn = document.querySelector('button[aria-label="Notificações"]');
    if(!btn)return;
    try{
      var slot = typeof sessionStorage!=='undefined' ? sessionStorage.getItem('adtis-account-tab-v1') : null;
      var hdrs = slot && /^(legacy|[a-f0-9]{32})$/.test(slot) ? {'X-ADTIS-Account': slot} : {};
      fetch('/api/analytics/child-alerts?status=NOVO', {credentials:'same-origin', headers:hdrs})
        .then(function(r){ return r.ok ? r.json() : null; })
        .then(function(d){
          if(!d || !Array.isArray(d.items))return;
          var count = d.items.length;
          btn.style.position = 'relative';
          var badge = btn.querySelector('.adtis-alert-badge');
          if(!badge && count > 0){
            badge = document.createElement('span');
            badge.className = 'adtis-alert-badge';
            badge.style.cssText = 'position:absolute;top:-4px;right:-4px;min-width:18px;height:18px;padding:0 5px;border-radius:999px;background:#b91c1c;color:#fff;font-size:11px;font-weight:800;line-height:18px;text-align:center;';
            btn.appendChild(badge);
          }
          if(badge){
            badge.textContent = count > 99 ? '99+' : String(count);
            badge.hidden = count === 0;
          }
          btn.title = count > 0 ? count + ' alerta(s) novo(s) no Sistema Filho' : 'Notificações (sem alertas novos)';
        }).catch(function(){});
    }catch(_err){}
  }
  if(typeof document.addEventListener==='function'){
    document.addEventListener('click',function(ev){
      var bell = ev.target && ev.target.closest ? ev.target.closest('button[aria-label="Notificações"]') : null;
      if(!bell)return;
      mostrar('diagnostico', true);
    });
  }
  if(typeof window.addEventListener==='function'){
    window.addEventListener('adtis:domain-invalidated', refreshAlertBell);
    window.addEventListener('adtis:session-ready', refreshAlertBell);
  }
  if(typeof window.setInterval==='function'){
    window.setInterval(refreshAlertBell, 30000);
  }

  // Paleta de Comandos Global (⌘K / Ctrl+K) + Busca Unificada (/api/search)
  function openCommandPalette(initialQuery){
    if(!window.ADTIS_LIVE || typeof document==='undefined')return;
    var existing = document.getElementById('adtis-cmdk-modal');
    if(existing){
      var inp = existing.querySelector('input');
      if(initialQuery!==undefined && inp) inp.value = initialQuery;
      existing.hidden = false;
      inp?.focus();
      return;
    }
    var modal = document.createElement('div');
    modal.id = 'adtis-cmdk-modal';
    modal.setAttribute('role','dialog');
    modal.setAttribute('aria-modal','true');
    modal.setAttribute('aria-label','Busca Global ADTIS');
    modal.style.cssText = 'position:fixed;inset:0;z-index:9999;background:rgba(13,41,37,0.45);display:flex;align-items:flex-start;justify-content:center;padding-top:80px;';
    var box = document.createElement('div');
    box.style.cssText = 'width:min(640px,94vw);background:#fff;border:1px solid #d7e5df;border-radius:16px;box-shadow:0 24px 48px rgba(13,41,37,0.22);overflow:hidden;font-family:Plus Jakarta Sans,system-ui,sans-serif;';
    box.innerHTML = '<div style="padding:12px 16px;border-bottom:1px solid #e1eae6;display:flex;align-items:center;gap:10px;"><input id="adtis-cmdk-input" type="search" placeholder="Buscar startups, diagnósticos ou ir para módulo (ESC para fechar)..." style="flex:1;border:0;outline:0;font-size:14px;color:#0d2925;"><button type="button" id="adtis-cmdk-close" style="border:1px solid #e1eae6;background:#f1f5f3;border-radius:6px;padding:4px 8px;font-size:12px;">ESC</button></div><div id="adtis-cmdk-results" style="max-height:380px;overflow-y:auto;padding:8px;"></div>';
    modal.appendChild(box);
    document.body.appendChild(modal);

    var inputEl = box.querySelector('#adtis-cmdk-input');
    var listEl = box.querySelector('#adtis-cmdk-results');
    var selectedIdx = 0;
    var rowButtons = [];
    var shortcuts = [
      { label: 'Visão Geral', view: 'visao', keyHint: 'g + 1' },
      { label: 'Central de Análise', view: 'analises', keyHint: 'g + 2' },
      { label: 'Gestão de Pessoas & Minha Conta', view: 'pessoas', keyHint: 'g + 3' },
      { label: 'Ranking Geral', view: 'ranking', keyHint: 'g + 4' },
      { label: 'Acompanhamento 360°', view: 'acompanhamento', keyHint: 'g + 5' },
      { label: 'Diagnóstico & CRUD Perguntas (Sistema Filho)', view: 'diagnostico', keyHint: 'g + 6' },
      { label: 'Web Analytics (Tempo Real)', view: 'analytics', keyHint: 'g + 7' },
      { label: 'Administração, E-mail, Automação & DISEC', view: 'administracao', keyHint: 'g + 8' }
    ];

    function slotHeaders(){
      var slot = typeof sessionStorage!=='undefined' ? sessionStorage.getItem('adtis-account-tab-v1') : null;
      return slot && /^(legacy|[a-f0-9]{32})$/.test(slot) ? {'X-ADTIS-Account': slot, 'Content-Type':'application/json'} : {'Content-Type':'application/json'};
    }

    function runJobFromCmd(jobKey, label){
      fetch('/api/analytics/jobs/' + encodeURIComponent(jobKey) + '/run', {
        method: 'POST', credentials: 'same-origin', headers: slotHeaders(), body: '{}'
      }).then(function(r){ return r.json().catch(function(){return null;}); })
        .then(function(d){
          var msg = d && d.run ? label + ': ' + d.run.summary : label + ' acionado.';
          if(typeof window.alert === 'function' && (!d || !d.run)){}
          var pill = document.getElementById('notif-status');
          if(pill) pill.title = msg;
        }).catch(function(){});
    }

    var commands = [
      { label: 'Nova Startup (Abrir cadastro rápido)', sub: 'Ação rápida', run: function(){ var b = document.querySelector('[data-nova-startup], #btn-nova-startup, .btn-nova-startup'); if(b) b.click(); else mostrar('analises', true); } },
      { label: 'Abrir Sistema Filho (/diagnostico)', sub: 'Formulário público', run: function(){ window.open('/diagnostico', '_blank', 'noopener'); } },
      { label: 'Abrir Painel do Cliente (/cliente/padrao-adtis)', sub: 'Portal Executivo', run: function(){ window.open('/cliente/padrao-adtis', '_blank', 'noopener'); } },
      { label: 'Login, Cadastro ou Trocar Conta (/pages/acesso.html)', sub: 'Acesso', run: function(){ location.href = '/pages/acesso.html'; } },
      { label: 'Executar Varredura SLA Agora', sub: 'Rotina horária', run: function(){ runJobFromCmd('hourly_sla_scan', 'Varredura SLA'); } },
      { label: 'Atualizar Rollups Analíticos Agora', sub: 'PostgreSQL 16', run: function(){ runJobFromCmd('hourly_rollup_refresh', 'Rollups 1m'); } },
      { label: 'Gerar Resumo Executivo Diário Agora', sub: 'Automação', run: function(){ runJobFromCmd('daily_health_digest', 'Resumo Diário'); } },
      { label: 'Laboratório DISEC & Simulador "E Se?"', sub: 'Captação & Avaliação', run: function(){ mostrar('diagnostico', true); } },
      { label: 'Atalhos de Teclado (?)', sub: 'Ajuda rápida', run: function(){ openShortcutsHelp(); } }
    ];

    function highlightSelection(){
      rowButtons.forEach(function(btn, idx){
        btn.style.background = idx === selectedIdx ? '#eef6f3' : 'transparent';
      });
    }

    function renderList(q, data){
      listEl.innerHTML = '';
      rowButtons = [];
      selectedIdx = 0;
      var term = String(q||'').toLowerCase().trim();
      var addHeading = function(txt){
        var h = document.createElement('div');
        h.textContent = txt;
        h.style.cssText = 'font-size:11px;font-weight:700;color:#4a6560;padding:6px 10px 2px;text-transform:uppercase;';
        listEl.appendChild(h);
      };
      var addRow = function(title, sub, onSelect){
        var idx = rowButtons.length;
        var b = document.createElement('button');
        b.type = 'button';
        b.style.cssText = 'width:100%;text-align:left;padding:8px 10px;border:0;background:transparent;border-radius:8px;display:flex;justify-content:space-between;align-items:center;cursor:pointer;font-size:13px;color:#0d2925;';
        b.onmouseenter = function(){ selectedIdx = idx; highlightSelection(); };
        var left = document.createElement('span');
        left.textContent = title;
        left.style.fontWeight = '600';
        var right = document.createElement('span');
        right.textContent = sub;
        right.style.cssText = 'font-size:11px;color:#4a6560;';
        b.appendChild(left);
        b.appendChild(right);
        b.onclick = function(){ modal.hidden = true; onSelect(); };
        rowButtons.push(b);
        listEl.appendChild(b);
      };
      var matchedCmds = commands.filter(function(c){ return !term || c.label.toLowerCase().indexOf(term) >= 0 || c.sub.toLowerCase().indexOf(term) >= 0; });
      if(matchedCmds.length){
        addHeading('Comandos Rápidos');
        matchedCmds.forEach(function(c){ addRow(c.label, c.sub, c.run); });
      }
      var mods = shortcuts.filter(function(s){ return !term || s.label.toLowerCase().indexOf(term) >= 0; });
      if(mods.length){
        addHeading('Módulos (Atalho g + 1..8)');
        mods.forEach(function(m){ addRow(m.label, m.keyHint || 'Abrir módulo', function(){ mostrar(m.view, true); }); });
      }
      if(data && Array.isArray(data.startups) && data.startups.length){
        addHeading('Startups');
        data.startups.forEach(function(st){
          addRow(st.name, (st.sector||'') + ' · ' + (st.city||''), function(){ mostrar('analises', true); });
        });
      }
      if(data && Array.isArray(data.diagnostics) && data.diagnostics.length){
        addHeading('Diagnósticos do Sistema Filho');
        data.diagnostics.forEach(function(d){
          addRow(d.organizacao || d.person_id, 'Etapa ' + d.stage + ' · ' + (d.setor||''), function(){ mostrar('diagnostico', true); });
        });
      }
      highlightSelection();
    }

    var searchTimer = null;
    function queryNow(){
      var val = inputEl.value.trim();
      renderList(val, null);
      clearTimeout(searchTimer);
      searchTimer = setTimeout(function(){
        fetch('/api/search?q=' + encodeURIComponent(val), {credentials:'same-origin', headers:slotHeaders()})
          .then(function(r){ return r.ok ? r.json() : null; })
          .then(function(d){ if(d) renderList(inputEl.value.trim(), d); })
          .catch(function(){});
      }, 150);
    }

    inputEl.addEventListener('input', queryNow);
    inputEl.addEventListener('keydown', function(ev){
      if(!rowButtons.length) return;
      if(ev.key === 'ArrowDown'){
        ev.preventDefault();
        selectedIdx = (selectedIdx + 1) % rowButtons.length;
        highlightSelection();
        rowButtons[selectedIdx]?.scrollIntoView({block:'nearest'});
      }else if(ev.key === 'ArrowUp'){
        ev.preventDefault();
        selectedIdx = (selectedIdx - 1 + rowButtons.length) % rowButtons.length;
        highlightSelection();
        rowButtons[selectedIdx]?.scrollIntoView({block:'nearest'});
      }else if(ev.key === 'Enter'){
        ev.preventDefault();
        rowButtons[selectedIdx]?.click();
      }
    });
    box.querySelector('#adtis-cmdk-close').addEventListener('click', function(){ modal.hidden = true; });
    modal.addEventListener('click', function(ev){ if(ev.target === modal) modal.hidden = true; });
    if(initialQuery!==undefined) inputEl.value = initialQuery;
    queryNow();
    setTimeout(function(){ inputEl.focus(); }, 20);
  }

  function openShortcutsHelp(){
    if(typeof document==='undefined') return;
    var existing = document.getElementById('adtis-shortcuts-modal');
    if(existing){ existing.hidden = false; return; }
    var modal = document.createElement('div');
    modal.id = 'adtis-shortcuts-modal';
    modal.setAttribute('role','dialog');
    modal.setAttribute('aria-modal','true');
    modal.setAttribute('aria-label','Atalhos Globais ADTIS');
    modal.style.cssText = 'position:fixed;inset:0;z-index:9998;background:rgba(13,41,37,0.45);display:flex;align-items:center;justify-content:center;';
    modal.innerHTML = '<div style="width:min(460px,92vw);background:#fff;border:1px solid #d7e5df;border-radius:14px;padding:18px 20px;font-family:Plus Jakarta Sans,system-ui,sans-serif;color:#0d2925;">'
      + '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;"><strong>Atalhos & Comandos ADTIS</strong><button type="button" id="adtis-help-close" style="border:1px solid #e1eae6;background:#f1f5f3;border-radius:6px;padding:4px 8px;font-size:12px;">ESC</button></div>'
      + '<ul style="list-style:none;padding:0;margin:0;display:grid;gap:6px;font-size:13px;">'
      + '<li><code>⌘K / Ctrl+K</code> — Paleta de Comandos & Busca Global</li>'
      + '<li><code>g + 1..8</code> — Alternar entre os 8 módulos do sistema</li>'
      + '<li><code>?</code> — Abrir esta lista de atalhos</li>'
      + '<li><code>ESC</code> — Fechar paletas e janelas modais</li>'
      + '</ul></div>';
    document.body.appendChild(modal);
    modal.querySelector('#adtis-help-close').addEventListener('click', function(){ modal.hidden = true; });
    modal.addEventListener('click', function(ev){ if(ev.target === modal) modal.hidden = true; });
  }

  if(typeof document.addEventListener==='function'){
    var awaitingGo = false;
    var goTimer = null;
    var goMap = {'1':'visao','2':'analises','3':'pessoas','4':'ranking','5':'acompanhamento','6':'diagnostico','7':'analytics','8':'administracao'};
    document.addEventListener('keydown', function(ev){
      if((ev.ctrlKey || ev.metaKey) && String(ev.key).toLowerCase() === 'k'){
        ev.preventDefault();
        openCommandPalette('');
        return;
      }
      if(ev.key === 'Escape'){
        var m = document.getElementById('adtis-cmdk-modal');
        if(m && !m.hidden) m.hidden = true;
        var h = document.getElementById('adtis-shortcuts-modal');
        if(h && !h.hidden) h.hidden = true;
        awaitingGo = false;
        return;
      }
      var tag = ev.target && ev.target.tagName;
      if(tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || ev.target?.isContentEditable) return;
      if(ev.key === '?' && !ev.ctrlKey && !ev.metaKey){
        ev.preventDefault();
        openShortcutsHelp();
        return;
      }
      if(String(ev.key).toLowerCase() === 'g' && !ev.ctrlKey && !ev.metaKey && !ev.altKey){
        awaitingGo = true;
        clearTimeout(goTimer);
        goTimer = setTimeout(function(){ awaitingGo = false; }, 1200);
        return;
      }
      if(awaitingGo && goMap[ev.key]){
        ev.preventDefault();
        awaitingGo = false;
        clearTimeout(goTimer);
        mostrar(goMap[ev.key], true);
      }
    });
  }
})();
