import { classify, defaultMethod } from '../../shared/disec-method.mjs';

export type LeadPriority = 'ALTA' | 'MEDIA' | 'BAIXA';
export type DisecTrack = 'CONVERTER' | 'DESENVOLVER' | 'CONECTAR' | 'NUTRIR';
const DISEC_TRACKS: readonly DisecTrack[] = ['CONVERTER', 'DESENVOLVER', 'CONECTAR', 'NUTRIR'];
/**
 * Vertical sugerida para um lead: V1..V6, OUT (fora das verticais DISEC) ou VERIFICAR
 * (saúde sem vertical clara, inclusive "Outro segmento da saúde": exige revisão manual).
 */
export type LeadVertical = DisecVerticalDef['code'] | 'OUT' | 'VERIFICAR';

export interface DisecVerticalDef {
  code: 'V1' | 'V2' | 'V3' | 'V4' | 'V5' | 'V6';
  name: string;
  description: string;
  tier: string;
}

export const DISEC_VERTICALS: DisecVerticalDef[] = [
  {
    code: 'V1',
    name: 'IFA — Insumos Farmacêuticos Ativos',
    description: 'Pesquisa, desenvolvimento e produção de princípios ativos.',
    tier: 'Estratégica · soberania',
  },
  {
    code: 'V2',
    name: 'Reativos de Diagnóstico',
    description: 'Kits, reagentes e insumos de diagnóstico in vitro (IVD).',
    tier: 'Máxima · prioritária',
  },
  {
    code: 'V3',
    name: 'Insumos Médico-Hospitalares',
    description: 'Dispositivos, equipamentos e materiais para prevenção, diagnóstico e cuidado.',
    tier: 'Alta · alta complexidade',
  },
  {
    code: 'V4',
    name: 'Soluções Digitais',
    description: 'Telessaúde, IA, plataformas, prontuários e gestão em saúde.',
    tier: 'Média-alta',
  },
  {
    code: 'V5',
    name: 'Inovação Social',
    description: 'Saúde do território, Atenção Primária, acesso e comunidades.',
    tier: 'Média · social e territorial',
  },
  {
    code: 'V6',
    name: 'Ciência de Fronteira',
    description: 'Tecnologias emergentes e terapias avançadas, como CAR-T.',
    tier: 'Fronteira · longo prazo',
  },
];

export interface ScoredChildLead {
  instance_id: string;
  person_id: string;
  organizacao: string;
  setor: string;
  cidade: string;
  responsavel: string;
  email: string;
  telefone: string;
  stage: number;
  percentual: number;
  active_seconds: number;
  requested_contact: boolean;
  contact_channel: string | null;
  updated_at: string;
  lead_score: number;
  score_breakdown: {
    completude: number;
    maturidade: number;
    engajamento: number;
    contato: number;
  };
  priority: LeadPriority;
  suggested_vertical: LeadVertical;
  /** Trilha oficial: só a rota do resultado DISEC publicado (notas da avaliação). Nunca do formulário. */
  projected_track: DisecTrack | null;
  /** Trilha provável (preliminar): Maturidade do formulário + Alinhamento N1. Não é a trilha oficial. */
  probable_track: DisecTrack | null;
  n1_alignment: number | null;
  n1_completed_at: string | null;
  recommended_next_step: string;
}

export interface DisecSimulationResult {
  company_name: string;
  vertical: DisecVerticalDef['code'];
  vertical_name: string;
  pillars: {
    maturity: number;
    alignment: number;
    readiness: number;
  };
  weights: {
    maturity: number;
    alignment: number;
    readiness: number;
  };
  weighted_score: number;
  score_100: number;
  track: DisecTrack;
  next_track: DisecTrack | null;
  gap_to_next_track: number;
  strongest_lever: 'maturity' | 'alignment' | 'readiness';
  executive_opinion: string;
  action_plan_30_60_90: Array<{
    horizon: '30 dias' | '60 dias' | '90 dias';
    focus: string;
    deliverable: string;
  }>;
}

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

