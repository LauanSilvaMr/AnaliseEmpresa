/**
 * Contrato compartilhado de templates manipuláveis para o E-mail Global (Superadmin).
 * Suporta layouts, temas, tipografia, paleta completa de cores, monograma, selo de categoria,
 * subtítulo, preheader, assinatura, largura/leitura, rodapé de contato, variáveis dinâmicas
 * e até 8 blocos estruturados — tudo validado sem HTML livre nem URLs externas.
 */
export const BROADCAST_LAYOUTS = Object.freeze(["classic", "banner", "minimal", "centered"]);

export const BROADCAST_ACCENT_PALETTE = Object.freeze([
  "#14574b",
  "#0f766e",
  "#1d4ed8",
  "#6d28d9",
  "#b45309",
  "#b42318",
  "#0f172a",
]);

export const BROADCAST_CANVAS_PALETTE = Object.freeze(["#f1f5f3", "#f8fafc", "#fefce8", "#eff6ff", "#0f172a"]);
export const BROADCAST_CARD_PALETTE = Object.freeze(["#ffffff", "#f8fafc", "#ecfdf5", "#1e293b"]);

export const BROADCAST_FONTS = Object.freeze({
  arial: "Arial, Helvetica, sans-serif",
  georgia: 'Georgia, "Times New Roman", serif',
  trebuchet: '"Trebuchet MS", Verdana, sans-serif',
});

export const BROADCAST_FONT_SIZES = Object.freeze({
  sm: 14,
  md: 16,
  lg: 18,
});

export const BROADCAST_RADII = Object.freeze({
  sharp: 4,
  rounded: 12,
  pill: 20,
});

export const BROADCAST_DENSITIES = Object.freeze({
  compact: 16,
  comfortable: 24,
  spacious: 32,
});

export const BROADCAST_WIDTHS = Object.freeze({
  narrow: 480,
  standard: 560,
  wide: 640,
});

export const BROADCAST_LINE_HEIGHTS = Object.freeze({
  tight: 1.4,
  normal: 1.6,
  relaxed: 1.85,
});

export const BROADCAST_SHADOWS = Object.freeze(["none", "soft", "bordered"]);
export const BROADCAST_BODY_ALIGNS = Object.freeze(["left", "center"]);

export const BROADCAST_LOGO_SIZES = Object.freeze({
  sm: 28,
  md: 36,
  lg: 44,
});

export const BROADCAST_HEADER_BADGES = Object.freeze([
  { id: "", label: "Sem selo", bg: "", fg: "" },
  { id: "aviso", label: "Aviso", bg: "#eef6f2", fg: "#14574b" },
  { id: "evento", label: "Evento", bg: "#eff6ff", fg: "#1d4ed8" },
  { id: "lancamento", label: "Novidade", bg: "#f5f3ff", fg: "#6d28d9" },
  { id: "aprovacao", label: "Aprovação", bg: "#ecfdf5", fg: "#065f46" },
  { id: "alerta", label: "Urgente", bg: "#fef2f2", fg: "#b42318" },
  { id: "relatorio", label: "Relatório", bg: "#fffbeb", fg: "#b45309" },
]);

export const BROADCAST_VARIABLES = Object.freeze([
  { token: "{{nome}}", label: "Nome completo" },
  { token: "{{primeiro_nome}}", label: "Primeiro nome" },
  { token: "{{perfil}}", label: "Perfil" },
  { token: "{{data}}", label: "Data do envio" },
]);

export const BROADCAST_CTA_STYLES = Object.freeze(["solid", "outline", "pill"]);
export const BROADCAST_CTA_ALIGNS = Object.freeze(["left", "center", "full"]);
export const BROADCAST_HEADER_ALIGNS = Object.freeze(["left", "center"]);
export const BROADCAST_BLOCKS_POSITIONS = Object.freeze(["after", "before"]);
export const BROADCAST_BLOCK_TYPES = Object.freeze([
  "callout",
  "bullets",
  "stats",
  "quote",
  "divider",
  "steps",
  "keyvalue",
  "button",
]);
export const BROADCAST_CALLOUT_TONES = Object.freeze(["accent", "info", "success", "warning"]);

export const BROADCAST_CTA_PATHS = Object.freeze([
  { path: "/", label: "Página inicial da plataforma" },
  { path: "/pages/portal-empresa.html", label: "Portal da Empresa" },
  { path: "/pages/acesso.html", label: "Página de acesso" },
  { path: "/pages/identidade.html", label: "Minha identidade" },
  { path: "/pages/administracao-avancada.html", label: "Administração avançada" },
]);

