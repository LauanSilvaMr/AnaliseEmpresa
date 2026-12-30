/**
 * Modal "Adicionar startup" do Dash Empresas — estado, navegação entre as 4 etapas e envio.
 * Referência de layout, textos e regras: protótipo ADTIS-V4-Adicionar-Startup.html.
 * Envio real: POST /api/startups (lib/payload.ts explica o mapeamento dos campos).
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { CompanyStep, type Banner } from './components/CompanyStep';
import { ContactStep } from './components/ContactStep';
import type { StepCtx } from './components/context';
import { DetailsStep } from './components/DetailsStep';
import { ReviewStep } from './components/ReviewStep';
import { Sidebar } from './components/Sidebar';
import { SuccessScreen } from './components/SuccessScreen';
import { fid } from './components/ui';
import { concludeRegistration, createStartup, isLive, lookupCep, lookupErrorMessage, refreshAfterCreate, registerPreview } from './lib/api';
import { digits } from './lib/masks';
import { buildPayload, emptyForm, previewEntry, type Lookup } from './lib/payload';
import { applyAuto, cepToValues, clearAuto, registryToValues, situacaoLabel } from './lib/registry';
import { blockedMessage, cnpjOk, fieldOk, firstBlockedStep, invalidFields, missingRequired, REQUIRED, stepFields } from './lib/validation';
import type { AutoMap, CheckField, CreatedStartup, FormState, TextField } from './types';
import { useCnpjLookup } from './useCnpjLookup';

const STEPS: ReadonlyArray<readonly [string, string]> = [['Empresa', 'Identificação'], ['Contato', 'Responsável'], ['Detalhes', 'Prioridade'], ['Revisão', 'Conferência']];
const LOGO_TYPES = ['image/png', 'image/jpeg', 'image/svg+xml'];
const hhmm = () => new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });

interface Data { form: FormState; auto: AutoMap }
type Phase = 'form' | 'sending' | 'done';

interface Props {
  proposta?: { nome: string; solucao: string; obs?: string };
  open: boolean;
  /** Consulta de CNPJ e CEP permitida para a sessão atual. */
  lookupAllowed: boolean;
  onClose: () => void;
}

