import crypto from 'node:crypto';
import type { PgPoolLike } from './pgRealtimeBridge.ts';

export type ChildQuestionKind = 'sn' | 'ck';

export interface ChildQuestionRecord {
  question_id: string;
  sort_order: number;
  stage: 2 | 3 | 4;
  dimension_index: 0 | 1 | 2 | 3 | 4;
  kind: ChildQuestionKind;
  prompt: string;
  action_no: string;
  options: [string, string][];
  target_types: string[];
  target_sectors: string[];
  active: boolean;
  created_at: string;
  updated_at: string;
}

export interface ChildQuestionVersionRecord {
  version_id: string;
  version_number: number;
  actor_email: string;
  change_summary: string;
  snapshot: unknown[];
  created_at: string;
}

export const CHILD_DIMENSIONS = [
  'Estratégia e gestão',
  'Solução e tecnologia',
  'Processos e operação',
  'Público e relacionamento',
  'Finanças e captação de recursos',
] as const;

export const DEFAULT_CHILD_QUESTIONS_SEED: Array<{
  sort_order: number;
  stage: 2 | 3 | 4;
  dimension_index: 0 | 1 | 2 | 3 | 4;
  kind: ChildQuestionKind;
  prompt: string;
  action_no: string;
  options: [string, string][];
}> = [
  {
    sort_order: 1,
    stage: 2,
    dimension_index: 0,
    kind: 'sn',
    prompt: 'A organização tem por escrito sua missão ou seus objetivos?',
    action_no: 'Escreva a missão e de 3 a 5 objetivos, e divulgue para a equipe.',
    options: [],
  },
  {
    sort_order: 2,
    stage: 2,
    dimension_index: 0,
    kind: 'ck',
    prompt: 'Marque o que a organização faz para acompanhar resultados:',
    action_no: '',
    options: [
      ['Tem metas escritas', 'Escreva metas claras e mensuráveis.'],
      ['Faz reunião periódica de acompanhamento', 'Marque uma reunião fixa mensal para revisar resultados.'],
      ['Registra as decisões importantes', 'Anote as decisões importantes e quem as tomou.'],
      ['Revisa o plano a cada trimestre', 'Revise o plano a cada três meses.'],
    ],
  },
  {
    sort_order: 3,
    stage: 2,
    dimension_index: 0,
    kind: 'sn',
    prompt: 'A organização já testou alguma ideia nova antes de adotá-la?',
    action_no: 'Teste ideias novas em pequena escala antes de implantar.',
    options: [],
  },
  {
    sort_order: 4,
    stage: 2,
    dimension_index: 1,
    kind: 'sn',
    prompt: 'O que a organização oferece já foi usado por pessoas de fora da equipe?',
    action_no: 'Peça a 5 pessoas de fora que usem e comentem o que você oferece.',
    options: [],
  },
  {
    sort_order: 5,
    stage: 2,
    dimension_index: 1,
    kind: 'ck',
    prompt: 'Marque o que existe sobre o que a organização oferece:',
    action_no: '',
    options: [
      ['Descrição escrita de como funciona', 'Escreva como funciona, passo a passo.'],
      ['Nome ou marca registrados', 'Avalie registrar o nome ou a marca.'],
      ['Cuidado com dados pessoais (LGPD)', 'Confira as regras da LGPD para os dados que você coleta.'],
      ['Feedback de usuários registrado', 'Colete e registre o feedback de quem usa.'],
    ],
  },
  {
    sort_order: 6,
    stage: 3,
    dimension_index: 1,
    kind: 'sn',
    prompt: 'Mais de uma pessoa da equipe sabe realizar as tarefas principais?',
    action_no: 'Documente as tarefas principais e treine mais de uma pessoa em cada uma.',
    options: [],
  },
  {
    sort_order: 7,
    stage: 3,
    dimension_index: 2,
    kind: 'sn',
    prompt: 'Os processos principais estão escritos em passos?',
    action_no: 'Escreva os 3 processos mais importantes, com passos e responsáveis.',
    options: [],
  },
  {
    sort_order: 8,
    stage: 3,
    dimension_index: 2,
    kind: 'ck',
    prompt: 'Marque os controles que existem hoje:',
    action_no: '',
    options: [
      ['Controle de qualidade', 'Crie um checklist simples de qualidade.'],
      ['Controle de fornecedores ou parceiros', 'Liste fornecedores e parceiros e avalie-os a cada 6 meses.'],
      ['Controle de estoque ou agenda', 'Use uma planilha para controlar estoque ou agenda.'],
      ['Acompanhamento de prazo e custo', 'Anote prazo e custo de cada entrega.'],
    ],
  },
  {
    sort_order: 9,
    stage: 3,
    dimension_index: 2,
    kind: 'sn',
    prompt: 'Os arquivos e dados importantes têm cópia de segurança?',
    action_no: 'Configure backup automático em nuvem ou em um HD externo.',
    options: [],
  },
  {
    sort_order: 10,
    stage: 3,
    dimension_index: 1,
    kind: 'sn',
    prompt: 'A organização usa ferramentas digitais (planilha, sistema ou aplicativo) para organizar o trabalho do dia a dia?',
    action_no: 'Adote uma ferramenta digital simples, como uma planilha compartilhada, para organizar tarefas e dados.',
    options: [],
  },
  {
    sort_order: 11,
    stage: 3,
    dimension_index: 3,
    kind: 'sn',
    prompt: 'A organização sabe quantas pessoas atende ou alcança por mês?',
    action_no: 'Crie um registro simples de atendimentos ou vendas mensais.',
    options: [],
  },
  {
    sort_order: 12,
    stage: 4,
    dimension_index: 3,
    kind: 'sn',
    prompt: 'A organização sabe quem são as pessoas que atende?',
    action_no: 'Monte um perfil básico com idade, região e necessidade, usando dados que já existem.',
    options: [],
  },
  {
    sort_order: 13,
    stage: 4,
    dimension_index: 3,
    kind: 'ck',
    prompt: 'Marque como a organização divulga o trabalho:',
    action_no: '',
    options: [
      ['Tem site ou perfil em rede social', 'Crie um perfil com o que a organização faz e para quem.'],
      ['Recebe indicações de quem já atendeu', 'Peça indicações às pessoas já atendidas.'],
      ['Tem parceiros que divulgam', 'Procure 2 ou 3 parceiros que atendem o mesmo público.'],
      ['Registra os contatos que recebe', 'Anote cada contato recebido em uma planilha.'],
    ],
  },
  {
    sort_order: 14,
    stage: 4,
    dimension_index: 4,
    kind: 'sn',
    prompt: 'As entradas e saídas de dinheiro são registradas todo mês?',
    action_no: 'Registre entradas e saídas em uma planilha todo mês.',
    options: [],
  },
  {
    sort_order: 15,
    stage: 4,
    dimension_index: 4,
    kind: 'ck',
    prompt: 'Marque o que existe sobre o orçamento:',
    action_no: '',
    options: [
      ['Orçamento anual escrito', 'Monte um orçamento simples para os próximos 12 meses.'],
      ['Custo de cada serviço ou produto calculado', 'Calcule o custo de cada serviço ou produto.'],
      ['Lista de editais ou fontes de recurso', 'Liste editais, doações e financiamentos compatíveis.'],
      ['Previsão de receitas do próximo ano', 'Estime quanto deve entrar nos próximos 12 meses.'],
    ],
  },
  {
    sort_order: 16,
    stage: 4,
    dimension_index: 4,
    kind: 'sn',
    prompt: 'A organização tem dinheiro guardado para pelo menos 3 meses de despesas?',
    action_no: 'Separe uma reserva mensal até cobrir 3 meses de despesas.',
    options: [],
  },
];

