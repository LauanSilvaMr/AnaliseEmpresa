import { useState } from 'react';
import { ShieldCheck, Lock, AlertCircle, CheckCircle2 } from 'lucide-react';
import type { UserRole } from '../../../shared/analyticsTypes';

interface AuthSessionInfo {
  token: string;
  user: {
    email: string;
    role: UserRole;
    mfa_verified: boolean;
    issued_at: string;
    expires_at: string;
  };
}

interface LoginGateProps {
  onAuthenticated: (session: AuthSessionInfo) => void;
}

const ROLE_OPTIONS: Array<{ value: UserRole; label: string; emailHint: string }> = [
  { value: 'super_admin', label: 'Super Administrador (Conta Única Ativa)', emailHint: 'superadmin@adtis.gov.br' },
  { value: 'admin', label: 'Administrador (Testar Bloqueio RBAC)', emailHint: 'admin@adtis.gov.br' },
  { value: 'analyst', label: 'Analista Geral (Testar Bloqueio RBAC)', emailHint: 'analista@adtis.gov.br' },
  { value: 'company_user', label: 'Usuário Empresa/Startup (Testar Bloqueio RBAC)', emailHint: 'empresa@startup.com.br' },
];

export function LoginGate({ onAuthenticated }: LoginGateProps) {
  const [role, setRole] = useState<UserRole>('super_admin');
  const [email, setEmail] = useState('superadmin@adtis.gov.br');
  const [mfaCode, setMfaCode] = useState('482910');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [recoveryMsg, setRecoveryMsg] = useState<string | null>(null);

  const handleRoleChange = (nextRole: UserRole) => {
    setRole(nextRole);
    const found = ROLE_OPTIONS.find((r) => r.value === nextRole);
    if (found) setEmail(found.emailHint);
    setErrorMsg(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setErrorMsg(null);
    setRecoveryMsg(null);

    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, role, mfaCode }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.message || 'Falha na autenticação.');
        return;
      }
      onAuthenticated(data);
    } catch {
      setErrorMsg('Não foi possível conectar ao serviço Identity & Access.');
    } finally {
      setLoading(false);
    }
  };

  const handleRecovery = async () => {
    setRecoveryMsg(null);
    try {
      const res = await fetch('/api/auth/recovery-request', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      });
      const data = await res.json();
      setRecoveryMsg(data.message);
    } catch {
      setErrorMsg('Erro ao registrar solicitação de recuperação.');
    }
  };

  return (
    <div className="min-h-screen bg-[#F1F5F3] flex flex-col justify-center items-center px-4 py-10">
      <div className="w-full max-w-[960px] grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Left Institutional Context */}
        <div className="lg:col-span-6 bg-[#14574B] text-white rounded-lg p-8 flex flex-col justify-between border border-[#0E3A34]">
          <div className="space-y-5">
            <div className="flex items-center gap-2.5 text-[#8FDCC6] text-xs font-medium tracking-wide">
              <ShieldCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Governança e Controle de Acesso Estrito</span>
            </div>
            <h1 className="text-2xl lg:text-[28px] font-bold leading-tight text-balance">
              ADTIS V4 — Central Global de Web Analytics
            </h1>
            <p className="text-sm text-[#E1EAE6] leading-relaxed">
              Monitoramento institucional integrado dos sistemas ADTIS Principal, Sistema Filho de Formulários e Portal Empresa, com streaming SSE em tempo quase real e conformidade LGPD.
            </p>
          </div>

          <div className="mt-8 pt-6 border-t border-[#2F9B83]/40 space-y-3 text-xs text-[#E1EAE6]">
            <div className="flex items-start gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-[#8FDCC6] shrink-0 mt-0.5" aria-hidden="true" />
              <span>Acesso global restrito à conta única ativa de Super Administrador com verificação MFA.</span>
            </div>
            <div className="flex items-start gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-[#8FDCC6] shrink-0 mt-0.5" aria-hidden="true" />
              <span>Demais perfis são bloqueados no backend com HTTP 403 e registro em trilha de auditoria.</span>
            </div>
            <div className="flex items-start gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-[#8FDCC6] shrink-0 mt-0.5" aria-hidden="true" />
              <span>Repositório V3 LauanSilvaMr/AnaliseEmpresa preservado integralmente sem modificações.</span>
            </div>
          </div>
        </div>

        {/* Right Authentication Form */}
        <div className="lg:col-span-6 bg-white border border-[#E1EAE6] rounded-lg p-8 flex flex-col justify-between">
          <div>
            <div className="flex items-center gap-2 text-[#14574B] text-xs font-semibold">
              <Lock className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Autenticação Identity & Access</span>
            </div>
            <h2 className="text-xl font-bold text-[#0D2925] mt-1.5">Acesso à Central Global</h2>
            <p className="text-xs text-[#4A6560] mt-1">
              Selecione um perfil para validar a política RBAC ou entre com a conta titular de Super Administrador.
            </p>

            <form onSubmit={handleSubmit} className="mt-6 space-y-4">
              <div>
                <label htmlFor="auth-role" className="block text-xs font-semibold text-[#0D2925] mb-1.5">
                  Perfil de Acesso
                </label>
                <select
                  id="auth-role"
                  value={role}
                  onChange={(e) => handleRoleChange(e.target.value as UserRole)}
                  className="w-full px-3 py-2.5 text-sm bg-white border border-[#E1EAE6] rounded-md text-[#0D2925] focus:outline-2 focus:outline-[#14574B]"
                >
                  {ROLE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="auth-email" className="block text-xs font-semibold text-[#0D2925] mb-1.5">
                  E-mail Institucional
                </label>
                <input
                  id="auth-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full px-3 py-2.5 text-sm bg-white border border-[#E1EAE6] rounded-md text-[#0D2925] focus:outline-2 focus:outline-[#14574B]"
                />
              </div>

              {role === 'super_admin' && (
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label htmlFor="auth-mfa" className="text-xs font-semibold text-[#0D2925]">
                      Código MFA (6 dígitos)
                    </label>
                    <span className="text-[11px] font-mono text-[#4A6560]">Validação local: 482910</span>
                  </div>
                  <input
                    id="auth-mfa"
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    required
                    value={mfaCode}
                    onChange={(e) => setMfaCode(e.target.value)}
                    className="w-full px-3 py-2.5 text-sm font-mono tabular-nums bg-white border border-[#E1EAE6] rounded-md text-[#0D2925] focus:outline-2 focus:outline-[#14574B]"
                  />
                </div>
              )}

              {errorMsg && (
                <div
                  role="alert"
                  className="p-3 bg-[#FEF2F2] border border-[#FECACA] rounded-md flex items-start gap-2 text-xs text-[#991B1B]"
                >
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{errorMsg}</span>
                </div>
              )}

              {recoveryMsg && (
                <div
                  role="status"
                  className="p-3 bg-[#F1F5F3] border border-[#E1EAE6] rounded-md text-xs text-[#0D2925]"
                >
                  {recoveryMsg}
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="w-full py-2.5 px-4 bg-[#14574B] hover:bg-[#0E3A34] text-white text-sm font-semibold rounded-md transition-colors disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#14574B]"
              >
                {loading
                  ? 'Verificando credenciais...'
                  : role === 'super_admin'
                    ? 'Autenticar como Super Administrador'
                    : 'Testar Bloqueio RBAC no Backend'}
              </button>
            </form>
          </div>

          <div className="mt-6 pt-4 border-t border-[#E1EAE6] flex items-center justify-between text-xs text-[#4A6560]">
            <span>Conta única protegida por revogação</span>
            <button
              type="button"
              onClick={handleRecovery}
              className="text-[#14574B] font-medium hover:underline focus-visible:outline-2 focus-visible:outline-[#14574B]"
            >
              Recuperação segura
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