const ROLE_LABELS = Object.freeze({
  SUPERADMIN: "Superadmin",
  ADMIN_DELEGADO: "Admin delegado",
  ANALISTA: "Analista",
  GESTOR_STARTUP: "Gestor de empresa",
  COLABORADOR: "Colaborador",
  ADMIN: "Administrador",
  USUARIO: "Participante",
});

export function formatBroadcastRole(role) {
  const key = typeof role === "string" ? role.trim().toUpperCase() : "";
  return ROLE_LABELS[key] || "Participante";
}

function formatDatePtBr(now) {
  const d = now instanceof Date && !Number.isNaN(now.getTime()) ? now : new Date();
  try {
    return new Intl.DateTimeFormat("pt-BR", {
      timeZone: "America/Sao_Paulo",
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
    }).format(d);
  } catch {
    const dd = String(d.getUTCDate()).padStart(2, "0");
    const mm = String(d.getUTCMonth() + 1).padStart(2, "0");
    return `${dd}/${mm}/${d.getUTCFullYear()}`;
  }
}

/**
 * Substitui tokens seguros ({{nome}}, {{primeiro_nome}}, {{perfil}}, {{data}}) em texto simples.
 * Deve ser chamada sempre ANTES do escape HTML para evitar qualquer injeção via nome do usuário.
 */
export function interpolateBroadcastText(text, recipient = null, now = new Date()) {
  if (text === undefined || text === null) return "";
  const raw = String(text);
  if (!raw.includes("{{")) return raw;
  const cleanName =
    typeof recipient?.name === "string" ? recipient.name.replace(/[\r\n\t]+/g, " ").trim() : "";
  const fullName = cleanName || "Participante";
  const firstName = cleanName ? cleanName.split(/\s+/)[0] : "Equipe";
  const roleLabel = formatBroadcastRole(recipient?.role);
  const dateLabel = formatDatePtBr(now);
  return raw
    .replace(/\{\{\s*nome\s*\}\}/gi, fullName)
    .replace(/\{\{\s*primeiro_nome\s*\}\}/gi, firstName)
    .replace(/\{\{\s*perfil\s*\}\}/gi, roleLabel)
    .replace(/\{\{\s*data\s*\}\}/gi, dateLabel);
}

export const DEFAULT_BROADCAST_DESIGN = Object.freeze({
  layout: "classic",
  brandLabel: "ADTIS",
  showLogo: false,
  logoSize: "md",
  headerBadge: "",
  accentColor: "#14574b",
  canvasBg: "#f1f5f3",
  cardBg: "#ffffff",
  textColor: "#0d2925",
  ctaTextColor: "#ffffff",
  fontFamily: "arial",
  fontSize: "md",
  borderRadius: "rounded",
  density: "comfortable",
  contentWidth: "standard",
  bodyAlign: "left",
  lineHeight: "normal",
  cardShadow: "bordered",
  headerAlign: "left",
  eyebrow: "",
  subtitle: "",
  preheader: "",
  ctaLabel: "Acessar a plataforma",
  ctaPath: "/",
  showCta: true,
  ctaStyle: "solid",
  ctaAlign: "left",
  signatureName: "",
  signatureRole: "",
  footerText: "",
  contactEmail: "",
  showDateStamp: false,
  blocksPosition: "after",
  blocks: Object.freeze([]),
});

