import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, resolve, sep } from 'node:path';
import { test } from 'node:test';
import { chromium } from 'playwright';

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

function createStatefulMockServer(distDir) {
  const base = resolve(distDir);
  let sessionMode = 'INTERNAL'; // 'INTERNAL' | 'UNAUTH' | 'ENTERPRISE' | 'ERROR'
  let profileConflictArmed = true;

  const state = {
    startup: {
      id: 'st-360-e2e',
      name: 'TecnoVerde Bioinsumos',
      sector: 'Bioeconomia & IFA',
      city: 'Recife',
      vertical: 'V1',
      verticalCode: 'V1',
      state: 'PUBLISHED',
      analysisId: 'an-360-e2e',
      responsible: 'Marina Costa',
      createdAt: '2026-09-01T10:00:00.000Z',
      campaignOrigin: 'Ciclo 2026',
      activePlans: 1,
      pendingItems: [
        {
          id: 'pend-e2e-1',
          title: 'Revisar plano financeiro',
          label: 'Revisar plano financeiro',
          type: 'Documento',
          priority: 'Alta',
          responsible: 'Marina Costa',
          dueAt: '2026-12-20T23:59:59.000Z',
          blocking: true,
        },
      ],
      disecPublished: {
        evaluationId: 'ev-v2',
        publishedAt: '2026-10-15T12:00:00.000Z',
        methodVersion: 2,
        result: {
          complete: true,
          final: 4.25,
          status: 'Desenvolver',
          notes: { maturity: 4.2, alignment: 4.4, readiness: 4.1 },
          explanation: 'Evolução consistente após última auditoria DISEC.',
        },
      },
    },
    profile: {
      startupId: 'st-360-e2e',
      revision: 2,
      identity: { type: 'CNPJ', document: '22.333.444/0001-55' },
      data: {
        name: 'TecnoVerde Bioinsumos',
        legalName: 'TecnoVerde Bioinsumos Ltda',
        city: 'Recife',
        state: 'PE',
        sector: 'Bioeconomia & IFA',
        contactName: 'Joana Silva',
      },
      fields: {
        name: { read: true, write: true },
        legalName: { read: true, write: true },
        city: { read: true, write: true },
        state: { read: true, write: true },
        sector: { read: true, write: true },
        contactName: { read: true, write: true },
      },
      history: [{ id: 'ph-1', created_at: '2026-09-10T10:00:00.000Z', actor_id: 'Marina Costa', fields: ['city'] }],
    },
    people: [
      { id: 'usr-1', name: 'Marina Costa', role: 'ANALISTA', active: true },
      { id: 'usr-2', name: 'Carlos Nogueira', role: 'ANALISTA', active: true },
    ],
    evaluations: [
      {
        id: 'ev-v1',
        published_at: '2026-08-10T12:00:00.000Z',
        method_version: 1,
        evaluator_name: 'Carlos Nogueira',
        method: {
          criteria: [{ id: 'c1', name: 'Aderência clínica', pillar: 'alignment', weight: 1 }],
        },
        payload: { scores: [{ id: 'c1', value: 3.5, justification: 'Base inicial' }] },
        result: {
          complete: true,
          final: 3.5,
          status: 'Conectar',
          notes: { maturity: 3.4, alignment: 3.6, readiness: 3.5 },
        },
      },
      {
        id: 'ev-v2',
        published_at: '2026-10-15T12:00:00.000Z',
        method_version: 2,
        evaluator_name: 'Marina Costa',
        method: {
          criteria: [{ id: 'c1', name: 'Aderência clínica', pillar: 'alignment', weight: 1 }],
        },
        payload: { scores: [{ id: 'c1', value: 4.4, justification: 'Validação avançada' }] },
        result: {
          complete: true,
          final: 4.25,
          status: 'Desenvolver',
          notes: { maturity: 4.2, alignment: 4.4, readiness: 4.1 },
        },
      },
    ],
    rankingHistory: [
      { evaluationId: 'ev-v1', date: '2026-08-10T12:00:00.000Z', methodVersion: 1, position: 8, score: 3.5 },
      { evaluationId: 'ev-v2', date: '2026-10-15T12:00:00.000Z', methodVersion: 2, position: 3, score: 4.25 },
    ],
    intelligence: [],
    partnersDirectory: [
      {
        id: 'part-1',
        name: 'Instituto Tecnológico Pernambuco',
        legal_id: '11.222.333/0001-44',
        category: 'ICT',
        tags: ['Bioeconomia'],
        active: true,
        revision: 1,
        legalIdValid: true,
      },
    ],
    opportunities: [
      {
        id: 'opp-1',
        title: 'Piloto Biofábrica Nordeste',
        partner: 'Biofábrica S.A.',
        stage: 'IDENTIFIED',
        category: 'PILOT',
        priority: 'HIGH',
        revision: 1,
        history: [],
      },
    ],
    oppReferences: {
      'opp-1': { revision: 1, links: [] },
    },
    plans: [
      {
        id: 'plan-1',
        title: 'Plano de Consolidação Bioeconomia',
        route: 'Desenvolver',
        state: 'ACTIVE',
        revision: 1,
        objectives: 'Validar lote piloto industrial',
        risks: 'Atraso regulatório',
        created_at: '2026-09-20T10:00:00.000Z',
        tasks: [],
        goals: [],
        meetings: [],
        interactions: [],
      },
    ],
    documents: [
      {
        id: 'doc-1',
        title: 'Comprovante de regularidade fiscal',
        reason: 'Requisito obrigatório do ciclo',
        state: 'SENT',
        revision: 1,
        due_at: '2026-12-15T23:59:59.000Z',
        evidence: [],
      },
    ],
    files: new Map(),
    messages: [{ id: 'msg-1', body: 'Bem-vinda ao acompanhamento ADTIS.', author_name: 'Marina Costa', created_at: '2026-10-01T10:00:00.000Z' }],
    notifications: [
      {
        id: 'not-1',
        kind: 'ALERT',
        event_type: 'DOCUMENT_SENT',
        communication_title: 'Documento enviado aguardando conferência',
        priority: 'HIGH',
        read_at: null,
        created_at: '2026-10-16T10:00:00.000Z',
        startup_reference: 'st-360-e2e',
      },
    ],
    timeline: [
      { id: 'tl-1', kind: 'PLAN_CREATED', next_state: 'ACTIVE', reason: 'Plano inicial', created_at: '2026-09-20T10:00:00.000Z' },
    ],
  };

  let idSeq = 100;
  const nextId = (prefix) => `${prefix}-${++idSeq}`;

  async function readJsonBody(req) {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const raw = Buffer.concat(chunks).toString('utf8');
    return raw ? JSON.parse(raw) : {};
  }

  function sendJson(res, status, body) {
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-cache' });
    res.end(JSON.stringify(body));
  }

  const apiRequests = [];

  const server = createServer(async (req, res) => {
    const url = new URL(req.url ?? '/', 'http://127.0.0.1');
    const path = url.pathname;
    const method = req.method ?? 'GET';

    if (path.startsWith('/api/')) {
      apiRequests.push({ method, path, ts: Date.now() });
      if (path === '/api/session') {
        if (sessionMode === 'UNAUTH') return sendJson(res, 401, { error: 'Sessão expirada' });
        if (sessionMode === 'ERROR') return sendJson(res, 500, { error: 'Erro interno simulado' });
        if (sessionMode === 'ENTERPRISE') {
          return sendJson(res, 200, {
            authenticated: true,
            activeContext: { type: 'ENTERPRISE', startupId: 'st-360-e2e', role: 'GESTOR_STARTUP' },
            actor: { id: 'usr-emp', name: 'Joana Silva' },
            capabilities: [{ context: 'ENTERPRISE', action: 'startup.read', scope: { type: 'STARTUP', id: 'st-360-e2e' } }],
          });
        }
        return sendJson(res, 200, {
          authenticated: true,
          activeContext: { type: 'INTERNAL', role: 'ANALISTA' },
          contexts: [
            { type: 'INTERNAL', role: 'ANALISTA' },
            { type: 'ENTERPRISE', startupId: 'st-360-e2e', role: 'GESTOR_STARTUP' },
          ],
          actor: { id: 'usr-1', name: 'Marina Costa', role: 'ANALISTA' },
          capabilities: [
            'startup.read',
            'startup.profile.write',
            'role.grant',
            'evaluation.read',
            'ranking.read',
            'workflow.read',
            'workflow.manage',
            'document.read',
            'document.request',
            'document.review',
            'reports.read',
          ].map((action) => ({ context: 'INTERNAL', action, scope: { type: 'GLOBAL' } })),
        });
      }

      if (path === '/api/startups' && method === 'GET') {
        return sendJson(res, 200, { items: [state.startup] });
      }

      if (path === '/api/enterprise/startups/st-360-e2e/profile') {
        if (method === 'GET') return sendJson(res, 200, state.profile);
        if (method === 'POST') {
          const body = await readJsonBody(req);
          if (profileConflictArmed) {
            profileConflictArmed = false;
            state.profile = { ...state.profile, revision: state.profile.revision + 1 };
            return sendJson(res, 409, { error: 'Conflito de revisão: cadastro alterado em outra sessão.', code: 'STALE_REVISION' });
          }
          if (body.revision !== state.profile.revision) {
            return sendJson(res, 409, { error: 'Revisão desatualizada.', code: 'STALE_REVISION' });
          }
          const patch = body.patch || body.data || {};
          state.profile = {
            ...state.profile,
            revision: state.profile.revision + 1,
            data: { ...state.profile.data, ...patch },
            history: [
              { id: nextId('ph'), created_at: new Date().toISOString(), actor_id: 'Marina Costa', fields: Object.keys(patch) },
              ...state.profile.history,
            ],
          };
          if (patch.city) state.startup.city = patch.city;
          return sendJson(res, 200, { id: state.profile.startupId, revision: state.profile.revision });
        }
      }

      if (path === '/api/auth/reauthenticate' && method === 'POST') {
        return sendJson(res, 200, { ok: true });
      }
      if (path === '/api/identity/startups/st-360-e2e/portfolio' && method === 'POST') {
        const body = await readJsonBody(req);
        const target = state.people.find((p) => p.id === body.userId);
        if (target) state.startup.responsible = target.name;
        return sendJson(res, 200, { ok: true });
      }

      if (path === '/api/workflow/startups/st-360-e2e/people' || path === '/api/workflow/startups/st-360-e2e/intelligence-owners') {
        return sendJson(res, 200, { items: state.people });
      }
      if (path === '/api/disec/methods') {
        return sendJson(res, 200, { items: [{ version: 2, config: { weights: { maturity: 40, alignment: 40, readiness: 20 }, criteria: [] } }] });
      }
      if (path === '/api/v2/ranking' || path === '/api/v2/reports') {
        return sendJson(res, 200, { items: [] });
      }
      if (path === '/api/disec/analyses/an-360-e2e') {
        return sendJson(res, 200, { items: state.evaluations });
      }
      if (path === '/api/v2/ranking/history') {
        return sendJson(res, 200, { items: state.rankingHistory });
      }

      if (path === '/api/workflow/startups/st-360-e2e/intelligence') {
        if (method === 'GET') {
          const latestTrl = [...state.intelligence].reverse().find((i) => i.kind === 'TRL');
          return sendJson(res, 200, {
            items: state.intelligence,
            metrics: {
              openNeeds: state.intelligence.filter((i) => i.kind === 'NEED' && i.state !== 'RESOLVED').length,
              resolvedNeeds: 0,
              formalizedPartners: 0,
            },
            trl: latestTrl
              ? { level: latestTrl.trl_level, source: latestTrl.source, version: latestTrl.method_version || 'DISEC-TRL-v1' }
              : null,
            timeline: state.intelligence.map((i) => ({ title: i.title, reason: 'Registro E2E', actor_id: 'Marina Costa', created_at: i.created_at })),
          });
        }
        if (method === 'POST') {
          const body = await readJsonBody(req);
          const rec = {
            id: nextId('int'),
            kind: body.kind,
            category: body.category,
            title: body.title,
            description: body.description || null,
            source: body.source,
            priority: body.priority || 'NORMAL',
            state: body.state || 'OPEN',
            assessment: body.assessment || 'DECLARED',
            trl_level: body.trlLevel ?? null,
            method_version: body.methodVersion ?? 'DISEC-TRL-v1',
            revision: 1,
            created_at: new Date().toISOString(),
            history: [{ at: new Date().toISOString(), actor: 'Marina Costa', reason: 'Criado via V3 360' }],
          };
          state.intelligence.unshift(rec);
          return sendJson(res, 201, rec);
        }
      }

      if (path === '/api/workflow/startups/st-360-e2e/insights') {
        return sendJson(res, 200, {
          asOf: new Date().toISOString(),
          matchCount: 1,
          matches: [{ id: 'part-1', name: 'Instituto Tecnológico Pernambuco', criteria: ['Bioeconomia'], linked: false }],
          trlHistory: [],
          trlEvents: [],
          recommendations: [{ reason: 'Necessidade mapeada em Bioeconomia', nextAction: 'Conectar ao ITEP' }],
        });
      }

      if (path === '/api/workflow/startups/st-360-e2e/opportunities') {
        if (method === 'GET') {
          return sendJson(res, 200, {
            items: state.opportunities,
            metrics: {
              total: state.opportunities.length,
              identified: state.opportunities.filter((o) => o.stage === 'IDENTIFIED').length,
              contact: state.opportunities.filter((o) => o.stage === 'CONTACT').length,
              negotiation: state.opportunities.filter((o) => o.stage === 'NEGOTIATION').length,
              won: state.opportunities.filter((o) => o.stage === 'WON').length,
              lost: state.opportunities.filter((o) => o.stage === 'LOST').length,
            },
          });
        }
        if (method === 'POST') {
          const body = await readJsonBody(req);
          const opp = { id: nextId('opp'), ...body, stage: 'IDENTIFIED', revision: 1, history: [] };
          state.opportunities.unshift(opp);
          state.oppReferences[opp.id] = { revision: 1, links: [] };
          return sendJson(res, 201, opp);
        }
      }

      const oppStateMatch = path.match(/^\/api\/workflow\/startups\/st-360-e2e\/opportunities\/([^/]+)\/state$/);
      if (oppStateMatch && method === 'POST') {
        const opp = state.opportunities.find((o) => o.id === oppStateMatch[1]);
        const body = await readJsonBody(req);
        opp.history.push({ before: opp.stage, after: body.stage, reason: body.reason, at: new Date().toISOString() });
        opp.stage = body.stage;
        opp.revision += 1;
        return sendJson(res, 200, opp);
      }

      const oppRefMatch = path.match(/^\/api\/workflow\/startups\/st-360-e2e\/opportunities\/([^/]+)\/references$/);
      if (oppRefMatch) {
        const oppId = oppRefMatch[1];
        const bucket = (state.oppReferences[oppId] ??= { revision: 1, links: [] });
        if (method === 'GET') {
          return sendJson(res, 200, {
            revision: bucket.revision,
            canReadDocuments: true,
            links: bucket.links,
            strategicRecords: [],
            choices: state.partnersDirectory.map((p) => ({ id: p.id, title: p.name })),
          });
        }
        if (method === 'POST') {
          const body = await readJsonBody(req);
          const found = state.partnersDirectory.find((p) => p.id === body.referenceId);
          bucket.links.push({
            kind: body.kind,
            referenceId: body.referenceId,
            title: found?.name ?? body.referenceId,
            active: body.action === 'LINK',
            valid: true,
            link_reason: body.reason,
          });
          bucket.revision += 1;
          return sendJson(res, 200, bucket);
        }
      }

      if (path === '/api/workflow/partners') {
        if (method === 'GET') return sendJson(res, 200, { items: state.partnersDirectory, count: state.partnersDirectory.length, canManage: true });
        if (method === 'POST') {
          const body = await readJsonBody(req);
          const item = { id: nextId('part'), ...body, active: body.active ?? true, revision: 1 };
          state.partnersDirectory.push(item);
          return sendJson(res, 201, item);
        }
      }

      if (path === '/api/workflow/startups/st-360-e2e/plans') {
        if (method === 'GET') return sendJson(res, 200, { items: state.plans });
        if (method === 'POST') {
          const body = await readJsonBody(req);
          const plan = { id: nextId('plan'), ...body, state: 'ACTIVE', revision: 1, created_at: new Date().toISOString(), tasks: [], goals: [], meetings: [], interactions: [] };
          state.plans.unshift(plan);
          return sendJson(res, 201, plan);
        }
      }

      const planGoalMatch = path.match(/^\/api\/development\/plans\/([^/]+)\/goals$/);
      if (planGoalMatch && method === 'POST') {
        const plan = state.plans.find((p) => p.id === planGoalMatch[1]);
        const body = await readJsonBody(req);
        const goal = { id: nextId('goal'), ...body, current_value: body.baseline, state: 'ACTIVE', revision: 1 };
        plan.goals.push(goal);
        return sendJson(res, 201, goal);
      }

      const planTaskMatch = path.match(/^\/api\/workflow\/plans\/([^/]+)\/tasks$/);
      if (planTaskMatch && method === 'POST') {
        const plan = state.plans.find((p) => p.id === planTaskMatch[1]);
        const body = await readJsonBody(req);
        const task = {
          id: nextId('task'),
          plan_id: plan.id,
          title: body.title,
          description: body.description,
          assigned_to: body.assignedTo,
          due_at: body.dueAt,
          state: 'OPEN',
          revision: 1,
          visibility: body.visibility,
          requires_evidence: body.requiresEvidence,
          evidence: [],
        };
        plan.tasks.push(task);
        return sendJson(res, 201, task);
      }

      const planInterMatch = path.match(/^\/api\/workflow\/plans\/([^/]+)\/interactions$/);
      if (planInterMatch && method === 'POST') {
        const plan = state.plans.find((p) => p.id === planInterMatch[1]);
        const body = await readJsonBody(req);
        const inter = { id: nextId('inter'), kind: body.kind, body: body.body, visibility: body.visibility, created_at: new Date().toISOString() };
        plan.interactions.unshift(inter);
        return sendJson(res, 201, inter);
      }

      if (path === '/api/development/mentors') {
        return sendJson(res, 200, { items: [{ id: 'men-1', name: 'Dr. Eduardo Mendes', active: true }] });
      }

      const planMeetMatch = path.match(/^\/api\/development\/plans\/([^/]+)\/meetings$/);
      if (planMeetMatch && method === 'POST') {
        const plan = state.plans.find((p) => p.id === planMeetMatch[1]);
        const body = await readJsonBody(req);
        const m = { id: nextId('meet'), ...body, starts_at: body.startsAt, ends_at: body.endsAt, mentor_name: 'Dr. Eduardo Mendes', state: 'SCHEDULED', revision: 1 };
        plan.meetings.push(m);
        return sendJson(res, 201, m);
      }

      if (path === '/api/workflow/startups/st-360-e2e/documents') {
        if (method === 'GET') return sendJson(res, 200, { items: state.documents });
        if (method === 'POST') {
          const body = await readJsonBody(req);
          const doc = { id: nextId('doc'), ...body, due_at: body.dueAt, state: 'REQUESTED', revision: 1, evidence: [] };
          state.documents.unshift(doc);
          return sendJson(res, 201, doc);
        }
      }

      const docTransMatch = path.match(/^\/api\/workflow\/documents\/([^/]+)\/transition$/);
      if (docTransMatch && method === 'POST') {
        const doc = state.documents.find((d) => d.id === docTransMatch[1]);
        const body = await readJsonBody(req);
        doc.state = body.state;
        doc.validity_date = body.validUntil ?? doc.validity_date ?? null;
        doc.validity_status = body.validUntil ? 'VALID' : doc.validity_status;
        doc.revision += 1;
        return sendJson(res, 200, doc);
      }

      if (path === '/api/files' && method === 'POST') {
        const body = await readJsonBody(req);
        const allowedKeys = ['supplementId', 'taskId', 'submissionId', 'documentId', 'questionId', 'name', 'mime', 'data'];
        const hasUnknownKey = Object.keys(body).some((k) => !allowedKeys.includes(k));
        const targetCount = [body.supplementId, body.taskId, body.submissionId, body.documentId].filter(Boolean).length;
        if (hasUnknownKey || targetCount !== 1) {
          return sendJson(res, 422, { code: 'INVALID_FILE', error: 'Arquivo inválido.' });
        }
        const fileRec = { id: nextId('file'), name: body.name, mime: body.mime, size: 128, created_at: new Date().toISOString() };
        state.files.set(fileRec.id, fileRec);
        if (body.documentId) {
          const doc = state.documents.find((d) => d.id === body.documentId);
          if (doc) doc.evidence.push(fileRec);
        }
        if (body.taskId) {
          for (const plan of state.plans) {
            const t = plan.tasks.find((item) => item.id === body.taskId);
            if (t) t.evidence.push(fileRec);
          }
        }
        return sendJson(res, 201, fileRec);
      }

      if (path === '/api/workflow/startups/st-360-e2e/messages') {
        if (method === 'GET') return sendJson(res, 200, { items: state.messages });
        if (method === 'POST') {
          const body = await readJsonBody(req);
          const msg = { id: nextId('msg'), body: body.body, author_name: 'Marina Costa', created_at: new Date().toISOString() };
          state.messages.push(msg);
          return sendJson(res, 201, msg);
        }
      }

      if (path === '/api/notifications') {
        return sendJson(res, 200, { items: state.notifications });
      }
      const notifReadMatch = path.match(/^\/api\/notifications\/([^/]+)\/read$/);
      if (notifReadMatch && method === 'POST') {
        const notif = state.notifications.find((n) => n.id === notifReadMatch[1]);
        if (notif) notif.read_at = new Date().toISOString();
        return sendJson(res, 200, { ok: true });
      }

      if (path === '/api/workflow/startups/st-360-e2e/timeline') {
        return sendJson(res, 200, { items: state.timeline });
      }
      if (path === '/api/workflow/startups/st-360-e2e/engagement') {
        return sendJson(res, 200, {
          openTasks: state.plans.reduce((a, p) => a + p.tasks.length, 0),
          completedTasks: 0,
          overdueTasks: 0,
          messages30: state.messages.length,
          interactions30: state.plans.reduce((a, p) => a + p.interactions.length, 0),
          meetings30: state.plans.reduce((a, p) => a + p.meetings.length, 0),
          activeOpportunities: state.opportunities.length,
        });
      }

      return sendJson(res, 200, { items: [] });
    }

    try {
      const requested = decodeURIComponent(path === '/' ? '/index.html' : path);
      const full = resolve(base, `.${requested}`);
      if (full !== base && !full.startsWith(base + sep)) {
        res.writeHead(403);
        res.end('Forbidden');
        return;
      }
      const info = await stat(full);
      if (!info.isFile()) throw new Error('Not a file');
      const content = await readFile(full);
      res.writeHead(200, {
        'Content-Type': MIME_TYPES[extname(full)] ?? 'application/octet-stream',
        'Cache-Control': 'no-cache',
      });
      res.end(content);
    } catch {
      res.writeHead(404);
      res.end('Not found');
    }
  });

  return {
    setSessionMode: (m) => {
      sessionMode = m;
    },
    getApiRequestsCount: () => apiRequests.length,
    getApiRequestsSince: (index) => apiRequests.slice(index),
    listen: async () => {
      await new Promise((r) => server.listen(0, '127.0.0.1', r));
      return `http://127.0.0.1:${server.address().port}`;
    },
    close: () => new Promise((r) => server.close(r)),
  };
}