function isMissingSchema(err: any): boolean {
  return err?.code === '42P01' || err?.code === '3F000';
}

function mapQuestionRow(r: any): ChildQuestionRecord {
  return {
    question_id: String(r.question_id),
    sort_order: Number(r.sort_order ?? 100),
    stage: Number(r.stage) as 2 | 3 | 4,
    dimension_index: Number(r.dimension_index) as 0 | 1 | 2 | 3 | 4,
    kind: (r.kind === 'ck' ? 'ck' : 'sn') as ChildQuestionKind,
    prompt: String(r.prompt || ''),
    action_no: String(r.action_no || ''),
    options: Array.isArray(r.options)
      ? r.options.map((pair: any) => [String(pair?.[0] || ''), String(pair?.[1] || '')] as [string, string])
      : [],
    target_types: Array.isArray(r.target_types) ? r.target_types.map((v: any) => String(v).trim()).filter(Boolean) : [],
    target_sectors: Array.isArray(r.target_sectors) ? r.target_sectors.map((v: any) => String(v).trim()).filter(Boolean) : [],
    active: Boolean(r.active ?? true),
    created_at: new Date(r.created_at).toISOString(),
    updated_at: new Date(r.updated_at).toISOString(),
  };
}

function sanitizeStringList(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value.map((v) => String(v || '').trim().slice(0, 60)).filter(Boolean).slice(0, 20);
  }
  if (typeof value === 'string') {
    return value
      .split(',')
      .map((v) => v.trim().slice(0, 60))
      .filter(Boolean)
      .slice(0, 20);
  }
  return [];
}

