import crypto from 'node:crypto';
import type { PgPoolLike } from './pgRealtimeBridge.ts';

export type EmailProviderMode = 'auto' | 'smtp' | 'resend' | 'brevo' | 'sandbox_log';
export type EmailTestStatus = 'SENT' | 'SANDBOX_CAPTURED' | 'FAILED';

export interface EmailSettingsRecord {
  brand_name: string;
  support_email: string;
  reply_to_email: string;
  default_footer: string;
  provider_mode: EmailProviderMode;
  updated_by: string;
  updated_at: string;
}

export interface EmailTemplateRecord {
  template_key: string;
  name: string;
  subject: string;
  heading: string;
  body_intro: string;
  cta_label: string;
  active: boolean;
  updated_by: string;
  updated_at: string;
}

export interface EmailTestLogRecord {
  id: string;
  recipient_email: string;
  template_key: string;
  subject: string;
  provider: string;
  status: EmailTestStatus;
  error_message: string | null;
  actor_id: string;
  created_at: string;
}

export interface RenderedEmailPreview {
  template_key: string;
  subject: string;
  html: string;
  text: string;
}

const DEFAULT_SETTINGS: EmailSettingsRecord = {
  brand_name: 'ADTIS',
  support_email: '',
  reply_to_email: '',
  default_footer: 'Mensagem institucional automática · ADTIS',
  provider_mode: 'auto',
  updated_by: 'system',
  updated_at: new Date().toISOString(),
};

const DEFAULT_TEMPLATES: EmailTemplateRecord[] = [
  {
    template_key: 'INVITE',
    name: 'Convite Oficial de Acesso',
    subject: 'Convite oficial para acessar a plataforma ADTIS',
    heading: 'Você recebeu um convite institucional',
    body_intro:
      'Um administrador autorizou seu acesso à plataforma ADTIS. Utilize o código de verificação recebido e o link seguro abaixo para concluir sua ativação e definir sua senha pessoal.',
    cta_label: 'Ativar acesso',
    active: true,
    updated_by: 'system',
    updated_at: new Date().toISOString(),
  },
  {
    template_key: 'EMAIL_VERIFICATION',
    name: 'Código de Verificação de E-mail (OTP)',
    subject: 'Código de verificação de e-mail · ADTIS',
    heading: 'Confirme seu endereço de e-mail',
    body_intro:
      'Para prosseguir com segurança no seu cadastro institucional, informe o código de 8 dígitos abaixo na tela de verificação. Este código expira em poucos minutos e é de uso único.',
    cta_label: 'Confirmar cadastro',
    active: true,
    updated_by: 'system',
    updated_at: new Date().toISOString(),
  },
  {
    template_key: 'PASSWORD_RECOVERY',
    name: 'Recuperação de Senha',
    subject: 'Recuperação segura de senha · ADTIS',
    heading: 'Solicitação de redefinição de senha',
    body_intro:
      'Recebemos uma solicitação para redefinir a senha da sua conta ADTIS. Caso tenha sido você, clique no botão abaixo para escolher uma nova senha forte (mínimo de 12 caracteres).',
    cta_label: 'Redefinir senha',
    active: true,
    updated_by: 'system',
    updated_at: new Date().toISOString(),
  },
  {
    template_key: 'REGISTRATION_APPROVED',
    name: 'Cadastro Aprovado',
    subject: 'Seu cadastro no ADTIS foi aprovado',
    heading: 'Acesso institucional liberado',
    body_intro:
      'Sua solicitação de cadastro passou pela análise administrativa e foi aprovada. Você já pode acessar a plataforma com seu e-mail e a senha definida durante o cadastro.',
    cta_label: 'Entrar na plataforma',
    active: true,
    updated_by: 'system',
    updated_at: new Date().toISOString(),
  },
  {
    template_key: 'REGISTRATION_REJECTED',
    name: 'Cadastro Não Aprovado',
    subject: 'Atualização sobre sua solicitação de cadastro · ADTIS',
    heading: 'Solicitação de cadastro analisada',
    body_intro:
      'Sua solicitação de cadastro foi analisada pela equipe responsável e não pôde ser aprovada neste momento. Em caso de dúvidas, responda ao suporte institucional.',
    cta_label: 'Acompanhar solicitação',
    active: true,
    updated_by: 'system',
    updated_at: new Date().toISOString(),
  },
  {
    template_key: 'WELCOME',
    name: 'Boas-vindas ao Portal Empresa / Ecossistema',
    subject: 'Bem-vindo ao ecossistema ADTIS',
    heading: 'Conta ativada com sucesso',
    body_intro:
      'Sua conta no ADTIS já está ativa. Acompanhe diagnósticos, planos de desenvolvimento, documentos e notificações em tempo real diretamente pelo painel.',
    cta_label: 'Acessar painel',
    active: true,
    updated_by: 'system',
    updated_at: new Date().toISOString(),
  },
  {
    template_key: 'DIAGNOSTIC_RECEIPT',
    name: 'Comprovante de Diagnóstico do Sistema Filho',
    subject: 'Diagnóstico recebido pelo ADTIS',
    heading: 'Recebemos seu diagnóstico organizacional',
    body_intro:
      'Os dados preenchidos no diagnóstico público foram registrados com sucesso no banco institucional do ADTIS e já estão disponíveis para triagem pela equipe técnica.',
    cta_label: 'Acessar Sistema Filho',
    active: true,
    updated_by: 'system',
    updated_at: new Date().toISOString(),
  },
];

