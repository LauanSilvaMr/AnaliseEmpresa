import crypto from 'node:crypto';
import type { PgPoolLike } from './pgRealtimeBridge.ts';

export type ClientPortalModuleKey =
  | 'journey'
  | 'disec_score'
  | 'sector_benchmark'
  | 'action_plan'
  | 'documents'
  | 'meetings'
  | 'opportunities'
  | 'communications'
  | 'export_report';

export type ClientPortalModules = Record<ClientPortalModuleKey, boolean>;
export type ClientPortalAccessMode = 'PUBLIC' | 'PIN' | 'AUTHENTICATED';

export interface ClientPortalKpi {
  label: string;
  value: string;
  target: string;
  status: 'ok' | 'meta' | 'alert' | 'info';
}

export interface ClientPortalNotice {
  title: string;
  message: string;
  level: 'info' | 'tip' | 'warning';
}

export interface ClientPortalRecord {
  portal_id: string;
  slug: string;
  startup_id: string | null;
  client_name: string;
  title: string;
  welcome_message: string;
  accent_color: string;
  contact_email: string;
  contact_whatsapp: string;
  modules: ClientPortalModules;
  custom_kpis: ClientPortalKpi[];
  pinned_notices: ClientPortalNotice[];
  published: boolean;
  access_mode: ClientPortalAccessMode;
  has_pin: boolean;
  created_by: string;
  created_at: string;
  updated_at: string;
}

export const CLIENT_PORTAL_MODULE_CATALOG: Array<{
  key: ClientPortalModuleKey;
  label: string;
  description: string;
  privacyNote: string;
}> = [
  {
    key: 'journey',
    label: 'Jornada em 5 Etapas',
    description: 'Linha do tempo visual: Cadastro → Triagem → Avaliação DISEC → Publicado → Desenvolvimento.',
    privacyNote: 'Sem nomes de avaliadores ou pareceres internos.',
  },
  {
    key: 'disec_score',
    label: 'Score, Pilares & Trilha DISEC',
    description: 'Nota oficial publicada (0–100; critérios de 1 a 5, metodologia Meta 4), Maturidade (40%), Alinhamento (40%), Prontidão (20%) e Trilha.',
    privacyNote: 'Exibe apenas o resultado oficial publicado.',
  },
  {
    key: 'sector_benchmark',
    label: 'Benchmark Anônimo do Setor',
    description: 'Comparação entre o desempenho do cliente e a mediana agregada do setor/ecossistema.',
    privacyNote: 'Dados 100% agregados; nenhuma outra empresa é identificada.',
  },
  {
    key: 'action_plan',
    label: 'Metas & Plano de Ação',
    description: 'Progresso das metas ativas e atividades do plano de desenvolvimento em andamento.',
    privacyNote: 'Exibe apenas visibilidade compartilhada com o cliente.',
  },
  {
    key: 'documents',
    label: 'Central de Pendências Documentais',
    description: 'Resumo de documentos solicitados, aprovados, em correção ou próximos ao vencimento.',
    privacyNote: 'Arquivos privados exigem login no Portal Empresa.',
  },
  {
    key: 'meetings',
    label: 'Agenda de Mentorias & Marcos',
    description: 'Próximas sessões agendadas, entregas e prazos combinados com a equipe técnica.',
    privacyNote: 'Sem anotações privadas internas da equipe.',
  },
  {
    key: 'opportunities',
    label: 'Oportunidades & Editais Compatíveis',
    description: 'Programas, chamadas e verticais DISEC recomendadas para o perfil da organização.',
    privacyNote: 'Baseado apenas na trilha e vertical pública.',
  },
  {
    key: 'communications',
    label: 'Canal Direto & Links de Acesso',
    description: 'E-mail de suporte, WhatsApp institucional e botões para o Portal Empresa autenticado.',
    privacyNote: 'Facilita atendimento sem expor usuários internos.',
  },
  {
    key: 'export_report',
    label: 'Exportar / Imprimir Resumo Executivo',
    description: 'Botão de impressão formatada em PDF para diretoria, sócios e investidores da empresa.',
    privacyNote: 'Gera relatório apenas com os blocos habilitados.',
  },
];

