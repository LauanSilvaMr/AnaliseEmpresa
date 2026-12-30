const el = (tag, text, cls) => {
  const node = document.createElement(tag);
  if (text !== undefined && text !== null) node.textContent = String(text);
  if (cls) node.className = cls;
  return node;
};

function resolveSlug() {
  const m = location.pathname.match(/^\/cliente\/([a-z0-9-]+)$/i);
  if (m) return m[1].toLowerCase();
  const qs = new URLSearchParams(location.search).get('slug');
  if (qs && /^[a-z0-9-]{3,64}$/i.test(qs)) return qs.toLowerCase();
  return 'padrao-adtis';
}

function renderCard(title) {
  const section = el('section', undefined, 'card');
  section.appendChild(el('h2', title));
  return section;
}

function renderBar(label, value, max) {
  const wrap = el('div');
  wrap.style.marginBottom = '10px';
  const top = el('div');
  top.style.cssText = 'display:flex;justify-content:space-between;font-size:13px;font-weight:600;';
  top.append(el('span', label), el('span', `${value} / ${max}`));
  const track = el('div', undefined, 'bar-track');
  const fill = el('div', undefined, 'bar-fill');
  const pct = Math.max(0, Math.min(100, (Number(value) / Number(max || 1)) * 100));
  fill.style.width = `${pct}%`;
  track.appendChild(fill);
  wrap.append(top, track);
  return wrap;
}

