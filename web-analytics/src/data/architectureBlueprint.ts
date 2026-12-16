export interface BlueprintDecisionItem {
  id: string;
  topic: string;
  description: string;
  status: 'Aprovado' | 'Proposto' | 'Pendente';
}

export const MICROSERVICES_ARCHITECTURE = [
  {
    name: '1. Identity & Access',
    stack: 'Node.js / NestJS + PostgreSQL + MFA TOTP',
    responsibilities:
      'Autenticação forte, conta única de Super Administrador, emissão de tokens curtos, lista de revogação em Redis, verificação RBAC no backend e auditoria de negações.',
    status: 'Aprovado' as const,
  },
  {
    name: '2. Analytics Ingestion',
    stack: 'Node.js / NestJS + Validador JSON Schema + Rate Limiter',
    responsibilities:
      'Recepção POST /analytics/events, validação de envelope v1.0, sanitização allowlist LGPD, idempotência por event_id, proteção anti-abuso e encaminhamento à fila.',
    status: 'Aprovado' as const,
  },
  {
    name: '3. Analytics Processing',
    stack: 'BullMQ + Redis + Workers TypeScript',
    responsibilities:
      'Consumo assíncrono, agregações por minuto/dia, manutenção de presença heartbeat+TTL, cálculo de funis/retenção, retries com backoff e Dead-Letter Queue (DLQ).',
    status: 'Proposto' as const,
  },
  {
    name: '4. Analytics Query & Realtime',
    stack: 'Node.js / NestJS + SSE + PostgreSQL/Prisma + Redis Cache',
    responsibilities:
      'Consultas paginadas (/overview, /traffic, /product, /funnels, /geo), snapshots iniciais, deltas SSE com cursor de reconexão e isolamento estrito ao Super Admin.',
    status: 'Aprovado' as const,
  },
  {
    name: '5. Observability & Incident',
    stack: 'OpenTelemetry + Prometheus + Grafana Loki + PostgreSQL',
    responsibilities:
      'Coleta p50/p95/p99, logs sanitizados com trace_id, agrupamento determinístico de erros por assinatura, ciclo de incidentes e operações pré-definidas.',
    status: 'Proposto' as const,
  },
  {
    name: '6. Reporting & Notifications',
    stack: 'Workers Assíncronos + PDF/XLSX/CSV + SMTP Deduplicado',
    responsibilities:
      'Geração assíncrona de relatórios auditados, agendamento, alertas por e-mail com silenciamento controlado e registro de entrega.',
    status: 'Proposto' as const,
  },
];

export const REPO_STRUCTURE_TEXT = `adtis-v4-analytics/                 # Novo repositório GitHub (V3 LauanSilvaMr/AnaliseEmpresa intocado)
├── apps/
│   ├── web-console/                  # Frontend React/Next.js + ECharts + Tailwind + PWA
│   ├── svc-identity-access/          # Microsserviço de identidade, MFA e RBAC
│   ├── svc-analytics-ingestion/      # Gateway de ingestão, validação e sanitização LGPD
│   ├── svc-analytics-processing/     # Workers BullMQ, agregações e presença Redis
│   ├── svc-analytics-query-realtime/ # APIs de consulta e streaming SSE
│   ├── svc-observability-incident/   # Incidentes, métricas Prometheus e Loki bridge
│   └── svc-reporting-notifications/  # Relatórios PDF/XLSX/CSV e alertas e-mail
├── packages/
│   ├── event-contracts/              # Esquemas Zod/JSON Schema v1.0 compartilhados
│   ├── analytics-sdk-web/            # SDK TypeScript leve para os 3 sistemas
│   └── prisma-schema/                # Modelos, migrações e índices PostgreSQL
├── infra/
│   ├── docker-compose.yml            # PostgreSQL, Redis, Prometheus, Loki, OTel Collector
│   └── .github/workflows/            # CI/CD com portão de aprovação manual para produção
└── docs/
    ├── rbac-matrix.md
    ├── lgpd-data-minimization.md
    └── metric-definitions.md`;

