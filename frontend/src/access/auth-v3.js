import { loginIdentity } from './login-identity.js';
import { normalizeRegistrationEmail } from './identity-policy.js';

// A interface V3 utiliza as APIs reais; nenhum login ou envio e simulado.
const $ = id => document.getElementById(id);
const shell = $('adtis-auth-v3');
if (shell) {
  const tabs = $('tabs');
  const forms = {login: $('login'), signup: $('signup')};
  const subtitle = $('sub');
  const otp = $('adtis-otp-stage');
  const complete = $('adtis-complete-stage');
  const legacy = $('adtis-access-stage');
  let pending = null;
  let countdown = null;
  let working = false;
  let disposed = false;
  // O painel de login só oferece "Entrar". O formulário de cadastro abre apenas por um link de
  // cadastro entregue pelo responsável (?mode=register&publication=<uuid>), nunca como opção pública.
  const publicationLink = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(new URLSearchParams(location.search).get('publication') || '');

  function clearTimer() { if (countdown) clearInterval(countdown); countdown = null; }
  function visible(view) {
    const regular = view === 'login' || view === 'signup';
    tabs.hidden = true; // Só existe "Entrar": a barra de abas não é exibida.
    subtitle.hidden = !regular;
    forms.login.hidden = view !== 'login';
    forms.signup.hidden = view !== 'signup';
    otp.hidden = view !== 'otp';
    complete.hidden = view !== 'complete';
    if (legacy) legacy.hidden = view !== 'legacy';
    if (regular) {
      tabs.dataset.tab = view;
      tabs.querySelectorAll('button').forEach(button => button.setAttribute('aria-selected', String(button.dataset.t === view)));
      subtitle.textContent = view === 'login' ? 'Faça login com a sua conta ADTIS' : 'Crie sua conta ADTIS';
      document.body.dataset.accessStage = view === 'signup' ? 'register' : 'login';
    }
    if (view !== 'otp') clearTimer();
  }
  function problem(id, text) {
    const el = $(id);
    const message = document.querySelector('[data-for="' + id + '"]');
    if (message) message.textContent = text || '';
    if (el) {
      el.setAttribute('aria-invalid', text ? 'true' : 'false');
      el.closest('.inp')?.classList.toggle('bad', Boolean(text));
    }
    return !text;
  }
  function notice(id, text, failure = false) {
    const el = $(id);
    if (!el) return;
    el.textContent = text;
    el.setAttribute('role',failure?'alert':'status');
    el.classList.add('on');
    el.classList.toggle('failure', failure);
  }
  function clearNotice(id) {
    const el = $(id);
    if (el) { el.textContent = ''; el.classList.remove('on', 'failure'); }
  }
  function setBusy(form, value) {
    form.querySelectorAll('button[type="submit"]').forEach(button => { button.disabled = value; });
  }
  async function request(path, body, headers = {}) {
    const response = await fetch(path, {
      method: 'POST', credentials: 'same-origin', cache: 'no-store', redirect: 'error',
      headers: {'Content-Type': 'application/json', ...headers},
      body: JSON.stringify(body)
    });
    const data = await response.json().catch(() => null);
    if (!response.ok || !data) {
      const error = Error(data?.message || data?.detail || 'Não foi possível concluir a solicitação.');
      error.code = data?.code;
      error.status = response.status;
      throw error;
    }
    return data;
  }
  function show(view) {
    if (working || disposed || !['login','signup'].includes(view)) return;
    if (view === 'signup' && !publicationLink) view = 'login';
    visible(view);
    clearNotice('t-login'); clearNotice('t-signup');
    history.replaceState(null, '', location.pathname + '?mode=' + (view === 'signup' ? 'register' : 'login'));
  }
  tabs.addEventListener('click', e => {
    const button = e.target.closest('button[data-t]');
    if (button) show(button.dataset.t);
  });
  document.addEventListener('click', e => {
    const toggle = e.target.closest('[data-go]');
    if (toggle && shell.contains(toggle)) { e.preventDefault(); show(toggle.dataset.go); return; }
    const eye = e.target.closest('[data-eye]');
    if (eye && shell.contains(eye)) {
      const input = $(eye.dataset.eye);
      if (input) {
        input.type = input.type === 'password' ? 'text' : 'password';
        eye.setAttribute('aria-label', input.type === 'password' ? 'Mostrar senha' : 'Ocultar senha');
      }
    }
  });
  $('open-terms').addEventListener('click', () => $('terms-dialog').showModal());
  $('s-terms').addEventListener('change', () => { if ($('s-terms').checked) problem('s-terms', ''); });

  const mask = (value, pattern) => {
    const digits = value.replace(/\D/g, '');
    let output = '', position = 0;
    for (const ch of pattern) { if (position >= digits.length) break; output += ch === '#' ? digits[position++] : ch; }
    return output;
  };
  $('s-tel').addEventListener('input', e => {
    const digits = e.target.value.replace(/\D/g, '');
    e.target.value = mask(e.target.value, digits.length > 10 ? '(##) #####-####' : '(##) ####-####');
  });
  function score(password) {
    if (!password) return 0;
    return Math.max(1, Number(password.length >= 12) +
      Number(/[a-z]/.test(password) && /[A-Z]/.test(password)) +
      Number(/\d/.test(password)) + Number(/[^A-Za-z0-9]/.test(password)));
  }
  $('s-pass').addEventListener('input', e => {
    const val = e.target.value;
    const strength = score(val);
    $('meter').dataset.s = String(strength);
    $('strength').textContent = [
      'Use pelo menos 12 caracteres, incluindo letras, números e símbolos.',
      'Senha fraca', 'Senha razoável', 'Senha boa', 'Senha forte'
    ][strength];
    const rules = $('pw-rules');
    if (rules) {
      const checks = {
        len: val.length >= 12,
        case: /[a-z]/.test(val) && /[A-Z]/.test(val),
        num: /\d/.test(val),
        sym: /[^A-Za-z0-9]/.test(val)
      };
      for (const [k, ok] of Object.entries(checks)) {
        rules.querySelector(`[data-rule="${k}"]`)?.classList.toggle('ok', ok);
      }
    }
    if ($('s-pass2').value) {
      problem('s-pass2', $('s-pass2').value === val ? '' : 'As senhas não coincidem.');
    }
  });
  $('s-pass2').addEventListener('input', e => {
    const confirmed = e.target.value;
    problem('s-pass2', !confirmed || confirmed === $('s-pass').value ? '' : 'As senhas não coincidem.');
  });

  forms.login.addEventListener('submit', async e => {
    e.preventDefault();
    if (working || disposed) return;
    clearNotice('t-login');
    if($('adtis-login-guidance')) $('adtis-login-guidance').hidden=true;
    const username = $('l-email').value.trim();
    const password = $('l-pass').value;
    const valid = [
      problem('l-email', username ? '' : 'Informe seu e-mail ou identificação de acesso.'),
      problem('l-pass', password ? '' : 'Informe sua senha.')
    ].every(Boolean);
    if (!valid) return;
    working = true; setBusy(forms.login, true);
    const slot = 'legacy';
    try {
      const result = await request('/api/auth/login',
        {username: loginIdentity(username), password},
        {'X-ADTIS-Account': slot});
      $('l-pass').value = '';
      if (result.mfaRequired) {
        const {completeMfa} = await import('./mfa-dialog.js');
        const scoped = (path, options = {}) => request(path, options.body || {}, {'X-ADTIS-Account': slot});
        try { await completeMfa(scoped, {setupRequired: result.setupRequired}); }
        catch (e) {
          await request('/api/auth/logout', {}, {'X-ADTIS-Account': slot}).catch(() => {});
          throw e;
        }
      }
      sessionStorage.removeItem('adtis-account-tab-v1');
      location.replace('/');
    } catch (error) {
      $('l-pass').value = '';
      const throttled = error.code === 'LOGIN_THROTTLED' || error.status === 429;
      const message = error.code === 'LOGIN_THROTTLED'
        ? 'Acesso temporariamente bloqueado. Aguarde 15 minutos antes de tentar novamente.'
        : throttled ? 'Muitas tentativas. Aguarde antes de tentar novamente.'
        : error.status === 401 ? 'Identificação ou senha inválida. Confira seus dados e, se necessário, recupere o acesso.'
        : error.message || 'Não foi possível entrar.';
      notice('t-login', message, true);
      if($('adtis-login-guidance')) $('adtis-login-guidance').hidden=throttled;
    } finally {
      working = false; setBusy(forms.login, false);
    }
  });

  forms.signup.addEventListener('submit', async e => {
    e.preventDefault();
    if (working || disposed) return;
    clearNotice('t-signup');
    const name = $('s-nome').value.trim();
    const email = normalizeRegistrationEmail($('s-email').value);
    const phone = $('s-tel').value.trim();
    const organization = $('s-organization').value.trim();
    const purpose = $('s-purpose').value.trim();
    const password = $('s-pass').value;
    const confirmed = $('s-pass2').value;
    const approvedTerms = $('s-terms').checked;
    const valid = [
      problem('s-nome', name.split(/\s+/).length >= 2 && name.length <= 100 ? '' : 'Informe nome e sobrenome.'),
      problem('s-tel', phone.replace(/\D/g, '').length >= 10 ? '' : 'Informe telefone com DDD.'),
      problem('s-email', email ? '' : 'Informe um e-mail completo e válido.'),
      problem('s-organization', organization.length >= 2 && organization.length <= 150 ? '' : 'Informe sua organização.'),
      problem('s-purpose', purpose.length >= 8 && purpose.length <= 500 ? '' : 'Descreva brevemente a finalidade.'),
      problem('s-pass', password.length >= 12 && password.length <= 1024 ? '' : 'A senha deve ter pelo menos 12 caracteres.'),
      problem('s-pass2', confirmed && confirmed === password ? '' : 'As senhas não coincidem.'),
      problem('s-terms', approvedTerms ? '' : 'Leia e aceite os termos para continuar.')
    ].every(Boolean);
    if (!valid) return;
    const rawPublication = new URLSearchParams(location.search).get('publication');
    const publication = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(rawPublication || '') ? rawPublication : null;
    if (rawPublication && !publication) { notice('t-signup', 'Link de cadastro inválido. Solicite outro link ao responsável.', true); return; }
    working = true; setBusy(forms.signup, true);
    try {
      const response = await request(publication ? '/api/captacao/register' : '/api/identity/registration/start',
        {email, name, phone, organization, purpose, ...(publication ? {slug: publication} : {})});
      if (response.queued !== true || !/^[a-f0-9]{64}$/.test(response.continuationToken || '')) {
        throw Error('A solicitação não foi confirmada. Tente novamente.');
      }
      pending = {
        email, name, password, token: response.continuationToken,
        expiresAt: Date.now() + response.expiresInSeconds * 1000,
        resendAt: Date.now() + response.resendAfterSeconds * 1000
      };
      $('s-pass').value = '';
      $('s-pass2').value = '';
      $('otp-email').textContent = 'Se a solicitação puder ser processada, enviaremos um código de oito dígitos para ' + email.replace(/^(.).*(@.*)$/, '$1***$2') + '. A confirmação não concede acesso imediato.';
      $('otp-code').value = '';
      clearNotice('t-otp');
      $('otp-delivery').textContent = 'Pedido recebido. Envio pendente.';
      visible('otp');
      updateCountdown();
      pollDelivery();
      countdown = setInterval(() => { updateCountdown(); if (pending && Date.now() >= (pending.nextDeliveryPoll || 0)) pollDelivery(); }, 1000);
      $('otp-code').focus();
    } catch (error) {
      notice('t-signup', error.message || 'Não foi possível solicitar o cadastro.', true);
    } finally {
      working = false; setBusy(forms.signup, false);
    }
  });

  async function pollDelivery() {
    const current = pending;
    if (!current || disposed || otp.hidden || current.polling) return;
    current.polling = true;
    current.nextDeliveryPoll = Date.now() + 5000;
    try {
      const result = await request('/api/identity/registration/delivery', {token: current.token});
      if (pending !== current || disposed) return;
      $('otp-delivery').textContent = ({
        QUEUED: 'Pedido recebido. Envio pendente na fila.',
        SENDING: 'Envio em processamento.',
        ACCEPTED: 'Envio aceito pelo provedor. Aguardando confirmação de entrega.',
        DELIVERED: 'Entrega confirmada pelo provedor.',
        DEFERRED: 'Entrega adiada pelo provedor. Aguarde ou reenvie após o intervalo.',
        RETRYING: 'Falha no envio. Nova tentativa agendada; você também pode reenviar após o intervalo.',
        FAILED: 'Falha no envio. Use Reenviar código após o intervalo.',
        BOUNCED: 'E-mail devolvido. Confira o endereço ou reenvie após o intervalo.',
        SUPPRESSED: 'Envio bloqueado pelo provedor. Corrija o e-mail ou procure o suporte.',
        COMPLAINED: 'O provedor registrou uma reclamação. Procure o suporte.',
        EXPIRED: 'Código expirado. Solicite o reenvio.',
        REVOKED: 'Código invalidado. Solicite o reenvio.'
      })[result.state] || 'Envio pendente.';
    } catch {
      if (pending === current && !disposed) $('otp-delivery').textContent = 'Não foi possível consultar o envio. Tentaremos novamente.';
    } finally { current.polling = false; }
  }
  function updateCountdown() {
    if (!pending || otp.hidden) return;
    const now = Date.now();
    const left = Math.max(0, Math.ceil((pending.expiresAt - now) / 1000));
    const wait = Math.max(0, Math.ceil((pending.resendAt - now) / 1000));
    $('otp-countdown').textContent = (left ?
      'Código válido por até ' + Math.floor(left / 60) + ':' + String(left % 60).padStart(2, '0') + '.' :
      'Prazo encerrado. Solicite um novo código.') +
      (wait ? ' Reenvio disponível em ' + wait + ' segundos.' : ' Reenvio disponível.');
    $('otp-resend').disabled = working || wait > 0;
  }
  $('otp-code').addEventListener('paste', event => {
    const pasted = event.clipboardData?.getData('text')?.trim().replace(/[\s-]+/g, '');
    if (!/^[0-9]{8}$/.test(pasted || '')) return;
    event.preventDefault(); $('otp-code').value = pasted;
  });
  $('otp-form').addEventListener('submit', async e => {
    e.preventDefault();
    if (working || !pending || disposed) return;
    const code = $('otp-code').value.trim();
    if (!/^[0-9]{8}$/.test(code)) {
      notice('t-otp', 'Informe o código completo de oito dígitos.', true);
      return;
    }
    working = true; setBusy($('otp-form'), true);
    clearNotice('t-otp');
    try {
      await request('/api/identity/verify-email', {token: pending.token, email: pending.email, code});
      const result = await request('/api/identity/accept', {
        token: pending.token, password: pending.password, passwordConfirmation: pending.password,
        name: pending.name, termsAccepted: true, privacyAcknowledged: true
      });
      $('complete-message').textContent = ({
        PENDING_APPROVAL: 'E-mail confirmado e cadastro recebido. Aguarde a aprovação administrativa antes de entrar.',
        WAITING_START: 'Identidade confirmada. O acesso começará na data autorizada.',
        ACTIVE: 'Cadastro confirmado. Faça login com sua nova senha.'
      })[result.activationStatus] || 'Solicitação concluída. Consulte a situação do seu acesso.';
      const link = $('complete-tracking');
      if (result.protocol) {
        $('complete-protocol').textContent = 'Protocolo: ' + result.protocol;
        link.href = '/pages/acesso.html?mode=status#solicitacao/' + pending.token;
        link.hidden = false;
      } else {
        $('complete-protocol').textContent = '';
        link.hidden = true;
      }
      pending.password = '';
      pending = null;
      visible('complete');
    } catch (error) {
      notice('t-otp', error.message || 'Não foi possível concluir a verificação.', true);
    } finally {
      working = false; setBusy($('otp-form'), false);
      updateCountdown();
    }
  });
  $('otp-resend').addEventListener('click', async () => {
    if (working || !pending || disposed || Date.now() < pending.resendAt) return;
    working = true; $('otp-resend').disabled = true; clearNotice('t-otp');
    try {
      const response = await request('/api/identity/registration/resend', {token: pending.token});
      pending.expiresAt = Date.now() + response.expiresInSeconds * 1000;
      pending.resendAt = Date.now() + response.resendAfterSeconds * 1000;
      $('otp-code').value = '';
      $('otp-delivery').textContent = 'Pedido de reenvio recebido. Envio pendente.';
      pollDelivery();
      notice('t-otp', 'Se a solicitação puder ser processada, um novo código será enviado.');
    } catch (error) {
      notice('t-otp', error.message || 'Não foi possível solicitar outro código.', true);
    } finally {
      working = false; updateCountdown();
    }
  });
  $('otp-correct').addEventListener('click', () => {
    if (working) return;
    if (pending) pending.password = '';
    pending = null;
    $('s-pass').value = ''; $('s-pass2').value = '';
    show('signup');
  });

  window.addEventListener('pagehide', () => {
    disposed = true;
    clearTimer();
    if (pending) pending.password = '';
    pending = null;
    $('l-pass').value = ''; $('s-pass').value = ''; $('s-pass2').value = ''; $('otp-code').value = '';
  });

  const initialMode = new URLSearchParams(location.search).get('mode');
  const hasCapability = Boolean(location.hash);
  if (!hasCapability && (initialMode === 'register' || initialMode === 'signup') && publicationLink) visible('signup');
  else if (!hasCapability && (initialMode === 'register' || initialMode === 'signup')) { visible('login'); history.replaceState(null, '', location.pathname + '?mode=login'); }
  else if (!hasCapability && (!initialMode || initialMode === 'login')) visible('login');
}
