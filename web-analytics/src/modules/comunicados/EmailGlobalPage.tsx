/**
 * E-mail Global (Superadmin): estúdio completo de templates para comunicados institucionais.
 * Suporta variáveis dinâmicas por destinatário ({{nome}}, {{primeiro_nome}}, {{perfil}}, {{data}}),
 * 4 layouts, 4 temas, monograma/logo, selo de categoria, largura/leitura, 8 blocos estruturados
 * (incluindo passos numerados, tabela chave-valor e botão secundário), Undo/Redo, Exportar/Importar JSON,
 * busca/filtro de templates e prévia ao vivo (caixa de entrada fechada + Visual/Texto + Celular).
 */
import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { adminRequest, reauthenticate } from '../admin/shared';
import { analyticsFetch } from '../../utils/apiClient';
import { dataHora } from '../usuarios/perfis';
import {
  BROADCAST_ACCENT_PALETTE,
  BROADCAST_BODY_ALIGNS,
  BROADCAST_CANVAS_PALETTE,
  BROADCAST_CARD_PALETTE,
  BROADCAST_CTA_PATHS,
  BROADCAST_DENSITIES,
  BROADCAST_FONTS,
  BROADCAST_FONT_SIZES,
  BROADCAST_HEADER_BADGES,
  BROADCAST_LINE_HEIGHTS,
  BROADCAST_LOGO_SIZES,
  BROADCAST_RADII,
  BROADCAST_SHADOWS,
  BROADCAST_THEME_PRESETS,
  BROADCAST_VARIABLES,
  BROADCAST_WIDTHS,
  DEFAULT_BROADCAST_DESIGN,
  STARTER_BROADCAST_TEMPLATES,
  interpolateBroadcastText,
  sanitizeBroadcastDesign,
  type BroadcastBlock,
  type BroadcastBlocksPosition,
  type BroadcastBodyAlign,
  type BroadcastCalloutTone,
  type BroadcastCtaAlign,
  type BroadcastCtaStyle,
  type BroadcastDensity,
  type BroadcastDesign,
  type BroadcastFont,
  type BroadcastFontSize,
  type BroadcastHeaderAlign,
  type BroadcastHeaderBadge,
  type BroadcastLayout,
  type BroadcastLineHeight,
  type BroadcastLogoSize,
  type BroadcastRadius,
  type BroadcastShadow,
  type BroadcastWidth,
} from '../../../../shared/broadcast-template.mjs';
import '../diagnosis/painel/diagnostico.css';
import '../usuarios/usuarios.css';
import { Icone } from '../usuarios/icones';

type Publico = 'ALL' | 'INTERNAL' | 'SUPERADMIN' | 'ANALISTA' | 'ENTERPRISE';
const PUBLICOS: Array<{ id: Publico; nome: string; desc: string; icone: string }> = [
  { id: 'ALL', nome: 'Todas as contas', desc: 'Equipe interna e empresas', icone: 'todos' },
  { id: 'INTERNAL', nome: 'Equipe interna', desc: 'Superadmins, analistas e leitura', icone: 'interna' },
  { id: 'SUPERADMIN', nome: 'Superadmins', desc: 'Somente administradores', icone: 'escudo' },
  { id: 'ANALISTA', nome: 'Analistas', desc: 'Quem opera a Central', icone: 'analista' },
  { id: 'ENTERPRISE', nome: 'Empresas', desc: 'Gestores e colaboradores', icone: 'empresa' },
];
const nomePublico = (id: string) => PUBLICOS.find((p) => p.id === id)?.nome || id;
const MAX_ASSUNTO = 120;
const MAX_TEXTO = 5000;
const MAX_BLOCOS = 8;
const MAX_DESIGN_BYTES = 15000;
const MAX_HISTORY = 30;
const EMAIL_RX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DEFAULT_DESIGN_JSON = JSON.stringify(DEFAULT_BROADCAST_DESIGN);

const LAYOUTS: Array<{ id: BroadcastLayout; nome: string; desc: string }> = [
  { id: 'classic', nome: 'Clássico', desc: 'Faixa fina no topo' },
  { id: 'banner', nome: 'Faixa colorida', desc: 'Cabeçalho em destaque' },
  { id: 'minimal', nome: 'Minimalista', desc: 'Borda lateral limpa' },
  { id: 'centered', nome: 'Centralizado', desc: 'Moldura dupla editorial' },
];

const BLOCOS_RAPIDOS: Array<{ rotulo: string; texto: string }> = [
  { rotulo: '+ Saudação', texto: 'Olá, {{primeiro_nome}},' },
  { rotulo: '+ Lista', texto: '- Primeiro ponto importante\n- Segundo ponto importante' },
  { rotulo: '+ Prazo', texto: 'Prazo limite: DD/MM/AAAA às HH:MM.' },
  { rotulo: '+ Assinatura texto', texto: 'Atenciosamente,\nEquipe ADTIS' },
];

const NOME_BLOCO: Record<BroadcastBlock['type'], string> = {
  callout: 'Caixa de destaque',
  bullets: 'Lista de tópicos',
  stats: 'Indicadores (KPIs)',
  quote: 'Citação',
  divider: 'Divisória horizontal',
  steps: 'Passo a passo',
  keyvalue: 'Ficha / Tabela',
  button: 'Botão extra',
};

const TONES: Array<{ id: BroadcastCalloutTone; label: string; bg: string; bd: string; fg: string }> = [
  { id: 'accent', label: 'Cor principal', bg: '#eef6f2', bd: '#14574b', fg: '#0d2925' },
  { id: 'info', label: 'Informativo', bg: '#eff6ff', bd: '#3b82f6', fg: '#1e3a8a' },
  { id: 'success', label: 'Sucesso', bg: '#ecfdf5', bd: '#10b981', fg: '#065f46' },
  { id: 'warning', label: 'Atenção', bg: '#fffbeb', bd: '#f59e0b', fg: '#92400e' },
];

type Comunicado = {
  id: string;
  subject: string;
  body: string;
  audience: Publico;
  template_id?: string | null;
  design?: Partial<BroadcastDesign> | null;
  recipients: number;
  created_at: string;
  created_by: string;
  states: Record<string, number>;
};

type BroadcastTemplate = {
  id: string;
  name: string;
  description: string;
  audience: Publico;
  subject: string;
  body: string;
  design: Partial<BroadcastDesign>;
  created_at: string;
  updated_at: string;
  created_by: string;
  updated_by: string;
};

type EditorSnapshot = {
  publico: Publico;
  assunto: string;
  texto: string;
  design: BroadcastDesign;
};

const GRUPOS: Array<{ rotulo: string; estados: string[]; cor: string }> = [
  { rotulo: 'Entregues', estados: ['DELIVERED', 'ACCEPTED'], cor: '#2F9B83' },
  { rotulo: 'Na fila', estados: ['QUEUED', 'SENDING', 'DEFERRED'], cor: '#7FD4BD' },
  { rotulo: 'Não entregues', estados: ['BOUNCED', 'COMPLAINED', 'FAILED', 'EXPIRED', 'SUPPRESSED'], cor: '#E5484D' },
];

function lerDesignSeguro(raw?: Partial<BroadcastDesign> | null): BroadcastDesign {
  try {
    return sanitizeBroadcastDesign(raw ?? undefined);
  } catch {
    return { ...DEFAULT_BROADCAST_DESIGN, blocks: [] };
  }
}

function iniciaisMarca(brand: string): string {
  const words = brand.replace(/[^a-zA-Z0-9À-ÿ\s]/g, ' ').trim().split(/\s+/).filter(Boolean);
  if (!words.length) return 'AD';
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return (words[0][0] + words[1][0]).toUpperCase();
}