function sanitizeQuestionInput(input: any, partial = false) {
  const out: Partial<{
    sort_order: number;
    stage: 2 | 3 | 4;
    dimension_index: 0 | 1 | 2 | 3 | 4;
    kind: ChildQuestionKind;
    prompt: string;
    action_no: string;
    options: [string, string][];
    target_types: string[];
    target_sectors: string[];
    active: boolean;
  }> = {};

  if (!partial || input.stage !== undefined) {
    const st = Number(input.stage);
    if (![2, 3, 4].includes(st)) {
      throw Object.assign(new Error('Etapa inválida (use 2, 3 ou 4).'), { status: 422, code: 'INVALID_QUESTION_STAGE' });
    }
    out.stage = st as 2 | 3 | 4;
  }

  if (!partial || input.dimension_index !== undefined) {
    const dim = Number(input.dimension_index);
    if (!Number.isInteger(dim) || dim < 0 || dim > 4) {
      throw Object.assign(new Error('Dimensão inválida (0 a 4).'), { status: 422, code: 'INVALID_QUESTION_DIM' });
    }
    out.dimension_index = dim as 0 | 1 | 2 | 3 | 4;
  }

  if (!partial || input.kind !== undefined) {
    if (!['sn', 'ck'].includes(input.kind)) {
      throw Object.assign(new Error('Tipo inválido (use sn ou ck).'), { status: 422, code: 'INVALID_QUESTION_KIND' });
    }
    out.kind = input.kind;
  }

  if (!partial || input.prompt !== undefined) {
    const prompt = String(input.prompt || '').trim();
    if (prompt.length < 3 || prompt.length > 350) {
      throw Object.assign(new Error('Informe o texto da pergunta (3 a 350 caracteres).'), {
        status: 422,
        code: 'INVALID_QUESTION_PROMPT',
      });
    }
    out.prompt = prompt;
  }

  if (!partial || input.sort_order !== undefined) {
    const sortOrder = input.sort_order === undefined ? 100 : Number(input.sort_order);
    if (!Number.isInteger(sortOrder) || sortOrder < 1 || sortOrder > 9999) {
      throw Object.assign(new Error('Ordem inválida (1 a 9999).'), { status: 422, code: 'INVALID_QUESTION_ORDER' });
    }
    out.sort_order = sortOrder;
  }

  if (!partial || input.action_no !== undefined) {
    out.action_no = String(input.action_no ?? '').trim().slice(0, 350);
  }

  if (!partial || input.options !== undefined) {
    const rawOpts = Array.isArray(input.options) ? input.options : [];
    const cleaned = rawOpts
      .map((pair: any) => {
        if (Array.isArray(pair)) {
          return [String(pair[0] || '').trim().slice(0, 180), String(pair[1] || '').trim().slice(0, 280)] as [string, string];
        }
        return [String(pair?.label || '').trim().slice(0, 180), String(pair?.action || '').trim().slice(0, 280)] as [string, string];
      })
      .filter((pair: [string, string]) => pair[0].length > 0);
    if (out.kind === 'ck' && cleaned.length === 0) {
      throw Object.assign(new Error('Perguntas de múltipla escolha exigem pelo menos 1 opção.'), {
        status: 422,
        code: 'INVALID_QUESTION_OPTIONS',
      });
    }
    out.options = cleaned.slice(0, 8);
  }

  if (!partial || input.target_types !== undefined) {
    out.target_types = sanitizeStringList(input.target_types);
  }
  if (!partial || input.target_sectors !== undefined) {
    out.target_sectors = sanitizeStringList(input.target_sectors);
  }

  if (input.active !== undefined) {
    out.active = Boolean(input.active);
  }

  return out;
}

