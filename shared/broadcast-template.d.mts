export type BroadcastLayout = 'classic' | 'banner' | 'minimal' | 'centered';
export type BroadcastFont = 'arial' | 'georgia' | 'trebuchet';
export type BroadcastFontSize = 'sm' | 'md' | 'lg';
export type BroadcastRadius = 'sharp' | 'rounded' | 'pill';
export type BroadcastDensity = 'compact' | 'comfortable' | 'spacious';
export type BroadcastWidth = 'narrow' | 'standard' | 'wide';
export type BroadcastLineHeight = 'tight' | 'normal' | 'relaxed';
export type BroadcastShadow = 'none' | 'soft' | 'bordered';
export type BroadcastBodyAlign = 'left' | 'center';
export type BroadcastLogoSize = 'sm' | 'md' | 'lg';
export type BroadcastHeaderBadge = '' | 'aviso' | 'evento' | 'lancamento' | 'aprovacao' | 'alerta' | 'relatorio';
export type BroadcastCtaStyle = 'solid' | 'outline' | 'pill';
export type BroadcastCtaAlign = 'left' | 'center' | 'full';
export type BroadcastHeaderAlign = 'left' | 'center';
export type BroadcastBlocksPosition = 'after' | 'before';
export type BroadcastCalloutTone = 'accent' | 'info' | 'success' | 'warning';

export type BroadcastBlock =
  | { type: 'callout'; tone: BroadcastCalloutTone; title: string; text: string }
  | { type: 'bullets'; title: string; items: string[] }
  | { type: 'stats'; items: Array<{ label: string; value: string }> }
  | { type: 'quote'; text: string; author: string }
  | { type: 'divider' }
  | { type: 'steps'; title: string; items: Array<{ title: string; text: string }> }
  | { type: 'keyvalue'; title: string; items: Array<{ label: string; value: string }> }
  | { type: 'button'; label: string; path: string; style: BroadcastCtaStyle; align: BroadcastCtaAlign };

export interface BroadcastDesign {
  layout: BroadcastLayout;
  brandLabel: string;
  showLogo: boolean;
  logoSize: BroadcastLogoSize;
  headerBadge: BroadcastHeaderBadge;
  accentColor: string;
  canvasBg: string;
  cardBg: string;
  textColor: string;
  ctaTextColor: string;
  fontFamily: BroadcastFont;
  fontSize: BroadcastFontSize;
  borderRadius: BroadcastRadius;
  density: BroadcastDensity;
  contentWidth: BroadcastWidth;
  bodyAlign: BroadcastBodyAlign;
  lineHeight: BroadcastLineHeight;
  cardShadow: BroadcastShadow;
  headerAlign: BroadcastHeaderAlign;
  eyebrow: string;
  subtitle: string;
  preheader: string;
  ctaLabel: string;
  ctaPath: string;
  showCta: boolean;
  ctaStyle: BroadcastCtaStyle;
  ctaAlign: BroadcastCtaAlign;
  signatureName: string;
  signatureRole: string;
  footerText: string;
  contactEmail: string;
  showDateStamp: boolean;
  blocksPosition: BroadcastBlocksPosition;
  blocks: BroadcastBlock[];
}

export interface BroadcastRecipient {
  name?: string;
  role?: string;
}

export interface BroadcastThemePreset {
  id: string;
  name: string;
  patch: Partial<BroadcastDesign>;
}

export interface StarterBroadcastTemplate {
  id: string;
  name: string;
  description: string;
  audience: 'ALL' | 'INTERNAL' | 'SUPERADMIN' | 'ANALISTA' | 'ENTERPRISE';
  subject: string;
  body: string;
  design: BroadcastDesign;
}

export declare const BROADCAST_LAYOUTS: readonly BroadcastLayout[];
export declare const BROADCAST_ACCENT_PALETTE: readonly string[];
export declare const BROADCAST_CANVAS_PALETTE: readonly string[];
export declare const BROADCAST_CARD_PALETTE: readonly string[];
export declare const BROADCAST_FONTS: Readonly<Record<BroadcastFont, string>>;
export declare const BROADCAST_FONT_SIZES: Readonly<Record<BroadcastFontSize, number>>;
export declare const BROADCAST_RADII: Readonly<Record<BroadcastRadius, number>>;
export declare const BROADCAST_DENSITIES: Readonly<Record<BroadcastDensity, number>>;
export declare const BROADCAST_WIDTHS: Readonly<Record<BroadcastWidth, number>>;
export declare const BROADCAST_LINE_HEIGHTS: Readonly<Record<BroadcastLineHeight, number>>;
export declare const BROADCAST_SHADOWS: readonly BroadcastShadow[];
export declare const BROADCAST_BODY_ALIGNS: readonly BroadcastBodyAlign[];
export declare const BROADCAST_LOGO_SIZES: Readonly<Record<BroadcastLogoSize, number>>;
export declare const BROADCAST_HEADER_BADGES: ReadonlyArray<{
  id: BroadcastHeaderBadge;
  label: string;
  bg: string;
  fg: string;
}>;
export declare const BROADCAST_VARIABLES: ReadonlyArray<{ token: string; label: string }>;
export declare const BROADCAST_CTA_STYLES: readonly BroadcastCtaStyle[];
export declare const BROADCAST_CTA_ALIGNS: readonly BroadcastCtaAlign[];
export declare const BROADCAST_HEADER_ALIGNS: readonly BroadcastHeaderAlign[];
export declare const BROADCAST_BLOCKS_POSITIONS: readonly BroadcastBlocksPosition[];
export declare const BROADCAST_BLOCK_TYPES: readonly string[];
export declare const BROADCAST_CALLOUT_TONES: readonly BroadcastCalloutTone[];
export declare const BROADCAST_CTA_PATHS: ReadonlyArray<{ path: string; label: string }>;
export declare const BROADCAST_THEME_PRESETS: readonly BroadcastThemePreset[];
export declare const DEFAULT_BROADCAST_DESIGN: Readonly<BroadcastDesign>;
export declare const STARTER_BROADCAST_TEMPLATES: readonly StarterBroadcastTemplate[];
export declare function formatBroadcastRole(role?: string | null): string;
export declare function interpolateBroadcastText(
  text?: string | null,
  recipient?: BroadcastRecipient | null,
  now?: Date,
): string;
export declare function sanitizeBroadcastDesign(input?: unknown): BroadcastDesign;