export const BROADCAST_THEME_PRESETS = Object.freeze([
  {
    id: "verde-adtis",
    name: "Verde ADTIS",
    patch: {
      layout: "classic",
      accentColor: "#14574b",
      canvasBg: "#f1f5f3",
      cardBg: "#ffffff",
      textColor: "#0d2925",
      ctaTextColor: "#ffffff",
      fontFamily: "arial",
      borderRadius: "rounded",
      headerAlign: "left",
      ctaStyle: "solid",
      cardShadow: "bordered",
    },
  },
  {
    id: "azul-executivo",
    name: "Azul Executivo",
    patch: {
      layout: "banner",
      accentColor: "#1d4ed8",
      canvasBg: "#eff6ff",
      cardBg: "#ffffff",
      textColor: "#0f172a",
      ctaTextColor: "#ffffff",
      fontFamily: "trebuchet",
      borderRadius: "rounded",
      headerAlign: "left",
      ctaStyle: "pill",
      cardShadow: "soft",
    },
  },
  {
    id: "editorial-claro",
    name: "Editorial Claro",
    patch: {
      layout: "centered",
      accentColor: "#6d28d9",
      canvasBg: "#f8fafc",
      cardBg: "#ffffff",
      textColor: "#1e293b",
      ctaTextColor: "#ffffff",
      fontFamily: "georgia",
      borderRadius: "sharp",
      headerAlign: "center",
      ctaStyle: "outline",
      cardShadow: "bordered",
    },
  },
  {
    id: "noturno-elegante",
    name: "Noturno Elegante",
    patch: {
      layout: "banner",
      accentColor: "#0f766e",
      canvasBg: "#0f172a",
      cardBg: "#1e293b",
      textColor: "#f8fafc",
      ctaTextColor: "#ffffff",
      fontFamily: "arial",
      borderRadius: "pill",
      headerAlign: "center",
      ctaStyle: "pill",
      cardShadow: "soft",
    },
  },
]);