export function inferDisecVertical(text: string): LeadVertical {
  const normalized = String(text || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

  if (/outro segmento da saude/.test(normalized)) return 'VERIFICAR';
  if (/\b(ifa|farmac|principio ativo|sintese|biofarma|medicament)/.test(normalized)) return 'V1';
  if (/\b(diagnost|reativ|kit|ivd|sorologia|pcr|ensaio|exame)/.test(normalized)) return 'V2';
  if (/\b(hospital|equipamento|dispositivo|protese|ortese|medico|clinica)/.test(normalized)) return 'V3';
  if (/\b(social|comunidade|territorio|ongs?|osc|atencao primaria|educa)/.test(normalized)) return 'V5';
  if (/\b(car-t|genom|terapia avancada|nanotec|fronteira|biotecnologia|pesquisa|deep tech)/.test(normalized)) return 'V6';
  if (/\b(telessaude|telemedicina|inteligencia artificial|prontuario|plataforma|aplicativo|healthtech|software|digital|interoperabilidade|monitoramento remoto|ciencia de dados)/.test(normalized)) return 'V4';
  // Saúde sem vertical identificável: revisão manual, nunca V4 por omissão.
  if (/\b(saude|health|medic|hospital|clinic|farma|odonto|vacina|oncolog|terapia|cuidado|paciente|enfermag)/.test(normalized)) return 'VERIFICAR';
  return 'OUT';
}

/**
 * Trilha DISEC — Meta 4: quadrante com corte em Maturidade e Alinhamento (0–100). Mesma regra do motor
 * (shared/disec-method.mjs) e do simulador Python. A Prontidão não muda a trilha.
 */
export function trackFromPillars(maturity: number, alignment: number, thresholds = defaultMethod.thresholds): DisecTrack {
  return classify(maturity, alignment, thresholds).toUpperCase() as DisecTrack;
}

export function scoreChildLead(raw: {
  instance_id?: string;
  person_id?: string;
  organizacao?: string;
  setor?: string;
  cidade?: string;
  responsavel?: string;
  email?: string;
  telefone?: string;
  stage?: number;
  percentual?: number | null;
  active_seconds?: number;
  requested_contact?: boolean;
  contact_channel?: string | null;
  updated_at?: string;
  n1_alignment?: number | null;
  n1_completed_at?: string | null;
  /** Rota do resultado DISEC publicado da empresa vinculada (workflow.result_release). */
  official_track?: string | null;
}): ScoredChildLead {
  const stage = clamp(Number(raw.stage ?? 1), 1, 5);
  const percentual = clamp(Number(raw.percentual ?? 0), 0, 100);
  const activeSeconds = Math.max(0, Number(raw.active_seconds ?? 0));
  const requestedContact = Boolean(raw.requested_contact);
  const hasContactInfo = Boolean(raw.email || raw.telefone);

  const completude = Math.round((stage / 5) * 35);
  const maturidade = Math.round((percentual / 100) * 35);
  const engajamento = Math.round(Math.min(1, activeSeconds / 180) * 15);
  const contato = requestedContact ? 15 : hasContactInfo ? 8 : 0;

  const leadScore = clamp(completude + maturidade + engajamento + contato, 0, 100);
  const priority: LeadPriority = leadScore >= 75 ? 'ALTA' : leadScore >= 45 ? 'MEDIA' : 'BAIXA';
  const suggestedVertical = inferDisecVertical(`${raw.setor || ''} ${raw.organizacao || ''}`);

  // Trilha provável (preliminar): combina a Maturidade do formulário com o Alinhamento N1, só quando
  // há resultado final do formulário e N1 concluída. A trilha oficial vem só das notas DISEC publicadas.
  const validPercentual = typeof raw.percentual === 'number' && Number.isFinite(raw.percentual) && raw.percentual >= 0 && raw.percentual <= 100;
  const n1CompletedAt = raw.n1_completed_at && Number.isFinite(Date.parse(raw.n1_completed_at)) ? raw.n1_completed_at : null;
  const n1Alignment = n1CompletedAt && typeof raw.n1_alignment === 'number' && Number.isFinite(raw.n1_alignment) && raw.n1_alignment >= 0 && raw.n1_alignment <= 100 ? raw.n1_alignment : null;
  const probableTrack = stage === 5 && validPercentual && n1Alignment !== null ? trackFromPillars(percentual, n1Alignment) : null;
  const official = String(raw.official_track ?? '').toUpperCase() as DisecTrack;
  const projectedTrack = DISEC_TRACKS.includes(official) ? official : null;

  let recommendedNextStep = 'Acompanhar conclusão do diagnóstico antes de iniciar triagem.';
  if (priority === 'ALTA') {
    recommendedNextStep =
      'Converter em startup e enviar para a triagem (Dados e N1).';
  } else if (stage === 5) {
    recommendedNextStep =
      'Revisar respostas e iniciar contato institucional para qualificação DISEC.';
  } else if (hasContactInfo) {
    recommendedNextStep =
      'Enviar lembrete de conclusão da etapa atual e oferecer atendimento assistido.';
  }

  return {
    instance_id: String(raw.instance_id || 'adtis-filho-web'),
    person_id: String(raw.person_id || ''),
    organizacao: String(raw.organizacao || 'Organização em captação'),
    setor: String(raw.setor || 'Não informado'),
    cidade: String(raw.cidade || ''),
    responsavel: String(raw.responsavel || ''),
    email: String(raw.email || ''),
    telefone: String(raw.telefone || ''),
    stage,
    percentual,
    active_seconds: activeSeconds,
    requested_contact: requestedContact,
    contact_channel: raw.contact_channel || null,
    updated_at: raw.updated_at ? new Date(raw.updated_at).toISOString() : new Date().toISOString(),
    lead_score: leadScore,
    score_breakdown: { completude, maturidade, engajamento, contato },
    priority,
    suggested_vertical: suggestedVertical,
    projected_track: projectedTrack,
    probable_track: probableTrack,
    n1_alignment: n1Alignment,
    n1_completed_at: n1Alignment !== null ? n1CompletedAt : null,
    recommended_next_step: recommendedNextStep,
  };
}

/** Pilar em 0–100 a partir da média das notas de 1 a 5: (nota − 1) / 4 × 100. */
const pillar100 = (note: number) => ((note - defaultMethod.scaleMin) / (defaultMethod.scaleMax - defaultMethod.scaleMin)) * 100;

/**
 * Simulador DISEC — Meta 4. Recebe a média das notas (1 a 5) de cada pilar, normaliza para 0–100, soma
 * pelos pesos dos pilares (40/40/20) e define a trilha pelo quadrante (corte 60 em Maturidade e
 * Alinhamento). A Prontidão entra na nota, mas não muda a trilha.
 */
export function simulateDisecEvaluation(input: {
  maturity?: number;
  alignment?: number;
  readiness?: number;
  vertical?: string;
  companyName?: string;
}): DisecSimulationResult {
  const min = defaultMethod.scaleMin;
  const max = defaultMethod.scaleMax;
  const maturity = Number(clamp(Number(input.maturity ?? 3.5), min, max).toFixed(2));
  const alignment = Number(clamp(Number(input.alignment ?? 3.5), min, max).toFixed(2));
  const readiness = Number(clamp(Number(input.readiness ?? 3.0), min, max).toFixed(2));

  const verticalMeta =
    DISEC_VERTICALS.find((v) => v.code === String(input.vertical || '').toUpperCase()) ||
    DISEC_VERTICALS[3];

  const weights = {
    maturity: defaultMethod.weights.maturity / 100,
    alignment: defaultMethod.weights.alignment / 100,
    readiness: defaultMethod.weights.readiness / 100,
  };
  const notes = { maturity: pillar100(maturity), alignment: pillar100(alignment), readiness: pillar100(readiness) };
  const final = notes.maturity * weights.maturity + notes.alignment * weights.alignment + notes.readiness * weights.readiness;
  const weightedScore = Number(final.toFixed(2));
  const score100 = Math.round(final);
  const cut = defaultMethod.thresholds;
  const track = trackFromPillars(notes.maturity, notes.alignment, cut);

  // Próxima trilha no quadrante: Nutrir sobe Alinhamento (Desenvolver); Conectar sobe Alinhamento e
  // Desenvolver sobe Maturidade (ambos para Converter).
  const nextTrack: DisecTrack | null =
    track === 'NUTRIR' ? 'DESENVOLVER' : track === 'CONECTAR' || track === 'DESENVOLVER' ? 'CONVERTER' : null;
  const strongestLever: 'maturity' | 'alignment' | 'readiness' =
    track === 'DESENVOLVER' ? 'maturity' : 'alignment';
  const gapToNext = nextTrack
    ? Number(Math.max(0, strongestLever === 'maturity' ? cut.maturity - notes.maturity : cut.alignment - notes.alignment).toFixed(2))
    : 0;
  const leverLabel = strongestLever === 'maturity' ? 'Maturidade' : 'Alinhamento DISEC';
  const companyName = String(input.companyName || 'Organização Simulada').trim() || 'Organização Simulada';

  const fmt = (v: number) => v.toFixed(1).replace('.', ',');
  const strengths: string[] = [];
  const gaps: string[] = [];
  if (notes.maturity >= cut.maturity) strengths.push(`maturidade ${fmt(notes.maturity)}/100, acima do corte`);
  else gaps.push(`maturidade ${fmt(notes.maturity)}/100, abaixo do corte de ${cut.maturity}`);
  if (notes.alignment >= cut.alignment) strengths.push(`alinhamento ${fmt(notes.alignment)}/100 com a vertical ${verticalMeta.code}`);
  else gaps.push(`alinhamento ${fmt(notes.alignment)}/100, abaixo do corte de ${cut.alignment} (aproximar da vertical ${verticalMeta.code})`);
  if (notes.readiness >= cut.alignment) strengths.push(`prontidão ${fmt(notes.readiness)}/100 (ordena a abordagem)`);
  else gaps.push(`prontidão ${fmt(notes.readiness)}/100 (ordena a abordagem; não muda a trilha)`);

  const strengthText = strengths.length ? strengths.join('; ') : 'potencial inicial em estruturação';
  const gapText = gaps.length ? gaps.join('; ') : 'sem lacunas críticas nos três pilares avaliados';

  const executiveOpinion = [
    `Parecer Técnico Preliminar — ${companyName} (${verticalMeta.code}: ${verticalMeta.name}).`,
    `Pela metodologia DISEC Meta 4, a nota final é ${weightedScore.toFixed(2).replace('.', ',')}/100 e a trilha é "${track}" (quadrante com corte ${cut.maturity} em Maturidade e Alinhamento).`,
    `Pontos fortes observados: ${strengthText}.`,
    `Pontos de atenção prioritários: ${gapText}.`,
    nextTrack
      ? `Para alcançar a trilha "${nextTrack}", faltam ${fmt(gapToNext)} ponto(s) em ${leverLabel}.`
      : 'Já está na trilha CONVERTER: negociação direta de MOU, LOI ou pré-contrato.',
  ].join(' ');

  const actionPlan: DisecSimulationResult['action_plan_30_60_90'] = [
    {
      horizon: '30 dias',
      focus: `Diagnóstico de lacunas em ${leverLabel}`,
      deliverable:
        track === 'CONVERTER'
          ? 'Validação documental completa e matriz de evidências anexada (notas acima de 3 exigem evidência).'
          : `Plano tático para elevar ${leverLabel} até o corte de ${strongestLever === 'maturity' ? cut.maturity : cut.alignment}.`,
    },
    {
      horizon: '60 dias',
      focus: `Alinhamento técnico à vertical ${verticalMeta.code}`,
      deliverable:
        'Sessão de mentoria DISEC dedicada com comprovação de entregas produtivas ou piloto validado.',
    },
    {
      horizon: '90 dias',
      focus: nextTrack ? `Transição para trilha ${nextTrack}` : 'Consolidação e escala na trilha CONVERTER',
      deliverable:
        'Nova avaliação oficial publicada no Ranking Geral com comparação histórica de evolução.',
    },
  ];

  return {
    company_name: companyName,
    vertical: verticalMeta.code,
    vertical_name: verticalMeta.name,
    pillars: { maturity, alignment, readiness },
    weights,
    weighted_score: weightedScore,
    score_100: score100,
    track,
    next_track: nextTrack,
    gap_to_next_track: gapToNext,
    strongest_lever: strongestLever,
    executive_opinion: executiveOpinion,
    action_plan_30_60_90: actionPlan,
  };
}