test('360.12 E2E: segurança 401/403/500, fluxo completo persistente e reload no PostgreSQL contract', async (t) => {
  const distDir = resolve(import.meta.dirname, '../dist');
  assert.ok(
    existsSync(resolve(distDir, 'v3/v3-acompanhamento-360.html')),
    'Execute `npm run build` antes do teste E2E.',
  );

  const mock = createStatefulMockServer(distDir);
  const origin = await mock.listen();
  t.after(() => mock.close());

  const browser = await chromium.launch({ headless: true });
  t.after(() => browser.close());

  const ctx = await browser.newContext({ viewport: { width: 1366, height: 820 } });
  const page = await ctx.newPage();

  const url360 = `${origin}/v3/v3-acompanhamento-360.html`;

  // 1) Bloqueio 401 sem sessão (zero dados fictícios)
  mock.setSessionMode('UNAUTH');
  await page.goto(url360, { waitUntil: 'load' });
  await page.waitForSelector('text=Sessão necessária (401)');
  assert.equal(await page.locator('table.data-table tbody tr').count(), 0);

  // 2) Bloqueio 403 / ENTERPRISE -> link oficial /pages/portal-empresa.html
  mock.setSessionMode('ENTERPRISE');
  await page.reload({ waitUntil: 'load' });
  await page.waitForSelector('text=Acesso restrito (403)');
  const portalHref = await page.getByRole('link', { name: 'Abrir Portal Empresa' }).getAttribute('href');
  assert.equal(portalHref, '/pages/portal-empresa.html');

  // 3) Falha 500 explícita sem fallback fictício
  mock.setSessionMode('ERROR');
  await page.reload({ waitUntil: 'load' });
  await page.waitForSelector('text=Indisponibilidade técnica');

  // 4) Sessão autenticada INTERNAL + fluxo completo
  mock.setSessionMode('INTERNAL');
  await page.reload({ waitUntil: 'load' });
  await page.waitForSelector('text=TecnoVerde Bioinsumos');

  // Abrir empresa e verificar links de integração + contagem reduzida de requests (lazy loading <= 6 core GETs)
  const beforeOpenIdx = mock.getApiRequestsCount();
  const openStartMs = Date.now();
  await page.locator('table.data-table tbody tr').first().click();
  await page.waitForSelector('#detailView .company-profile.profile-hero');
  // Aguarda pequeno settle para capturar requests em paralelo da visão Resumo
  await page.waitForTimeout(120);
  const openReqs = mock.getApiRequestsSince(beforeOpenIdx);
  const openElapsedMs = Date.now() - openStartMs;
  assert.ok(
    openReqs.length <= 6,
    `Esperado <= 6 requisições iniciais ao abrir empresa (lazy loading), obteve ${openReqs.length}: ${openReqs.map((r) => r.path).join(', ')}`,
  );
  console.log(`PERF_OPEN_COMPANY requests=${openReqs.length} elapsed_ms=${openElapsedMs}`);
  assert.equal(await page.getByRole('link', { name: 'Portal Empresa' }).getAttribute('href'), '/pages/portal-empresa.html');
  assert.equal(await page.getByRole('link', { name: 'Central de Análises' }).getAttribute('href'), '/#central-analise');
  assert.equal(await page.getByRole('link', { name: 'Ranking DISEC' }).getAttribute('href'), '/#ranking-geral');

  // 4a) Edição cadastral com conflito 409 simulado + recuperação após recarregar revisão
  await page.getByRole('button', { name: 'Editar cadastro' }).click();
  await page.locator('#p360-prof-city').fill('Olinda');
  await page.getByRole('button', { name: 'Salvar alterações' }).click();
  await page.waitForSelector('text=Conflito de revisão');
  await page.getByRole('button', { name: 'Cancelar' }).click();
  await page.reload({ waitUntil: 'load' });
  await page.waitForSelector('#detailView .company-profile.profile-hero');
  await page.getByRole('button', { name: 'Editar cadastro' }).click();
  await page.locator('#p360-prof-city').fill('Olinda');
  await page.getByRole('button', { name: 'Salvar alterações' }).click();
  await page.waitForSelector('text=Local: Olinda');

  // 4b) Transferência de responsável com reautenticação
  await page.getByRole('button', { name: 'Transferir responsável' }).click();
  await page.locator('#p360-transfer-user').selectOption('usr-2');
  await page.locator('#p360-transfer-reason').fill('Redistribuição de carteira regional');
  await page.locator('#p360-transfer-password').fill('senha-valida');
  await page.getByRole('button', { name: 'Confirmar transferência' }).click();
  await page.waitForSelector('text=Analista: Carlos Nogueira');

  // 4c) Diagnóstico -> Avaliações DISEC e Comparativo DISEC
  await page.locator('.adtis-group-nav button', { hasText: 'Diagnóstico' }).click();
  await page.waitForSelector('text=Histórico de posições no Ranking');
  await page.locator('.adtis-secondary-nav button', { hasText: 'Comparativo DISEC' }).click();
  await page.waitForSelector('text=Comparador histórico DISEC');
  await page.waitForSelector('text=As avaliações utilizam versões metodológicas diferentes');

  // 4d) Visão 360° -> Inteligência & TRL: cadastrar Necessidade e ver Insights
  await page.locator('.adtis-group-nav button', { hasText: 'Visão 360°' }).click();
  await page.locator('.adtis-secondary-nav button', { hasText: 'Inteligência & TRL' }).click();
  await page.getByRole('button', { name: '+ Nova necessidade' }).click();
  await page.locator('.modal input[minlength="3"][maxlength="180"]').fill('Certificação ANVISA lote piloto');
  await page.locator('.modal input[maxlength="2000"]').fill('Reunião técnica de diagnóstico');
  await page.getByRole('button', { name: 'Registrar', exact: true }).click();
  await page.waitForSelector('text=Certificação ANVISA lote piloto');
  await page.waitForSelector('text=Instituto Tecnológico Pernambuco');

  // 4e) Execução -> Oportunidades & Parcerias: transição de estágio
  await page.locator('.adtis-group-nav button', { hasText: 'Execução' }).click();
  await page.locator('.adtis-secondary-nav button', { hasText: 'Oportunidades & Parcerias' }).click();
  await page.getByRole('button', { name: 'Alterar estágio' }).first().click();
  await page.locator('.modal select').selectOption('NEGOTIATION');
  await page.locator('.modal textarea').fill('Reunião comercial realizada com diretoria');
  await page.getByRole('button', { name: 'Confirmar mudança' }).click();
  await page.waitForSelector('text=Em negociação');

  // 4f) Execução -> Plano individual + Meta
  await page.locator('.adtis-secondary-nav button', { hasText: 'Plano individual' }).click();
  await page.getByRole('button', { name: '+ Nova meta' }).click();
  await page.locator('.modal input').first().fill('Lotes homologados');
  await page.locator('.modal input').nth(1).fill('Lotes produzidos');
  await page.getByRole('button', { name: 'Criar meta' }).click();
  await page.waitForSelector('text=Lotes homologados');

  // 4g) Execução -> Documentos (aprovação)
  await page.locator('.adtis-secondary-nav button', { hasText: 'Documentos' }).click();
  await page.getByRole('button', { name: 'Analisar / transicionar' }).first().click();
  await page.locator('.modal textarea').fill('Documentação conferida e validada');
  await page.getByRole('button', { name: 'Confirmar decisão' }).click();
  await page.waitForSelector('text=Aprovado');

  // 4h) Relacionamento -> Mensagens e Anotações internas (refresh escopado: <= 2 requests ao enviar)
  await page.locator('.adtis-group-nav button', { hasText: 'Relacionamento' }).click();
  await page.locator('.adtis-secondary-nav button', { hasText: 'Mensagens' }).click();
  await page.waitForSelector('text=Bem-vinda ao acompanhamento ADTIS.');
  const beforeMsgIdx = mock.getApiRequestsCount();
  await page.locator('textarea').fill('Favor confirmar agenda da próxima semana.');
  await page.getByRole('button', { name: 'Enviar mensagem à empresa' }).click();
  await page.waitForSelector('text=Favor confirmar agenda da próxima semana.');
  const msgReqs = mock.getApiRequestsSince(beforeMsgIdx);
  assert.ok(
    msgReqs.length <= 2,
    `Esperado <= 2 requisições ao enviar mensagem, obteve ${msgReqs.length}: ${msgReqs.map((r) => `${r.method} ${r.path}`).join(', ')}`,
  );
  console.log(`PERF_SEND_MESSAGE requests=${msgReqs.length}`);

  await page.locator('.adtis-secondary-nav button', { hasText: 'Anotações internas' }).click();
  await page.locator('textarea').fill('Parecer sigiloso: empresa apta para piloto.');
  await page.getByRole('button', { name: 'Salvar anotação interna' }).click();
  await page.waitForSelector('text=Parecer sigiloso: empresa apta para piloto.');

  // 4i) Governança -> Pendências e marcação de notificação lida
  await page.locator('.adtis-group-nav button', { hasText: 'Governança' }).click();
  await page.locator('.adtis-secondary-nav button', { hasText: 'Pendências & Alertas' }).click();
  await page.getByRole('button', { name: 'Marcar como lida' }).first().click();
  await page.waitForSelector('text=Lida');

  // 5) Persistência real após reload completo da página no navegador
  await page.reload({ waitUntil: 'load' });
  await page.waitForSelector('#detailView .company-profile.profile-hero');
  await page.waitForSelector('text=Local: Olinda');
  await page.waitForSelector('text=Analista: Carlos Nogueira');

  await page.locator('.adtis-group-nav button', { hasText: 'Relacionamento' }).click();
  await page.locator('.adtis-secondary-nav button', { hasText: 'Mensagens' }).click();
  await page.waitForSelector('text=Favor confirmar agenda da próxima semana.');
});