function renderPortalPayload(data, slug) {
  const root = document.getElementById('client-root');
  const errBox = document.getElementById('client-error');
  errBox.hidden = true;

  const portal = data.portal;
  if (/^#[0-9a-fA-F]{6}$/.test(portal.accent_color || '')) {
    document.documentElement.style.setProperty('--accent', portal.accent_color);
  }

  document.title = `${portal.title} · ADTIS`;
  document.getElementById('client-eyebrow').textContent = `${portal.client_name} · /cliente/${portal.slug}`;
  document.getElementById('client-title').textContent = portal.title;
  document.getElementById('client-welcome').textContent = portal.welcome_message || '';

  const actions = document.getElementById('client-actions');
  if (data.export_report_enabled && !actions.querySelector('[data-export-btn="1"]')) {
    const printBtn = el('button', 'Imprimir / Exportar PDF', 'btn');
    printBtn.type = 'button';
    printBtn.dataset.exportBtn = '1';
    printBtn.onclick = () => window.print();
    actions.appendChild(printBtn);
  }

  root.replaceChildren();

  // 1. Avisos Fixados pelo Consultor
  if (Array.isArray(portal.pinned_notices) && portal.pinned_notices.length) {
    const noticeGrid = el('div', undefined, 'grid cols-2');
    portal.pinned_notices.forEach((n) => {
      const box = el('div', undefined, `notice ${n.level === 'warning' ? 'warning' : ''}`);
      box.append(el('strong', n.title), el('p', n.message, 'muted'));
      noticeGrid.appendChild(box);
    });
    root.appendChild(noticeGrid);
  }

  // 2. KPIs & Metas Combinadas
  if (Array.isArray(portal.custom_kpis) && portal.custom_kpis.length) {
    const kpiGrid = el('div', undefined, 'grid cols-3');
    portal.custom_kpis.forEach((kpi) => {
      const card = el('div', undefined, 'card');
      card.append(
        el('div', kpi.label, 'muted'),
        el('div', kpi.value, 'kpi-value'),
        el('div', kpi.target || '', 'kpi-target'),
      );
      kpiGrid.appendChild(card);
    });
    root.appendChild(kpiGrid);
  }

  // 3. Jornada em 5 Etapas
  if (data.journey && Array.isArray(data.journey.steps)) {
    const jCard = renderCard('Jornada da Organização');
    const stageMap = {
      REGISTERED: 0,
      EM_TRIAGEM: 1,
      IN_TRIAGE: 1,
      EM_AUDITORIA: 2,
      IN_EVALUATION: 2,
      EM_REVISAO: 2,
      PUBLICADA: 3,
      PUBLISHED: 3,
    };
    const activeIdx = stageMap[String(data.journey.current_stage || '').toUpperCase()] ?? 2;
    const row = el('div', undefined, 'pill-row');
    data.journey.steps.forEach((label, idx) => {
      const cls = idx < activeIdx ? 'step-pill done' : idx === activeIdx ? 'step-pill active' : 'step-pill';
      row.appendChild(el('span', `${idx < activeIdx ? '✓ ' : ''}${idx + 1}. ${label}`, cls));
    });
    jCard.appendChild(row);
    const wrap = el('div', undefined, 'grid');
    wrap.appendChild(jCard);
    root.appendChild(wrap);
  }

  // 4. Score DISEC + Benchmark do Setor
  if (data.disec_score || data.sector_benchmark) {
    const twoCol = el('div', undefined, 'grid cols-2');
    if (data.disec_score) {
      const sCard = renderCard(`Avaliação DISEC · Trilha ${data.disec_score.track || 'Em apuração'}`);
      if (data.disec_score.pillars) {
        const p = data.disec_score.pillars;
        const pillarMax = Math.max(Number(p.maturity || 0), Number(p.alignment || 0), Number(p.readiness || 0)) > 5 ? 100 : 5;
        sCard.append(
          renderBar('Maturidade (40%)', p.maturity ?? 0, pillarMax),
          renderBar('Alinhamento DISEC (40%)', p.alignment ?? 0, pillarMax),
          renderBar('Prontidão Operacional (20%)', p.readiness ?? 0, pillarMax),
        );
      }
      if (data.disec_score.overall !== null && data.disec_score.overall !== undefined) {
        sCard.appendChild(
          el('p', `Índice Ponderado: ${data.disec_score.overall}/5 (${data.disec_score.score_100}/100)`, 'muted'),
        );
      }
      if (data.disec_score.recommendation) {
        sCard.appendChild(el('p', data.disec_score.recommendation));
      }
      twoCol.appendChild(sCard);
    }

    if (data.sector_benchmark) {
      const b = data.sector_benchmark;
      const bCard = renderCard(`Benchmark Anônimo · ${b.sector}`);
      bCard.append(
        renderBar('Sua Pontuação', data.disec_score?.score_100 ?? 0, 100),
        renderBar('Mediana do Setor', b.sector_avg_score, 100),
        renderBar('Média Geral do Ecossistema', b.ecosystem_avg_score, 100),
        el('p', `Comparação 100% anônima baseada em ${b.sample_size} organizações avaliadas.`, 'muted'),
      );
      twoCol.appendChild(bCard);
    }
    root.appendChild(twoCol);
  }

  // 5. Plano de Ação + Pendências Documentais
  if (data.action_plan || data.documents) {
    const twoCol = el('div', undefined, 'grid cols-2');
    if (data.action_plan) {
      const pCard = renderCard(
        `Plano de Ação (${data.action_plan.open_tasks} abertas · ${data.action_plan.done_tasks} concluídas)`,
      );
      (data.action_plan.highlights || []).forEach((t) => {
        const item = el('div', undefined, 'list-item');
        item.append(el('span', t.title), el('span', t.state, 'badge'));
        pCard.appendChild(item);
      });
      twoCol.appendChild(pCard);
    }
    if (data.documents) {
      const dCard = renderCard(
        `Documentação (${data.documents.pending_count} pendente(s) · ${data.documents.approved_count} aprovada(s))`,
      );
      (data.documents.items || []).forEach((d) => {
        const item = el('div', undefined, 'list-item');
        item.append(el('span', d.title), el('span', d.state, 'badge'));
        dCard.appendChild(item);
      });
      twoCol.appendChild(dCard);
    }
    root.appendChild(twoCol);
  }

  // 6. Mentorias, Oportunidades & Canais de Contato
  if (data.meetings || data.opportunities || data.communications) {
    const threeCol = el('div', undefined, 'grid cols-3');
    if (data.meetings) {
      const mCard = renderCard('Próximas Mentorias & Marcos');
      if (!data.meetings.length) {
        mCard.appendChild(el('p', 'Nenhuma mentoria agendada no período.', 'muted'));
      } else {
        data.meetings.forEach((m) => {
          const item = el('div', undefined, 'list-item');
          const dt = m.starts_at ? new Date(m.starts_at).toLocaleDateString('pt-BR') : '';
          item.append(el('span', `${m.title}${m.mentor_name ? ` (${m.mentor_name})` : ''}`), el('span', dt, 'badge'));
          mCard.appendChild(item);
        });
      }
      threeCol.appendChild(mCard);
    }

    if (data.opportunities) {
      const oCard = renderCard('Oportunidades Compatíveis');
      data.opportunities.forEach((o) => {
        const item = el('div', undefined, 'list-item');
        item.append(el('span', o.title), el('span', o.badge, 'badge'));
        oCard.appendChild(item);
      });
      threeCol.appendChild(oCard);
    }

    if (data.communications) {
      const cCard = renderCard('Atendimento & Ações');
      if (data.communications.contact_email) {
        const mail = el('a', `E-mail: ${data.communications.contact_email}`);
        mail.href = `mailto:${data.communications.contact_email}`;
        mail.style.cssText = 'display:block;margin-bottom:8px;font-weight:600;color:var(--accent);';
        cCard.appendChild(mail);
      }
      if (data.communications.contact_whatsapp) {
        const digits = String(data.communications.contact_whatsapp).replace(/\D/g, '');
        if (digits.length >= 10) {
          const wa = el('a', `WhatsApp: ${data.communications.contact_whatsapp}`);
          wa.href = `https://wa.me/${digits}`;
          wa.target = '_blank';
          wa.rel = 'noopener noreferrer';
          wa.style.cssText = 'display:block;margin-bottom:8px;font-weight:600;color:var(--accent);';
          cCard.appendChild(wa);
        }
      }
      cCard.appendChild(
        el('p', 'Para enviar evidências documentais ou falar diretamente com seu consultor, entre no Portal Empresa.', 'muted'),
      );
      threeCol.appendChild(cCard);
    }
    root.appendChild(threeCol);
  }
  void slug;
}