function isMissingSchema(err: any): boolean {
  return err?.code === '42P01' || err?.code === '3F000' || err?.code === '42883';
}

export function escapeEmailHtml(value: unknown): string {
  return String(value ?? '').replace(/[&<>"']/g, (ch) => {
    switch (ch) {
      case '&':
        return '&amp;';
      case '<':
        return '&lt;';
      case '>':
        return '&gt;';
      case '"':
        return '&quot;';
      case "'":
        return '&#39;';
      default:
        return ch;
    }
  });
}

function isValidOptionalEmail(value: string): boolean {
  if (!value) return true;
  return (
    value.length <= 120 &&
    !/[\r\n<>]/.test(value) &&
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)
  );
}

function validateSafeUrl(raw: string): string {
  try {
    const parsed = new URL(raw);
    if (['http:', 'https:'].includes(parsed.protocol)) return parsed.toString();
  } catch {}
  return 'http://localhost:3000/pages/acesso.html';
}

export class EmailCenterService {
  private readonly pool?: PgPoolLike;
  private memSettings: EmailSettingsRecord = { ...DEFAULT_SETTINGS };
  private memTemplates: EmailTemplateRecord[] = DEFAULT_TEMPLATES.map((t) => ({ ...t }));
  private memLogs: EmailTestLogRecord[] = [];

  constructor(pool?: PgPoolLike) {
    this.pool = pool;
  }

  async getSettings(): Promise<EmailSettingsRecord> {
    if (this.pool) {
      try {
        const res = await this.pool.query(
          `SELECT brand_name, support_email, reply_to_email, default_footer, provider_mode, updated_by, updated_at
             FROM analytics.email_settings
            WHERE singleton = true`,
        );
        if (res.rows[0]) {
          const row = res.rows[0];
          this.memSettings = {
            brand_name: String(row.brand_name || 'ADTIS'),
            support_email: String(row.support_email || ''),
            reply_to_email: String(row.reply_to_email || ''),
            default_footer: String(row.default_footer || DEFAULT_SETTINGS.default_footer),
            provider_mode: row.provider_mode as EmailProviderMode,
            updated_by: String(row.updated_by || 'system'),
            updated_at: new Date(row.updated_at).toISOString(),
          };
        }
      } catch (err) {
        throw err;
      }
    }
    return { ...this.memSettings };
  }