test('360.13.4 E2E: integração reversível no shell oficial (/) sem perda de estado ou dados demo', async (t) => {
  const distDir = resolve(import.meta.dirname, '../dist');
  const mock = createStatefulMockServer(distDir);
  const origin = await mock.listen();
  t.after(() => mock.close());

  const browser = await chromium.launch({ headless: true });
  t.after(() => browser.close());

  const ctx = await browser.newContext({ viewport: { width: 1366, height: 820 } });
  const page = await ctx.newPage();

  // 1) Padrão oficial preservado: iframe aponta para o módulo legado por default
  await page.goto(`${origin}/#acompanhamento-empresarial`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.ADTIS_BRIDGE_STATUS === 'ready', null, { timeout: 15000 });
  const defaultSrc = await page.locator('#adtis-acompanhamento-frame').getAttribute('src');
  assert.equal(defaultSrc, '/pages/acompanhamento-360.html');

  // 2) Ativação reversível via ?v3_portfolio=1 carrega /v3/v3-acompanhamento-360.html no shell
  await page.goto(`${origin}/?v3_portfolio=1#acompanhamento-empresarial`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.ADTIS_BRIDGE_STATUS === 'ready', null, { timeout: 15000 });
  const v3Src = await page.locator('#adtis-acompanhamento-frame').getAttribute('src');
  assert.equal(v3Src, '/v3/v3-acompanhamento-360.html');

  const frame = page.frameLocator('#adtis-acompanhamento-frame');
  await frame.locator('text=TecnoVerde Bioinsumos').waitFor({ timeout: 15000 });
  // Confirma zero dados demo e sincronização pronta no contentWindow do iframe V3
  const childBridge = await page.evaluate(() => {
    const f = document.getElementById('adtis-acompanhamento-frame');
    return {
      live: f?.contentWindow?.ADTIS_LIVE,
      status: f?.contentWindow?.ADTIS_BRIDGE_STATUS,
      hasRefresh: typeof f?.contentWindow?.adtisApiReal?.refresh === 'function',
    };
  });
  assert.equal(childBridge.live, true);
  assert.equal(childBridge.status, 'ready');
  assert.equal(childBridge.hasRefresh, true);

  // Abrir empresa no iframe V3, navegar entre painéis do shell e preservar estado selecionado
  await frame.locator('table.data-table tbody tr').first().click();
  await frame.locator('#detailView .company-profile.profile-hero').waitFor();

  await frame.getByRole('link', { name: 'Ranking DISEC' }).click();
  await page.waitForFunction(() => document.getElementById('acompanhamento-empresarial')?.hidden === true && (document.getElementById('ranking-geral')?.hidden === false || document.getElementById('institutional-module-view')?.hidden === false));
  await page.locator('.adtis-navigation [data-adtis-view="acompanhamento"]').click();
  await page.waitForFunction(() => document.getElementById('acompanhamento-empresarial')?.hidden === false);
  await frame.locator('#detailView .company-profile.profile-hero').waitFor();

  // 3) Rollback instantâneo via ?v3_portfolio=0 retorna para /pages/acompanhamento-360.html
  await page.goto(`${origin}/?v3_portfolio=0#acompanhamento-empresarial`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.ADTIS_BRIDGE_STATUS === 'ready', null, { timeout: 15000 });
  const rollbackSrc = await page.locator('#adtis-acompanhamento-frame').getAttribute('src');
  assert.equal(rollbackSrc, '/pages/acompanhamento-360.html');
});