export const DEFAULT_CLIENT_MODULES: ClientPortalModules = {
  journey: true,
  disec_score: true,
  sector_benchmark: true,
  action_plan: true,
  documents: true,
  meetings: true,
  opportunities: true,
  communications: true,
  export_report: true,
};

const DEFAULT_PORTAL_SEED: ClientPortalRecord = {
  portal_id: '00000000-0000-4000-8000-000000000010',
  slug: 'padrao-adtis',
  startup_id: null,
  client_name: 'Modelo Institucional ADTIS',
  title: 'Portal Executivo do Cliente · ADTIS',
  welcome_message:
    'Acompanhe em tempo real a evolução da sua empresa na metodologia DISEC, compare seu desempenho com a mediana anônima do setor e acesse pendências documentais, metas e agenda de mentorias.',
  accent_color: '#14574B',
  contact_email: 'atendimento@adtis.gov.br',
  contact_whatsapp: '',
  modules: { ...DEFAULT_CLIENT_MODULES },
  custom_kpis: [
    { label: 'Maturidade e Alinhamento DISEC (meta)', value: '≥ 60 / 100', target: 'Trilha Converter', status: 'meta' },
    { label: 'Documentação Regularizada', value: '100%', target: 'Compliance em dia', status: 'ok' },
    { label: 'Ciclo de Evolução', value: '30 / 60 / 90 dias', target: 'Acompanhamento contínuo', status: 'info' },
  ],
  pinned_notices: [
    {
      title: 'Transparência & LGPD',
      message:
        'Este painel exibe apenas indicadores da sua empresa e médias anônimas do ecossistema, exatamente conforme configurado pelo Superadmin.',
      level: 'info',
    },
    {
      title: 'Acesso Completo no Portal Empresa',
      message:
        'Para enviar documentos ou responder mensagens ao consultor, entre com sua conta no Portal Empresa.',
      level: 'tip',
    },
  ],
  published: true,
  access_mode: 'PUBLIC',
  has_pin: false,
  created_by: 'system',
  created_at: new Date().toISOString(),
  updated_at: new Date().toISOString(),
};

function hashPortalPin(pin: string): string {
  const clean = String(pin || '').trim();
  const salt = crypto.randomBytes(16).toString('hex');
  const digest = crypto.createHash('sha256').update(`${salt}:${clean}`).digest('hex');
  return `${salt}:${digest}`;
}

function verifyPortalPinHash(pin: string, storedHash: string | null | undefined): boolean {
  const clean = String(pin || '').trim();
  if (!clean || !storedHash || !storedHash.includes(':')) return false;
  const [salt, expectedHex] = storedHash.split(':');
  if (!salt || !expectedHex || !/^[a-f0-9]{64}$/i.test(expectedHex)) return false;
  const actualHex = crypto.createHash('sha256').update(`${salt}:${clean}`).digest('hex');
  const expectedBuf = Buffer.from(expectedHex, 'hex');
  const actualBuf = Buffer.from(actualHex, 'hex');
  if (expectedBuf.length !== actualBuf.length) return false;
  return crypto.timingSafeEqual(expectedBuf, actualBuf);
}

function normalizeAccessMode(raw: unknown): ClientPortalAccessMode {
  const value = String(raw || 'PUBLIC').trim().toUpperCase();
  if (value === 'PIN' || value === 'AUTHENTICATED') return value;
  return 'PUBLIC';
}

function isMissingSchema(err: any): boolean {
  return err?.code === '42P01' || err?.code === '3F000' || err?.code === '42883';
}