  async updateSettings(
    input: Partial<{
      brand_name: string;
      support_email: string;
      reply_to_email: string;
      default_footer: string;
      provider_mode: EmailProviderMode;
    }>,
    actorId: string,
  ): Promise<EmailSettingsRecord> {
    const current = await this.getSettings();
    const brandName = String(input.brand_name ?? current.brand_name).trim();
    const supportEmail = String(input.support_email ?? current.support_email).trim().toLowerCase();
    const replyToEmail = String(input.reply_to_email ?? current.reply_to_email).trim().toLowerCase();
    const defaultFooter = String(input.default_footer ?? current.default_footer).trim();
    const providerMode = (input.provider_mode ?? current.provider_mode) as EmailProviderMode;

    if (brandName.length < 2 || brandName.length > 80 || /[\r\n]/.test(brandName)) {
      throw Object.assign(new Error('Nome institucional do e-mail inválido (2 a 80 caracteres).'), {
        status: 422,
        code: 'INVALID_BRAND_NAME',
      });
    }
    if (!isValidOptionalEmail(supportEmail)) {
      throw Object.assign(new Error('E-mail de suporte inválido.'), {
        status: 422,
        code: 'INVALID_SUPPORT_EMAIL',
      });
    }
    if (!isValidOptionalEmail(replyToEmail)) {
      throw Object.assign(new Error('E-mail de Reply-To inválido.'), {
        status: 422,
        code: 'INVALID_REPLY_TO_EMAIL',
      });
    }
    if (defaultFooter.length < 4 || defaultFooter.length > 300 || /[\r\n]/.test(defaultFooter)) {
      throw Object.assign(new Error('Rodapé padrão inválido (4 a 300 caracteres).'), {
        status: 422,
        code: 'INVALID_FOOTER',
      });
    }
    if (!['auto', 'smtp', 'resend', 'brevo', 'sandbox_log'].includes(providerMode)) {
      throw Object.assign(new Error('Modo de provedor de e-mail inválido.'), {
        status: 422,
        code: 'INVALID_PROVIDER_MODE',
      });
    }

    const updatedAt = new Date().toISOString();
    if (this.pool) {
      try {
        await this.pool.query(
          `INSERT INTO analytics.email_settings
             (singleton, brand_name, support_email, reply_to_email, default_footer, provider_mode, updated_by, updated_at)
           VALUES (true, $1, $2, $3, $4, $5, $6, $7)
           ON CONFLICT (singleton) DO UPDATE SET
             brand_name = EXCLUDED.brand_name,
             support_email = EXCLUDED.support_email,
             reply_to_email = EXCLUDED.reply_to_email,
             default_footer = EXCLUDED.default_footer,
             provider_mode = EXCLUDED.provider_mode,
             updated_by = EXCLUDED.updated_by,
             updated_at = EXCLUDED.updated_at`,
          [brandName, supportEmail, replyToEmail, defaultFooter, providerMode, actorId, updatedAt],
        );
      } catch (err) {
        throw err;
      }
    }

    this.memSettings = {
      brand_name: brandName,
      support_email: supportEmail,
      reply_to_email: replyToEmail,
      default_footer: defaultFooter,
      provider_mode: providerMode,
      updated_by: actorId,
      updated_at: updatedAt,
    };
    return { ...this.memSettings };
  }

  async listTemplates(): Promise<EmailTemplateRecord[]> {
    if (this.pool) {
      try {
        const res = await this.pool.query(
          `SELECT template_key, name, subject, heading, body_intro, cta_label, active, updated_by, updated_at
             FROM analytics.email_templates
            ORDER BY template_key ASC`,
        );
          this.memTemplates = res.rows.map((r: any) => ({
            template_key: String(r.template_key),
            name: String(r.name),
            subject: String(r.subject),
            heading: String(r.heading),
            body_intro: String(r.body_intro),
            cta_label: String(r.cta_label),
            active: Boolean(r.active),
            updated_by: String(r.updated_by || 'system'),
            updated_at: new Date(r.updated_at).toISOString(),
          }));
      } catch (err) {
        throw err;
      }
    }
    return this.memTemplates.map((t) => ({ ...t }));
  }