/**
 * Serviço CRUD para perguntas do diagnóstico do Sistema Filho com versionamento e condicionais.
 * Persiste em `analytics.child_questions` e `analytics.child_question_versions` quando há PostgreSQL.
 */
export class ChildQuestionsService {
  private readonly pool?: PgPoolLike;
  private readonly memoryQuestions = new Map<string, ChildQuestionRecord>();
  private readonly memoryVersions: ChildQuestionVersionRecord[] = [];

  constructor(pool?: PgPoolLike) {
    this.pool = pool;
    const nowIso = new Date().toISOString();
    DEFAULT_CHILD_QUESTIONS_SEED.forEach((item, idx) => {
      const id = `00000000-0000-4000-8000-${String(idx + 1).padStart(12, '0')}`;
      this.memoryQuestions.set(id, {
        question_id: id,
        sort_order: item.sort_order,
        stage: item.stage,
        dimension_index: item.dimension_index,
        kind: item.kind,
        prompt: item.prompt,
        action_no: item.action_no,
        options: item.options.map((o) => [...o] as [string, string]),
        target_types: [],
        target_sectors: [],
        active: true,
        created_at: nowIso,
        updated_at: nowIso,
      });
    });
    this.memoryVersions.push({
      version_id: crypto.randomUUID(),
      version_number: 1,
      actor_email: 'system@adtis.org.br',
      change_summary: 'Snapshot inicial oficial (16 perguntas)',
      snapshot: [...this.memoryQuestions.values()],
      created_at: nowIso,
    });
  }

  private async recordVersionSnapshot(actorEmail: string, summary: string): Promise<void> {
    const activeItems = await this.listQuestions({ includeInactive: false });
    if (this.pool) {
      try {
        const latest = await this.pool.query(
          'SELECT coalesce(max(version_number), 0)::integer AS v FROM analytics.child_question_versions',
        );
        const nextNum = Number(latest.rows?.[0]?.v ?? 0) + 1;
        await this.pool.query(
          `INSERT INTO analytics.child_question_versions
           (version_number, actor_email, change_summary, snapshot)
           VALUES ($1, $2, $3, $4::jsonb)`,
          [nextNum, actorEmail, summary.slice(0, 200), JSON.stringify(activeItems)],
        );
        return;
      } catch (err) {
        throw err;
      }
    }
    const nextNum = (this.memoryVersions[0]?.version_number ?? 0) + 1;
    this.memoryVersions.unshift({
      version_id: crypto.randomUUID(),
      version_number: nextNum,
      actor_email: actorEmail,
      change_summary: summary.slice(0, 200),
      snapshot: activeItems,
      created_at: new Date().toISOString(),
    });
  }

  public async listVersions(limit = 30): Promise<ChildQuestionVersionRecord[]> {
    const safeLimit = Math.min(100, Math.max(1, Number(limit) || 30));
    if (this.pool) {
      try {
        const res = await this.pool.query(
          'SELECT * FROM analytics.child_question_versions ORDER BY version_number DESC, created_at DESC LIMIT $1',
          [safeLimit],
        );
        return (res.rows || []).map((r: any) => ({
          version_id: String(r.version_id),
          version_number: Number(r.version_number),
          actor_email: String(r.actor_email),
          change_summary: String(r.change_summary || ''),
          snapshot: Array.isArray(r.snapshot) ? r.snapshot : [],
          created_at: new Date(r.created_at).toISOString(),
        }));
      } catch (err) {
        throw err;
      }
    }
    return this.memoryVersions.slice(0, safeLimit);
  }