function normalizeModules(raw: unknown): ClientPortalModules {
  const input = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const out = { ...DEFAULT_CLIENT_MODULES };
  for (const key of Object.keys(DEFAULT_CLIENT_MODULES) as ClientPortalModuleKey[]) {
    if (Object.hasOwn(input, key)) {
      out[key] = Boolean(input[key]);
    }
  }
  return out;
}

function normalizeKpis(raw: unknown): ClientPortalKpi[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .slice(0, 6)
    .map((item: any) => ({
      label: String(item?.label || '').trim().slice(0, 80),
      value: String(item?.value || '').trim().slice(0, 60),
      target: String(item?.target || '').trim().slice(0, 80),
      status: (['ok', 'meta', 'alert', 'info'].includes(item?.status) ? item.status : 'info') as ClientPortalKpi['status'],
    }))
    .filter((k) => k.label.length > 0 && k.value.length > 0);
}

function normalizeNotices(raw: unknown): ClientPortalNotice[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .slice(0, 6)
    .map((item: any) => ({
      title: String(item?.title || '').trim().slice(0, 100),
      message: String(item?.message || '').trim().slice(0, 500),
      level: (['info', 'tip', 'warning'].includes(item?.level) ? item.level : 'info') as ClientPortalNotice['level'],
    }))
    .filter((n) => n.title.length > 0 && n.message.length > 0);
}

function mapRow(r: any): ClientPortalRecord {
  return {
    portal_id: String(r.portal_id),
    slug: String(r.slug),
    startup_id: r.startup_id ? String(r.startup_id) : null,
    client_name: String(r.client_name),
    title: String(r.title),
    welcome_message: String(r.welcome_message || ''),
    accent_color: /^#[0-9a-fA-F]{6}$/.test(String(r.accent_color || '')) ? String(r.accent_color) : '#14574B',
    contact_email: String(r.contact_email || ''),
    contact_whatsapp: String(r.contact_whatsapp || ''),
    modules: normalizeModules(r.modules),
    custom_kpis: normalizeKpis(r.custom_kpis),
    pinned_notices: normalizeNotices(r.pinned_notices),
    published: Boolean(r.published),
    access_mode: normalizeAccessMode(r.access_mode),
    has_pin: Boolean(r.access_pin_hash),
    created_by: String(r.created_by || 'superadmin'),
    created_at: new Date(r.created_at).toISOString(),
    updated_at: new Date(r.updated_at).toISOString(),
  };
}

export class ClientPortalService {
  private readonly pool?: PgPoolLike;
  private memPortals: ClientPortalRecord[] = [{ ...DEFAULT_PORTAL_SEED }];
  private memPinHashes = new Map<string, string>();

  constructor(pool?: PgPoolLike) {
    this.pool = pool;
  }

  async listPortals(): Promise<ClientPortalRecord[]> {
    if (this.pool) {
      try {
        const res = await this.pool.query(
          `SELECT portal_id, slug, startup_id, client_name, title, welcome_message, accent_color,
                  contact_email, contact_whatsapp, modules, custom_kpis, pinned_notices,
                  published, access_mode, (access_pin_hash IS NOT NULL) AS access_pin_hash,
                  created_by, created_at, updated_at
             FROM analytics.client_portals
            ORDER BY (slug = 'padrao-adtis') DESC, updated_at DESC`,
        );
          this.memPortals = res.rows.map(mapRow);
      } catch (err) {
        throw err;
      }
    }
    return this.memPortals.map((p) => ({ ...p }));
  }

  async getBySlug(slug: string): Promise<ClientPortalRecord | null> {
    const clean = String(slug || '').trim().toLowerCase();
    if (!/^[a-z0-9-]{3,64}$/.test(clean)) return null;
    if (this.pool) {
      try {
        const res = await this.pool.query(
          `SELECT portal_id, slug, startup_id, client_name, title, welcome_message, accent_color,
                  contact_email, contact_whatsapp, modules, custom_kpis, pinned_notices,
                  published, access_mode, (access_pin_hash IS NOT NULL) AS access_pin_hash,
                  created_by, created_at, updated_at
             FROM analytics.client_portals
            WHERE slug = $1`,
          [clean],
        );
        return res.rows[0] ? mapRow(res.rows[0]) : null;
      } catch (err) {
        throw err;
      }
    }
    return this.memPortals.find((p) => p.slug === clean) || null;
  }