  async updateTemplate(
    templateKey: string,
    input: Partial<{
      name: string;
      subject: string;
      heading: string;
      body_intro: string;
      cta_label: string;
      active: boolean;
    }>,
    actorId: string,
  ): Promise<EmailTemplateRecord | null> {
    const normalizedKey = String(templateKey || '').trim().toUpperCase();
    if (!/^[A-Z0-9_]{3,60}$/.test(normalizedKey)) {
      throw Object.assign(new Error('Chave de template inválida.'), {
        status: 422,
        code: 'INVALID_TEMPLATE_KEY',
      });
    }
    const existingList = await this.listTemplates();
    const current = existingList.find((t) => t.template_key === normalizedKey);
    if (!current) return null;

    const name = String(input.name ?? current.name).trim();
    const subject = String(input.subject ?? current.subject).trim();
    const heading = String(input.heading ?? current.heading).trim();
    const bodyIntro = String(input.body_intro ?? current.body_intro).trim();
    const ctaLabel = String(input.cta_label ?? current.cta_label).trim();
    const active = input.active !== undefined ? Boolean(input.active) : current.active;

    if (name.length < 2 || name.length > 120) {
      throw Object.assign(new Error('Nome do template inválido.'), { status: 422, code: 'INVALID_TEMPLATE' });
    }
    if (subject.length < 2 || subject.length > 180 || /[\r\n]/.test(subject)) {
      throw Object.assign(new Error('Assunto inválido (2 a 180 caracteres sem quebra de linha).'), {
        status: 422,
        code: 'INVALID_SUBJECT',
      });
    }
    if (heading.length < 2 || heading.length > 180) {
      throw Object.assign(new Error('Título interno inválido.'), { status: 422, code: 'INVALID_HEADING' });
    }
    if (bodyIntro.length < 4 || bodyIntro.length > 2000) {
      throw Object.assign(new Error('Texto principal inválido (4 a 2000 caracteres).'), {
        status: 422,
        code: 'INVALID_BODY',
      });
    }
    if (ctaLabel.length < 2 || ctaLabel.length > 80) {
      throw Object.assign(new Error('Texto do botão CTA inválido.'), { status: 422, code: 'INVALID_CTA' });
    }

    const updatedAt = new Date().toISOString();
    if (this.pool) {
      try {
        await this.pool.query(
          `UPDATE analytics.email_templates
              SET name = $2, subject = $3, heading = $4, body_intro = $5, cta_label = $6, active = $7,
                  updated_by = $8, updated_at = $9
            WHERE template_key = $1`,
          [normalizedKey, name, subject, heading, bodyIntro, ctaLabel, active, actorId, updatedAt],
        );
      } catch (err) {
        throw err;
      }
    }

    const updated: EmailTemplateRecord = {
      template_key: normalizedKey,
      name,
      subject,
      heading,
      body_intro: bodyIntro,
      cta_label: ctaLabel,
      active,
      updated_by: actorId,
      updated_at: updatedAt,
    };
    const idx = this.memTemplates.findIndex((t) => t.template_key === normalizedKey);
    if (idx >= 0) this.memTemplates[idx] = updated;
    return { ...updated };
  }