export const STARTER_BROADCAST_TEMPLATES = Object.freeze([
  {
    id: "starter-comunicado",
    name: "Comunicado institucional",
    description: "Aviso padrão com selo, cabeçalho limpo e assinatura.",
    audience: "INTERNAL",
    subject: "Comunicado institucional da rede ADTIS",
    body: "Olá, {{primeiro_nome}},\n\nCompartilhamos uma atualização importante sobre as atividades da rede ADTIS.\n\nQualquer dúvida, entre em contato com a equipe gestora pela plataforma.",
    design: {
      ...DEFAULT_BROADCAST_DESIGN,
      showLogo: true,
      headerBadge: "aviso",
      eyebrow: "COMUNICADO OFICIAL",
      subtitle: "Atualização para toda a rede credenciada",
      signatureName: "Coordenação ADTIS",
      signatureRole: "Gestão Institucional",
      showDateStamp: true,
    },
  },
  {
    id: "starter-ciclo-disec",
    name: "Novo ciclo de avaliação DISEC",
    description: "Faixa colorida com indicadores-chave, checklist e CTA centralizado.",
    audience: "ANALISTA",
    subject: "Novo ciclo de avaliação DISEC aberto na Central",
    body: "Olá, {{primeiro_nome}},\n\nO novo ciclo de avaliação DISEC já está aberto na Central de Análises. Acompanhe suas entregas em Minha fila.",
    design: {
      ...DEFAULT_BROADCAST_DESIGN,
      layout: "banner",
      brandLabel: "ADTIS · DISEC",
      showLogo: true,
      headerBadge: "lancamento",
      accentColor: "#0f766e",
      eyebrow: "CICLO DE AVALIAÇÃO",
      subtitle: "Metodologia Meta 4 com critérios e prazos atualizados",
      preheader: "Novo ciclo aberto com foco em prazos e evidências.",
      ctaLabel: "Abrir Central na plataforma",
      ctaStyle: "pill",
      ctaAlign: "center",
      blocksPosition: "after",
      blocks: [
        {
          type: "stats",
          items: [
            { label: "Prazo N1", value: "10 d úteis" },
            { label: "Prazo N2", value: "15 d úteis" },
            { label: "Corte Meta 4", value: "60 pts" },
          ],
        },
        {
          type: "bullets",
          title: "Checklist desta rodada",
          items: [
            "Conferir dados cadastrais antes da N1",
            "Validar evidências públicas sugeridas",
            "Justificar notas acima de 3 pontos",
          ],
        },
      ],
      footerText: "Dúvidas metodológicas podem ser consultadas no módulo Metodologia DISEC.",
    },
  },
  {
    id: "starter-manutencao",
    name: "Aviso operacional / manutenção",
    description: "Layout minimalista com caixa de atenção e sem botão de ação.",
    audience: "ALL",
    subject: "Janela programada de atualização da plataforma",
    body: "Olá, {{primeiro_nome}},\n\nRealizaremos uma atualização programada da plataforma ADTIS nesta semana. Nenhuma informação salva será perdida.",
    design: {
      ...DEFAULT_BROADCAST_DESIGN,
      layout: "minimal",
      brandLabel: "ADTIS · Operações",
      headerBadge: "alerta",
      accentColor: "#b45309",
      eyebrow: "AVISO PROGRAMADO",
      showCta: false,
      blocksPosition: "after",
      blocks: [
        {
          type: "callout",
          tone: "warning",
          title: "Janela de manutenção",
          text: "Sábado, das 02h00 às 04h00 (horário de Brasília). Os atendimentos retornam automaticamente após a conclusão.",
        },
      ],
      footerText: "Este aviso é informativo e não requer nenhuma ação imediata.",
    },
  },
  {
    id: "starter-evento",
    name: "Convite de evento / reunião",
    description: "Agenda estruturada em tabela chave-valor, monograma e pré-cabeçalho completo.",
    audience: "INTERNAL",
    subject: "Convite: alinhamento estratégico da rede ADTIS",
    body: "Olá, {{primeiro_nome}},\n\nConvidamos você ({{perfil}}) para o encontro de alinhamento dos próximos ciclos da rede ADTIS.\n\nConfira os detalhes da pauta abaixo e confirme sua agenda.",
    design: {
      ...DEFAULT_BROADCAST_DESIGN,
      layout: "banner",
      brandLabel: "ADTIS · Agenda",
      showLogo: true,
      logoSize: "lg",
      headerBadge: "evento",
      accentColor: "#1d4ed8",
      canvasBg: "#eff6ff",
      cardShadow: "soft",
      eyebrow: "AGENDA INSTITUCIONAL",
      subtitle: "Alinhamento operacional e metas do trimestre",
      preheader: "Confira horário, formato e pauta completa do encontro.",
      ctaLabel: "Acessar a plataforma",
      ctaPath: "/",
      ctaStyle: "pill",
      ctaAlign: "center",
      blocksPosition: "after",
      blocks: [
        {
          type: "keyvalue",
          title: "Detalhes do encontro",
          items: [
            { label: "Data", value: "Próxima quinta-feira" },
            { label: "Horário", value: "10h00 às 11h00 (BRT)" },
            { label: "Formato", value: "Reunião on-line da equipe" },
            { label: "Pauta", value: "Indicadores DISEC e fila de triagem" },
          ],
        },
      ],
      signatureName: "Secretaria Executiva ADTIS",
      signatureRole: "Coordenação de Rede",
      showDateStamp: true,
    },
  },
  {
    id: "starter-onboarding",
    name: "Boas-vindas / Primeiros passos",
    description: "Guia numerado passo a passo com botão secundário de identidade.",
    audience: "ALL",
    subject: "Boas-vindas à plataforma ADTIS",
    body: "Olá, {{nome}},\n\nSua conta com perfil {{perfil}} já está ativa na plataforma ADTIS. Preparamos um roteiro rápido para seus primeiros acessos.",
    design: {
      ...DEFAULT_BROADCAST_DESIGN,
      layout: "centered",
      brandLabel: "ADTIS",
      showLogo: true,
      logoSize: "md",
      headerBadge: "aprovacao",
      accentColor: "#14574b",
      cardShadow: "soft",
      headerAlign: "center",
      eyebrow: "BOAS-VINDAS",
      subtitle: "Tudo pronto para começar sua atuação na rede",
      preheader: "Veja os 3 primeiros passos para acessar e configurar sua conta.",
      ctaLabel: "Ir para a página inicial",
      ctaPath: "/",
      ctaStyle: "solid",
      ctaAlign: "center",
      blocksPosition: "after",
      blocks: [
        {
          type: "steps",
          title: "Primeiros passos na plataforma",
          items: [
            { title: "Confira seus dados", text: "Verifique seu nome e canal de comunicação em Minha identidade." },
            { title: "Explore seu painel", text: "Visualize os indicadores e filas disponíveis para o seu perfil." },
            { title: "Ajuste suas preferências", text: "Defina quais avisos deseja receber por e-mail e caixa interna." },
          ],
        },
        {
          type: "button",
          label: "Abrir Minha identidade",
          path: "/pages/identidade.html",
          style: "outline",
          align: "center",
        },
      ],
      footerText: "Em caso de dúvidas sobre permissões, procure a administração da rede.",
      showDateStamp: true,
    },
  },
]);