  public async listQuestions(opts: { includeInactive?: boolean } = {}): Promise<ChildQuestionRecord[]> {
    const includeInactive = Boolean(opts.includeInactive);
    if (this.pool) {
      try {
        const res = await this.pool.query(
          `SELECT * FROM analytics.child_questions
           ${includeInactive ? '' : 'WHERE active = true'}
           ORDER BY stage ASC, sort_order ASC, created_at ASC`,
        );
        return (res.rows || []).map(mapQuestionRow);
      } catch (err) {
        throw err;
      }
    }
    return [...this.memoryQuestions.values()]
      .filter((q) => includeInactive || q.active)
      .sort((a, b) => a.stage - b.stage || a.sort_order - b.sort_order || a.created_at.localeCompare(b.created_at));
  }

  public async createQuestion(input: unknown, actorEmail = 'superadmin@adtis.org.br'): Promise<ChildQuestionRecord> {
    const clean = sanitizeQuestionInput(input, false);
    const id = crypto.randomUUID();
    const nowIso = new Date().toISOString();
    let created: ChildQuestionRecord | null = null;
    if (this.pool) {
      try {
        const res = await this.pool.query(
          `INSERT INTO analytics.child_questions
           (question_id, sort_order, stage, dimension_index, kind, prompt, action_no, options, target_types, target_sectors, active)
           VALUES ($1::uuid, $2, $3, $4, $5, $6, $7, $8::jsonb, $9::jsonb, $10::jsonb, $11)
           RETURNING *`,
          [
            id,
            clean.sort_order ?? 100,
            clean.stage,
            clean.dimension_index,
            clean.kind,
            clean.prompt,
            clean.action_no ?? '',
            JSON.stringify(clean.options ?? []),
            JSON.stringify(clean.target_types ?? []),
            JSON.stringify(clean.target_sectors ?? []),
            clean.active ?? true,
          ],
        );
        created = mapQuestionRow(res.rows[0]);
      } catch (err) {
        throw err;
      }
    }
    if (!created) {
      created = {
        question_id: id,
        sort_order: clean.sort_order ?? 100,
        stage: clean.stage!,
        dimension_index: clean.dimension_index!,
        kind: clean.kind!,
        prompt: clean.prompt!,
        action_no: clean.action_no ?? '',
        options: clean.options ?? [],
        target_types: clean.target_types ?? [],
        target_sectors: clean.target_sectors ?? [],
        active: clean.active ?? true,
        created_at: nowIso,
        updated_at: nowIso,
      };
      this.memoryQuestions.set(id, created);
    }
    await this.recordVersionSnapshot(actorEmail, `Pergunta criada: ${created.prompt.slice(0, 60)}`);
    return created;
  }