  renderTemplate(
    template: EmailTemplateRecord,
    settings: EmailSettingsRecord,
    vars: { recipientName?: string; actionUrl?: string; verificationCode?: string } = {},
  ): RenderedEmailPreview {
    const safeBrand = escapeEmailHtml(settings.brand_name || 'ADTIS');
    const safeHeading = escapeEmailHtml(template.heading);
    const safeBody = escapeEmailHtml(template.body_intro);
    const safeCta = escapeEmailHtml(template.cta_label || 'Continuar acesso');
    const safeFooter = escapeEmailHtml(settings.default_footer || DEFAULT_SETTINGS.default_footer);
    const safeUrl = validateSafeUrl(vars.actionUrl || 'http://localhost:3000/pages/acesso.html');
    const escapedUrl = escapeEmailHtml(safeUrl);
    const greeting = vars.recipientName ? `Olá, ${vars.recipientName.trim()}:` : '';
    const code = vars.verificationCode && /^\d{6,8}$/.test(vars.verificationCode) ? vars.verificationCode : undefined;
    const supportLine = settings.support_email
      ? `Dúvidas? Entre em contato: ${settings.support_email}`
      : '';

    const text = [
      `${settings.brand_name || 'ADTIS'} — ${template.subject}`,
      '',
      ...(greeting ? [greeting, ''] : []),
      template.heading,
      template.body_intro,
      ...(code ? ['', `Código de verificação: ${code}`] : []),
      '',
      `${template.cta_label}: ${safeUrl}`,
      ...(supportLine ? ['', supportLine] : []),
      '',
      settings.default_footer || DEFAULT_SETTINGS.default_footer,
    ].join('\n');

    const html = `<!doctype html>
<html lang="pt-BR">
<head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;background:#F1F5F3;color:#0D2925;font:15px/1.6 'DM Sans',Arial,sans-serif;">
  <div style="max-width:580px;margin:0 auto;padding:24px 16px;">
    <div style="background:#FFFFFF;border:1px solid #E1EAE6;border-radius:12px;overflow:hidden;">
      <div style="background:#14574B;color:#FFFFFF;padding:18px 24px;">
        <p style="margin:0;font-size:12px;letter-spacing:.08em;text-transform:uppercase;color:#8FDCC6;font-weight:700;">${safeBrand}</p>
        <h1 style="margin:6px 0 0;font-size:20px;line-height:1.3;font-weight:700;">${safeHeading}</h1>
      </div>
      <div style="padding:24px;">
        ${greeting ? `<p style="margin:0 0 12px;font-weight:600;color:#0D2925;">${escapeEmailHtml(greeting)}</p>` : ''}
        <p style="margin:0 0 18px;color:#2D4742;">${safeBody}</p>
        ${
          code
            ? `<div style="margin:18px 0;padding:14px;background:#EEF3F1;border:1px solid #D5E2DD;border-radius:8px;text-align:center;">
                 <span style="display:block;font-size:11px;color:#4A6560;margin-bottom:4px;">Código de verificação</span>
                 <strong style="font-size:26px;letter-spacing:4px;color:#14574B;font-family:monospace;">${escapeEmailHtml(code)}</strong>
               </div>`
            : ''
        }
        <p style="margin:20px 0;">
          <a href="${escapedUrl}" style="display:inline-block;background:#14574B;color:#FFFFFF;text-decoration:none;padding:12px 20px;border-radius:8px;font-weight:700;font-size:14px;">${safeCta}</a>
        </p>
        <p style="margin:0;font-size:12px;color:#4A6560;overflow-wrap:anywhere;">
          Se o botão não abrir, copie o link:<br>${escapedUrl}
        </p>
      </div>
    </div>
    <p style="margin:14px 4px 0;font-size:12px;color:#4A6560;">
      ${safeFooter}${supportLine ? ` · ${escapeEmailHtml(supportLine)}` : ''}
    </p>
  </div>
</body>
</html>`;

    return {
      template_key: template.template_key,
      subject: template.subject,
      html,
      text,
    };
  }