const DESIGN_KEYS = new Set([
  "layout",
  "brandLabel",
  "showLogo",
  "logoSize",
  "headerBadge",
  "accentColor",
  "canvasBg",
  "cardBg",
  "textColor",
  "ctaTextColor",
  "fontFamily",
  "fontSize",
  "borderRadius",
  "density",
  "contentWidth",
  "bodyAlign",
  "lineHeight",
  "cardShadow",
  "headerAlign",
  "eyebrow",
  "subtitle",
  "preheader",
  "ctaLabel",
  "ctaPath",
  "showCta",
  "ctaStyle",
  "ctaAlign",
  "signatureName",
  "signatureRole",
  "footerText",
  "contactEmail",
  "showDateStamp",
  "blocksPosition",
  "blocks",
]);
const CTA_PATH_SET = new Set(BROADCAST_CTA_PATHS.map((p) => p.path));
const HEADER_BADGE_SET = new Set(BROADCAST_HEADER_BADGES.map((b) => b.id));

const failDesign = (msg = "INVALID_BROADCAST_TEMPLATE") =>
  Object.assign(new Error(msg), { code: "INVALID_BROADCAST_TEMPLATE" });

const hexColor = (val, fallback) => {
  if (val === undefined) return fallback;
  const s = String(val).trim();
  if (!/^#[0-9a-fA-F]{6}$/.test(s)) throw failDesign();
  return s.toLowerCase();
};

const oneLine = (val, fallback, min, max) => {
  if (val === undefined || val === null) return fallback;
  if (typeof val !== "string") throw failDesign();
  const s = val.trim();
  if (s.length < min || s.length > max || /[\r\n]/.test(s)) throw failDesign();
  return s;
};

const multiLine = (val, fallback, max) => {
  if (val === undefined || val === null) return fallback;
  if (typeof val !== "string") throw failDesign();
  const s = val.trim();
  if (s.length > max || /\r/.test(s)) throw failDesign();
  return s;
};

const optionalEmail = (val, fallback) => {
  if (val === undefined || val === null) return fallback;
  if (typeof val !== "string") throw failDesign();
  const s = val.trim();
  if (!s) return "";
  if (s.length > 120 || /[\r\n\s]/.test(s) || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s)) throw failDesign();
  return s.toLowerCase();
};

function sanitizeBlock(b) {
  if (!b || typeof b !== "object" || Array.isArray(b) || !BROADCAST_BLOCK_TYPES.includes(b.type)) throw failDesign();
  switch (b.type) {
    case "callout": {
      if (Object.keys(b).some((k) => !["type", "tone", "title", "text"].includes(k))) throw failDesign();
      const tone = b.tone === undefined ? "accent" : b.tone;
      if (!BROADCAST_CALLOUT_TONES.includes(tone)) throw failDesign();
      const title = oneLine(b.title ?? "", "", 0, 80);
      const text = multiLine(b.text, "", 360);
      if (text.length < 1) throw failDesign();
      return { type: "callout", tone, title, text };
    }
    case "bullets": {
      if (Object.keys(b).some((k) => !["type", "title", "items"].includes(k))) throw failDesign();
      const title = oneLine(b.title ?? "", "", 0, 80);
      if (!Array.isArray(b.items) || b.items.length < 1 || b.items.length > 6) throw failDesign();
      const items = b.items.map((it) => oneLine(it, "", 1, 120));
      return { type: "bullets", title, items };
    }
    case "stats": {
      if (Object.keys(b).some((k) => !["type", "items"].includes(k))) throw failDesign();
      if (!Array.isArray(b.items) || b.items.length < 1 || b.items.length > 3) throw failDesign();
      const items = b.items.map((it) => {
        if (!it || typeof it !== "object" || Array.isArray(it)) throw failDesign();
        if (Object.keys(it).some((k) => !["label", "value"].includes(k))) throw failDesign();
        return { label: oneLine(it.label, "", 1, 36), value: oneLine(it.value, "", 1, 36) };
      });
      return { type: "stats", items };
    }
    case "quote": {
      if (Object.keys(b).some((k) => !["type", "text", "author"].includes(k))) throw failDesign();
      const text = multiLine(b.text, "", 320);
      if (text.length < 1) throw failDesign();
      const author = oneLine(b.author ?? "", "", 0, 80);
      return { type: "quote", text, author };
    }
    case "divider": {
      if (Object.keys(b).some((k) => k !== "type")) throw failDesign();
      return { type: "divider" };
    }
    case "steps": {
      if (Object.keys(b).some((k) => !["type", "title", "items"].includes(k))) throw failDesign();
      const title = oneLine(b.title ?? "", "", 0, 80);
      if (!Array.isArray(b.items) || b.items.length < 1 || b.items.length > 5) throw failDesign();
      const items = b.items.map((it) => {
        if (!it || typeof it !== "object" || Array.isArray(it)) throw failDesign();
        if (Object.keys(it).some((k) => !["title", "text"].includes(k))) throw failDesign();
        return {
          title: oneLine(it.title, "", 1, 60),
          text: multiLine(it.text ?? "", "", 180),
        };
      });
      return { type: "steps", title, items };
    }
    case "keyvalue": {
      if (Object.keys(b).some((k) => !["type", "title", "items"].includes(k))) throw failDesign();
      const title = oneLine(b.title ?? "", "", 0, 80);
      if (!Array.isArray(b.items) || b.items.length < 1 || b.items.length > 6) throw failDesign();
      const items = b.items.map((it) => {
        if (!it || typeof it !== "object" || Array.isArray(it)) throw failDesign();
        if (Object.keys(it).some((k) => !["label", "value"].includes(k))) throw failDesign();
        return {
          label: oneLine(it.label, "", 1, 40),
          value: oneLine(it.value, "", 1, 120),
        };
      });
      return { type: "keyvalue", title, items };
    }
    case "button": {
      if (Object.keys(b).some((k) => !["type", "label", "path", "style", "align"].includes(k))) throw failDesign();
      const label = oneLine(b.label, "", 2, 48);
      const path = String(b.path ?? "/");
      if (!CTA_PATH_SET.has(path)) throw failDesign();
      const style = b.style === undefined ? "outline" : b.style;
      if (!BROADCAST_CTA_STYLES.includes(style)) throw failDesign();
      const align = b.align === undefined ? "center" : b.align;
      if (!BROADCAST_CTA_ALIGNS.includes(align)) throw failDesign();
      return { type: "button", label, path, style, align };
    }
    default:
      throw failDesign();
  }
}

