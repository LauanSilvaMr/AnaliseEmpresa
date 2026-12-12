/**
 * Tipos do modal "Adicionar startup" (Dash Empresas).
 * O formulário guarda texto puro; chips ficam em campos próprios. O envio segue o contrato de
 * POST /api/startups (server/startup-service.mjs + cleanProfile em server/startup-onboarding.mjs).
 */

/** Campos de texto (inputs, selects e textareas) do formulário. */
export type TextField =
  | 'cnpj' | 'nome' | 'setor'
  | 'razao' | 'abertura' | 'porte' | 'natureza'
  | 'cep' | 'num' | 'comp' | 'logr' | 'bairro' | 'cidade' | 'uf'
  | 'ano' | 'grupo' | 'cliente' | 'faz' | 'ajuda' | 'tec'
  | 'rnome' | 'cargo' | 'email' | 'tel' | 'cpf' | 'site'
  | 'obs';

export type Estagio = '' | 'Ideia / concepção' | 'MVP / protótipo' | 'Em operação' | 'Em escala';
export type Publico = 'Empresas' | 'Pessoas' | 'Governo';
export type Decide = 'Não informado' | 'Sim' | 'Não';
export type Canal = 'Sem preferência' | 'WhatsApp' | 'E-mail' | 'Ligação';
export type Horario = 'Qualquer período' | 'Manhã' | 'Tarde' | 'Noite';
export type Prioridade = 'Baixa' | 'Normal' | 'Alta' | 'Urgente';

export interface FormState {
  text: Record<TextField, string>;
  estagio: Estagio;
  vende: Publico[];
  decide: Decide;
  canal: Canal;
  hora: Horario;
  prio: Prioridade;
}

/** Campos que podem ser validados e marcados com erro (data-f do protótipo). */
export type CheckField =
  | 'cnpj' | 'nome' | 'setor' | 'estagio' | 'vende' | 'grupo' | 'faz' | 'ajuda'
  | 'cidade' | 'uf' | 'abertura' | 'ano' | 'cep'
  | 'rnome' | 'email' | 'tel' | 'cpf' | 'site';

/** Origem de um valor preenchido automaticamente (etiqueta AUTO). */
export type AutoSource = 'cnpj' | 'cep';
export type AutoMap = Partial<Record<TextField, AutoSource>>;

export type Situacao = 'ATIVA' | 'SUSPENSA' | 'INAPTA' | 'BAIXADA' | 'NULA' | 'NAO_IDENTIFICADA';

/**
 * Consulta de CNPJ como o servidor a devolve (POST /api/registry/cnpj). O servidor consulta a
 * BrasilAPI (GET /api/cnpj/v1/{cnpj}) e normaliza: só os campos usados aqui.
 */
export interface RegistrySnapshot {
  source: string;
  queriedAt: string;
  legalName: string;
  tradeName: string;
  status: Situacao;
  cnae: string;
  cnaeDescription: string;
  city: string;
  state: string;
  foundationDate: string;
  postalCode: string;
  neighborhood: string;
  street: string;
  streetType?: string;
  streetNumber?: string;
  complement?: string;
  companySize?: string;
  legalNature?: string;
  statusDate?: string;
  statusReason?: string;
}

export interface CnpjLookupResponse {
  registry: RegistrySnapshot;
  lookupToken?: string;
}

/** Consulta de CEP (POST /api/registry/cep, ViaCEP no servidor). */
export interface CepLookupResponse {
  postalCode: string;
  city: string;
  state: string;
  street?: string;
  neighborhood?: string;
  source?: string;
}

/** Corpo de POST /api/startups. */
export interface CreateStartupPayload {
  name: string;
  sector: string;
  city: string;
  documentType: 'CNPJ' | 'CPF';
  document: string;
  lookupToken?: string;
  profile: {
    contactName: string;
    email: string;
    phone: string;
    website: string;
    summary: string;
    summaryMode: 'DESCRIBED';
    stage: 'Ideação' | 'Validação' | 'Operação' | 'Escala';
    legalName: string;
    state: string;
    postalCode: string;
    address: string;
    foundationDate: string;
    foundationYear?: string;
    technology?: string;
    businessModel: string;
    market: string;
    problemStatement: string;
    contactRole?: string;
    preferredChannel: string;
    contactDecisionAuthority: string;
    contactWindow: string;
    intakePriority: string;
    intakeNotes?: string;
  };
}

export interface CreatedStartup {
  id: string;
  analysisId: string;
}
