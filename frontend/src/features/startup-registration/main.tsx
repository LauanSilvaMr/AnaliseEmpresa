/**
 * Monta o modal "Adicionar startup" no shell (frontend/index.html, #adtis-add-startup-root) e o liga
 * ao botão "Nova startup" (#adtis-home-add-btn). A permissão segue a regra do cadastro anterior:
 * sessão real → capacidade startup.analysis.create (ou ADMIN); prévia → resposta da Central.
 * Gerado por `npm run build` em src/shell/cadastro-startup-app.js.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { AddStartupModal } from './AddStartupModal';
import { canCreate, canLookup, isLive } from './lib/api';

const HOME_BUTTON = 'adtis-home-add-btn';
const frame = () => document.getElementById('adtis-analises-frame') as HTMLIFrameElement | null;

function CadastroStartup() {
  const [proposta, setProposta] = useState<{nome:string; solucao:string; obs?:string}>();
  const [open, setOpen] = useState(false);
  const [lookupAllowed, setLookupAllowed] = useState(false);
  const [notice, setNotice] = useState({ msg: '', on: false });
  const permitted = useRef(true);
  const noticeTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const warn = useCallback((msg: string) => {
    setNotice({ msg, on: true });
    clearTimeout(noticeTimer.current);
    noticeTimer.current = setTimeout(() => setNotice((n) => ({ ...n, on: false })), 3500);
  }, []);

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      const el = e.target instanceof Element ? e.target.closest('#' + HOME_BUTTON) : null;
      if (!el) return;
      e.preventDefault();
      if (isLive() ? !canCreate() : !permitted.current) {
        warn('Seu perfil não tem permissão para adicionar startups.');
        return;
      }
      setProposta(undefined);
      setLookupAllowed(canLookup());
      setOpen(true);
    };
    const onMessage = (e: MessageEvent) => {
      const fr = frame();
      const m = e.data as { tipo?: string; permitido?: boolean; nome?: string; solucao?: string; obs?: string } | null;
      if (m?.tipo === 'adtis:completar-cadastro') {
        if (e.origin !== location.origin || !fr || e.source !== fr.contentWindow || !isLive() || !canCreate()) return;
        if (typeof m.nome !== 'string' || typeof m.solucao !== 'string' || !m.nome || m.nome.length > 80 || m.solucao.length > 160) return;
        if (document.getElementById('adtis-add-dialog')?.hasAttribute('open')) return;
        if (m.obs !== undefined && (typeof m.obs !== "string" || m.obs.length > 300)) return;
        setProposta({nome:m.nome,solucao:m.solucao,obs:m.obs});
        setLookupAllowed(canLookup());
        setOpen(true);
        return;
      }
      if (!fr || e.source !== fr.contentWindow || !m || m.tipo !== 'adtis:permissao-cadastro') return;
      permitted.current = isLive() ? canCreate() : !!m.permitido;
      const home = document.getElementById(HOME_BUTTON);
      if (home) home.hidden = !permitted.current;
    };
    const ask = () => frame()?.contentWindow?.postMessage({ tipo: 'adtis:consultar-permissao' }, '*');
    const onLoad = (e: Event) => { if ((e.target as Element | null)?.id === 'adtis-analises-frame') ask(); };
    document.addEventListener('click', onClick, true);
    window.addEventListener('message', onMessage);
    document.addEventListener('load', onLoad, true);
    ask();
    return () => {
      document.removeEventListener('click', onClick, true);
      window.removeEventListener('message', onMessage);
      document.removeEventListener('load', onLoad, true);
      clearTimeout(noticeTimer.current);
    };
  }, [warn]);

  const close = useCallback(() => {
    setOpen(false);
    setProposta(undefined);
    document.getElementById(HOME_BUTTON)?.focus();
  }, []);

  return (
    <>
      <AddStartupModal key={proposta?.nome ?? ""} proposta={proposta} open={open} lookupAllowed={lookupAllowed} onClose={close} />
      <div className={'asm-toast' + (notice.on ? ' on' : '')} role="status" aria-live="polite">{notice.msg}</div>
    </>
  );
}

function montar(): void {
  let alvo = document.getElementById('adtis-add-startup-root');
  if (!alvo) {
    alvo = document.createElement('div');
    alvo.id = 'adtis-add-startup-root';
    document.body.append(alvo);
  }
  if (alvo.dataset.reactMontado) return;
  alvo.dataset.reactMontado = 'true';
  createRoot(alvo).render(<CadastroStartup />);
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', montar, { once: true });
else montar();