  public async updateQuestion(
    questionId: string,
    patch: unknown,
    actorEmail = 'superadmin@adtis.org.br',
  ): Promise<ChildQuestionRecord | null> {
    if (!/^[0-9a-f-]{36}$/i.test(questionId)) return null;
    const clean = sanitizeQuestionInput(patch, true);
    let updated: ChildQuestionRecord | null = null;
    if (this.pool) {
      try {
        const cur = await this.pool.query('SELECT * FROM analytics.child_questions WHERE question_id = $1::uuid', [
          questionId,
        ]);
        if (!cur.rows?.length) return null;
        const prev = mapQuestionRow(cur.rows[0]);
        const nextKind = clean.kind ?? prev.kind;
        const nextOpts = clean.options ?? prev.options;
        if (nextKind === 'ck' && nextOpts.length === 0) {
          throw Object.assign(new Error('Perguntas de múltipla escolha exigem pelo menos 1 opção.'), {
            status: 422,
            code: 'INVALID_QUESTION_OPTIONS',
          });
        }
        const upd = await this.pool.query(
          `UPDATE analytics.child_questions
           SET sort_order = $2,
               stage = $3,
               dimension_index = $4,
               kind = $5,
               prompt = $6,
               action_no = $7,
               options = $8::jsonb,
               target_types = $9::jsonb,
               target_sectors = $10::jsonb,
               active = $11,
               updated_at = now()
           WHERE question_id = $1::uuid
           RETURNING *`,
          [
            questionId,
            clean.sort_order ?? prev.sort_order,
            clean.stage ?? prev.stage,
            clean.dimension_index ?? prev.dimension_index,
            nextKind,
            clean.prompt ?? prev.prompt,
            clean.action_no ?? prev.action_no,
            JSON.stringify(nextKind === 'sn' ? [] : nextOpts),
            JSON.stringify(clean.target_types ?? prev.target_types),
            JSON.stringify(clean.target_sectors ?? prev.target_sectors),
            clean.active ?? prev.active,
          ],
        );
        updated = upd.rows?.length ? mapQuestionRow(upd.rows[0]) : null;
      } catch (err) {
        throw err;
      }
    }
    if (!updated && !this.pool) {
      const existing = this.memoryQuestions.get(questionId);
      if (!existing) return null;
      const nextKind = clean.kind ?? existing.kind;
      const nextOpts = clean.options ?? existing.options;
      if (nextKind === 'ck' && nextOpts.length === 0) {
        throw Object.assign(new Error('Perguntas de múltipla escolha exigem pelo menos 1 opção.'), {
          status: 422,
          code: 'INVALID_QUESTION_OPTIONS',
        });
      }
      updated = {
        ...existing,
        sort_order: clean.sort_order ?? existing.sort_order,
        stage: clean.stage ?? existing.stage,
        dimension_index: clean.dimension_index ?? existing.dimension_index,
        kind: nextKind,
        prompt: clean.prompt ?? existing.prompt,
        action_no: clean.action_no ?? existing.action_no,
        options: nextKind === 'sn' ? [] : nextOpts,
        target_types: clean.target_types ?? existing.target_types,
        target_sectors: clean.target_sectors ?? existing.target_sectors,
        active: clean.active ?? existing.active,
        updated_at: new Date().toISOString(),
      };
      this.memoryQuestions.set(questionId, updated);
    }
    if (updated) {
      await this.recordVersionSnapshot(
        actorEmail,
        updated.active ? `Pergunta atualizada: ${updated.prompt.slice(0, 60)}` : `Pergunta arquivada: ${updated.prompt.slice(0, 60)}`,
      );
    }
    return updated;
  }

  public async archiveQuestion(
    questionId: string,
    actorEmail = 'superadmin@adtis.org.br',
  ): Promise<ChildQuestionRecord | null> {
    return this.updateQuestion(questionId, { active: false }, actorEmail);
  }

  public async resetDefaults(actorEmail = 'superadmin@adtis.org.br'): Promise<ChildQuestionRecord[]> {
    if (this.pool) {
      try {
        await this.pool.query('UPDATE analytics.child_questions SET active = false, updated_at = now()');
        for (const item of DEFAULT_CHILD_QUESTIONS_SEED) {
          await this.pool.query(
            `INSERT INTO analytics.child_questions
             (sort_order, stage, dimension_index, kind, prompt, action_no, options, target_types, target_sectors, active)
             VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, '[]'::jsonb, '[]'::jsonb, true)`,
            [
              item.sort_order,
              item.stage,
              item.dimension_index,
              item.kind,
              item.prompt,
              item.action_no,
              JSON.stringify(item.options),
            ],
          );
        }
        await this.recordVersionSnapshot(actorEmail, 'Restaurado catálogo oficial padrão (16 perguntas)');
        return this.listQuestions({ includeInactive: false });
      } catch (err) {
        throw err;
      }
    }
    const nowIso = new Date().toISOString();
    this.memoryQuestions.clear();
    DEFAULT_CHILD_QUESTIONS_SEED.forEach((item, idx) => {
      const id = `00000000-0000-4000-8000-${String(idx + 1).padStart(12, '0')}`;
      this.memoryQuestions.set(id, {
        question_id: id,
        sort_order: item.sort_order,
        stage: item.stage,
        dimension_index: item.dimension_index,
        kind: item.kind,
        prompt: item.prompt,
        action_no: item.action_no,
        options: item.options.map((o) => [...o] as [string, string]),
        target_types: [],
        target_sectors: [],
        active: true,
        created_at: nowIso,
        updated_at: nowIso,
      });
    });
    await this.recordVersionSnapshot(actorEmail, 'Restaurado catálogo oficial padrão (16 perguntas)');
    return this.listQuestions({ includeInactive: false });
  }
}