  async verifyPin(slug: string, pin: string): Promise<boolean> {
    const cleanSlug = String(slug || '').trim().toLowerCase();
    const cleanPin = String(pin || '').trim();
    if (!/^[a-z0-9-]{3,64}$/.test(cleanSlug) || cleanPin.length < 4 || cleanPin.length > 24) {
      return false;
    }
    if (this.pool) {
      try {
        const res = await this.pool.query(
          `SELECT access_pin_hash
             FROM analytics.client_portals
            WHERE slug = $1 AND published = true`,
          [cleanSlug],
        );
        if (res.rows[0]?.access_pin_hash) {
          return verifyPortalPinHash(cleanPin, String(res.rows[0].access_pin_hash));
        }
      } catch (err) {
        throw err;
      }
    }
    return verifyPortalPinHash(cleanPin, this.memPinHashes.get(cleanSlug));
  }

  async fetchLiveStartupSnapshot(startupId: string | null): Promise<{
    company?: { name: string; sector: string; city: string; stage: string } | null;
    disec_score?: {
      overall: number | null;
      score_100: number | null;
      track: string | null;
      pillars: { maturity: number; alignment: number; readiness: number } | null;
      published_at: string | null;
      recommendation: string | null;
    } | null;
    sector_benchmark?: {
      sector: string;
      sector_avg_score: number;
      ecosystem_avg_score: number;
      sample_size: number;
    } | null;
    action_plan?: {
      active_plans: number;
      open_tasks: number;
      done_tasks: number;
      highlights: Array<{ title: string; state: string; due_at?: string | null }>;
    } | null;
    documents?: {
      pending_count: number;
      approved_count: number;
      items: Array<{ title: string; state: string; validity_status?: string }>;
    } | null;
    meetings?: Array<{ title: string; starts_at: string; mentor_name?: string | null }> | null;
  } | null> {
    if (!this.pool || !startupId || !/^[a-f0-9-]{36}$/i.test(startupId)) {
      return null;
    }
    try {
      const res = await this.pool.query(
        'SELECT analytics.public_client_portal_snapshot($1::uuid) AS snap',
        [startupId],
      );
      const snap = res.rows[0]?.snap;
      return snap && typeof snap === 'object' ? snap : null;
    } catch (err) {
      throw err;
    }
  }

  async getByStartupId(startupId: string): Promise<ClientPortalRecord | null> {
    if (!/^[a-f0-9-]{36}$/i.test(String(startupId || ''))) return null;
    const all = await this.listPortals();
    return all.find((p) => p.startup_id === startupId && p.published) || null;
  }

