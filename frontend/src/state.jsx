import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api, getToken, setToken } from './api.js';

const Ctx = createContext(null);

export function AppProvider({ children }) {
  const [user, setUser] = useState(null);
  const [ready, setReady] = useState(false);
  const [lang, setLangState] = useState(() => {
    try { return localStorage.getItem('ankur.lang') || 'en'; } catch { return 'en'; }
  });

  useEffect(() => {
    const onLogout = () => setUser(null);
    window.addEventListener('ankur:logout', onLogout);
    if (!getToken()) { setReady(true); return () => window.removeEventListener('ankur:logout', onLogout); }
    api('/auth/me').then((r) => {
      setUser(r.user);
      if (r.user.language) setLangState(r.user.language);
    }).catch(() => setToken(null)).finally(() => setReady(true));
    return () => window.removeEventListener('ankur:logout', onLogout);
  }, []);

  const setLang = useCallback((l) => {
    setLangState(l);
    try { localStorage.setItem('ankur.lang', l); } catch { /* ignore */ }
    if (getToken()) api('/auth/me', { method: 'PATCH', body: { language: l } }).catch(() => {});
  }, []);

  const login = useCallback((token, u) => { setToken(token); setUser(u); }, []);
  const logout = useCallback(() => { setToken(null); setUser(null); }, []);

  useEffect(() => { document.documentElement.lang = lang; }, [lang]);

  const value = useMemo(() => ({
    user, ready, lang, setLang, login, logout,
    t: (en, hi) => (lang === 'hi' && hi ? hi : en),
  }), [user, ready, lang, setLang, login, logout]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const useApp = () => useContext(Ctx);
