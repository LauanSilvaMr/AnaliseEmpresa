export type SessionContextType = 'INTERNAL' | 'ENTERPRISE' | 'NONE';

export interface SessionContext {
  readonly type: SessionContextType;
  readonly startupId?: string | null;
}

export interface CapabilityScope {
  readonly type: 'GLOBAL' | 'STARTUP' | string;
  readonly id?: string | null;
}

export interface Capability {
  readonly context: 'INTERNAL' | 'ENTERPRISE' | string;
  readonly action: string;
  readonly scope?: CapabilityScope | null;
}

export type RoleCode =
  | 'SUPERADMIN'
  | 'ADMIN_DELEGADO'
  | 'ANALISTA'
  | 'GESTOR_STARTUP'
  | 'COLABORADOR';

export interface RoleAssignment {
  readonly id: string;
  readonly role: RoleCode | string;
  readonly context: SessionContextType | string;
  readonly startupId?: string | null;
  readonly revokedAt?: string | null;
}

export interface SessionActor {
  readonly id: string;
  readonly name?: string | null;
  readonly role?: string | null;
}

export interface AuthSession {
  readonly actor: SessionActor;
  readonly login?: string;
  readonly activeContext?: SessionContext | null;
  readonly contexts?: readonly SessionContext[];
  readonly assignments?: readonly RoleAssignment[];
  readonly capabilities?: readonly Capability[];
}

export type BridgeStatus = 'loading' | 'ready' | 'preview' | 'login' | 'restricted' | 'error';