  renderTestMessage(
    template: EmailTemplateRecord,
    settings: EmailSettingsRecord,
    vars: { recipientName?: string; actionUrl?: string } = {},
  ): RenderedEmailPreview {
    return this.renderTemplate({
      ...template,
      subject: `TESTE ADMINISTRATIVO · ${template.subject}`,
      heading: 'Teste administrativo de e-mail',
      body_intro: 'Esta mensagem testa apenas o transporte de e-mail. Não ativa contas, não confirma cadastros e não redefine senhas. Use o fluxo oficial para receber um desafio válido.',
      cta_label: 'Abrir ADTIS',
    }, settings, vars);
  }

  async recordTestLog(input: {
    recipientEmail: string;
    templateKey: string;
    subject: string;
    provider: string;
    status: EmailTestStatus;
    errorMessage?: string | null;
    actorId: string;
  }): Promise<EmailTestLogRecord> {
    const id = crypto.randomUUID();
    const createdAt = new Date().toISOString();
    const entry: EmailTestLogRecord = {
      id,
      recipient_email: input.recipientEmail.trim().toLowerCase(),
      template_key: input.templateKey,
      subject: input.subject.slice(0, 180),
      provider: input.provider.slice(0, 40),
      status: input.status,
      error_message: input.errorMessage ? String(input.errorMessage).slice(0, 400) : null,
      actor_id: input.actorId,
      created_at: createdAt,
    };

    if (this.pool) {
      try {
        await this.pool.query(
          `INSERT INTO analytics.email_test_log
             (id, recipient_email, template_key, subject, provider, status, error_message, actor_id, created_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
          [
            entry.id,
            entry.recipient_email,
            entry.template_key,
            entry.subject,
            entry.provider,
            entry.status,
            entry.error_message,
            entry.actor_id,
            entry.created_at,
          ],
        );
      } catch (err) {
        throw err;
      }
    }

    this.memLogs.unshift(entry);
    if (this.memLogs.length > 100) this.memLogs.length = 100;
    return entry;
  }

  async recordSystemEmailEvent(input: {
    template_key: string;
    recipient_email: string;
    subject?: string;
    provider?: string;
    status?: EmailTestStatus;
    error_message?: string | null;
    actor_id?: string;
  }): Promise<EmailTestLogRecord | null> {
    const recipient = String(input.recipient_email || '').trim().toLowerCase();
    if (!recipient || !isValidOptionalEmail(recipient)) return null;
    const key = String(input.template_key || '').trim().toUpperCase() || 'SYSTEM';
    const settings = await this.getSettings();
    const templates = await this.listTemplates();
    const matched = templates.find((t) => t.template_key === key);
    const subject = input.subject || matched?.subject || `Notificação ADTIS (${key})`;
    const status: EmailTestStatus = input.status || 'SANDBOX_CAPTURED';
    return this.recordTestLog({
      recipientEmail: recipient,
      templateKey: key,
      subject,
      provider: input.provider || settings.provider_mode || 'auto',
      status,
      errorMessage: input.error_message ?? null,
      actorId: input.actor_id || 'system',
    });
  }

  async retryFailedLogs(
    actorEmail = 'superadmin',
    sendCallback?: (input: {
      to: string;
      template_key: string;
      subject: string;
      provider: string;
    }) => Promise<{ accepted?: boolean; providerMessageId?: string; provider?: string }>,
  ): Promise<{
    retried: number;
    succeeded: number;
    failed: number;
    skipped: number;
    items: EmailTestLogRecord[];
  }> {
    const logs = await this.listTestLogs(50);
    const securityTemplates = new Set(['INVITE', 'EMAIL_VERIFICATION', 'PASSWORD_RECOVERY']);
    const skipped = logs.filter(l => l.status === 'FAILED' && securityTemplates.has(l.template_key)).length;
    const failedLogs = logs.filter(l => l.status === 'FAILED' && !securityTemplates.has(l.template_key));
    if (failedLogs.length === 0) {
      return { retried: 0, succeeded: 0, failed: 0, skipped, items: [] };
    }

    const settings = await this.getSettings();
    const items: EmailTestLogRecord[] = [];
    for (const item of failedLogs.slice(0, 15)) {
      if (settings.provider_mode === 'sandbox_log' || (settings.provider_mode === 'auto' && !sendCallback)) {
        const entry = await this.recordTestLog({
          recipientEmail: item.recipient_email,
          templateKey: item.template_key,
          subject: `[Reenvio] ${item.subject}`,
          provider: settings.provider_mode === 'sandbox_log' ? 'sandbox_log' : 'auto',
          status: 'SANDBOX_CAPTURED',
          errorMessage:
            settings.provider_mode === 'sandbox_log'
              ? 'Modo sandbox_log ativo: tentativa capturada localmente sem envio ao provedor.'
              : 'Modo auto sem transporte externo neste processo: tentativa registrada na caixa local.',
          actorId: `${actorEmail} (retry)`,
        });
        items.push(entry);
        continue;
      }

      if (!sendCallback) {
        const entry = await this.recordTestLog({
          recipientEmail: item.recipient_email,
          templateKey: item.template_key,
          subject: `[Reenvio] ${item.subject}`,
          provider: settings.provider_mode || item.provider,
          status: 'FAILED',
          errorMessage: 'Transporte transacional real indisponível neste contexto para reprocessamento.',
          actorId: `${actorEmail} (retry)`,
        });
        items.push(entry);
        continue;
      }

      try {
        const receipt = await sendCallback({
          to: item.recipient_email,
          template_key: item.template_key,
          subject: item.subject,
          provider: settings.provider_mode || item.provider,
        });
        if (receipt?.accepted !== true) throw new Error('PROVIDER_ACCEPTANCE_NOT_CONFIRMED');
        const providerName = receipt?.provider || settings.provider_mode || item.provider;
        const msgId = receipt?.providerMessageId ? ` · id=${receipt.providerMessageId}` : '';
        const entry = await this.recordTestLog({
          recipientEmail: item.recipient_email,
          templateKey: item.template_key,
          subject: `[Reenvio] ${item.subject}`,
          provider: providerName,
          status: 'SENT',
          errorMessage: `ACCEPTED_BY_PROVIDER${msgId} (aceite do provedor; entrega final depende de webhook)`,
          actorId: `${actorEmail} (retry)`,
        });
        items.push(entry);
      } catch (err: any) {
        const entry = await this.recordTestLog({
          recipientEmail: item.recipient_email,
          templateKey: item.template_key,
          subject: `[Reenvio] ${item.subject}`,
          provider: settings.provider_mode || item.provider,
          status: 'FAILED',
          errorMessage: 'RETRY_DELIVERY_FAILED',
          actorId: `${actorEmail} (retry)`,
        });
        items.push(entry);
      }
    }

    return {
      retried: items.length,
      succeeded: items.filter((i) => i.status !== 'FAILED').length,
      failed: items.filter((i) => i.status === 'FAILED').length,
      skipped,
      items,
    };
  }

  async listTestLogs(limit = 25): Promise<EmailTestLogRecord[]> {
    const safeLimit = Math.min(Math.max(Number(limit) || 25, 1), 100);
    if (this.pool) {
      try {
        const res = await this.pool.query(
          `SELECT id, recipient_email, template_key, subject, provider, status, error_message, actor_id, created_at
             FROM analytics.email_test_log
            ORDER BY created_at DESC
            LIMIT $1`,
          [safeLimit],
        );
        return res.rows.map((r: any) => ({
          id: String(r.id),
          recipient_email: String(r.recipient_email),
          template_key: String(r.template_key),
          subject: String(r.subject),
          provider: String(r.provider),
          status: r.status as EmailTestStatus,
          error_message: r.error_message ? String(r.error_message) : null,
          actor_id: String(r.actor_id),
          created_at: new Date(r.created_at).toISOString(),
        }));
      } catch (err) {
        throw err;
      }
    }
    return this.memLogs.slice(0, safeLimit);
  }
}