export const DATA_MODEL_ENTITIES = [
  { entity: 'analytics_event', pk: 'event_id (UUID)', retention: '90 dias (particionada por mês)', notes: 'Envelope canônico sanitizado; índice em (system, occurred_at)' },
  { entity: 'analytics_session', pk: 'session_id', retention: '30 dias', notes: 'Pseudônimo; atualizado por heartbeat + TTL em Redis' },
  { entity: 'analytics_pageview', pk: 'pageview_id', retention: '90 dias', notes: 'Rota normalizada sem querystring sensível; entrada/saída' },
  { entity: 'analytics_aggregate_minute', pk: '(bucket_min, system, env)', retention: '14 dias', notes: 'Pré-agregação para evitar varredura full-scan por segundo' },
  { entity: 'analytics_aggregate_day', pk: '(bucket_day, system, env)', retention: '730 dias', notes: 'Séries históricas para comparação de períodos' },
  { entity: 'feature_usage_aggregate', pk: '(day, system, feature)', retention: '365 dias', notes: 'Frequência por funcionalidade, cliques repetidos e erros UI' },
  { entity: 'funnel_definition / funnel_step', pk: 'funnel_id / step_id', retention: 'Permanente', notes: 'Etapas configuráveis e denominadores explícitos' },
  { entity: 'incident / incident_event', pk: 'incident_id', retention: '365 dias', notes: 'Agrupamento por assinatura de erro e histórico de decisão' },
  { entity: 'audit_log', pk: 'audit_id', retention: '365–1825 dias (append-only)', notes: 'Trilha imutável de login, negações, exportações e reinícios' },
  { entity: 'dashboard_layout / dashboard_widget', pk: 'view_id / widget_id', retention: 'Permanente', notes: 'Visões nomeadas e posicionamento por usuário' },
  { entity: 'alert_rule / alert_delivery', pk: 'rule_id / delivery_id', retention: '180 dias', notes: 'Limiares determinísticos e chave de deduplicação' },
  { entity: 'report_job / report_export_audit', pk: 'report_id', retention: '180 dias', notes: 'Controle de exportação assíncrona PDF/XLSX/CSV' },
  { entity: 'service_registry / telemetry_source_status', pk: 'service_id', retention: 'Permanente / Estado vivo', notes: 'Inventário dos serviços e monitoramento de indisponibilidade' },
];

export const RBAC_MATRIX = [
  { capability: 'Dashboard Global & Visão 3 Sistemas', super_admin: 'Permitido (Conta Única + MFA)', admin: 'Negado (HTTP 403)', analyst: 'Negado (HTTP 403)', company_user: 'Negado (HTTP 403)' },
  { capability: 'Stream SSE ao Vivo & Sessões', super_admin: 'Permitido', admin: 'Negado (HTTP 403)', analyst: 'Negado (HTTP 403)', company_user: 'Negado (HTTP 403)' },
  { capability: 'Logs Globais & Segurança', super_admin: 'Permitido (Sanitizado)', admin: 'Negado (HTTP 403)', analyst: 'Negado (HTTP 403)', company_user: 'Negado (HTTP 403)' },
  { capability: 'Operações Controladas (Reinício)', super_admin: 'Permitido (c/ Confirmação)', admin: 'Negado (HTTP 403)', analyst: 'Negado (HTTP 403)', company_user: 'Negado (HTTP 403)' },
  { capability: 'Exportação PDF/XLSX/CSV Global', super_admin: 'Permitido (Auditado)', admin: 'Negado (HTTP 403)', analyst: 'Negado (HTTP 403)', company_user: 'Negado (HTTP 403)' },
  { capability: 'Portal Empresa (Resultados DISEC liberados)', super_admin: 'Auditoria', admin: 'Gestão V3', analyst: 'Consulta restrita', company_user: 'Somente própria empresa após liberação' },
];

export const GOVERNANCE_DECISIONS: BlueprintDecisionItem[] = [
  { id: 'D-01', topic: 'Preservação integral do repositório V3', description: 'ADTIS V4 reside em novo repositório dedicado sem alterar LauanSilvaMr/AnaliseEmpresa.', status: 'Aprovado' },
  { id: 'D-02', topic: 'Acesso exclusivo Super Administrador (Conta Única)', description: 'Apenas 1 conta titular ativa com MFA obrigatório; demais perfis recebem HTTP 403.', status: 'Aprovado' },
  { id: 'D-03', topic: 'Identidade Visual Institucional Verde & Branco', description: 'Paleta #14574B / #0E3A34 / #2F9B83 / #8FDCC6 / #F1F5F3, Plus Jakarta Sans, sem gradientes.', status: 'Aprovado' },
  { id: 'D-04', topic: 'Arquitetura Monorepo Coordenado (6 Microsserviços)', description: 'Compartilha contratos Zod/TS em packages/event-contracts reduzindo deriva de esquema.', status: 'Proposto' },
  { id: 'D-05', topic: 'Barramento Redis/BullMQ vs Kafka/NATS', description: 'Iniciar com Redis + BullMQ até 2.000 eventos/s; migrar para NATS/Kafka apenas se benchmark exigir.', status: 'Proposto' },
  { id: 'D-06', topic: 'Ativação de Heatmaps de Clique Intensivos', description: 'Aguardando parecer formal de encarregado LGPD (DPO) e termo de base legal antes de produção.', status: 'Pendente' },
  { id: 'D-07', topic: 'Aprovação de Implantação em Produção', description: 'Homologação de carga, segurança e backup/restore obrigatória antes de liberar produção.', status: 'Pendente' },
];
