import { useEffect, useState } from 'react';
import { useApp } from '../lib/context.jsx';
import { store } from '../lib/store.js';
import { forgetPuter, loadPuter } from '../lib/puter.js';

/** Consent and sign-in state for Puter, remembered per user on this device. */
export function usePuter() {
  const { server, user } = useApp();
  const key = `puter.${user.id}`;
  const [agreed, setAgreed] = useState(() => Boolean(server.puter) && store.get(key, false));
  const [signedIn, setSignedIn] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!agreed) return;
    loadPuter()
      .then((puter) => setSignedIn(puter.auth.isSignedIn()))
      .catch((e) => setError(e.message));
  }, [agreed]);

  return {
    agreed,
    signedIn,
    error,
    ready: agreed && signedIn,
    agree() {
      store.set(key, true);
      setError('');
      setAgreed(true);
    },
    // Called straight from a click, so the browser allows Puter's sign-in window.
    async signIn() {
      setError('');
      try {
        await window.puter.auth.signIn();
        setSignedIn(window.puter.auth.isSignedIn());
      } catch {
        setError('Sign-in was not completed. Allow pop-ups and try again.');
      }
    },
    disconnect() {
      forgetPuter();
      store.set(key, false);
      location.reload(); // the only way to unload Puter's script
    },
  };
}

export function PuterSetup({ puter }) {
  if (puter.ready) {
    return (
      <p className="fineprint">
        Connected to Puter. <button className="btn btn-small" onClick={puter.disconnect}>Disconnect</button>
      </p>
    );
  }
  return (
    <div className="note">
      {!puter.agreed ? (
        <>
          <p>
            <strong>Want open conversation with Claude?</strong> Connect through Puter with no API key. Your questions and a
            summary of your balances, holdings, spending and goals are then sent to Puter and the AI provider, and Puter’s
            script runs inside FinIQ. Puter’s own terms and usage limits apply.
          </p>
          <button className="btn btn-small" onClick={puter.agree}>Agree and continue</button>
        </>
      ) : (
        <>
          <p>One more step: sign in to your Puter account.</p>
          <button className="btn btn-small btn-primary" onClick={puter.signIn}>Sign in to Puter</button>{' '}
          <button className="btn btn-small" onClick={puter.disconnect}>Cancel</button>
        </>
      )}
      {puter.error && <p className="bad" role="alert">{puter.error}</p>}
    </div>
  );
}
