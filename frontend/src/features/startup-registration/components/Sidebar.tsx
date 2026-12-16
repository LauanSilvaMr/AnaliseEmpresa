/** Barra lateral "Resumo do cadastro": avatar, progresso, obrigatórios e detalhes. */
import { REQUIRED, fieldOk } from '../lib/validation';
import { situacaoLabel } from '../lib/registry';
import type { FormState, RegistrySnapshot } from '../types';

interface Props {
  form: FormState;
  registry: RegistrySnapshot | null;
  logo: string | null;
  jump: (step: number, field: string) => void;
}

export function Sidebar({ form, registry, logo, jump }: Props) {
  const t = form.text;
  const nm = t.nome.trim();
  const done = REQUIRED.map(([k]) => fieldOk(k, form));
  const n = done.filter(Boolean).length;
  const p = Math.round((n / REQUIRED.length) * 100);
  const falta = REQUIRED.length - n;
  const loc = [t.cidade.trim(), t.uf.trim()].filter(Boolean).join(' / ');
  const kv = (a: string, b: string) => <div key={a}><span>{a}</span><b className={b ? '' : 'em'}>{b || 'A definir'}</b></div>;
  return (
    <aside className="sd" id="sd" aria-label="Resumo do cadastro">
      <h5>Resumo do cadastro</h5>
      <div className="sid">
        <div className="av" id="sav" aria-hidden="true">{logo ? <img src={logo} alt="" /> : (nm || 'A')[0].toUpperCase()}</div>
        <div><b id="snm">{nm || 'Nova startup'}</b><span id="sst">{t.setor || 'Setor a definir'}</span></div>
      </div>
      <div className="pr">
        <svg width="62" height="62" viewBox="0 0 62 62" role="img" aria-label={`${p}% dos obrigatórios preenchidos`}>
          <circle cx="31" cy="31" r="26" fill="none" stroke="#e3ece8" strokeWidth="7" />
          <circle cx="31" cy="31" r="26" fill="none" stroke="#14574b" strokeWidth="7" strokeLinecap="round" strokeDasharray="163" strokeDashoffset={163 * (1 - p / 100)} transform="rotate(-90 31 31)" style={{ transition: '.4s' }} />
          <text x="31" y="36" textAnchor="middle" fontSize="13" fontWeight="800" fill="#14574b">{p}%</text>
        </svg>
        <div>
          <b id="ptt">{p === 100 ? 'Cadastro mínimo completo' : 'Cadastro mínimo'}</b>
          <span id="psb">{p === 100 ? 'Pronto para criar' : `Faltam ${falta} campo${falta > 1 ? 's' : ''} obrigatório${falta > 1 ? 's' : ''}`}</span>
        </div>
      </div>
      <h5>Obrigatórios</h5>
      <ul className="ck" id="ck">
        {REQUIRED.map(([k, label, step], i) => (
          <li key={k} className={done[i] ? 'd' : ''} data-f={k} role="button" tabIndex={0} onClick={() => jump(step, k)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); jump(step, k); } }}>
            <i aria-hidden="true">{done[i] ? '✓' : ''}</i>{label}<span className="sr">{done[i] ? ' (preenchido)' : ' (pendente)'}</span>
          </li>
        ))}
      </ul>
      <h5>Detalhes</h5>
      <div className="kv" id="kv">
        {kv('Situação', registry ? situacaoLabel(registry.status) : '')}
        {kv('Prioridade', form.prio)}
        {kv('Estágio', form.estagio)}
        {kv('Localização', loc)}
        {kv('Logo', logo ? 'Prévia' : 'Adicionar depois')}
      </div>
    </aside>
  );
}