export function sanitizeBroadcastDesign(input) {
  const empty = { ...DEFAULT_BROADCAST_DESIGN, blocks: [] };
  if (input === undefined || input === null) return empty;
  if (typeof input !== "object" || Array.isArray(input)) throw failDesign();
  const keys = Object.keys(input);
  if (keys.some((k) => !DESIGN_KEYS.has(k))) throw failDesign();
  if (keys.length === 0) return empty;

  const layout = input.layout === undefined ? DEFAULT_BROADCAST_DESIGN.layout : input.layout;
  if (typeof layout !== "string" || !BROADCAST_LAYOUTS.includes(layout)) throw failDesign();

  const showLogo = input.showLogo === undefined ? DEFAULT_BROADCAST_DESIGN.showLogo : input.showLogo;
  if (typeof showLogo !== "boolean") throw failDesign();

  const logoSize = input.logoSize === undefined ? DEFAULT_BROADCAST_DESIGN.logoSize : input.logoSize;
  if (!Object.hasOwn(BROADCAST_LOGO_SIZES, logoSize)) throw failDesign();

  const headerBadge = input.headerBadge === undefined ? DEFAULT_BROADCAST_DESIGN.headerBadge : input.headerBadge;
  if (typeof headerBadge !== "string" || !HEADER_BADGE_SET.has(headerBadge)) throw failDesign();

  const fontFamily = input.fontFamily === undefined ? DEFAULT_BROADCAST_DESIGN.fontFamily : input.fontFamily;
  if (!Object.hasOwn(BROADCAST_FONTS, fontFamily)) throw failDesign();

  const fontSize = input.fontSize === undefined ? DEFAULT_BROADCAST_DESIGN.fontSize : input.fontSize;
  if (!Object.hasOwn(BROADCAST_FONT_SIZES, fontSize)) throw failDesign();

  const borderRadius = input.borderRadius === undefined ? DEFAULT_BROADCAST_DESIGN.borderRadius : input.borderRadius;
  if (!Object.hasOwn(BROADCAST_RADII, borderRadius)) throw failDesign();

  const density = input.density === undefined ? DEFAULT_BROADCAST_DESIGN.density : input.density;
  if (!Object.hasOwn(BROADCAST_DENSITIES, density)) throw failDesign();

  const contentWidth = input.contentWidth === undefined ? DEFAULT_BROADCAST_DESIGN.contentWidth : input.contentWidth;
  if (!Object.hasOwn(BROADCAST_WIDTHS, contentWidth)) throw failDesign();

  const bodyAlign = input.bodyAlign === undefined ? DEFAULT_BROADCAST_DESIGN.bodyAlign : input.bodyAlign;
  if (!BROADCAST_BODY_ALIGNS.includes(bodyAlign)) throw failDesign();

  const lineHeight = input.lineHeight === undefined ? DEFAULT_BROADCAST_DESIGN.lineHeight : input.lineHeight;
  if (!Object.hasOwn(BROADCAST_LINE_HEIGHTS, lineHeight)) throw failDesign();

  const cardShadow = input.cardShadow === undefined ? DEFAULT_BROADCAST_DESIGN.cardShadow : input.cardShadow;
  if (!BROADCAST_SHADOWS.includes(cardShadow)) throw failDesign();

  const headerAlign = input.headerAlign === undefined ? DEFAULT_BROADCAST_DESIGN.headerAlign : input.headerAlign;
  if (!BROADCAST_HEADER_ALIGNS.includes(headerAlign)) throw failDesign();

  const showCta = input.showCta === undefined ? DEFAULT_BROADCAST_DESIGN.showCta : input.showCta;
  if (typeof showCta !== "boolean") throw failDesign();

  const ctaPath = input.ctaPath === undefined ? DEFAULT_BROADCAST_DESIGN.ctaPath : String(input.ctaPath);
  if (!CTA_PATH_SET.has(ctaPath)) throw failDesign();

  const ctaStyle = input.ctaStyle === undefined ? DEFAULT_BROADCAST_DESIGN.ctaStyle : input.ctaStyle;
  if (!BROADCAST_CTA_STYLES.includes(ctaStyle)) throw failDesign();

  const ctaAlign = input.ctaAlign === undefined ? DEFAULT_BROADCAST_DESIGN.ctaAlign : input.ctaAlign;
  if (!BROADCAST_CTA_ALIGNS.includes(ctaAlign)) throw failDesign();

  const showDateStamp =
    input.showDateStamp === undefined ? DEFAULT_BROADCAST_DESIGN.showDateStamp : input.showDateStamp;
  if (typeof showDateStamp !== "boolean") throw failDesign();

  const blocksPosition =
    input.blocksPosition === undefined ? DEFAULT_BROADCAST_DESIGN.blocksPosition : input.blocksPosition;
  if (!BROADCAST_BLOCKS_POSITIONS.includes(blocksPosition)) throw failDesign();

  const blocksRaw = input.blocks === undefined ? [] : input.blocks;
  if (!Array.isArray(blocksRaw) || blocksRaw.length > 8) throw failDesign();
  const blocks = blocksRaw.map(sanitizeBlock);

  const out = {
    layout,
    brandLabel: oneLine(input.brandLabel, DEFAULT_BROADCAST_DESIGN.brandLabel, 2, 40),
    showLogo,
    logoSize,
    headerBadge,
    accentColor: hexColor(input.accentColor, DEFAULT_BROADCAST_DESIGN.accentColor),
    canvasBg: hexColor(input.canvasBg, DEFAULT_BROADCAST_DESIGN.canvasBg),
    cardBg: hexColor(input.cardBg, DEFAULT_BROADCAST_DESIGN.cardBg),
    textColor: hexColor(input.textColor, DEFAULT_BROADCAST_DESIGN.textColor),
    ctaTextColor: hexColor(input.ctaTextColor, DEFAULT_BROADCAST_DESIGN.ctaTextColor),
    fontFamily,
    fontSize,
    borderRadius,
    density,
    contentWidth,
    bodyAlign,
    lineHeight,
    cardShadow,
    headerAlign,
    eyebrow: oneLine(input.eyebrow ?? "", "", 0, 50),
    subtitle: oneLine(input.subtitle ?? "", "", 0, 140),
    preheader: oneLine(input.preheader ?? "", "", 0, 140),
    ctaLabel: oneLine(input.ctaLabel, DEFAULT_BROADCAST_DESIGN.ctaLabel, 2, 48),
    ctaPath,
    showCta,
    ctaStyle,
    ctaAlign,
    signatureName: oneLine(input.signatureName ?? "", "", 0, 80),
    signatureRole: oneLine(input.signatureRole ?? "", "", 0, 100),
    footerText: multiLine(input.footerText, "", 300),
    contactEmail: optionalEmail(input.contactEmail, ""),
    showDateStamp,
    blocksPosition,
    blocks,
  };
  if (JSON.stringify(out).length > 15000) throw failDesign("Tamanho máximo do template excedido.");
  return out;
}
