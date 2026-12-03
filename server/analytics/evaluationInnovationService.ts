export type LeadPriority = 'ALTA' | 'MEDIA' | 'BAIXA';
export type DisecTrack = 'CONVERTER' | 'DESENVOLVER' | 'CONECTAR' | 'NUTRIR';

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
  suggested_vertical: DisecVerticalDef['code'];
  projected_track: DisecTrack;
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

export function inferDisecVertical(text: string): DisecVerticalDef['code'] {
  const normalized = String(text || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

  if (/\b(ifa|farmac|principio ativo|sintese|biofarma|medicament)/.test(normalized)) return 'V1';
  if (/\b(diagnost|reativ|kit|ivd|sorologia|pcr|ensaio|exame)/.test(normalized)) return 'V2';
  if (/\b(hospital|equipamento|dispositivo|protese|ortese|medico|clinica)/.test(normalized)) return 'V3';
  if (/\b(social|comunidade|territorio|ongs?|osc|atencao primaria|educa)/.test(normalized)) return 'V5';
  if (/\b(car-t|genom|terapia avancada|nanotec|fronteira|biotecnologia|pesquisa|deep tech)/.test(normalized)) return 'V6';
  return 'V4';
}

export function trackFromScore(score: number): DisecTrack {
  if (score >= 4.0) return 'CONVERTER';
  if (score >= 3.0) return 'DESENVOLVER';
  if (score >= 2.0) return 'CONECTAR';
  return 'NUTRIR';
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

  const projectedOn5 = Number(((percentual / 100) * 5).toFixed(2));
  const projectedTrack = trackFromScore(projectedOn5);

  let recommendedNextStep = 'Acompanhar conclusão do diagnóstico antes de iniciar triagem.';
  if (priority === 'ALTA') {
    recommendedNextStep =
      'Converter em startup na Central de Análise, validar CNPJ/CPF e agendar banca DISEC.';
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
    recommended_next_step: recommendedNextStep,
  };
}

export function simulateDisecEvaluation(input: {
  maturity?: number;
  alignment?: number;
  readiness?: number;
  vertical?: string;
  companyName?: string;
}): DisecSimulationResult {
  const maturity = Number(clamp(Number(input.maturity ?? 3.5), 0, 5).toFixed(2));
  const alignment = Number(clamp(Number(input.alignment ?? 3.5), 0, 5).toFixed(2));
  const readiness = Number(clamp(Number(input.readiness ?? 3.0), 0, 5).toFixed(2));

  const verticalMeta =
    DISEC_VERTICALS.find((v) => v.code === String(input.vertical || '').toUpperCase()) ||
    DISEC_VERTICALS[3];

  const weights = { maturity: 0.4, alignment: 0.4, readiness: 0.2 };
  const weightedScore = Number(
    (maturity * weights.maturity + alignment * weights.alignment + readiness * weights.readiness).toFixed(2),
  );
  const score100 = Math.round((weightedScore / 5) * 100);
  const track = trackFromScore(weightedScore);

  const nextTrack: DisecTrack | null =
    track === 'NUTRIR'
      ? 'CONECTAR'
      : track === 'CONECTAR'
        ? 'DESENVOLVER'
        : track === 'DESENVOLVER'
          ? 'CONVERTER'
          : null;
  const nextThreshold =
    nextTrack === 'CONECTAR' ? 2.0 : nextTrack === 'DESENVOLVER' ? 3.0 : nextTrack === 'CONVERTER' ? 4.0 : 5.0;
  const gapToNext = nextTrack ? Number(Math.max(0, nextThreshold - weightedScore).toFixed(2)) : 0;

  // Pilar com maior retorno potencial (peso * folga até 5.0)
  const potential = [
    { key: 'maturity' as const, label: 'Maturidade', gain: (5 - maturity) * weights.maturity },
    { key: 'alignment' as const, label: 'Alinhamento DISEC', gain: (5 - alignment) * weights.alignment },
    { key: 'readiness' as const, label: 'Prontidão', gain: (5 - readiness) * weights.readiness },
  ].sort((a, b) => b.gain - a.gain);

  const strongestLever = potential[0].key;
  const companyName = String(input.companyName || 'Organização Simulada').trim() || 'Organização Simulada';

  const strengths: string[] = [];
  const gaps: string[] = [];
  if (maturity >= 3.8) strengths.push(`maturidade organizacional sólida (${maturity}/5)`);
  else gaps.push(`maturidade em ${maturity}/5 (elevar governança e processos internos)`);

  if (alignment >= 3.8) strengths.push(`forte aderência à vertical ${verticalMeta.code}`);
  else gaps.push(`alinhamento DISEC em ${alignment}/5 (aproximar portfólio da vertical ${verticalMeta.code})`);

  if (readiness >= 3.8) strengths.push(`alta prontidão operacional (${readiness}/5)`);
  else gaps.push(`prontidão em ${readiness}/5 (consolidar documentação e entregas de implantação)`);

  const strengthText = strengths.length ? strengths.join('; ') : 'potencial inicial em estruturação';
  const gapText = gaps.length ? gaps.join('; ') : 'sem lacunas críticas nos três pilares avaliados';

  const executiveOpinion = [
    `Parecer Técnico Preliminar — ${companyName} (${verticalMeta.code}: ${verticalMeta.name}).`,
    `Com índice ponderado DISEC de ${weightedScore.toFixed(2)}/5 (${score100}/100), a organização enquadra-se na trilha "${track}".`,
    `Pontos fortes observados: ${strengthText}.`,
    `Pontos de atenção prioritários: ${gapText}.`,
    nextTrack
      ? `Para alcançar a trilha "${nextTrack}", faltam ${gapToNext.toFixed(2)} ponto(s) no índice global — maior alavanca estratégica em "${potential[0].label}".`
      : 'Pontuação já elegível para a trilha máxima CONVERTER e contratação/integração prioritária.',
  ].join(' ');

  const actionPlan: DisecSimulationResult['action_plan_30_60_90'] = [
    {
      horizon: '30 dias',
      focus: `Diagnóstico de lacunas em ${potential[0].label}`,
      deliverable:
        track === 'CONVERTER'
          ? 'Validação documental completa no Portal Empresa e matriz de evidências 100% anexada.'
          : `Plano tático de evolução em ${potential[0].label} com meta mínima de +0,5 ponto na próxima revisão.`,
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