function renderPinGate(meta, slug) {
  const root = document.getElementById('client-root');
  if (/^#[0-9a-fA-F]{6}$/.test(meta.accent_color || '')) {
    document.documentElement.style.setProperty('--accent', meta.accent_color);
  }
  document.title = `${meta.title} · Acesso por PIN`;
  document.getElementById('client-eyebrow').textContent = `${meta.client_name} · Painel Protegido`;
  document.getElementById('client-title').textContent = meta.title;
  document.getElementById('client-welcome').textContent =
    'Este painel executivo está protegido por código de acesso (PIN) institucional definido pelo Superadmin.';

  const card = renderCard('Desbloquear Painel com Código PIN');
  card.style.marginTop = '18px';
  card.style.maxWidth = '460px';

  const form = document.createElement('form');
  form.style.cssText = 'display:flex;flex-direction:column;gap:10px;';

  const input = document.createElement('input');
  input.type = 'password';
  input.required = true;
  input.minLength = 4;
  input.maxLength = 24;
  input.placeholder = 'Informe o código PIN do cliente';
  input.style.cssText =
    'padding:10px 12px;border:1px solid var(--line);border-radius:10px;font-size:14px;background:#f8fbfa;';

  const statusMsg = el('p', '', 'muted');
  statusMsg.style.margin = '0';

  const btn = el('button', 'Desbloquear Painel', 'btn primary');
  btn.type = 'submit';
  btn.style.cssText =
    'background:var(--accent);color:#fff;border-color:var(--accent);justify-content:center;';

  form.onsubmit = async (e) => {
    e.preventDefault();
    statusMsg.textContent = 'Verificando código PIN...';
    statusMsg.style.color = 'var(--mute)';
    try {
      const unlockRes = await fetch(`/api/public/client-portal/${encodeURIComponent(slug)}/unlock`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pin: input.value.trim() }),
      });
      const unlocked = await unlockRes.json().catch(() => null);
      if (!unlockRes.ok || !unlocked?.portal) {
        statusMsg.textContent = unlocked?.message || 'Código PIN inválido. Verifique com seu consultor.';
        statusMsg.style.color = '#991b1b';
        return;
      }
      renderPortalPayload(unlocked, slug);
    } catch {
      statusMsg.textContent = 'Falha ao validar código PIN.';
      statusMsg.style.color = '#991b1b';
    }
  };

  form.append(input, btn, statusMsg);
  card.appendChild(form);
  root.replaceChildren(card);
}

async function initClientPanel() {
  const slug = resolveSlug();
  const root = document.getElementById('client-root');
  const errBox = document.getElementById('client-error');

  try {
    const res = await fetch(`/api/public/client-portal/${encodeURIComponent(slug)}`, {
      cache: 'no-store',
    });
    const data = await res.json().catch(() => null);

    if (res.status === 401 && data?.access_mode === 'AUTHENTICATED') {
      document.getElementById('client-title').textContent = 'Acesso Autenticado Necessário';
      document.getElementById('client-welcome').textContent =
        data?.message || 'Este painel exige autenticação ativa no Portal Empresa.';
      const card = renderCard('Entre com sua Conta Institucional');
      card.style.marginTop = '18px';
      const link = el('a', 'Ir para Login do Portal Empresa', 'btn primary');
      link.href = data.login_url || '/pages/acesso.html?mode=login';
      link.style.cssText = 'background:var(--accent);color:#fff;border-color:var(--accent);margin-top:8px;';
      card.append(
        el('p', 'O administrador restringiu este painel apenas a usuários autenticados da organização.', 'muted'),
        link,
      );
      root.replaceChildren(card);
      return;
    }

    if (res.ok && data?.locked && data?.access_mode === 'PIN' && data?.portal) {
      renderPinGate(data.portal, slug);
      return;
    }

    if (!res.ok || !data?.portal) {
      errBox.hidden = false;
      errBox.textContent = data?.detail || data?.message || 'Painel do cliente indisponível no momento.';
      document.getElementById('client-title').textContent = 'Painel não encontrado';
      return;
    }

    renderPortalPayload(data, slug);
  } catch {
    errBox.hidden = false;
    errBox.textContent = 'Não foi possível carregar o painel do cliente.';
  }
}

initClientPanel();
