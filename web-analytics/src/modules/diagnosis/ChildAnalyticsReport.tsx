import { useEffect, useRef } from 'react';
import { renderChildAnalytics } from '../../../../frontend/src/admin/child-analytics.js';
import { hasInternalCapability } from '../../../../shared/hub-access.mjs';
import { analyticsFetch } from '../../utils/apiClient';
import './child-analytics.css';

/** Reuses the mature analytical/qualification workflow inside the single enterprise module. */
export function ChildAnalyticsReport({ session }: { session: any }) {
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const controller = new AbortController();
    const root = host.current!;
    let ownsMfaDialog = false;
    const isCurrent = () => !controller.signal.aborted && root.isConnected;
    const node = (tag: string, text?: string, className?: string) => {
      const element = document.createElement(tag);
      if (text !== undefined) element.textContent = text;
      if (className) element.className = className;
      return element;
    };
    const api = async (path: string, body?: any): Promise<any> => {
      const response = await analyticsFetch(path, {
        signal: controller.signal,
        ...(body === undefined ? {} : {
          method: 'POST',
          headers: { 'Idempotency-Key': crypto.randomUUID() },
          body: JSON.stringify(body),
        }),
      });
      if (response.status === 401) window.dispatchEvent(new Event('adtis:module-session-expired'));
      const data = await response.json().catch(() => null);
      if (!response.ok && data?.code === 'MFA_REAUTH_REQUIRED' && path === '/api/auth/reauthenticate') {
        const { completeMfa } = await import('../../../../frontend/src/access/mfa-dialog.js');
        ownsMfaDialog = true;
        try { await completeMfa((target: string, options: any = {}) => api(target, options.body), { password: body?.password }); }
        finally { ownsMfaDialog = false; }
        return api(path, body);
      }
      if (!response.ok || !data) throw Object.assign(new Error(data?.detail || data?.message || 'Consulta indisponível.'), { status: response.status, code: data?.code });
      if (!isCurrent()) throw new DOMException('Módulo encerrado.', 'AbortError');
      return data;
    };
    void renderChildAnalytics({
      api, node, isCurrent, signal: controller.signal,
      can: (action: string) => hasInternalCapability(session, action),
      panel: (title: string) => {
        const panel = node('section');
        panel.append(node('h2', title));
        root.append(panel);
        return panel;
      },
      label: (title: string, control: HTMLElement) => {
        const label = node('label', title);
        control.setAttribute('aria-label', title);
        label.append(control);
        return label;
      },
      button: (title: string, action: () => void) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = title;
        button.onclick = action;
        return button;
      },
    }).catch(error => {
      if (isCurrent()) { const message = node('p', error.message); message.setAttribute('role', 'alert'); root.append(message); }
    });
    return () => {
      controller.abort();
      if (ownsMfaDialog) {
        const dialog = document.querySelector<HTMLDialogElement>('#adtis-mfa-dialog');
        dialog?.querySelectorAll('input').forEach(input => { input.value = ''; });
        dialog?.close();
        dialog?.remove();
      }
      root.querySelectorAll('dialog').forEach(dialog => dialog.close());
      root.replaceChildren();
    };
  }, [session]);
  return <div ref={host} className="enterprise-analytics" />;
}