  async createPortal(
    input: Partial<{
      slug: string;
      startup_id: string | null;
      client_name: string;
      title: string;
      welcome_message: string;
      accent_color: string;
      contact_email: string;
      contact_whatsapp: string;
      modules: Partial<ClientPortalModules>;
      custom_kpis: ClientPortalKpi[];
      pinned_notices: ClientPortalNotice[];
      published: boolean;
      access_mode: ClientPortalAccessMode;
      access_pin: string;
    }>,
    actorId: string,
  ): Promise<ClientPortalRecord> {
    const slug = String(input.slug || '')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9-]+/g, '-')
      .replace(/^-+|-+$/g, '');
    const clientName = String(input.client_name || '').trim();
    const title = String(input.title || '').trim();
    const startupId =
      input.startup_id && /^[a-f0-9-]{36}$/i.test(String(input.startup_id))
        ? String(input.startup_id)
        : null;
    const accentColor = /^#[0-9a-fA-F]{6}$/.test(String(input.accent_color || ''))
      ? String(input.accent_color)
      : '#14574B';
    const accessMode = normalizeAccessMode(input.access_mode);
    const rawPin = input.access_pin !== undefined ? String(input.access_pin).trim() : '';

    if (accessMode === 'PIN' && (rawPin.length < 4 || rawPin.length > 24)) {
      throw Object.assign(new Error('No modo PIN, informe um código de acesso de 4 a 24 caracteres.'), {
        status: 422,
        code: 'INVALID_PIN',
      });
    }
    if (rawPin && (rawPin.length < 4 || rawPin.length > 24)) {
      throw Object.assign(new Error('Código PIN deve ter entre 4 e 24 caracteres.'), {
        status: 422,
        code: 'INVALID_PIN',
      });
    }

    if (!/^[a-z0-9-]{3,64}$/.test(slug)) {
      throw Object.assign(new Error('Slug inválido (use 3 a 64 letras minúsculas, números ou hífen).'), {
        status: 422,
        code: 'INVALID_SLUG',
      });
    }
    if (clientName.length < 2 || clientName.length > 120) {
      throw Object.assign(new Error('Nome do cliente inválido (2 a 120 caracteres).'), {
        status: 422,
        code: 'INVALID_CLIENT_NAME',
      });
    }
    if (title.length < 2 || title.length > 160) {
      throw Object.assign(new Error('Título do painel inválido (2 a 160 caracteres).'), {
        status: 422,
        code: 'INVALID_TITLE',
      });
    }

    const pinHash = rawPin ? hashPortalPin(rawPin) : null;
    const portal: ClientPortalRecord = {
      portal_id: crypto.randomUUID(),
      slug,
      startup_id: startupId,
      client_name: clientName,
      title,
      welcome_message: String(input.welcome_message || '').trim().slice(0, 1000),
      accent_color: accentColor,
      contact_email: String(input.contact_email || '').trim().slice(0, 120),
      contact_whatsapp: String(input.contact_whatsapp || '').trim().slice(0, 32),
      modules: normalizeModules(input.modules),
      custom_kpis: normalizeKpis(input.custom_kpis),
      pinned_notices: normalizeNotices(input.pinned_notices),
      published: input.published !== false,
      access_mode: accessMode,
      has_pin: Boolean(pinHash),
      created_by: actorId,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    if (this.pool) {
      try {
        await this.pool.query(
          `INSERT INTO analytics.client_portals
             (portal_id, slug, startup_id, client_name, title, welcome_message, accent_color,
              contact_email, contact_whatsapp, modules, custom_kpis, pinned_notices,
              published, access_mode, access_pin_hash, created_by, created_at, updated_at)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb,$11::jsonb,$12::jsonb,$13,$14,$15,$16,$17,$18)`,
          [
            portal.portal_id,
            portal.slug,
            portal.startup_id,
            portal.client_name,
            portal.title,
            portal.welcome_message,
            portal.accent_color,
            portal.contact_email,
            portal.contact_whatsapp,
            JSON.stringify(portal.modules),
            JSON.stringify(portal.custom_kpis),
            JSON.stringify(portal.pinned_notices),
            portal.published,
            portal.access_mode,
            pinHash,
            portal.created_by,
            portal.created_at,
            portal.updated_at,
          ],
        );
      } catch (err: any) {
        if (err?.code === '23505') {
          throw Object.assign(new Error(`Já existe um painel cadastrado com o slug "${slug}".`), {
            status: 409,
            code: 'SLUG_ALREADY_EXISTS',
          });
        }
        throw err;
      }
    } else if (this.memPortals.some((p) => p.slug === slug)) {
      throw Object.assign(new Error(`Já existe um painel cadastrado com o slug "${slug}".`), {
        status: 409,
        code: 'SLUG_ALREADY_EXISTS',
      });
    }

    if (pinHash) this.memPinHashes.set(portal.slug, pinHash);
    this.memPortals.unshift(portal);
    return { ...portal };
  }

  async updatePortal(
    portalId: string,
    patch: Partial<{
      startup_id: string | null;
      client_name: string;
      title: string;
      welcome_message: string;
      accent_color: string;
      contact_email: string;
      contact_whatsapp: string;
      modules: Partial<ClientPortalModules>;
      custom_kpis: ClientPortalKpi[];
      pinned_notices: ClientPortalNotice[];
      published: boolean;
      access_mode: ClientPortalAccessMode;
      access_pin: string;
    }>,
    actorId: string,
  ): Promise<ClientPortalRecord | null> {
    const all = await this.listPortals();
    const current = all.find((p) => p.portal_id === portalId);
    if (!current) return null;

    const nextMode = patch.access_mode !== undefined ? normalizeAccessMode(patch.access_mode) : current.access_mode;
    const rawPin = patch.access_pin !== undefined ? String(patch.access_pin).trim() : '';
    if (rawPin && (rawPin.length < 4 || rawPin.length > 24)) {
      throw Object.assign(new Error('Código PIN deve ter entre 4 e 24 caracteres.'), {
        status: 422,
        code: 'INVALID_PIN',
      });
    }
    if (nextMode === 'PIN' && !rawPin && !current.has_pin) {
      throw Object.assign(new Error('Defina um código PIN de 4 a 24 caracteres ao ativar proteção por PIN.'), {
        status: 422,
        code: 'INVALID_PIN',
      });
    }
    const newPinHash = rawPin ? hashPortalPin(rawPin) : null;

    const updated: ClientPortalRecord = {
      ...current,
      startup_id:
        patch.startup_id === undefined
          ? current.startup_id
          : patch.startup_id && /^[a-f0-9-]{36}$/i.test(String(patch.startup_id))
            ? String(patch.startup_id)
            : null,
      client_name: patch.client_name !== undefined ? String(patch.client_name).trim() : current.client_name,
      title: patch.title !== undefined ? String(patch.title).trim() : current.title,
      welcome_message:
        patch.welcome_message !== undefined
          ? String(patch.welcome_message).trim().slice(0, 1000)
          : current.welcome_message,
      accent_color:
        patch.accent_color && /^#[0-9a-fA-F]{6}$/.test(patch.accent_color)
          ? patch.accent_color
          : current.accent_color,
      contact_email:
        patch.contact_email !== undefined
          ? String(patch.contact_email).trim().slice(0, 120)
          : current.contact_email,
      contact_whatsapp:
        patch.contact_whatsapp !== undefined
          ? String(patch.contact_whatsapp).trim().slice(0, 32)
          : current.contact_whatsapp,
      modules: patch.modules ? normalizeModules({ ...current.modules, ...patch.modules }) : current.modules,
      custom_kpis: patch.custom_kpis !== undefined ? normalizeKpis(patch.custom_kpis) : current.custom_kpis,
      pinned_notices:
        patch.pinned_notices !== undefined ? normalizeNotices(patch.pinned_notices) : current.pinned_notices,
      published: patch.published !== undefined ? Boolean(patch.published) : current.published,
      access_mode: nextMode,
      has_pin: newPinHash ? true : current.has_pin,
      updated_at: new Date().toISOString(),
    };

    if (this.pool) {
      try {
        await this.pool.query(
          `UPDATE analytics.client_portals
              SET startup_id = $2,
                  client_name = $3,
                  title = $4,
                  welcome_message = $5,
                  accent_color = $6,
                  contact_email = $7,
                  contact_whatsapp = $8,
                  modules = $9::jsonb,
                  custom_kpis = $10::jsonb,
                  pinned_notices = $11::jsonb,
                  published = $12,
                  access_mode = $13,
                  access_pin_hash = COALESCE($14, access_pin_hash),
                  updated_at = $15
            WHERE portal_id = $1::uuid`,
          [
            portalId,
            updated.startup_id,
            updated.client_name,
            updated.title,
            updated.welcome_message,
            updated.accent_color,
            updated.contact_email,
            updated.contact_whatsapp,
            JSON.stringify(updated.modules),
            JSON.stringify(updated.custom_kpis),
            JSON.stringify(updated.pinned_notices),
            updated.published,
            updated.access_mode,
            newPinHash,
            updated.updated_at,
          ],
        );
      } catch (err) {
        throw err;
      }
    }

    if (newPinHash) this.memPinHashes.set(updated.slug, newPinHash);
    const idx = this.memPortals.findIndex((p) => p.portal_id === portalId);
    if (idx >= 0) this.memPortals[idx] = updated;
    return { ...updated, created_by: updated.created_by || actorId };
  }

  async deletePortal(portalId: string): Promise<boolean> {
    const all = await this.listPortals();
    const current = all.find((p) => p.portal_id === portalId);
    if (!current) return false;
    if (current.slug === 'padrao-adtis') {
      throw Object.assign(new Error('O painel modelo "padrao-adtis" não pode ser excluído.'), {
        status: 409,
        code: 'PROTECTED_TEMPLATE',
      });
    }
    if (this.pool) {
      try {
        await this.pool.query('DELETE FROM analytics.client_portals WHERE portal_id = $1::uuid', [portalId]);
      } catch (err) {
        throw err;
      }
    }
    this.memPortals = this.memPortals.filter((p) => p.portal_id !== portalId);
    return true;
  }

  buildClientSafePayload(
    portal: ClientPortalRecord,
    liveData: {
      company?: { name: string; sector: string; city: string; stage: string } | null;
      disec_score?: {
        overall: number | null;
        score_100: number | null;
        track: string | null;
        pillars: { maturity: number; alignment: number; readiness: number } | null;
        published_at: string | null;
        recommendation: string | null;
      } | null;
      sector_benchmark?: {
        sector: string;
        sector_avg_score: number;
        ecosystem_avg_score: number;
        sample_size: number;
      } | null;
      action_plan?: {
        active_plans: number;
        open_tasks: number;
        done_tasks: number;
        highlights: Array<{ title: string; state: string; due_at?: string | null }>;
      } | null;
      documents?: {
        pending_count: number;
        approved_count: number;
        items: Array<{ title: string; state: string; validity_status?: string }>;
      } | null;
      meetings?: Array<{ title: string; starts_at: string; mentor_name?: string | null }> | null;
      opportunities?: Array<{ title: string; description: string; badge: string }> | null;
    } = {},
  ) {
    const m = portal.modules;
    return {
      portal: {
        portal_id: portal.portal_id,
        slug: portal.slug,
        client_name: portal.client_name,
        title: portal.title,
        welcome_message: portal.welcome_message,
        accent_color: portal.accent_color,
        access_mode: portal.access_mode,
        modules: portal.modules,
        custom_kpis: portal.custom_kpis,
        pinned_notices: portal.pinned_notices,
        updated_at: portal.updated_at,
      },
      company: liveData.company || null,
      journey: m.journey
        ? {
            current_stage: liveData.company?.stage || 'EM_AVALIACAO',
            steps: ['Cadastro', 'Triagem', 'Avaliação DISEC', 'Publicado', 'Desenvolvimento'],
          }
        : null,
      disec_score: m.disec_score ? liveData.disec_score || null : null,
      sector_benchmark: m.sector_benchmark ? liveData.sector_benchmark || null : null,
      action_plan: m.action_plan ? liveData.action_plan || null : null,
      documents: m.documents ? liveData.documents || null : null,
      meetings: m.meetings ? liveData.meetings || [] : null,
      opportunities: m.opportunities ? liveData.opportunities || [] : null,
      communications: m.communications
        ? {
            contact_email: portal.contact_email,
            contact_whatsapp: portal.contact_whatsapp,
            portal_login_url: '/pages/acesso.html?mode=login',
            portal_company_url: '/pages/portal-empresa.html',
          }
        : null,
      export_report_enabled: Boolean(m.export_report),
    };
  }
}
