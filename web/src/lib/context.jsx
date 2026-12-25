import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { api, refreshSession, setSignOutHandler, setToken } from './api.js';
import { store } from './store.js';
import { forgetPuter } from './puter.js';
import { navigate } from './router.jsx';

const AppContext = createContext(null);
export const useApp = () => useContext(AppContext);

const systemDark = () => matchMedia('(prefers-color-scheme: dark)').matches;

export function AppProvider({ children }) {
  const [theme, setTheme] = useState(() => store.get('theme', 'system'));
  const [privacy, setPrivacy] = useState(() => store.get('privacy', false));
  const [user, setUser] = useState(null);
  const [server, setServer] = useState({ demo: false, registration: true, ai: false });
  const [ready, setReady] = useState(false);
  const [toasts, setToasts] = useState([]);
  const [version, setVersion] = useState(0);
  const toastId = useRef(0);

  useEffect(() => {
    const media = matchMedia('(prefers-color-scheme: dark)');
    const apply = () => {
      document.documentElement.dataset.theme = theme === 'system' ? (systemDark() ? 'dark' : 'light') : theme;
    };
    apply();
    store.set('theme', theme);
    media.addEventListener('change', apply);
    return () => media.removeEventListener('change', apply);
  }, [theme]);

  useEffect(() => {
    document.documentElement.dataset.private = privacy;
    store.set('privacy', privacy);
  }, [privacy]);

  const toast = useCallback((message, kind = 'info') => {
    const id = ++toastId.current;
    setToasts((list) => [...list, { id, message, kind }]);
    setTimeout(() => setToasts((list) => list.filter((t) => t.id !== id)), 4500);
  }, []);

  const signOut = useCallback(async () => {
    await api.post('/auth/logout').catch(() => {});
    forgetPuter();
    setToken(null);
    setUser(null);
    try { sessionStorage.clear(); } catch { /* storage unavailable */ }
    navigate('/signin');
  }, []);

  useEffect(() => {
    setSignOutHandler(() => { setUser(null); navigate('/signin'); });
    Promise.all([api.get('/auth/config'), refreshSession()])
      .then(([config, session]) => {
        setServer(config);
        setUser(session.user);
      })
      .catch(() => toast('Cannot reach the server.', 'error'))
      .finally(() => setReady(true));
  }, [toast]);

  const signIn = useCallback((session) => {
    setToken(session.token);
    setUser(session.user);
    navigate('/overview');
  }, []);

  const value = useMemo(() => ({
    theme, setTheme, privacy, setPrivacy, user, setUser, server, ready, signIn, signOut, toast, toasts,
    version, refresh: () => setVersion((v) => v + 1),
  }), [theme, privacy, user, server, ready, signIn, signOut, toast, toasts, version]);

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

/** Loads an API resource and reloads it whenever any data changes. */
export function useResource(path) {
  const { version } = useApp();
  const [state, setState] = useState({ path: null, data: null, error: null });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let live = true;
    api.get(path)
      .then((data) => live && setState({ path, data, error: null }))
      .catch((e) => live && setState({ path, data: null, error: e.message }));
    return () => { live = false; };
  }, [path, version, attempt]);
  // Keep showing old data while the same resource refreshes.
  const fresh = state.path === path ? state : { data: null, error: null };
  return { data: fresh.data, error: fresh.error, retry: () => setAttempt((a) => a + 1) };
}

/** Runs a mutation, reports the outcome and refreshes dependent views. */
export function useAction() {
  const { toast, refresh } = useApp();
  return async (work, success) => {
    try {
      await work();
      refresh();
      if (success) toast(success);
      return true;
    } catch (error) {
      toast(error.message, 'error');
      return false;
    }
  };
}
