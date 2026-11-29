import React, { useEffect, useRef, useState } from 'react';

declare global {
  interface Window {
    turnstile?: { render: (element: HTMLElement, options: Record<string, unknown>) => string;
      remove: (id: string) => void };
  }
}

const SCRIPT_URL = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
type Status = 'loading' | 'ready' | 'blocked' | 'error';

// Loads Cloudflare Turnstile. If the script is blocked (ad blockers and privacy
// extensions often do this) or the widget errors, the visitor sees why and can retry,
// instead of an empty gap and a submit button that never unlocks.
const TurnstileField: React.FC<{ onToken: (token: string) => void; resetNonce: number }> = ({ onToken, resetNonce }) => {
  const ref = useRef<HTMLDivElement>(null);
  const siteKey = import.meta.env.VITE_TURNSTILE_SITE_KEY;
  const [status, setStatus] = useState<Status>('loading');
  const [attempt, setAttempt] = useState(0);
  const [errorCode, setErrorCode] = useState('');

  useEffect(() => {
    if (!siteKey) return;
    let active = true;
    let widgetId: string | undefined;
    setStatus('loading');
    const render = () => {
      if (!active || !ref.current || !window.turnstile || widgetId) return;
      try {
        widgetId = window.turnstile.render(ref.current, {
          sitekey: siteKey,
          callback: (token: string) => { setStatus('ready'); onToken(token); },
          'expired-callback': () => onToken(''),
          'error-callback': (code?: string) => {
            onToken(''); console.warn('Turnstile error', code);
            if (active) { setErrorCode(String(code || '')); setStatus('error'); }
            return true;
          },
        });
        setStatus('ready');
      } catch {
        if (active) setStatus('error');
      }
    };
    const blocked = () => { if (active && !widgetId) setStatus('blocked'); };
    let script = document.querySelector<HTMLScriptElement>('script[data-dwn-turnstile]');
    if (script && attempt > 0 && !window.turnstile) { script.remove(); script = null; }
    if (!script) {
      script = document.createElement('script');
      script.dataset.dwnTurnstile = 'true';
      script.src = SCRIPT_URL;
      script.async = true;
      document.head.appendChild(script);
    }
    script.addEventListener('load', render);
    script.addEventListener('error', blocked);
    render();
    const timer = window.setTimeout(blocked, 12000);
    return () => {
      active = false;
      clearTimeout(timer);
      script?.removeEventListener('load', render);
      script?.removeEventListener('error', blocked);
      if (widgetId) window.turnstile?.remove(widgetId);
    };
  }, [siteKey, onToken, resetNonce, attempt]);

  if (!siteKey) return null;
  return (
    <div role="group" aria-label="Security check" style={{ minHeight: 65, margin: '4px 0' }}>
      <div ref={ref} />
      {status === 'loading' && <p style={{ fontSize: 14, opacity: 0.75, margin: '6px 0' }}>Loading the security check…</p>}
      {(status === 'blocked' || status === 'error') && (
        <div role="alert" style={{ fontSize: 14, lineHeight: 1.45, padding: '10px 12px', borderRadius: 10,
          background: '#fff4e5', color: '#5c3b00', border: '1px solid #f0c27a', margin: '6px 0' }}>
          <strong>The Cloudflare security check {status === 'blocked' ? "didn't load" : 'hit a problem'}.</strong>{' '}
          This is usually caused by an ad blocker, privacy extension or VPN. Pause it for drhauwaphd.ca,
          then press Try again. You can also open this page in another browser.
          {status === 'error' && errorCode && <> (Cloudflare code {errorCode})</>}
          <div style={{ marginTop: 8 }}>
            <button type="button" onClick={() => setAttempt(n => n + 1)}
              style={{ padding: '6px 14px', borderRadius: 8, border: '1px solid #5c3b00', background: '#fff', color: '#5c3b00', cursor: 'pointer' }}>
              Try again
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export default TurnstileField;
