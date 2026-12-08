import { useEffect, useState } from 'react';
import './AccessLoading.css';

type Props = {
  title?: string;
  doneSubtitle?: string;
  steps?: string[];
  /** Milissegundos por etapa (apenas visual). */
  stepMs?: number;
  /**
   * Quando a verificação real terminar, passe `true`.
   * Se não for informado, a tela conclui sozinha depois de passar por todas as etapas.
   */
  ready?: boolean;
  /** Chamado quando a tela termina e some (use para mostrar o painel). */
  onFinish?: () => void;
  /** Aviso "demorando mais que o normal" (ms). */
  slowAfterMs?: number;
  onRetry?: () => void;
};

const DEFAULT_STEPS = [
  'Verificando sua sessão',
  'Confirmando permissões de acesso',
  'Carregando dados do painel',
  'Preparando a Central de Análises',
];

export default function AccessLoading({
  title = 'Verificando acesso',
  doneSubtitle = 'Abrindo a Central de Análises…',
  steps = DEFAULT_STEPS,
  stepMs = 1000,
  ready,
  onFinish,
  slowAfterMs = 8000,
  onRetry,
}: Props) {
  const [i, setI] = useState(0);
  const [slow, setSlow] = useState(false);
  const [done, setDone] = useState(false);
  const [out, setOut] = useState(false);
  const last = Math.max(0, steps.length - 1);
  const auto = ready === undefined;

  // avança as etapas; a última só conclui quando a verificação terminar
  useEffect(() => {
    if (done) return;
    const t = setInterval(() => setI((v) => (v < last ? v + 1 : v)), stepMs);
    return () => clearInterval(t);
  }, [done, last, stepMs]);

  // modo automático: conclui depois de mostrar a última etapa
  useEffect(() => {
    if (!auto || i < last || done) return;
    const t = setTimeout(() => setDone(true), stepMs);
    return () => clearTimeout(t);
  }, [auto, i, last, done, stepMs]);

  // modo controlado: conclui quando ready = true
  useEffect(() => {
    if (ready) setDone(true);
  }, [ready]);

  // aviso de lentidão
  useEffect(() => {
    if (done) return;
    const s = setTimeout(() => setSlow(true), slowAfterMs);
    return () => clearTimeout(s);
  }, [done, slowAfterMs]);

  // finalização: mostra "Acesso confirmado", depois some e avisa
  useEffect(() => {
    if (!done) return;
    setSlow(false);
    const a = setTimeout(() => setOut(true), 900);
    const b = setTimeout(() => onFinish?.(), 1400);
    return () => {
      clearTimeout(a);
      clearTimeout(b);
    };
  }, [done, onFinish]);

  const cur = done ? steps.length : i;

  return (
    <div
      className={`al${done ? ' done' : ''}${out ? ' out' : ''}`}
      role="status"
      aria-live="polite"
      aria-busy={!done}
    >
      <div className="al-card">
        <div className="al-kick"><i />Acesso protegido</div>

        <div className="al-hero">
          <div className="al-orb" aria-hidden="true">
            <svg viewBox="0 0 76 76" fill="none" strokeWidth="6">
              <defs>
                <linearGradient id="al-g" x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0" stopColor="#14574b" />
                  <stop offset="1" stopColor="#3fc08d" />
                </linearGradient>
              </defs>
              <circle className="tr" cx="38" cy="38" r="34" />
              <circle className="sp" cx="38" cy="38" r="34" strokeDasharray={done ? '214 0' : '70 144'} />
            </svg>
            <div className="in">
              <span>AD</span>
              <div className="ck">
                <svg viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
              </div>
            </div>
          </div>
          <div>
            <h1>{done ? 'Acesso confirmado' : title}</h1>
            <p className="al-sub">{done ? doneSubtitle : `${steps[i] ?? ''}…`}</p>
          </div>
        </div>

        <div className="al-bar" aria-hidden="true"><i /></div>

        <ul className="al-steps">
          {steps.map((s, k) => (
            <li key={s} className={k < cur ? 'ok' : k === cur ? 'on' : ''}>
              <b>{k < cur ? '✓' : ''}</b>
              {s}
            </li>
          ))}
        </ul>

        {slow && !done && (
          <div className="al-slow">
            <span>Está demorando mais que o normal.</span>
            {onRetry && <button type="button" onClick={onRetry}>Tentar novamente</button>}
          </div>
        )}

        <div className="al-foot">
          <span>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><rect x="4" y="11" width="16" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4" /></svg>
            Conexão segura
          </span>
          <span>{done ? 'Tudo certo' : 'Isso leva poucos segundos'}</span>
        </div>
      </div>
    </div>
  );
}