function dataHojePtBr(): string {
  try {
    return new Intl.DateTimeFormat('pt-BR', {
      timeZone: 'America/Sao_Paulo',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    }).format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

function novoBloco(type: BroadcastBlock['type']): BroadcastBlock {
  switch (type) {
    case 'callout':
      return { type: 'callout', tone: 'info', title: 'Ponto de atenção', text: 'Descreva aqui uma orientação ou prazo importante.' };
    case 'bullets':
      return { type: 'bullets', title: 'Principais tópicos', items: ['Primeiro item da lista', 'Segundo item da lista'] };
    case 'stats':
      return { type: 'stats', items: [{ label: 'Prazo', value: '5 dias úteis' }, { label: 'Etapa', value: 'N1 · DISEC' }] };
    case 'quote':
      return { type: 'quote', text: 'Mensagem de destaque ou posicionamento institucional.', author: 'Coordenação ADTIS' };
    case 'divider':
      return { type: 'divider' };
    case 'steps':
      return {
        type: 'steps',
        title: 'Passo a passo',
        items: [
          { title: 'Primeiro passo', text: 'Acesse a plataforma e revise os dados.' },
          { title: 'Segundo passo', text: 'Confirme as informações pendentes.' },
        ],
      };
    case 'keyvalue':
      return {
        type: 'keyvalue',
        title: 'Resumo operacional',
        items: [
          { label: 'Responsável', value: 'Equipe ADTIS' },
          { label: 'Prazo', value: 'Até sexta-feira, 18h' },
        ],
      };
    case 'button':
      return {
        type: 'button',
        label: 'Abrir Portal da Empresa',
        path: '/pages/portal-empresa.html',
        style: 'outline',
        align: 'center',
      };
  }
}

function textoPuroPrevia(brand: string, title: string, paragraphs: string[], d: BroadcastDesign, interp: (s?: string) => string): string {
  const bLines = d.blocks.map((b) => {
    if (b.type === 'divider') return '---';
    if (b.type === 'callout') return [b.title ? `[${interp(b.title)}]` : '', interp(b.text)].filter(Boolean).join('\n');
    if (b.type === 'bullets') return [interp(b.title), ...b.items.map((it) => `* ${interp(it)}`)].filter(Boolean).join('\n');
    if (b.type === 'stats') return b.items.map((st) => `${interp(st.label)}: ${interp(st.value)}`).join(' · ');
    if (b.type === 'steps') return [interp(b.title), ...b.items.map((st, i) => `${i + 1}. ${interp(st.title)}${st.text ? ` — ${interp(st.text)}` : ''}`)].filter(Boolean).join('\n');
    if (b.type === 'keyvalue') return [interp(b.title), ...b.items.map((kv) => `${interp(kv.label)}: ${interp(kv.value)}`)].filter(Boolean).join('\n');
    if (b.type === 'button') return `${interp(b.label)}: https://sistema.adtis.app.br${b.path}`;
    return `"${interp(b.text)}"${b.author ? ` — ${interp(b.author)}` : ''}`;
  });
  const body = d.blocksPosition === 'before' ? [...bLines, paragraphs.join('\n\n')] : [paragraphs.join('\n\n'), ...bLines];
  const sig = d.signatureName || d.signatureRole ? [[interp(d.signatureName), interp(d.signatureRole)].filter(Boolean).join(' · ')] : [];
  const badgeObj = d.headerBadge ? BROADCAST_HEADER_BADGES.find((x) => x.id === d.headerBadge) : null;
  const footerMeta = [
    d.footerText.trim() ? interp(d.footerText.trim()) : '',
    d.contactEmail.trim() ? `Contato institucional: ${d.contactEmail.trim()}` : '',
    d.showDateStamp ? `Enviado em ${dataHojePtBr()}` : '',
  ].filter(Boolean);
  return [
    brand,
    ...(badgeObj?.id ? [`[${badgeObj.label}]`] : []),
    ...(d.eyebrow ? [interp(d.eyebrow)] : []),
    title,
    ...(d.subtitle ? [interp(d.subtitle)] : []),
    '',
    ...body.filter(Boolean),
    ...(sig.length ? ['', ...sig] : []),
    ...(footerMeta.length ? ['', ...footerMeta] : []),
    ...(d.showCta ? ['', `https://sistema.adtis.app.br${d.ctaPath}`] : []),
    '',
    'Comunicado enviado pela administração da rede ADTIS. Para deixar de receber comunicados, desligue o e-mail da categoria Administração nas preferências.',
  ].join('\n');
}

export default function EmailGlobalPage({ session }: { session: any }) {
  void session;
  const [editor, setEditor] = useState<EditorSnapshot>({
    publico: 'INTERNAL',
    assunto: '',
    texto: '',
    design: { ...DEFAULT_BROADCAST_DESIGN, blocks: [] },
  });
  const [undoStack, setUndoStack] = useState<EditorSnapshot[]>([]);
  const [redoStack, setRedoStack] = useState<EditorSnapshot[]>([]);
  const lastEditRef = useRef<{ key: string | null; ts: number }>({ key: null, ts: 0 });

  const { publico, assunto, texto, design } = editor;

  const commitEditor = useCallback((updater: (prev: EditorSnapshot) => EditorSnapshot, coalesceKey: string | null = null) => {
    const now = Date.now();
    setEditor((prev) => {
      const next = updater(prev);
      if (next === prev) return prev;
      const canCoalesce = Boolean(coalesceKey && lastEditRef.current.key === coalesceKey && now - lastEditRef.current.ts < 700);
      lastEditRef.current = { key: coalesceKey, ts: now };
      if (!canCoalesce) {
        setUndoStack((u) => [...u.slice(-(MAX_HISTORY - 1)), prev]);
      }
      setRedoStack([]);
      return next;
    });
  }, []);

  const setPublico = (next: Publico) => commitEditor((s) => ({ ...s, publico: next }));
  const setAssunto = (next: string) => commitEditor((s) => ({ ...s, assunto: next }), 'assunto');
  const setTexto = (val: string | ((prev: string) => string), coalesceKey: string | null = 'texto') =>
    commitEditor((s) => ({ ...s, texto: typeof val === 'function' ? val(s.texto) : val }), coalesceKey);
  const setDesign = (val: BroadcastDesign | ((prev: BroadcastDesign) => BroadcastDesign), coalesceKey: string | null = null) =>
    commitEditor((s) => ({ ...s, design: typeof val === 'function' ? val(s.design) : val }), coalesceKey);

  const desfazer = () => {
    if (!undoStack.length) return;
    lastEditRef.current = { key: null, ts: 0 };
    const previous = undoStack[undoStack.length - 1];
    setUndoStack((u) => u.slice(0, -1));
    setRedoStack((r) => [...r.slice(-(MAX_HISTORY - 1)), editor]);
    setEditor(previous);
  };

  const refazer = () => {
    if (!redoStack.length) return;
    lastEditRef.current = { key: null, ts: 0 };
    const next = redoStack[redoStack.length - 1];
    setRedoStack((r) => r.slice(0, -1));
    setUndoStack((u) => [...u.slice(-(MAX_HISTORY - 1)), editor]);
    setEditor(next);
  };

  const [templateAtivo, setTemplateAtivo] = useState<{ id: string | null; name: string; description: string } | null>(null);
  const [contagens, setContagens] = useState<Partial<Record<Publico, number>>>({});
  const [historico, setHistorico] = useState<Comunicado[] | null>(null);
  const [templates, setTemplates] = useState<BroadcastTemplate[]>([]);
  const [erro, setErro] = useState('');
  const [confirmar, setConfirmar] = useState(false);
  const [salvarModal, setSalvarModal] = useState<{ mode: 'create' | 'update' } | null>(null);
  const [excluirAlvo, setExcluirAlvo] = useState<BroadcastTemplate | null>(null);
  const [aba, setAba] = useState<'novo' | 'templates' | 'historico'>('novo');
  const [personalizarAberto, setPersonalizarAberto] = useState(true);
  const [previaModo, setPreviaModo] = useState<'desktop' | 'mobile'>('desktop');
  const [previaFormato, setPreviaFormato] = useState<'html' | 'text'>('html');
  const [previewNome, setPreviewNome] = useState('Maria Silva');
  const [previewPerfil, setPreviewPerfil] = useState('ANALISTA');
  const [copiadoTexto, setCopiadoTexto] = useState(false);
  const [tplBusca, setTplBusca] = useState('');
  const [tplFiltroPublico, setTplFiltroPublico] = useState<'ALL_FILTER' | Publico>('ALL_FILTER');
  const [atualizadoEm, setAtualizadoEm] = useState<Date | null>(null);
  const [toasts, setToasts] = useState<Array<{ id: number; texto: string; erro: boolean }>>([]);
  const seq = useRef(0);
  const importInputRef = useRef<HTMLInputElement>(null);

  const avisar = useCallback((t: string, e = false) => {
    const id = ++seq.current;
    setToasts((x) => [...x, { id, texto: t, erro: e }]);
    window.setTimeout(() => setToasts((x) => x.filter((y) => y.id !== id)), 4200);
  }, []);

  const carregar = useCallback(async (signal?: AbortSignal) => {
    setErro('');
    try {
      const [hist, tplRes, ...cont] = await Promise.all([
        adminRequest('/api/communication/broadcasts', undefined, signal),
        adminRequest('/api/communication/broadcast-templates', undefined, signal).catch(() => ({ items: [] })),
        ...PUBLICOS.map((p) => adminRequest('/api/communication/broadcasts/audience?audience=' + p.id, undefined, signal)),
      ]);
      if (signal?.aborted) return;
      setHistorico(Array.isArray(hist?.items) ? hist.items : []);
      setTemplates(Array.isArray(tplRes?.items) ? tplRes.items : []);
      setContagens(Object.fromEntries(PUBLICOS.map((p, i) => [p.id, Number(cont[i]?.recipients) || 0])));
      setAtualizadoEm(new Date());
    } catch (e: any) {
      if (!signal?.aborted && e?.name !== 'AbortError') setErro(e?.message || 'Não foi possível consultar os comunicados.');
    }
  }, []);
  useEffect(() => {
    const ctrl = new AbortController();
    void carregar(ctrl.signal);
    return () => ctrl.abort();
  }, [carregar]);

  const a = assunto.trim(), t = texto.trim();
  const brandOk = design.brandLabel.trim().length >= 2 && design.brandLabel.trim().length <= 40;
  const ctaOk = !design.showCta || (design.ctaLabel.trim().length >= 2 && design.ctaLabel.trim().length <= 48);
  const contactEmailTrim = design.contactEmail.trim();
  const contactEmailOk = !contactEmailTrim || (contactEmailTrim.length <= 120 && EMAIL_RX.test(contactEmailTrim));
  const designJson = useMemo(() => JSON.stringify(design), [design]);
  const designBytes = designJson.length;
  const tamanhoOk = designBytes <= MAX_DESIGN_BYTES;
  const problemas = [
    a.length < 4 && 'Assunto com pelo menos 4 caracteres.',
    a.length > MAX_ASSUNTO && `Assunto com até ${MAX_ASSUNTO} caracteres.`,
    t.length < 10 && 'Mensagem com pelo menos 10 caracteres.',
    t.length > MAX_TEXTO && `Mensagem com até ${MAX_TEXTO} caracteres.`,
    !brandOk && 'Nome da marca no cabeçalho precisa ter entre 2 e 40 caracteres.',
    !ctaOk && 'Texto do botão precisa ter entre 2 e 48 caracteres.',
    !contactEmailOk && 'E-mail de contato opcional inválido.',
    !tamanhoOk && `O template excedeu o limite de ${MAX_DESIGN_BYTES} bytes de personalização. Reduza blocos ou textos.`,
    contagens[publico] === 0 && 'O público escolhido não tem destinatários.',
  ].filter(Boolean) as string[];
  const podeSalvarTemplate = a.length >= 4 && a.length <= MAX_ASSUNTO && t.length >= 10 && t.length <= MAX_TEXTO && brandOk && ctaOk && contactEmailOk && tamanhoOk;
  const soma = (c: Comunicado, es: string[]) => es.reduce((n, e) => n + (c.states?.[e] || 0), 0);
  const resumo = useMemo(() => {
    const lista = historico || [];
    const total = lista.reduce((n, c) => n + Object.values(c.states || {}).reduce((x, y) => x + y, 0), 0);
    const entregues = lista.reduce((n, c) => n + soma(c, GRUPOS[0].estados), 0);
    const fila = lista.reduce((n, c) => n + soma(c, GRUPOS[1].estados), 0);
    const falhas = lista.reduce((n, c) => n + soma(c, GRUPOS[2].estados), 0);
    return { enviados: lista.length, alcance: lista.reduce((n, c) => n + (c.recipients || 0), 0), taxa: total ? Math.round((entregues / total) * 100) : null, fila, falhas };
  }, [historico]);
  const passo = (n: number, titulo: string, ok: boolean) => <h3 className={`em-step${ok ? ' ok' : ''}`}><span>{ok ? '✓' : n}</span>{titulo}</h3>;
  const qtd = contagens[publico];

  const aplicarTemplate = (tpl: { id?: string | null; name: string; description?: string; audience: Publico; subject: string; body: string; design?: Partial<BroadcastDesign> | null }, vincularId: string | null) => {
    commitEditor(() => ({
      publico: tpl.audience,
      assunto: tpl.subject,
      texto: tpl.body,
      design: lerDesignSeguro(tpl.design),
    }));
    setTemplateAtivo({ id: vincularId, name: tpl.name, description: tpl.description || '' });
    setPersonalizarAberto(true);
    setAba('novo');
    avisar(vincularId ? `Template “${tpl.name}” carregado para edição ou envio.` : `Modelo “${tpl.name}” carregado no editor.`);
  };

  const criarNovoTemplate = () => {
    commitEditor(() => ({
      publico: 'INTERNAL',
      assunto: 'Novo comunicado institucional',
      texto: 'Olá, {{primeiro_nome}},\n\nEscreva aqui o texto base do seu template.\n\nAtenciosamente,\nEquipe ADTIS',
      design: { ...DEFAULT_BROADCAST_DESIGN, blocks: [] },
    }));
    setTemplateAtivo(null);
    setPersonalizarAberto(true);
    setAba('novo');
    avisar('Edite o conteúdo, blocos e estilo visual e clique em “Salvar como template”.');
  };

  const inserirVariavelAssunto = (token: string) => {
    commitEditor((s) => ({
      ...s,
      assunto: s.assunto.trim() ? `${s.assunto.replace(/\s+$/, '')} ${token}`.slice(0, MAX_ASSUNTO) : token,
    }), null);
  };

  const inserirNoTexto = (snippet: string, novaLinha = true) => {
    setTexto((prev) => {
      if (!prev.trim()) return snippet;
      return novaLinha ? `${prev.replace(/\s+$/, '')}\n\n${snippet}` : `${prev.replace(/\s+$/, '')} ${snippet}`;
    }, null);
  };

  const exportarJson = () => {
    const payload = {
      name: templateAtivo?.name || a || 'template-adtis',
      description: templateAtivo?.description || '',
      audience: publico,
      subject: assunto,
      body: texto,
      design,
    };
    const slug = (payload.name || 'template').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'template';
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${slug}.json`;
    link.click();
    URL.revokeObjectURL(url);
    avisar('Template exportado em formato JSON.');
  };

  const importarJson = async (ev: React.ChangeEvent<HTMLInputElement>) => {
    const file = ev.target.files?.[0];
    ev.target.value = '';
    if (!file) return;
    try {
      const raw = JSON.parse(await file.text());
      if (!raw || typeof raw !== 'object') throw new Error('Formato inválido');
      const parsedDesign = sanitizeBroadcastDesign(raw.design ?? {});
      const aud = PUBLICOS.some((p) => p.id === raw.audience) ? (raw.audience as Publico) : publico;
      const subj = typeof raw.subject === 'string' ? raw.subject.replace(/[\r\n]/g, ' ').slice(0, MAX_ASSUNTO) : assunto;
      const bodyStr = typeof raw.body === 'string' ? raw.body.replace(/\r/g, '').slice(0, MAX_TEXTO) : texto;
      commitEditor(() => ({ publico: aud, assunto: subj, texto: bodyStr, design: parsedDesign }));
      setTemplateAtivo(typeof raw.name === 'string' && raw.name.trim() ? { id: null, name: raw.name.trim().slice(0, 80), description: String(raw.description || '').slice(0, 200) } : null);
      avisar('Template JSON importado e validado com segurança.');
    } catch {
      avisar('Não foi possível importar: confira se o arquivo JSON segue o padrão do estúdio ADTIS.', true);
    }
  };

  const addBlock = (type: BroadcastBlock['type']) => {
    setDesign((d) => (d.blocks.length >= MAX_BLOCOS ? d : { ...d, blocks: [...d.blocks, novoBloco(type)] }));
  };
  const updateBlock = (index: number, next: BroadcastBlock) => {
    setDesign((d) => ({ ...d, blocks: d.blocks.map((b, i) => (i === index ? next : b)) }));
  };
  const moveBlock = (index: number, dir: -1 | 1) => {
    setDesign((d) => {
      const target = index + dir;
      if (target < 0 || target >= d.blocks.length) return d;
      const copy = [...d.blocks];
      [copy[index], copy[target]] = [copy[target], copy[index]];
      return { ...d, blocks: copy };
    });
  };
  const dupBlock = (index: number) => {
    setDesign((d) => {
      if (d.blocks.length >= MAX_BLOCOS) return d;
      const copy = [...d.blocks];
      copy.splice(index + 1, 0, JSON.parse(JSON.stringify(d.blocks[index])));
      return { ...d, blocks: copy };
    });
  };
  const removeBlock = (index: number) => {
    setDesign((d) => ({ ...d, blocks: d.blocks.filter((_, i) => i !== index) }));
  };

  const interp = useCallback(
    (s?: string) => interpolateBroadcastText(s ?? '', { name: previewNome, role: previewPerfil }),
    [previewNome, previewPerfil],
  );

  const assuntoPrev = useDeferredValue(a);
  const textoPrev = useDeferredValue(t);
  const designPrev = useDeferredValue(design);

  const ac = design.accentColor;
  const acPrev = designPrev.accentColor;
  const brandView = interp(designPrev.brandLabel.trim() || DEFAULT_BROADCAST_DESIGN.brandLabel);
  const assuntoView = interp(assuntoPrev || 'Assunto do comunicado');
  const ctaView = interp(designPrev.ctaLabel.trim() || DEFAULT_BROADCAST_DESIGN.ctaLabel);
  const footerExtra = interp(designPrev.footerText.trim());
  const radiusPx = BROADCAST_RADII[designPrev.borderRadius];
  const padPx = BROADCAST_DENSITIES[designPrev.density];
  const fontStack = BROADCAST_FONTS[designPrev.fontFamily];
  const fontSizePx = BROADCAST_FONT_SIZES[designPrev.fontSize];
  const lineHeightNum = BROADCAST_LINE_HEIGHTS[designPrev.lineHeight];
  const maxWidthPx = BROADCAST_WIDTHS[designPrev.contentWidth];
  const alignHeader = designPrev.layout === 'centered' ? 'center' : designPrev.headerAlign;
  const isCustomDesign = designJson !== DEFAULT_DESIGN_JSON;
  const logoPx = designPrev.showLogo ? BROADCAST_LOGO_SIZES[designPrev.logoSize] : 0;
  const badgeObj = designPrev.headerBadge ? BROADCAST_HEADER_BADGES.find((b) => b.id === designPrev.headerBadge) : null;
  const cardShadowCss =
    designPrev.cardShadow === 'none'
      ? { border: 'none', boxShadow: 'none' }
      : designPrev.cardShadow === 'soft'
        ? { border: '1px solid #d5e2dd', boxShadow: '0 8px 24px rgba(15, 23, 42, .08)' }
        : { border: '1px solid #d5e2dd', boxShadow: 'none' };

  const paragrafosPrev = useMemo(() => textoPrev.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean), [textoPrev]);
  const paragrafosInterpolados = useMemo(
    () => (paragrafosPrev.length ? paragrafosPrev.map((p) => interp(p)) : ['O texto do comunicado aparece aqui.']),
    [paragrafosPrev, interp],
  );

  const textoPuroGerado = useMemo(
    () => textoPuroPrevia(brandView, assuntoView, paragrafosInterpolados, designPrev, interp),
    [brandView, assuntoView, paragrafosInterpolados, designPrev, interp],
  );

  const copiarTextoPuro = async () => {
    try {
      await navigator.clipboard.writeText(textoPuroGerado);
      setCopiadoTexto(true);
      window.setTimeout(() => setCopiadoTexto(false), 2000);
    } catch {
      avisar('Não foi possível copiar para a área de transferência.', true);
    }
  };

  const renderPreviewBlocks = () =>
    designPrev.blocks.map((b, idx) => {
      if (b.type === 'divider') return <hr key={idx} style={{ border: 'none', borderTop: '1px solid #d5e2dd', margin: '14px 0' }} />;
      if (b.type === 'callout') {
        const tone = b.tone === 'accent' ? { bg: '#eef6f2', bd: acPrev, fg: '#0d2925' } : (TONES.find((x) => x.id === b.tone) || TONES[1]);
        return (
          <div key={idx} style={{ margin: '12px 0', padding: '10px 14px', borderRadius: 8, borderLeft: `4px solid ${tone.bd}`, background: tone.bg, color: tone.fg, textAlign: 'left' }}>
            {b.title && <b style={{ display: 'block', marginBottom: 4 }}>{interp(b.title)}</b>}
            <p style={{ margin: 0 }}>{interp(b.text)}</p>
          </div>
        );
      }
      if (b.type === 'bullets') {
        return (
          <div key={idx} style={{ margin: '12px 0', textAlign: 'left' }}>
            {b.title && <b style={{ display: 'block', marginBottom: 4 }}>{interp(b.title)}</b>}
            <ul style={{ margin: 0, paddingLeft: 20 }}>
              {b.items.map((it, k) => <li key={k}>{interp(it)}</li>)}
            </ul>
          </div>
        );
      }
      if (b.type === 'stats') {
        return (
          <div key={idx} style={{ display: 'grid', gridTemplateColumns: `repeat(${b.items.length}, minmax(0, 1fr))`, gap: 8, margin: '12px 0' }}>
            {b.items.map((st, k) => (
              <div key={k} style={{ padding: '8px 10px', border: '1px solid #d5e2dd', borderRadius: 8, textAlign: 'center' }}>
                <div style={{ fontSize: 11, opacity: 0.78, textTransform: 'uppercase' }}>{interp(st.label)}</div>
                <b style={{ fontSize: 16, color: acPrev }}>{interp(st.value)}</b>
              </div>
            ))}
          </div>
        );
      }
      if (b.type === 'steps') {
        return (
          <div key={idx} style={{ margin: '12px 0', textAlign: 'left' }}>
            {b.title && <b style={{ display: 'block', marginBottom: 8 }}>{interp(b.title)}</b>}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {b.items.map((st, k) => (
                <div key={k} style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
                  <span style={{ width: 24, height: 24, borderRadius: 999, background: acPrev, color: designPrev.ctaTextColor, fontWeight: 700, fontSize: 12, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>{k + 1}</span>
                  <div>
                    <b style={{ display: 'block', fontSize: 13.5 }}>{interp(st.title)}</b>
                    {st.text && <span style={{ display: 'block', fontSize: 13, opacity: 0.85 }}>{interp(st.text)}</span>}
                  </div>
                </div>
              ))}
            </div>
          </div>
        );
      }
      if (b.type === 'keyvalue') {
        return (
          <div key={idx} style={{ margin: '12px 0', textAlign: 'left' }}>
            {b.title && <b style={{ display: 'block', marginBottom: 6 }}>{interp(b.title)}</b>}
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13.5 }}>
              <tbody>
                {b.items.map((kv, k) => (
                  <tr key={k}>
                    <td style={{ padding: '6px 10px 6px 0', borderBottom: '1px solid #d5e2dd', fontWeight: 700, width: '36%', verticalAlign: 'top' }}>{interp(kv.label)}</td>
                    <td style={{ padding: '6px 0', borderBottom: '1px solid #d5e2dd', verticalAlign: 'top' }}>{interp(kv.value)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );
      }
      if (b.type === 'button') {
        return (
          <div key={idx} style={{ textAlign: b.align === 'full' ? 'center' : b.align, margin: '12px 0' }}>
            <span
              className="cta"
              style={{
                display: b.align === 'full' ? 'block' : 'inline-block',
                background: b.style === 'outline' ? 'transparent' : acPrev,
                color: b.style === 'outline' ? acPrev : designPrev.ctaTextColor,
                border: b.style === 'outline' ? `2px solid ${acPrev}` : 'none',
                borderRadius: b.style === 'pill' ? 999 : 8,
              }}
            >
              {interp(b.label)}
            </span>
          </div>
        );
      }
      return (
        <blockquote key={idx} style={{ margin: '12px 0', padding: '8px 14px', borderLeft: `3px solid ${acPrev}`, fontStyle: 'italic', opacity: 0.92, textAlign: 'left' }}>
          <p style={{ margin: 0 }}>“{interp(b.text)}”</p>
          {b.author && <small style={{ display: 'block', fontStyle: 'normal', marginTop: 4, opacity: 0.8 }}>— {interp(b.author)}</small>}
        </blockquote>
      );
    });

  const previewParagraphs = paragrafosInterpolados.map((p, i) => <p key={i}>{p}</p>);
  const previewBody = (
    <div style={{ textAlign: designPrev.bodyAlign }}>
      {designPrev.blocksPosition === 'before' ? (
        <>
          {renderPreviewBlocks()}
          {previewParagraphs}
        </>
      ) : (
        <>
          {previewParagraphs}
          {renderPreviewBlocks()}
        </>
      )}
    </div>
  );

  const previewCta = designPrev.showCta && (
    <div style={{ textAlign: designPrev.ctaAlign === 'full' ? 'center' : designPrev.ctaAlign, margin: '12px 0' }}>
      <span
        className="cta"
        style={{
          display: designPrev.ctaAlign === 'full' ? 'block' : 'inline-block',
          background: designPrev.ctaStyle === 'outline' ? 'transparent' : acPrev,
          color: designPrev.ctaStyle === 'outline' ? acPrev : designPrev.ctaTextColor,
          border: designPrev.ctaStyle === 'outline' ? `2px solid ${acPrev}` : 'none',
          borderRadius: designPrev.ctaStyle === 'pill' ? 999 : 8,
        }}
      >
        {ctaView}
      </span>
    </div>
  );

  const previewSignature = (designPrev.signatureName || designPrev.signatureRole) && (
    <div style={{ marginTop: 14, paddingTop: 10, borderTop: '1px solid #d5e2dd', fontSize: 13.5, textAlign: designPrev.bodyAlign }}>
      {designPrev.signatureName && <b>{interp(designPrev.signatureName)}</b>}
      {designPrev.signatureRole && <div style={{ fontSize: 12.5, opacity: 0.8 }}>{interp(designPrev.signatureRole)}</div>}
    </div>
  );

  const previewFooterDetails = (footerExtra || designPrev.contactEmail.trim() || designPrev.showDateStamp) && (
    <div className="ft" style={{ borderTop: '1px solid #d5e2dd', paddingTop: 10, marginTop: 12 }}>
      {footerExtra && <p style={{ margin: '0 0 4px', fontSize: 'inherit' }}>{footerExtra}</p>}
      {designPrev.contactEmail.trim() && <p style={{ margin: '0 0 2px', fontSize: 'inherit' }}>Contato institucional: {designPrev.contactEmail.trim()}</p>}
      {designPrev.showDateStamp && <p style={{ margin: 0, fontSize: 'inherit', opacity: 0.8 }}>Enviado em {dataHojePtBr()}</p>}
    </div>
  );

  const renderLogoAndBadge = (isBanner: boolean) => (
    <>
      {logoPx > 0 && (
        <div style={{ marginBottom: 8 }}>
          <span
            className="em-logo-badge"
            style={{
              width: logoPx,
              height: logoPx,
              lineHeight: `${logoPx}px`,
              fontSize: Math.round(logoPx * 0.42),
              background: isBanner ? 'rgba(255,255,255,0.22)' : acPrev,
              color: isBanner ? '#ffffff' : designPrev.ctaTextColor,
            }}
          >
            {iniciaisMarca(brandView)}
          </span>
        </div>
      )}
      {badgeObj?.id && (
        <div style={{ marginBottom: 6 }}>
          <span
            className="em-hdr-badge"
            style={{
              background: isBanner ? 'rgba(255,255,255,0.22)' : badgeObj.bg,
              color: isBanner ? '#ffffff' : badgeObj.fg,
            }}
          >
            {badgeObj.label}
          </span>
        </div>
      )}
    </>
  );

  const filtroQuery = tplBusca.trim().toLowerCase();
  const filtraTemplate = (item: { name: string; description?: string; subject: string; audience: Publico }) => {
    if (tplFiltroPublico !== 'ALL_FILTER' && item.audience !== tplFiltroPublico) return false;
    if (!filtroQuery) return true;
    return [item.name, item.description || '', item.subject].some((v) => v.toLowerCase().includes(filtroQuery));
  };
  const templatesFiltrados = templates.filter(filtraTemplate);
  const startersFiltrados = STARTER_BROADCAST_TEMPLATES.filter(filtraTemplate);

  return (
    <main className="dg5 us5" data-dashboard="comunicados">
      <div className="wrap">
        <header className="hdr">
          <div className="hdr-top">
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, minWidth: 0 }}>
              <span className="eyebrow">SUPERADMIN · COMUNICAÇÃO INSTITUCIONAL</span>
              <h1>E-mail Global</h1>
              <p>
                {aba === 'novo'
                  ? 'Estúdio de templates com variáveis dinâmicas, blocos estruturados, temas e prévia ao vivo.'
                  : aba === 'templates'
                    ? 'Templates salvos e modelos prontos para criar, buscar, editar, duplicar e reutilizar nos envios.'
                    : 'Comunicados enviados e a situação da entrega de cada um, por destinatário.'}
              </p>
            </div>
            <div className="hdr-actions">
              <span className="status" role="status"><span className="sq" />{atualizadoEm ? `Fila institucional · ${atualizadoEm.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}` : 'Fila institucional'}</span>
              <button type="button" className="hbtn" onClick={() => void carregar()}>Atualizar</button>
            </div>
          </div>
          <nav className="tabs" role="tablist" aria-label="Seções do e-mail global">
            <button type="button" role="tab" id="em-tab-novo" aria-selected={aba === 'novo'} aria-controls="em-view" className="tab" onClick={() => setAba('novo')}>Novo comunicado</button>
            <button type="button" role="tab" id="em-tab-templates" aria-selected={aba === 'templates'} aria-controls="em-view" className="tab" onClick={() => setAba('templates')}>Templates<span className="badge">{templates.length}</span></button>
            <button type="button" role="tab" id="em-tab-historico" aria-selected={aba === 'historico'} aria-controls="em-view" className="tab" onClick={() => setAba('historico')}>Histórico{historico && <span className="badge">{historico.length}</span>}</button>
          </nav>
        </header>

        {erro && <div className="notice err" role="alert">{erro}</div>}

        <div className="us-fk">
          <div className="us-fk-i"><span className="us-ki"><Icone nome="enviar" /></span><div><b>{resumo.enviados}</b><span>comunicados enviados</span></div></div>
          <div className="us-fk-i"><span className="us-ki"><Icone nome="alcance" /></span><div><b>{resumo.alcance}</b><span>destinatários alcançados</span></div></div>
          <div className="us-fk-i"><span className="us-ki"><Icone nome="ativa" /></span><div><b>{resumo.taxa === null ? '—' : `${resumo.taxa}%`}</b><span>taxa de entrega</span></div></div>
          <div className="us-fk-i"><span className={`us-ki${resumo.falhas ? ' r' : ''}`}><Icone nome="fila" /></span><div><b>{resumo.fila}</b><span>na fila{resumo.falhas ? ` · ${resumo.falhas} não entregues` : ''}</span></div></div>
        </div>

        <div id="em-view" role="tabpanel" aria-labelledby={`em-tab-${aba}`}>
          {aba === 'novo' ? (
            <div className="em-g">
              <section className="card em-comp" aria-labelledby="em-novo">
                <div className="between" style={{ alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <div>
                    <h2 id="em-novo">Estúdio de comunicado e template</h2>
                    <p className="sub">Personalize visual, blocos e variáveis dinâmicas sem HTML livre nem links externos.</p>
                  </div>
                  <div className="em-studio-tools">
                    <button type="button" className="btn sm" data-undo disabled={!undoStack.length} title="Desfazer última alteração" onClick={desfazer}>↩ Desfazer</button>
                    <button type="button" className="btn sm" data-redo disabled={!redoStack.length} title="Refazer alteração" onClick={refazer}>↪ Refazer</button>
                    <button type="button" className="btn sm" data-exportar-json onClick={exportarJson}>Exportar JSON</button>
                    <button type="button" className="btn sm" data-importar-json onClick={() => importInputRef.current?.click()}>Importar JSON</button>
                    <input ref={importInputRef} type="file" accept=".json,application/json" style={{ display: 'none' }} onChange={(e) => void importarJson(e)} />
                  </div>
                </div>

                <div className="em-tpl-bar" data-template-barra>
                  <div className="em-tpl-sel">
                    <label htmlFor="em-select-template" style={{ fontSize: 12.5, fontWeight: 700, color: '#1f3d37' }}>Template</label>
                    <select
                      id="em-select-template"
                      className="in"
                      value={templateAtivo?.id ? `saved:${templateAtivo.id}` : ''}
                      onChange={(ev) => {
                        const v = ev.target.value;
                        if (!v) {
                          setTemplateAtivo(null);
                          return;
                        }
                        if (v.startsWith('saved:')) {
                          const found = templates.find((x) => x.id === v.slice(6));
                          if (found) aplicarTemplate(found, found.id);
                        } else if (v.startsWith('starter:')) {
                          const st = STARTER_BROADCAST_TEMPLATES.find((x) => x.id === v.slice(8));
                          if (st) aplicarTemplate(st, null);
                        }
                      }}
                    >
                      <option value="">Escolher template ou modelo pronto…</option>
                      {templates.length > 0 && (
                        <optgroup label="Templates salvos">
                          {templates.map((tpl) => <option key={tpl.id} value={`saved:${tpl.id}`}>{tpl.name}</option>)}
                        </optgroup>
                      )}
                      <optgroup label="Modelos prontos">
                        {STARTER_BROADCAST_TEMPLATES.map((st) => <option key={st.id} value={`starter:${st.id}`}>{st.name}</option>)}
                      </optgroup>
                    </select>
                    {templateAtivo && <span className="chip">{templateAtivo.id ? `Editando: ${templateAtivo.name}` : `Base: ${templateAtivo.name}`}</span>}
                  </div>
                  <div className="row" style={{ gap: 6 }}>
                    {templateAtivo?.id && (
                      <button
                        type="button"
                        className="btn sm pri"
                        data-atualizar-template
                        disabled={!podeSalvarTemplate}
                        onClick={() => setSalvarModal({ mode: 'update' })}
                      >
                        Salvar alterações
                      </button>
                    )}
                    <button
                      type="button"
                      className="btn sm"
                      data-abrir-salvar-template
                      disabled={!podeSalvarTemplate}
                      onClick={() => setSalvarModal({ mode: 'create' })}
                    >
                      Salvar como template
                    </button>
                    <button type="button" className="btn sm" onClick={() => setAba('templates')}>Gerenciar</button>
                  </div>
                </div>

                <div className="em-blk">
                  {passo(1, 'Escolha o público', qtd !== undefined && qtd > 0)}
                  <div className="em-aud" role="group" aria-label="Público do comunicado">
                    {PUBLICOS.map((p) => (
                      <button key={p.id} type="button" aria-pressed={publico === p.id} data-publico={p.id} onClick={() => setPublico(p.id)}>
                        <span className="em-aud-h"><span className="em-aud-ic"><Icone nome={p.icone} tamanho={17} /></span><b>{p.nome}</b></span>
                        <small>{p.desc}</small>
                        <span className="em-cnt">{contagens[p.id] === undefined ? '…' : `${contagens[p.id]} ${contagens[p.id] === 1 ? 'destinatário' : 'destinatários'}`}</span>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="em-blk">
                  {passo(2, 'Escreva o assunto, texto e variáveis dinâmicas', a.length >= 4 && t.length >= 10 && a.length <= MAX_ASSUNTO && t.length <= MAX_TEXTO)}
                  <label className="f" htmlFor="em-assunto">Assunto
                    <input id="em-assunto" className="in" maxLength={MAX_ASSUNTO + 20} value={assunto} placeholder="Ex.: Novo ciclo de avaliação DISEC" onChange={(e) => setAssunto(e.target.value.replace(/[\r\n]/g, ' '))} />
                    <span className="em-cc"><span>Aparece como “{assuntoView} · ADTIS”.</span><span className={a.length > MAX_ASSUNTO ? 'over' : ''}>{a.length}/{MAX_ASSUNTO}</span></span>
                  </label>
                  <div className="em-vars-bar">
                    <span className="sub" style={{ margin: 0, fontSize: 11.5 }}>Inserir variável no assunto:</span>
                    {BROADCAST_VARIABLES.map((v) => (
                      <button key={v.token} type="button" className="em-chip-btn em-var" data-var-assunto={v.token} onClick={() => inserirVariavelAssunto(v.token)}>
                        + {v.token}
                      </button>
                    ))}
                  </div>

                  <div className="between" style={{ alignItems: 'center', gap: 8, marginTop: 4 }}>
                    <span style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--ink)' }}>Mensagem</span>
                    <div className="em-chips-ins">
                      {BLOCOS_RAPIDOS.map((b) => (
                        <button key={b.rotulo} type="button" className="em-chip-btn" onClick={() => inserirNoTexto(b.texto, true)}>{b.rotulo}</button>
                      ))}
                      {BROADCAST_VARIABLES.map((v) => (
                        <button key={v.token} type="button" className="em-chip-btn em-var" data-var-texto={v.token} title={v.label} onClick={() => inserirNoTexto(v.token, false)}>
                          + {v.token}
                        </button>
                      ))}
                    </div>
                  </div>
                  <label className="f" htmlFor="em-texto" style={{ marginTop: -6 }}>
                    <textarea id="em-texto" className="in" rows={7} value={texto} placeholder={'Olá, {{primeiro_nome}},\n\nEscreva o comunicado. Deixe uma linha em branco entre parágrafos.'} onChange={(e) => setTexto(e.target.value)} />
                    <span className="em-cc"><span>Linhas em branco separam parágrafos. Variáveis são preenchidas por destinatário no envio.</span><span className={t.length > MAX_TEXTO ? 'over' : ''}>{t.length}/{MAX_TEXTO}</span></span>
                  </label>
                </div>

                <div className="em-blk" data-personalizar-template>
                  <div className="between" style={{ alignItems: 'center' }}>
                    {passo(3, 'Manipule estrutura, cores, tipografia e blocos', brandOk && ctaOk && contactEmailOk && tamanhoOk)}
                    <button type="button" className="btn sm" onClick={() => setPersonalizarAberto((v) => !v)}>
                      {personalizarAberto ? 'Recolher editor' : 'Expandir editor'}
                    </button>
                  </div>

                  {personalizarAberto && (
                    <div className="em-design-box">
                      {/* Temas rápidos */}
                      <div>
                        <span className="em-subgrp-t" style={{ display: 'block', marginBottom: 6 }}>Temas visuais prontos (1 clique)</span>
                        <div className="em-themes" role="group" aria-label="Temas rápidos">
                          {BROADCAST_THEME_PRESETS.map((th) => (
                            <button
                              key={th.id}
                              type="button"
                              className="em-theme-btn"
                              data-tema={th.id}
                              onClick={() => setDesign((d) => ({ ...d, ...th.patch }))}
                            >
                              <span className="em-theme-dots" aria-hidden="true">
                                <i style={{ background: th.patch.accentColor }} />
                                <i style={{ background: th.patch.cardBg }} />
                                <i style={{ background: th.patch.canvasBg }} />
                              </span>
                              <span>{th.name}</span>
                            </button>
                          ))}
                        </div>
                      </div>

                      {/* Layouts + Tipografia + Geometria e Leitura */}
                      <div className="em-subgrp">
                        <span className="em-subgrp-t">Layout, tipografia e geometria</span>
                        <div className="em-layouts" role="group" aria-label="Layout do template">
                          {LAYOUTS.map((l) => (
                            <button
                              key={l.id}
                              type="button"
                              className="em-layout-btn"
                              aria-pressed={design.layout === l.id}
                              data-layout={l.id}
                              onClick={() => setDesign((d) => ({ ...d, layout: l.id }))}
                            >
                              <span className={`em-mini ${l.id}`} style={{ ['--ac' as any]: ac }} aria-hidden="true"><i /><i /></span>
                              <b>{l.nome}</b>
                              <small>{l.desc}</small>
                            </button>
                          ))}
                        </div>

                        <div className="em-design-grid">
                          <div>
                            <span className="em-fld-lbl">Fonte do e-mail</span>
                            <div className="em-seg" role="group" aria-label="Fonte">
                              {([['arial', 'Sans-serif'], ['georgia', 'Editorial'], ['trebuchet', 'Moderna']] as Array<[BroadcastFont, string]>).map(([id, lab]) => (
                                <button key={id} type="button" data-fonte={id} aria-pressed={design.fontFamily === id} onClick={() => setDesign((d) => ({ ...d, fontFamily: id }))}>{lab}</button>
                              ))}
                            </div>
                          </div>
                          <div>
                            <span className="em-fld-lbl">Tamanho do texto</span>
                            <div className="em-seg" role="group" aria-label="Tamanho do texto">
                              {([['sm', 'Pequeno (14px)'], ['md', 'Médio (16px)'], ['lg', 'Grande (18px)']] as Array<[BroadcastFontSize, string]>).map(([id, lab]) => (
                                <button key={id} type="button" aria-pressed={design.fontSize === id} onClick={() => setDesign((d) => ({ ...d, fontSize: id }))}>{lab}</button>
                              ))}
                            </div>
                          </div>
                          <div>
                            <span className="em-fld-lbl">Largura do e-mail</span>
                            <div className="em-seg" role="group" aria-label="Largura do e-mail">
                              {([['narrow', 'Estreito (480px)'], ['standard', 'Padrão (560px)'], ['wide', 'Largo (640px)']] as Array<[BroadcastWidth, string]>).map(([id, lab]) => (
                                <button key={id} type="button" data-largura={id} aria-pressed={design.contentWidth === id} onClick={() => setDesign((d) => ({ ...d, contentWidth: id }))}>{lab}</button>
                              ))}
                            </div>
                          </div>
                          <div>
                            <span className="em-fld-lbl">Entrelinha de leitura</span>
                            <div className="em-seg" role="group" aria-label="Entrelinha">
                              {([['tight', 'Compacta'], ['normal', 'Normal'], ['relaxed', 'Ampla']] as Array<[BroadcastLineHeight, string]>).map(([id, lab]) => (
                                <button key={id} type="button" aria-pressed={design.lineHeight === id} onClick={() => setDesign((d) => ({ ...d, lineHeight: id }))}>{lab}</button>
                              ))}
                            </div>
                          </div>
                          <div>
                            <span className="em-fld-lbl">Cantos e moldura</span>
                            <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
                              <div className="em-seg" role="group" aria-label="Cantos">
                                {([['sharp', 'Reto'], ['rounded', 'Arredondado'], ['pill', 'Suave']] as Array<[BroadcastRadius, string]>).map(([id, lab]) => (
                                  <button key={id} type="button" aria-pressed={design.borderRadius === id} onClick={() => setDesign((d) => ({ ...d, borderRadius: id }))}>{lab}</button>
                                ))}
                              </div>
                              <div className="em-seg" role="group" aria-label="Moldura do cartão">
                                {([['none', 'Limpo'], ['bordered', 'Borda'], ['soft', 'Sombra']] as Array<[BroadcastShadow, string]>).map(([id, lab]) => (
                                  <button key={id} type="button" data-moldura={id} aria-pressed={design.cardShadow === id} onClick={() => setDesign((d) => ({ ...d, cardShadow: id }))}>{lab}</button>
                                ))}
                              </div>
                            </div>
                          </div>
                          <div>
                            <span className="em-fld-lbl">Espaçamento e alinhamento</span>
                            <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
                              <div className="em-seg" role="group" aria-label="Espaçamento">
                                {([['compact', 'Compacto'], ['comfortable', 'Padrão'], ['spacious', 'Amplo']] as Array<[BroadcastDensity, string]>).map(([id, lab]) => (
                                  <button key={id} type="button" aria-pressed={design.density === id} onClick={() => setDesign((d) => ({ ...d, density: id }))}>{lab}</button>
                                ))}
                              </div>
                              <div className="em-seg" role="group" aria-label="Alinhamento do cabeçalho">
                                {([['left', 'Cab. Esq'], ['center', 'Cab. Centro']] as Array<[BroadcastHeaderAlign, string]>).map(([id, lab]) => (
                                  <button key={id} type="button" aria-pressed={design.headerAlign === id} onClick={() => setDesign((d) => ({ ...d, headerAlign: id }))}>{lab}</button>
                                ))}
                              </div>
                              <div className="em-seg" role="group" aria-label="Alinhamento do texto">
                                {BROADCAST_BODY_ALIGNS.map((al) => (
                                  <button key={al} type="button" data-alinhamento-corpo={al} aria-pressed={design.bodyAlign === al} onClick={() => setDesign((d) => ({ ...d, bodyAlign: al as BroadcastBodyAlign }))}>
                                    {al === 'left' ? 'Texto Esq' : 'Texto Centro'}
                                  </button>
                                ))}
                              </div>
                            </div>
                          </div>
                        </div>
                      </div>

                      {/* Paleta de cores completa */}
                      <div className="em-subgrp">
                        <span className="em-subgrp-t">Cores personalizadas</span>
                        <div className="em-color-row">
                          <div className="em-color-card">
                            <span>Cor principal (faixa e botão)</span>
                            <div className="em-swatches">
                              {BROADCAST_ACCENT_PALETTE.map((hex) => (
                                <button key={hex} type="button" className="em-swatch" aria-label={`Cor ${hex}`} aria-pressed={ac.toLowerCase() === hex.toLowerCase()} data-cor={hex} style={{ background: hex }} onClick={() => setDesign((d) => ({ ...d, accentColor: hex }))} />
                              ))}
                              <label className="em-color-pick">
                                <input type="color" aria-label="Cor principal personalizada" value={ac} onChange={(e) => setDesign((d) => ({ ...d, accentColor: e.target.value.toLowerCase() }))} />
                                <code>{ac.toUpperCase()}</code>
                              </label>
                            </div>
                          </div>
                          <div className="em-color-card">
                            <span>Fundo da página</span>
                            <div className="em-swatches">
                              {BROADCAST_CANVAS_PALETTE.map((hex) => (
                                <button key={hex} type="button" className="em-swatch" aria-label={`Fundo ${hex}`} aria-pressed={design.canvasBg.toLowerCase() === hex} style={{ background: hex }} onClick={() => setDesign((d) => ({ ...d, canvasBg: hex }))} />
                              ))}
                              <label className="em-color-pick">
                                <input type="color" aria-label="Cor de fundo da página" value={design.canvasBg} onChange={(e) => setDesign((d) => ({ ...d, canvasBg: e.target.value.toLowerCase() }))} />
                                <code>{design.canvasBg.toUpperCase()}</code>
                              </label>
                            </div>
                          </div>
                          <div className="em-color-card">
                            <span>Fundo do cartão</span>
                            <div className="em-swatches">
                              {BROADCAST_CARD_PALETTE.map((hex) => (
                                <button key={hex} type="button" className="em-swatch" aria-label={`Cartão ${hex}`} aria-pressed={design.cardBg.toLowerCase() === hex} style={{ background: hex }} onClick={() => setDesign((d) => ({ ...d, cardBg: hex }))} />
                              ))}
                              <label className="em-color-pick">
                                <input type="color" aria-label="Cor do cartão" value={design.cardBg} onChange={(e) => setDesign((d) => ({ ...d, cardBg: e.target.value.toLowerCase() }))} />
                                <code>{design.cardBg.toUpperCase()}</code>
                              </label>
                            </div>
                          </div>
                          <div className="em-color-card">
                            <span>Texto principal e texto do botão</span>
                            <div className="em-swatches">
                              <label className="em-color-pick">
                                <input type="color" aria-label="Cor do texto" value={design.textColor} onChange={(e) => setDesign((d) => ({ ...d, textColor: e.target.value.toLowerCase() }))} />
                                <span>Texto</span>
                              </label>
                              <label className="em-color-pick">
                                <input type="color" aria-label="Cor do texto do botão" value={design.ctaTextColor} onChange={(e) => setDesign((d) => ({ ...d, ctaTextColor: e.target.value.toLowerCase() }))} />
                                <span>Botão</span>
                              </label>
                            </div>
                          </div>
                        </div>
                      </div>

                      {/* Cabeçalho, monograma, selo e caixa de entrada */}
                      <div className="em-subgrp">
                        <span className="em-subgrp-t">Cabeçalho, monograma, selo e caixa de entrada</span>
                        <div className="row" style={{ gap: 12, flexWrap: 'wrap', alignItems: 'center' }}>
                          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontWeight: 700, fontSize: 12.5 }}>
                            <input type="checkbox" data-toggle-logo checked={design.showLogo} onChange={(e) => setDesign((d) => ({ ...d, showLogo: e.target.checked }))} />
                            Exibir monograma/logo institucional
                          </label>
                          {design.showLogo && (
                            <div className="em-seg" role="group" aria-label="Tamanho do monograma">
                              {([['sm', 'P'], ['md', 'M'], ['lg', 'G']] as Array<[BroadcastLogoSize, string]>).map(([sz, lab]) => (
                                <button key={sz} type="button" aria-pressed={design.logoSize === sz} onClick={() => setDesign((d) => ({ ...d, logoSize: sz }))}>{lab}</button>
                              ))}
                            </div>
                          )}
                        </div>
                        <div>
                          <span className="em-fld-lbl">Selo visual de categoria</span>
                          <div className="em-chips-ins" role="group" aria-label="Selo de categoria">
                            {BROADCAST_HEADER_BADGES.map((b) => (
                              <button
                                key={b.id || 'none'}
                                type="button"
                                className="em-chip-btn"
                                data-header-badge={b.id}
                                aria-pressed={design.headerBadge === b.id}
                                style={design.headerBadge === b.id ? { borderColor: '#14574b', background: '#eef6f2', color: '#14574b' } : undefined}
                                onClick={() => setDesign((d) => ({ ...d, headerBadge: b.id as BroadcastHeaderBadge }))}
                              >
                                {b.label}
                              </button>
                            ))}
                          </div>
                        </div>
                        <div className="em-design-grid">
                          <label className="f" htmlFor="em-eyebrow">Selo / etiqueta acima do título
                            <input id="em-eyebrow" className="in" maxLength={50} placeholder="Ex.: COMUNICADO OFICIAL" value={design.eyebrow} onChange={(e) => setDesign((d) => ({ ...d, eyebrow: e.target.value.replace(/[\r\n]/g, ' ') }), 'eyebrow')} />
                          </label>
                          <label className="f" htmlFor="em-brand">Nome no cabeçalho
                            <input id="em-brand" className="in" maxLength={40} value={design.brandLabel} onChange={(e) => setDesign((d) => ({ ...d, brandLabel: e.target.value.replace(/[\r\n]/g, ' ') }), 'brand')} />
                          </label>
                          <label className="f" htmlFor="em-subtitle">Subtítulo do e-mail (opcional)
                            <input id="em-subtitle" className="in" maxLength={140} placeholder="Ex.: Orientações válidas a partir desta semana" value={design.subtitle} onChange={(e) => setDesign((d) => ({ ...d, subtitle: e.target.value.replace(/[\r\n]/g, ' ') }), 'subtitle')} />
                          </label>
                          <label className="f" htmlFor="em-preheader">Preheader (resumo na caixa de entrada)
                            <input id="em-preheader" className="in" maxLength={140} placeholder="Frase curta exibida ao lado do assunto" value={design.preheader} onChange={(e) => setDesign((d) => ({ ...d, preheader: e.target.value.replace(/[\r\n]/g, ' ') }), 'preheader')} />
                          </label>
                        </div>
                      </div>

                      {/* Construtor de blocos estruturados */}
                      <div className="em-subgrp" data-blocos-editor>
                        <div className="between" style={{ alignItems: 'center', gap: 8 }}>
                          <span className="em-subgrp-t">Blocos de conteúdo ({design.blocks.length}/{MAX_BLOCOS})</span>
                          <div className="em-seg" role="group" aria-label="Posição dos blocos">
                            {([['after', 'Depois do texto'], ['before', 'Antes do texto']] as Array<[BroadcastBlocksPosition, string]>).map(([pos, lab]) => (
                              <button key={pos} type="button" aria-pressed={design.blocksPosition === pos} onClick={() => setDesign((d) => ({ ...d, blocksPosition: pos }))}>{lab}</button>
                            ))}
                          </div>
                        </div>
                        <div className="em-chips-ins">
                          {(['callout', 'bullets', 'stats', 'steps', 'keyvalue', 'button', 'quote', 'divider'] as Array<BroadcastBlock['type']>).map((tp) => (
                            <button key={tp} type="button" className="em-chip-btn" data-add-bloco={tp} disabled={design.blocks.length >= MAX_BLOCOS} onClick={() => addBlock(tp)}>
                              + {NOME_BLOCO[tp]}
                            </button>
                          ))}
                        </div>
                        {design.blocks.length > 0 && (
                          <div className="em-block-list">
                            {design.blocks.map((blk, idx) => (
                              <div key={idx} className="em-block-item" data-bloco-index={idx} data-bloco-tipo={blk.type}>
                                <div className="em-block-head">
                                  <span className="chip">{idx + 1}. {NOME_BLOCO[blk.type]}</span>
                                  <div className="em-block-acts">
                                    <button type="button" className="btn sm" data-bloco-up disabled={idx === 0} onClick={() => moveBlock(idx, -1)}>↑</button>
                                    <button type="button" className="btn sm" data-bloco-down disabled={idx === design.blocks.length - 1} onClick={() => moveBlock(idx, 1)}>↓</button>
                                    <button type="button" className="btn sm" data-bloco-dup disabled={design.blocks.length >= MAX_BLOCOS} onClick={() => dupBlock(idx)}>Duplicar</button>
                                    <button type="button" className="btn sm" data-bloco-rm style={{ color: '#b42318' }} onClick={() => removeBlock(idx)}>Remover</button>
                                  </div>
                                </div>

                                {blk.type === 'callout' && (
                                  <>
                                    <div className="em-design-grid">
                                      <select className="in" aria-label="Tom do destaque" value={blk.tone} onChange={(e) => updateBlock(idx, { ...blk, tone: e.target.value as BroadcastCalloutTone })}>
                                        {TONES.map((tn) => <option key={tn.id} value={tn.id}>{tn.label}</option>)}
                                      </select>
                                      <input className="in" maxLength={80} placeholder="Título do destaque (opcional)" value={blk.title} onChange={(e) => updateBlock(idx, { ...blk, title: e.target.value.replace(/[\r\n]/g, ' ') })} />
                                    </div>
                                    <textarea className="in" rows={2} maxLength={360} value={blk.text} onChange={(e) => updateBlock(idx, { ...blk, text: e.target.value.replace(/\r/g, '') })} />
                                  </>
                                )}

                                {blk.type === 'bullets' && (
                                  <>
                                    <input className="in" maxLength={80} placeholder="Título da lista (opcional)" value={blk.title} onChange={(e) => updateBlock(idx, { ...blk, title: e.target.value.replace(/[\r\n]/g, ' ') })} />
                                    {blk.items.map((it, iIt) => (
                                      <div key={iIt} className="row" style={{ gap: 6 }}>
                                        <input
                                          className="in"
                                          maxLength={120}
                                          value={it}
                                          onChange={(e) => updateBlock(idx, { ...blk, items: blk.items.map((x, k) => (k === iIt ? e.target.value.replace(/[\r\n]/g, ' ') : x)) })}
                                        />
                                        <button type="button" className="btn sm" disabled={blk.items.length <= 1} onClick={() => updateBlock(idx, { ...blk, items: blk.items.filter((_, k) => k !== iIt) })}>✕</button>
                                      </div>
                                    ))}
                                    {blk.items.length < 6 && (
                                      <button type="button" className="btn sm" style={{ alignSelf: 'flex-start' }} onClick={() => updateBlock(idx, { ...blk, items: [...blk.items, 'Novo tópico'] })}>+ Adicionar tópico</button>
                                    )}
                                  </>
                                )}

                                {blk.type === 'stats' && (
                                  <>
                                    {blk.items.map((st, iSt) => (
                                      <div key={iSt} className="row" style={{ gap: 6 }}>
                                        <input className="in" maxLength={36} placeholder="Rótulo" value={st.label} onChange={(e) => updateBlock(idx, { ...blk, items: blk.items.map((x, k) => (k === iSt ? { ...x, label: e.target.value.replace(/[\r\n]/g, ' ') } : x)) })} />
                                        <input className="in" maxLength={36} placeholder="Valor" value={st.value} onChange={(e) => updateBlock(idx, { ...blk, items: blk.items.map((x, k) => (k === iSt ? { ...x, value: e.target.value.replace(/[\r\n]/g, ' ') } : x)) })} />
                                        <button type="button" className="btn sm" disabled={blk.items.length <= 1} onClick={() => updateBlock(idx, { ...blk, items: blk.items.filter((_, k) => k !== iSt) })}>✕</button>
                                      </div>
                                    ))}
                                    {blk.items.length < 3 && (
                                      <button type="button" className="btn sm" style={{ alignSelf: 'flex-start' }} onClick={() => updateBlock(idx, { ...blk, items: [...blk.items, { label: 'Indicador', value: 'Valor' }] })}>+ Adicionar indicador</button>
                                    )}
                                  </>
                                )}

                                {blk.type === 'steps' && (
                                  <>
                                    <input className="in" maxLength={80} placeholder="Título do roteiro (opcional)" value={blk.title} onChange={(e) => updateBlock(idx, { ...blk, title: e.target.value.replace(/[\r\n]/g, ' ') })} />
                                    {blk.items.map((st, iSt) => (
                                      <div key={iSt} className="em-step-row">
                                        <span className="em-step-num">{iSt + 1}</span>
                                        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 4 }}>
                                          <input className="in" maxLength={60} placeholder="Título do passo" value={st.title} onChange={(e) => updateBlock(idx, { ...blk, items: blk.items.map((x, k) => (k === iSt ? { ...x, title: e.target.value.replace(/[\r\n]/g, ' ') } : x)) })} />
                                          <input className="in" maxLength={180} placeholder="Descrição breve (opcional)" value={st.text} onChange={(e) => updateBlock(idx, { ...blk, items: blk.items.map((x, k) => (k === iSt ? { ...x, text: e.target.value.replace(/\r/g, '') } : x)) })} />
                                        </div>
                                        <button type="button" className="btn sm" disabled={blk.items.length <= 1} onClick={() => updateBlock(idx, { ...blk, items: blk.items.filter((_, k) => k !== iSt) })}>✕</button>
                                      </div>
                                    ))}
                                    {blk.items.length < 5 && (
                                      <button type="button" className="btn sm" style={{ alignSelf: 'flex-start' }} onClick={() => updateBlock(idx, { ...blk, items: [...blk.items, { title: 'Próximo passo', text: 'Descreva a ação.' }] })}>+ Adicionar passo</button>
                                    )}
                                  </>
                                )}

                                {blk.type === 'keyvalue' && (
                                  <>
                                    <input className="in" maxLength={80} placeholder="Título da ficha (opcional)" value={blk.title} onChange={(e) => updateBlock(idx, { ...blk, title: e.target.value.replace(/[\r\n]/g, ' ') })} />
                                    {blk.items.map((kv, iKv) => (
                                      <div key={iKv} className="row" style={{ gap: 6 }}>
                                        <input className="in" maxLength={40} placeholder="Campo" value={kv.label} onChange={(e) => updateBlock(idx, { ...blk, items: blk.items.map((x, k) => (k === iKv ? { ...x, label: e.target.value.replace(/[\r\n]/g, ' ') } : x)) })} />
                                        <input className="in" maxLength={120} placeholder="Conteúdo" value={kv.value} onChange={(e) => updateBlock(idx, { ...blk, items: blk.items.map((x, k) => (k === iKv ? { ...x, value: e.target.value.replace(/[\r\n]/g, ' ') } : x)) })} />
                                        <button type="button" className="btn sm" disabled={blk.items.length <= 1} onClick={() => updateBlock(idx, { ...blk, items: blk.items.filter((_, k) => k !== iKv) })}>✕</button>
                                      </div>
                                    ))}
                                    {blk.items.length < 6 && (
                                      <button type="button" className="btn sm" style={{ alignSelf: 'flex-start' }} onClick={() => updateBlock(idx, { ...blk, items: [...blk.items, { label: 'Campo', value: 'Valor' }] })}>+ Adicionar linha</button>
                                    )}
                                  </>
                                )}

                                {blk.type === 'button' && (
                                  <div className="em-design-grid">
                                    <input className="in" maxLength={48} placeholder="Texto do botão" value={blk.label} onChange={(e) => updateBlock(idx, { ...blk, label: e.target.value.replace(/[\r\n]/g, ' ') })} />
                                    <select className="in" aria-label="Destino do botão extra" value={blk.path} onChange={(e) => updateBlock(idx, { ...blk, path: e.target.value })}>
                                      {BROADCAST_CTA_PATHS.map((op) => <option key={op.path} value={op.path}>{op.label}</option>)}
                                    </select>
                                    <select className="in" aria-label="Estilo do botão extra" value={blk.style} onChange={(e) => updateBlock(idx, { ...blk, style: e.target.value as BroadcastCtaStyle })}>
                                      <option value="solid">Sólido</option>
                                      <option value="outline">Contorno</option>
                                      <option value="pill">Pílula</option>
                                    </select>
                                    <select className="in" aria-label="Alinhamento do botão extra" value={blk.align} onChange={(e) => updateBlock(idx, { ...blk, align: e.target.value as BroadcastCtaAlign })}>
                                      <option value="left">Esquerda</option>
                                      <option value="center">Centro</option>
                                      <option value="full">Largura total</option>
                                    </select>
                                  </div>
                                )}

                                {blk.type === 'quote' && (
                                  <>
                                    <textarea className="in" rows={2} maxLength={320} value={blk.text} onChange={(e) => updateBlock(idx, { ...blk, text: e.target.value.replace(/\r/g, '') })} />
                                    <input className="in" maxLength={80} placeholder="Autoria (opcional)" value={blk.author} onChange={(e) => updateBlock(idx, { ...blk, author: e.target.value.replace(/[\r\n]/g, ' ') })} />
                                  </>
                                )}
                              </div>
                            ))}
                          </div>
                        )}
                      </div>

                      {/* CTA, assinatura e rodapé */}
                      <div className="em-subgrp">
                        <span className="em-subgrp-t">Botão de ação, assinatura e rodapé</span>
                        <div className="row" style={{ gap: 14, flexWrap: 'wrap' }}>
                          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontWeight: 700, fontSize: 12.5 }}>
                            <input id="em-show-cta" type="checkbox" checked={design.showCta} onChange={(e) => setDesign((d) => ({ ...d, showCta: e.target.checked }))} />
                            Exibir botão de ação na plataforma
                          </label>
                          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontWeight: 700, fontSize: 12.5 }}>
                            <input type="checkbox" data-toggle-date-stamp checked={design.showDateStamp} onChange={(e) => setDesign((d) => ({ ...d, showDateStamp: e.target.checked }))} />
                            Exibir data do envio no rodapé
                          </label>
                        </div>
                        {design.showCta && (
                          <>
                            <div className="em-design-grid">
                              <input id="em-cta-label" className="in" maxLength={48} aria-label="Texto do botão de ação" value={design.ctaLabel} onChange={(e) => setDesign((d) => ({ ...d, ctaLabel: e.target.value.replace(/[\r\n]/g, ' ') }), 'cta')} />
                              <select id="em-cta-path" className="in" aria-label="Destino do botão na plataforma" value={design.ctaPath} onChange={(e) => setDesign((d) => ({ ...d, ctaPath: e.target.value }))}>
                                {BROADCAST_CTA_PATHS.map((op) => <option key={op.path} value={op.path}>{op.label} ({op.path})</option>)}
                              </select>
                            </div>
                            <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
                              <div className="em-seg" role="group" aria-label="Estilo do botão">
                                {([['solid', 'Sólido'], ['outline', 'Contorno'], ['pill', 'Pílula']] as Array<[BroadcastCtaStyle, string]>).map(([id, lab]) => (
                                  <button key={id} type="button" aria-pressed={design.ctaStyle === id} onClick={() => setDesign((d) => ({ ...d, ctaStyle: id }))}>{lab}</button>
                                ))}
                              </div>
                              <div className="em-seg" role="group" aria-label="Alinhamento do botão">
                                {([['left', 'Esquerda'], ['center', 'Centro'], ['full', 'Largura total']] as Array<[BroadcastCtaAlign, string]>).map(([id, lab]) => (
                                  <button key={id} type="button" aria-pressed={design.ctaAlign === id} onClick={() => setDesign((d) => ({ ...d, ctaAlign: id }))}>{lab}</button>
                                ))}
                              </div>
                            </div>
                          </>
                        )}

                        <div className="em-design-grid">
                          <label className="f" htmlFor="em-sig-name">Nome da assinatura (opcional)
                            <input id="em-sig-name" className="in" maxLength={80} placeholder="Ex.: Coordenação ADTIS" value={design.signatureName} onChange={(e) => setDesign((d) => ({ ...d, signatureName: e.target.value.replace(/[\r\n]/g, ' ') }), 'sigName')} />
                          </label>
                          <label className="f" htmlFor="em-sig-role">Cargo / área da assinatura (opcional)
                            <input id="em-sig-role" className="in" maxLength={100} placeholder="Ex.: Superintendência DISEC" value={design.signatureRole} onChange={(e) => setDesign((d) => ({ ...d, signatureRole: e.target.value.replace(/[\r\n]/g, ' ') }), 'sigRole')} />
                          </label>
                          <label className="f" htmlFor="em-contact-email">E-mail de contato no rodapé (opcional)
                            <input id="em-contact-email" type="email" className="in" maxLength={120} placeholder="Ex.: contato@adtis.org.br" value={design.contactEmail} onChange={(e) => setDesign((d) => ({ ...d, contactEmail: e.target.value.replace(/[\r\n\s]/g, '') }), 'contactEmail')} />
                          </label>
                          <label className="f" htmlFor="em-footer-text">Nota adicional de rodapé (opcional)
                            <textarea id="em-footer-text" className="in" rows={2} maxLength={300} placeholder="Ex.: Dúvidas podem ser encaminhadas pelo canal interno." value={design.footerText} onChange={(e) => setDesign((d) => ({ ...d, footerText: e.target.value.replace(/\r/g, '') }), 'footer')} />
                          </label>
                        </div>
                      </div>

                      <div className="between" style={{ alignItems: 'center' }}>
                        <span className="sub" style={{ margin: 0 }}>Uso do template: {designBytes}/{MAX_DESIGN_BYTES} bytes · HTML bruto bloqueado</span>
                        <button type="button" className="btn sm" onClick={() => setDesign({ ...DEFAULT_BROADCAST_DESIGN, blocks: [] })}>Restaurar padrão</button>
                      </div>
                    </div>
                  )}
                </div>

                {problemas.length > 0 && (a || t) && <div className="notice warn">{problemas[0]}</div>}
                <div className="em-send">
                  {passo(4, 'Revise e envie', false)}
                  <div className="between" style={{ alignItems: 'center' }}>
                    <span className="sub" style={{ margin: 0 }}>Quem desligou o e-mail da categoria Administração não recebe. O envio pede sua senha.</span>
                    <button type="button" className="btn pri em-go" data-enviar-comunicado disabled={problemas.length > 0} onClick={() => setConfirmar(true)}><Icone nome="enviar" tamanho={16} />Revisar e enviar</button>
                  </div>
                </div>
              </section>

              <section className="card em-pv" aria-labelledby="em-prev">
                <div className="between" style={{ alignItems: 'flex-start', gap: 6, flexWrap: 'wrap' }}>
                  <div><h2 id="em-prev">Prévia do e-mail</h2><p className="sub">Atualização em tempo real com simulação de destinatário.</p></div>
                  <div className="row" style={{ gap: 4, flexWrap: 'wrap' }}>
                    <button type="button" className={`btn sm${previaFormato === 'html' ? ' pri' : ''}`} data-previa-formato="html" onClick={() => setPreviaFormato('html')}>Visual</button>
                    <button type="button" className={`btn sm${previaFormato === 'text' ? ' pri' : ''}`} data-previa-formato="text" onClick={() => setPreviaFormato('text')}>Texto puro</button>
                    {previaFormato === 'html' && (
                      <>
                        <button type="button" className={`btn sm${previaModo === 'desktop' ? ' pri' : ''}`} data-previa-modo="desktop" onClick={() => setPreviaModo('desktop')}>Tela cheia</button>
                        <button type="button" className={`btn sm${previaModo === 'mobile' ? ' pri' : ''}`} data-previa-modo="mobile" onClick={() => setPreviaModo('mobile')}>Celular</button>
                      </>
                    )}
                    <button type="button" className="btn sm" data-copiar-texto onClick={() => void copiarTextoPuro()}>{copiadoTexto ? 'Copiado!' : 'Copiar texto'}</button>
                  </div>
                </div>

                {/* Simulador de destinatário para variáveis dinâmicas */}
                <div className="em-sim-bar">
                  <label className="f" htmlFor="em-preview-nome" style={{ margin: 0, flex: 1 }}>
                    <span style={{ fontSize: 11 }}>Testar variáveis com nome</span>
                    <input id="em-preview-nome" className="in" value={previewNome} maxLength={60} onChange={(e) => setPreviewNome(e.target.value)} />
                  </label>
                  <label className="f" htmlFor="em-preview-perfil" style={{ margin: 0, width: 148 }}>
                    <span style={{ fontSize: 11 }}>Perfil simulado</span>
                    <select id="em-preview-perfil" className="in" value={previewPerfil} onChange={(e) => setPreviewPerfil(e.target.value)}>
                      <option value="ANALISTA">Analista</option>
                      <option value="SUPERADMIN">Superadmin</option>
                      <option value="GESTOR_STARTUP">Gestor</option>
                      <option value="COLABORADOR">Colaborador</option>
                    </select>
                  </label>
                </div>

                {/* Prévia da caixa de entrada (fechado) */}
                <div className="em-inbox-card" aria-label="Como aparece fechado na caixa de entrada">
                  <span className="em-inbox-tag">Caixa de entrada (fechado)</span>
                  <div className="em-inbox-row">
                    <b>{brandView} · ADTIS</b>
                    <small>agora</small>
                  </div>
                  <div className="em-inbox-subj">{assuntoView} · ADTIS</div>
                  <div className="em-inbox-pre">
                    {designPrev.preheader ? interp(designPrev.preheader) : (paragrafosInterpolados[0] || '').slice(0, 95)}
                  </div>
                </div>

                <div className="em-client">
                  <div className="em-bar3" aria-hidden="true"><i /><i /><i /></div>
                  <dl className="em-meta">
                    <div><dt>De</dt><dd>{brandView} · Comunicado institucional</dd></div>
                    <div><dt>Para</dt><dd>{nomePublico(publico)} · {qtd === undefined ? '…' : `${qtd} ${qtd === 1 ? 'destinatário' : 'destinatários'}`}</dd></div>
                    <div><dt>Assunto</dt><dd><b>{assuntoView} · ADTIS</b>{designPrev.preheader && <span style={{ color: '#5d746d' }}> — {interp(designPrev.preheader)}</span>}</dd></div>
                  </dl>
                  <div className={`em-prev${previaModo === 'mobile' ? ' mobile' : ''}`} style={{ background: designPrev.canvasBg }}>
                    {previaFormato === 'text' ? (
                      <pre className="em-pre-txt" data-previa>{textoPuroGerado}</pre>
                    ) : (
                      <div
                        className={`em-mail layout-${designPrev.layout}`}
                        data-previa
                        data-layout-preview={designPrev.layout}
                        style={{
                          ['--ac' as any]: acPrev,
                          background: designPrev.cardBg,
                          color: designPrev.textColor,
                          fontFamily: fontStack,
                          fontSize: `${fontSizePx}px`,
                          lineHeight: lineHeightNum,
                          borderRadius: `${radiusPx}px`,
                          maxWidth: previaModo === 'mobile' ? 340 : maxWidthPx,
                          margin: '0 auto',
                          padding: designPrev.layout === 'banner' ? 0 : `${padPx}px`,
                          ...cardShadowCss,
                          ...(designPrev.layout === 'classic' ? { borderTop: `4px solid ${acPrev}` } : {}),
                          ...(designPrev.layout === 'minimal' ? { borderLeft: `4px solid ${acPrev}` } : {}),
                          ...(designPrev.layout === 'centered' ? { borderTop: `4px solid ${acPrev}`, borderBottom: `4px solid ${acPrev}` } : {}),
                        }}
                      >
                        {designPrev.layout === 'banner' ? (
                          <>
                            <div className="em-mail-head" style={{ background: acPrev, padding: `${padPx}px`, textAlign: alignHeader }}>
                              {renderLogoAndBadge(true)}
                              {designPrev.eyebrow && <p style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase', margin: '0 0 4px', opacity: 0.92 }}>{interp(designPrev.eyebrow)}</p>}
                              <p className="b">{brandView}</p>
                              <h4>{assuntoView}</h4>
                              {designPrev.subtitle && <p style={{ margin: '6px 0 0', fontSize: 13.5, opacity: 0.88 }}>{interp(designPrev.subtitle)}</p>}
                            </div>
                            <div className="em-mail-body" style={{ padding: `${padPx}px` }}>
                              {previewBody}
                              {previewCta}
                              {previewSignature}
                              {previewFooterDetails}
                              <p className="ft" style={{ marginTop: 12 }}>Comunicado enviado pela administração da rede ADTIS. Para deixar de receber comunicados, desligue o e-mail da categoria Administração nas preferências.</p>
                            </div>
                          </>
                        ) : (
                          <>
                            <div style={{ textAlign: alignHeader, marginBottom: 14 }}>
                              {renderLogoAndBadge(false)}
                              {designPrev.eyebrow && <p style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase', color: acPrev, margin: '0 0 4px' }}>{interp(designPrev.eyebrow)}</p>}
                              <p className="b" style={{ color: acPrev }}>{brandView}</p>
                              <h4>{assuntoView}</h4>
                              {designPrev.subtitle && <p style={{ margin: '6px 0 0', fontSize: 13.5, opacity: 0.85 }}>{interp(designPrev.subtitle)}</p>}
                            </div>
                            {previewBody}
                            {previewCta}
                            {previewSignature}
                            {previewFooterDetails}
                            <p className="ft" style={{ marginTop: 12, textAlign: designPrev.layout === 'centered' ? 'center' : 'left' }}>Comunicado enviado pela administração da rede ADTIS. Para deixar de receber comunicados, desligue o e-mail da categoria Administração nas preferências.</p>
                          </>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </section>
            </div>
          ) : aba === 'templates' ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              <section className="card" style={{ padding: '12px 16px' }}>
                <div className="em-tpl-filter-bar">
                  <input
                    id="em-tpl-busca"
                    className="in"
                    style={{ flex: 1, minWidth: 220 }}
                    placeholder="Buscar template por nome, descrição ou assunto…"
                    value={tplBusca}
                    onChange={(e) => setTplBusca(e.target.value)}
                  />
                  <select
                    id="em-tpl-filtro-publico"
                    className="in"
                    style={{ width: 210 }}
                    value={tplFiltroPublico}
                    onChange={(e) => setTplFiltroPublico(e.target.value as 'ALL_FILTER' | Publico)}
                  >
                    <option value="ALL_FILTER">Todos os públicos</option>
                    {PUBLICOS.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
                  </select>
                </div>
              </section>

              <section className="card" aria-labelledby="em-tpl-salvos">
                <div className="between" style={{ alignItems: 'center', marginBottom: 12 }}>
                  <div>
                    <h2 id="em-tpl-salvos">Templates salvos ({templatesFiltrados.length})</h2>
                    <p className="sub">Templates criados por Superadmins e disponíveis para reuso, edição e personalização.</p>
                  </div>
                  <button type="button" className="btn pri" data-novo-template onClick={criarNovoTemplate}>+ Criar novo template</button>
                </div>
                {!templatesFiltrados.length ? (
                  <div className="empty">
                    <Icone nome="email" tamanho={28} />
                    <b>{templates.length ? 'Nenhum template corresponde à busca atual.' : 'Nenhum template personalizado salvo ainda.'}</b>
                    {!templates.length && <button type="button" className="btn sm pri" onClick={criarNovoTemplate}>Criar o primeiro template</button>}
                  </div>
                ) : (
                  <div className="em-tpl-grid">
                    {templatesFiltrados.map((tpl) => {
                      const d = lerDesignSeguro(tpl.design);
                      return (
                        <article key={tpl.id} className="em-tpl-card" data-template-id={tpl.id}>
                          <div>
                            <div className="em-tpl-card-top" style={{ background: d.accentColor }} />
                            <div className="em-tpl-card-body">
                              <div className="between" style={{ alignItems: 'center' }}>
                                <span className="chip">{LAYOUTS.find((l) => l.id === d.layout)?.nome || d.layout}</span>
                                <span className="chip">{nomePublico(tpl.audience)}</span>
                              </div>
                              <b style={{ fontSize: 15 }}>{tpl.name}</b>
                              {tpl.description && <small className="em-by" style={{ marginTop: 0 }}>{tpl.description}</small>}
                              <small className="em-by">Assunto: {tpl.subject}{d.blocks.length ? ` · ${d.blocks.length} bloco(s)` : ''}</small>
                              <small className="em-by">Atualizado em {dataHora(tpl.updated_at)} por {tpl.updated_by}</small>
                            </div>
                          </div>
                          <div className="em-tpl-card-foot">
                            <button type="button" className="btn sm pri" data-usar-template={tpl.id} onClick={() => aplicarTemplate(tpl, tpl.id)}>Usar</button>
                            <button type="button" className="btn sm" data-editar-template={tpl.id} onClick={() => aplicarTemplate(tpl, tpl.id)}>Editar</button>
                            <button type="button" className="btn sm" onClick={() => aplicarTemplate({ ...tpl, name: `${tpl.name} (cópia)` }, null)}>Duplicar</button>
                            <button type="button" className="btn sm" data-excluir-template={tpl.id} style={{ color: '#b42318', borderColor: '#f1c4bf' }} onClick={() => setExcluirAlvo(tpl)}>Excluir</button>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                )}
              </section>

              <section className="card" aria-labelledby="em-tpl-prontos">
                <div style={{ marginBottom: 12 }}>
                  <h2 id="em-tpl-prontos">Modelos prontos ADTIS ({startersFiltrados.length})</h2>
                  <p className="sub">Pontos de partida com blocos estruturados e variáveis dinâmicas para personalizar e salvar.</p>
                </div>
                <div className="em-tpl-grid">
                  {startersFiltrados.map((st) => (
                    <article key={st.id} className="em-tpl-card" data-starter-id={st.id}>
                      <div>
                        <div className="em-tpl-card-top" style={{ background: st.design.accentColor }} />
                        <div className="em-tpl-card-body">
                          <div className="between" style={{ alignItems: 'center' }}>
                            <span className="chip">{LAYOUTS.find((l) => l.id === st.design.layout)?.nome}</span>
                            <span className="chip">{nomePublico(st.audience)}</span>
                          </div>
                          <b style={{ fontSize: 15 }}>{st.name}</b>
                          <small className="em-by" style={{ marginTop: 0 }}>{st.description}</small>
                          <small className="em-by">Assunto: {st.subject}</small>
                        </div>
                      </div>
                      <div className="em-tpl-card-foot">
                        <button type="button" className="btn sm pri" onClick={() => aplicarTemplate(st, null)}>Personalizar no editor</button>
                      </div>
                    </article>
                  ))}
                </div>
              </section>
            </div>
          ) : (
            <section className="card" aria-labelledby="em-hist">
              <div className="between">
                <div><h2 id="em-hist">Comunicados enviados</h2><p className="sub">Últimos 50 comunicados, com a situação da entrega por destinatário.</p></div>
                <div className="row us-legenda">{GRUPOS.map((g) => <span key={g.rotulo}><i className="em-dot" style={{ background: g.cor }} />{g.rotulo}</span>)}</div>
              </div>
              {historico === null ? <div className="empty">Consultando comunicados…</div> : !historico.length ? (
                <div className="empty"><Icone nome="email" tamanho={28} /><b>Nenhum comunicado enviado ainda.</b><button type="button" className="btn sm" onClick={() => setAba('novo')}>Escrever o primeiro</button></div>
              ) : (
                <div className="tbl-wrap">
                  <table className="tbl em-tb">
                    <thead><tr><th>ENVIADO EM</th><th>COMUNICADO</th><th>PÚBLICO</th><th className="c">DESTINATÁRIOS</th><th>ENTREGA</th><th /></tr></thead>
                    <tbody>
                      {historico.map((c) => {
                        const total = Math.max(1, Object.values(c.states || {}).reduce((x, n) => x + n, 0));
                        const ok = soma(c, GRUPOS[0].estados);
                        return (
                          <tr key={c.id} data-comunicado={c.id}>
                            <td className="us-dim" style={{ whiteSpace: 'nowrap' }}>{dataHora(c.created_at)}</td>
                            <td><b className="em-subj">{c.subject}</b><small className="em-by">por {c.created_by} · {c.body.length > 90 ? c.body.slice(0, 90) + '…' : c.body}</small></td>
                            <td><span className="chip">{nomePublico(c.audience)}</span></td>
                            <td className="c"><b>{c.recipients}</b></td>
                            <td style={{ minWidth: 220 }}>
                              <div className="em-bar" aria-hidden="true">{GRUPOS.map((g) => <i key={g.rotulo} style={{ width: `${(soma(c, g.estados) / total) * 100}%`, background: g.cor }} />)}</div>
                              <small className="em-by">{Math.round((ok / total) * 100)}% entregues{GRUPOS.slice(1).map((g) => soma(c, g.estados) ? ` · ${soma(c, g.estados)} ${g.rotulo.toLowerCase()}` : '').join('')}</small>
                            </td>
                            <td style={{ whiteSpace: 'nowrap' }}>
                              <button type="button" className="btn sm" onClick={() => aplicarTemplate({ name: c.subject, audience: c.audience, subject: c.subject, body: c.body, design: c.design }, null)}>
                                Reaproveitar
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          )}
        </div>
      </div>

      {confirmar && (
        <ConfirmarEnvio
          publico={publico}
          assunto={a}
          texto={t}
          templateId={templateAtivo?.id || null}
          design={isCustomDesign ? design : undefined}
          destinatarios={contagens[publico] ?? 0}
          fechar={() => setConfirmar(false)}
          enviado={(n) => {
            setConfirmar(false);
            setAssunto('');
            setTexto('');
            setTemplateAtivo(null);
            setAba('historico');
            avisar(`Comunicado enfileirado para ${n} ${n === 1 ? 'destinatário' : 'destinatários'}.`);
            void carregar();
          }}
        />
      )}

      {salvarModal && (
        <SalvarTemplateModal
          mode={salvarModal.mode}
          templateId={salvarModal.mode === 'update' ? templateAtivo?.id || null : null}
          initialName={templateAtivo?.name || a.slice(0, 60)}
          initialDescription={templateAtivo?.description || ''}
          audience={publico}
          subject={a}
          body={t}
          design={design}
          fechar={() => setSalvarModal(null)}
          salvo={(saved) => {
            setSalvarModal(null);
            setTemplateAtivo({ id: saved.id, name: saved.name, description: saved.description || '' });
            avisar(`Template “${saved.name}” salvo.`);
            void carregar();
          }}
        />
      )}

      {excluirAlvo && (
        <ExcluirTemplateModal
          template={excluirAlvo}
          fechar={() => setExcluirAlvo(null)}
          excluido={() => {
            if (templateAtivo?.id === excluirAlvo.id) setTemplateAtivo(null);
            avisar(`Template “${excluirAlvo.name}” excluído.`);
            setExcluirAlvo(null);
            void carregar();
          }}
        />
      )}

      <div className="toasts" aria-live="polite">
        {toasts.map((x) => <div key={x.id} className={`toast${x.erro ? ' err' : ''}`}>{x.texto}</div>)}
      </div>
    </main>
  );
}

function ConfirmarEnvio({
  publico,
  assunto,
  texto,
  templateId,
  design,
  destinatarios,
  fechar,
  enviado,
}: {
  publico: Publico;
  assunto: string;
  texto: string;
  templateId: string | null;
  design?: BroadcastDesign;
  destinatarios: number;
  fechar: () => void;
  enviado: (n: number) => void;
}) {
  const [senha, setSenha] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState('');
  const painel = useRef<HTMLDivElement>(null);
  const chave = useRef(crypto.randomUUID());
  useEffect(() => { painel.current?.focus(); }, []);
  const enviar = async () => {
    setOcupado(true);
    setErro('');
    try {
      await reauthenticate(senha);
      const payload: Record<string, unknown> = { subject: assunto, body: texto, audience: publico };
      if (templateId) payload.templateId = templateId;
      if (design) payload.design = design;
      const r = await analyticsFetch('/api/communication/broadcasts', {
        method: 'POST',
        headers: { 'Idempotency-Key': chave.current },
        body: JSON.stringify(payload),
      });
      const d = await r.json().catch(() => null);
      if (!r.ok) throw new Error(d?.detail || d?.message || 'Não foi possível enviar o comunicado.');
      enviado(Number(d?.recipients) || 0);
    } catch (e: any) {
      setErro(e?.message || 'Erro de rede ao enviar.');
    } finally {
      setSenha('');
      setOcupado(false);
    }
  };
  return (
    <div className="dg-modal">
      <div className="ov" onMouseDown={(e) => e.target === e.currentTarget && !ocupado && fechar()}>
        <div className="ov-panel" role="dialog" aria-modal="true" aria-label="Confirmar envio do comunicado" ref={painel} tabIndex={-1} style={{ width: 'min(600px, 100%)', marginTop: '10vh' }} onKeyDown={(e) => e.key === 'Escape' && !ocupado && fechar()}>
          <header className="ov-head">
            <div>
              <span className="eyebrow">CONFIRMAR ENVIO</span>
              <h2 style={{ fontSize: 22, margin: '4px 0 0' }}>Enviar para {destinatarios} {destinatarios === 1 ? 'pessoa' : 'pessoas'}?</h2>
              <div className="sub">Público: {nomePublico(publico)} · Assunto: “{assunto}”</div>
            </div>
          </header>
          <div className="ov-body">
            <div className="notice warn" style={{ margin: 0 }}>Depois de enfileirado, o comunicado não pode ser cancelado. A entrega depende do serviço de e-mail configurado no servidor.</div>
            <label className="f" htmlFor="em-senha">Confirme sua senha
              <input id="em-senha" className="in" type="password" autoComplete="current-password" value={senha} onChange={(e) => setSenha(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && senha && !ocupado && void enviar()} />
            </label>
            {erro && <div className="notice err" role="alert" style={{ margin: 0 }}>{erro}</div>}
          </div>
          <footer className="ov-foot">
            <span className="sub">Ação registrada na auditoria de segurança.</span>
            <div className="row">
              <button type="button" className="btn" disabled={ocupado} onClick={fechar}>Cancelar</button>
              <button type="button" className="btn pri" data-confirmar-envio disabled={!senha || ocupado} onClick={() => void enviar()}>{ocupado ? 'Enviando…' : 'Enviar comunicado'}</button>
            </div>
          </footer>
        </div>
      </div>
    </div>
  );
}

function SalvarTemplateModal({
  mode,
  templateId,
  initialName,
  initialDescription,
  audience,
  subject,
  body,
  design,
  fechar,
  salvo,
}: {
  mode: 'create' | 'update';
  templateId: string | null;
  initialName: string;
  initialDescription: string;
  audience: Publico;
  subject: string;
  body: string;
  design: BroadcastDesign;
  fechar: () => void;
  salvo: (tpl: BroadcastTemplate) => void;
}) {
  const [nome, setNome] = useState(initialName);
  const [desc, setDesc] = useState(initialDescription);
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState('');
  const chave = useRef(crypto.randomUUID());

  const salvar = async () => {
    setOcupado(true);
    setErro('');
    try {
      const path = mode === 'update' && templateId ? `/api/communication/broadcast-templates/${templateId}` : '/api/communication/broadcast-templates';
      const r = await analyticsFetch(path, {
        method: mode === 'update' && templateId ? 'PUT' : 'POST',
        headers: { 'Idempotency-Key': chave.current },
        body: JSON.stringify({ name: nome.trim(), description: desc.trim(), audience, subject, body, design }),
      });
      const d = await r.json().catch(() => null);
      if (!r.ok) throw new Error(d?.detail || d?.message || 'Não foi possível salvar o template.');
      salvo(d);
    } catch (e: any) {
      setErro(e?.message || 'Falha ao salvar o template.');
    } finally {
      setOcupado(false);
    }
  };

  return (
    <div className="dg-modal">
      <div className="ov" onMouseDown={(e) => e.target === e.currentTarget && !ocupado && fechar()}>
        <div className="ov-panel" role="dialog" aria-modal="true" aria-label="Salvar template de comunicado" style={{ width: 'min(540px, 100%)', marginTop: '10vh' }}>
          <header className="ov-head">
            <div>
              <span className="eyebrow">TEMPLATE DE COMUNICADO</span>
              <h2 style={{ fontSize: 21, margin: '4px 0 0' }}>{mode === 'update' ? 'Atualizar template existente' : 'Salvar como novo template'}</h2>
            </div>
          </header>
          <div className="ov-body">
            <label className="f" htmlFor="em-tpl-nome">Nome do template
              <input id="em-tpl-nome" className="in" maxLength={80} value={nome} placeholder="Ex.: Convite ciclo DISEC 2027" onChange={(e) => setNome(e.target.value.replace(/[\r\n]/g, ' '))} />
            </label>
            <label className="f" htmlFor="em-tpl-desc">Descrição (opcional)
              <input id="em-tpl-desc" className="in" maxLength={200} value={desc} placeholder="Para que e quando usar este modelo" onChange={(e) => setDesc(e.target.value.replace(/[\r\n]/g, ' '))} />
            </label>
            {erro && <div className="notice err" role="alert" style={{ margin: 0 }}>{erro}</div>}
          </div>
          <footer className="ov-foot">
            <span className="sub">Público: {nomePublico(audience)} · Layout: {LAYOUTS.find((l) => l.id === design.layout)?.nome}</span>
            <div className="row">
              <button type="button" className="btn" disabled={ocupado} onClick={fechar}>Cancelar</button>
              <button type="button" className="btn pri" data-confirmar-salvar-template disabled={nome.trim().length < 2 || ocupado} onClick={() => void salvar()}>
                {ocupado ? 'Salvando…' : 'Salvar template'}
              </button>
            </div>
          </footer>
        </div>
      </div>
    </div>
  );
}

function ExcluirTemplateModal({
  template,
  fechar,
  excluido,
}: {
  template: BroadcastTemplate;
  fechar: () => void;
  excluido: () => void;
}) {
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState('');
  const chave = useRef(crypto.randomUUID());

  const confirmarExclusao = async () => {
    setOcupado(true);
    setErro('');
    try {
      const r = await analyticsFetch(`/api/communication/broadcast-templates/${template.id}`, {
        method: 'DELETE',
        headers: { 'Idempotency-Key': chave.current },
      });
      const d = await r.json().catch(() => null);
      if (!r.ok) throw new Error(d?.detail || d?.message || 'Não foi possível excluir o template.');
      excluido();
    } catch (e: any) {
      setErro(e?.message || 'Falha ao excluir o template.');
    } finally {
      setOcupado(false);
    }
  };

  return (
    <div className="dg-modal">
      <div className="ov" onMouseDown={(e) => e.target === e.currentTarget && !ocupado && fechar()}>
        <div className="ov-panel" role="dialog" aria-modal="true" aria-label="Excluir template" style={{ width: 'min(480px, 100%)', marginTop: '12vh' }}>
          <header className="ov-head">
            <div>
              <span className="eyebrow">EXCLUIR TEMPLATE</span>
              <h2 style={{ fontSize: 20, margin: '4px 0 0' }}>Excluir “{template.name}”?</h2>
            </div>
          </header>
          <div className="ov-body">
            <p className="sub" style={{ margin: 0 }}>Comunicados já enviados no histórico continuam preservados.</p>
            {erro && <div className="notice err" role="alert" style={{ margin: 0 }}>{erro}</div>}
          </div>
          <footer className="ov-foot">
            <span />
            <div className="row">
              <button type="button" className="btn" disabled={ocupado} onClick={fechar}>Cancelar</button>
              <button type="button" className="btn" data-confirmar-excluir-template disabled={ocupado} style={{ color: '#b42318', borderColor: '#f1c4bf' }} onClick={() => void confirmarExclusao()}>
                {ocupado ? 'Excluindo…' : 'Excluir template'}
              </button>
            </div>
          </footer>
        </div>
      </div>
    </div>
  );
}