export function AddStartupModal({ proposta, open, lookupAllowed, onClose }: Props) {
  const [data, setData] = useState<Data>(() => {
    const inicial = emptyForm();
    if (proposta) {
      inicial.text.nome = proposta.nome;
      inicial.text.faz = proposta.solucao;
      inicial.text.obs = proposta.obs ?? "";
    }
    return { form: inicial, auto: {} };
  });
  const [step, setStep] = useState(0);
  const [shown, setShown] = useState<ReadonlySet<CheckField>>(new Set());
  const [logo, setLogo] = useState<string | null>(null);
  const [lookup, setLookup] = useState<Lookup | null>(null);
  const [banner, setBanner] = useState<Banner | null>(null);
  const [cep, setCep] = useState({ busy: false, msg: '' });
  const [ciente, setCiente] = useState(false);
  const [conf, setConf] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [phase, setPhase] = useState<Phase>('form');
  const [created, setCreated] = useState<{ startup: CreatedStartup | null; nome: string } | null>(null);
  const [submitError, setSubmitError] = useState('');
  const [toast, setToast] = useState({ msg: '', on: false });
  const [focusReq, setFocusReq] = useState(0);

  const dialog = useRef<HTMLDialogElement>(null);
  const fm = useRef<HTMLDivElement>(null);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const cepSeq = useRef(0);
  const { form, auto } = data;

  // A mensagem continua no elemento durante o fade-out (só a visibilidade muda).
  const say = useCallback((msg: string) => {
    setToast({ msg, on: true });
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast((t) => ({ ...t, on: false })), 2600);
  }, []);

  /** Rascunho em memória: marca "não salvo" e confirma o salvamento após uma pausa na digitação. */
  const changed = useCallback(() => {
    setDirty(true);
    setSavedAt(null);
    clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => setSavedAt(hhmm()), 1800);
  }, []);

  const showErrors = useCallback((ks: CheckField[]) => setShown((s) => new Set([...s, ...ks])), []);

  const onLookup = useCallback((lk: Lookup) => {
    setLookup(lk);
    setCiente(false);
    setData((d) => applyAuto(d.form, d.auto, registryToValues(lk.registry), 'cnpj'));
    const s = lk.registry.status;
    setBanner(s === 'ATIVA'
      ? { kind: 'ok', text: 'Dados da empresa encontrados e preenchidos. Confira e ajuste o que precisar.', tag: 'BrasilAPI · ATIVA', undo: true }
      : { kind: 'er', text: `Empresa ${situacaoLabel(s)} na Receita. Confira antes de continuar.`, tag: 'BrasilAPI · ' + situacaoLabel(s) });
    showErrors(['cnpj']);
    changed();
  }, [changed, showErrors]);

  const cnpj = useCnpjLookup(form.text.cnpj, lookupAllowed && open, onLookup);
  const cnpjChanged = cnpj.changed;

  const setText = useCallback((k: TextField, v: string) => {
    setData((d) => {
      const auto2 = { ...d.auto };
      delete auto2[k];
      return { form: { ...d.form, text: { ...d.form.text, [k]: k === 'nome' ? v.toLocaleUpperCase('pt-BR') : v } }, auto: auto2 };
    });
    if (k === 'cnpj') {
      if (digits(v).length === 14 && !cnpjOk(v)) showErrors(['cnpj']);
      cnpjChanged(v);
    }
    changed();
  }, [changed, showErrors, cnpjChanged]);

  const update = useCallback((patch: Partial<Omit<FormState, 'text'>>) => {
    setData((d) => ({ ...d, form: { ...d.form, ...patch } }));
    changed();
  }, [changed]);

  const registry = lookup && lookup.cnpj === digits(form.text.cnpj) ? lookup.registry : null;

  const undo = () => {
    setData((d) => {
      const c = clearAuto(d.form, d.auto, 'cnpj');
      return { ...c, form: { ...c.form, text: { ...c.form.text, cnpj: '' } } };
    });
    setLookup(null);
    cnpj.forget();
    setBanner({ kind: 'ok', text: 'Preenchimento desfeito. Você pode digitar tudo manualmente.' });
    changed();
  };

  const ctx: StepCtx = {
    form,
    auto,
    setText,
    update,
    isBad: (k) => shown.has(k) && !fieldOk(k, form),
    touch: (k) => {
      const v = (form.text as Record<string, string | undefined>)[k];
      if (typeof v === 'string' && v.trim()) showErrors([k]);
    },
  };

  const reset = useCallback(() => {
    setData({ form: emptyForm(), auto: {} });
    setStep(0); setShown(new Set()); setLogo(null); setLookup(null); setBanner(null);
    setCep({ busy: false, msg: '' }); setCiente(false); setConf(false); setDirty(false); setSavedAt(null);
    setPhase('form'); setCreated(null); setSubmitError(''); setToast({ msg: '', on: false });
    clearTimeout(saveTimer.current);
    cepSeq.current++;
  }, []);

  const forget = cnpj.forget;
  const close = useCallback(() => {
    if (phase === 'sending') return;
    if (phase === 'done') {
      if (created?.startup) concludeRegistration(created.startup, created.nome);
    } else if (dirty && !window.confirm('Há alterações não salvas neste cadastro. Deseja sair e descartá-las?')) return;
    forget();
    reset();
    onClose();
  }, [phase, created, dirty, forget, reset, onClose]);

  /* Abre e fecha o <dialog> nativo (foco preso, camada superior) e trava a rolagem da página. */
  useEffect(() => {
    const d = dialog.current;
    if (!d) return;
    if (open && !d.open) {
      d.showModal();
      document.documentElement.style.overflow = 'hidden';
      requestAnimationFrame(() => document.getElementById(fid('cnpj'))?.focus());
    } else if (!open && d.open) d.close();
    if (!open) document.documentElement.style.overflow = '';
  }, [open]);
  useEffect(() => () => { document.documentElement.style.overflow = ''; clearTimeout(saveTimer.current); clearTimeout(toastTimer.current); }, []);

  /* Leva o foco ao primeiro campo inválido da etapa visível. */
  useEffect(() => {
    if (!focusReq) return;
    const t = setTimeout(() => {
      const bad = fm.current?.querySelector<HTMLElement>('.ph.on .f.bad');
      if (!bad) return;
      bad.scrollIntoView({ behavior: 'smooth', block: 'center' });
      bad.querySelector<HTMLElement>('input:not([type=file]),select,textarea,button')?.focus({ preventScroll: true });
    }, 60);
    return () => clearTimeout(t);
  }, [focusReq, step]);

  const go = (i: number) => {
    if (i > step) {
      const b = firstBlockedStep(step, i, form);
      if (b >= 0) {
        setStep(b);
        showErrors(stepFields(b, form));
        say(blockedMessage(invalidFields(b, form)));
        setFocusReq((n) => n + 1);
        return;
      }
    }
    setStep(i);
    if (fm.current) fm.current.scrollTop = 0;
  };

  const jump = (s: number, k: string) => {
    go(s);
    setTimeout(() => document.getElementById(fid(k))?.focus(), 60);
  };

  const buscarCep = () => {
    const c = digits(form.text.cep);
    if (c.length !== 8) { say('Informe um CEP com 8 dígitos'); return; }
    if (!lookupAllowed) { setCep({ busy: false, msg: 'Consulta de CEP indisponível para este acesso. Preencha o endereço manualmente.' }); return; }
    const seq = ++cepSeq.current;
    setCep({ busy: true, msg: '' });
    lookupCep(c)
      .then((r) => {
        if (seq !== cepSeq.current) return;
        setData((d) => (digits(d.form.text.cep) === c ? applyAuto(d.form, d.auto, cepToValues(r), 'cep') : d));
        setCep({ busy: false, msg: '' });
        say('Endereço preenchido pelo CEP');
        changed();
      })
      .catch((e: unknown) => {
        if (seq !== cepSeq.current) return;
        setCep({ busy: false, msg: lookupErrorMessage(e, 'CEP') + ' Preencha o endereço manualmente.' });
      });
  };

  const onLogo = (file: File) => {
    if (!LOGO_TYPES.includes(file.type)) { say('Use uma imagem PNG, JPG ou SVG'); return; }
    if (file.size > 2 * 1024 * 1024) { say('Arquivo maior que 2 MB'); return; }
    const r = new FileReader();
    r.onload = () => { if (typeof r.result === 'string') { setLogo(r.result); changed(); } };
    r.onerror = () => say('Não foi possível ler a imagem');
    r.readAsDataURL(file);
  };

  const criar = async () => {
    if (missingRequired(form).length || invalidFields(0, form).length || invalidFields(1, form).length) {
      showErrors(REQUIRED.map(([k]) => k));
      const b = [0, 1].find((s) => invalidFields(s, form).length);
      if (b === undefined) { say('Ainda faltam campos obrigatórios'); return; }
      setStep(b);
      showErrors(stepFields(b, form));
      say(blockedMessage(invalidFields(b, form)));
      setFocusReq((n) => n + 1);
      return;
    }
    if (registry && registry.status !== 'ATIVA' && !ciente) { say('Confirme a ciência da situação cadastral'); document.getElementById('ciente')?.focus(); return; }
    if (!conf) { say('Marque a confirmação para criar'); document.getElementById('conf')?.focus(); return; }
    setSubmitError('');
    setPhase('sending');
    const nome = form.text.nome.trim();
    try {
      if (isLive()) {
        const startup = await createStartup(buildPayload(form, lookup, ciente));
        setCreated({ startup, nome });
        refreshAfterCreate();
      } else {
        await registerPreview(previewEntry(form));
        setCreated({ startup: null, nome });
      }
      clearTimeout(saveTimer.current);
      setDirty(false);
      setPhase('done');
      say('Startup criada com sucesso');
    } catch (e: unknown) {
      setPhase('form');
      const msg = e instanceof Error && e.message ? e.message : 'Não foi possível cadastrar a startup.';
      setSubmitError(msg + ' Nenhum dado foi perdido: corrija e tente de novo.');
      say('Não foi possível criar a startup');
    }
  };

  const outra = () => {
    forget();
    reset();
    requestAnimationFrame(() => document.getElementById(fid('cnpj'))?.focus());
  };

  const done = phase === 'done';
  const consulted = !!lookup || cnpj.status === 'ok' || cnpj.status === 'error';
  const initial = (form.text.nome.trim() || 'A')[0].toUpperCase();

  return (
    <dialog
      ref={dialog}
      className="asm"
      id="adtis-add-dialog"
      aria-labelledby="asm-title"
      aria-describedby="asm-desc"
      onCancel={(e) => { e.preventDefault(); close(); }}
    >
      <div className="bk">
        <div className="md" id="md">
          <div className="hd">
            <small>Dash Empresas · Cadastro</small>
            <h2 id="asm-title">Adicionar startup</h2>
            <p id="asm-desc">Preencha o essencial agora. Campos com <b style={{ color: '#ffb4a8' }}>*</b> são obrigatórios; o resto pode ficar para depois.</p>
            <div className="hx">
              {!done && <span className="stp" id="stp" aria-live="polite">Etapa {step + 1} de 4</span>}
              <button type="button" title="Fechar" aria-label="Fechar cadastro" id="adtis-add-close" onClick={close} disabled={phase === 'sending'}>✕</button>
            </div>
            <nav className="sp" id="sp" aria-label="Etapas do cadastro">
              {STEPS.map(([t, s], i) => (
                <button key={t} type="button" className={!done && i === step ? 'on' : done || i < step ? 'ok' : ''} data-s={i} aria-current={!done && i === step ? 'step' : undefined} disabled={done || phase === 'sending'} onClick={() => go(i)}>
                  <b className="n" aria-hidden="true">{done || i < step ? '✓' : '0' + (i + 1)}</b>
                  <div><strong>{t}</strong><span>{s}</span></div>
                </button>
              ))}
            </nav>
          </div>
          <div className="bd" style={done ? { gridTemplateColumns: '1fr' } : undefined}>
            <div className="fm" id="fm" ref={fm}>
              {done && created ? <SuccessScreen nome={created.nome} onAnother={outra} /> : (
                <>
                  {step === 0 && (
                    <CompanyStep
                      ctx={ctx} cnpj={cnpj} lookup={registry ? lookup : null} consulted={consulted} banner={banner} onUndo={undo}
                      cepBusy={cep.busy} cepMessage={cep.msg} onCep={buscarCep}
                      logo={logo} initial={initial} onLogo={onLogo} onLogoRemove={() => { setLogo(null); changed(); }}
                    />
                  )}
                  {step === 1 && <ContactStep ctx={ctx} />}
                  {step === 2 && <DetailsStep ctx={ctx} registry={registry} />}
                  {step === 3 && (
                    <ReviewStep
                      form={form} auto={auto} registry={registry} logo={logo} ciente={ciente} conf={conf} submitError={submitError}
                      onCiente={(v) => setCiente(v)} onConf={(v) => setConf(v)} go={go}
                    />
                  )}
                </>
              )}
            </div>
            {!done && <Sidebar form={form} registry={registry} logo={logo} jump={jump} />}
          </div>
          {!done && (
            <div className="ft">
              <div className={'sv' + (savedAt ? ' s' : '')} id="sv" aria-live="polite"><i aria-hidden="true" /><span id="svt">{savedAt ? 'Rascunho salvo às ' + savedAt : 'Alterações não salvas'}</span></div>
              <div style={{ display: 'flex', gap: 10 }}>
                <button type="button" className="bt" id="adtis-wizard-back" hidden={step === 0} disabled={phase === 'sending'} onClick={() => go(step - 1)}>Voltar</button>
                <button type="button" className="bt pm" id="adtis-wizard-next" disabled={phase === 'sending'} onClick={() => (step < 3 ? go(step + 1) : void criar())}>
                  {step === 3 ? (phase === 'sending' ? 'Criando…' : 'Criar startup') : 'Continuar'}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
      <div className={'toast' + (toast.on ? ' on' : '')} id="tt" role="status" aria-live="polite">{toast.msg}</div>
    </dialog>
  );
}
