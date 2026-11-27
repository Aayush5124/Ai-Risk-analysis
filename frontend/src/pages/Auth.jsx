import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { api } from '../api.js';
import { useApp } from '../state.jsx';

export function Login() {
  const { login, t } = useApp();
  const nav = useNavigate();
  const loc = useLocation();
  const [f, setF] = useState({ email: '', password: '' });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true); setErr('');
    try {
      const r = await api('/auth/login', { method: 'POST', body: f });
      login(r.token, r.user);
      nav(loc.state?.from || '/dashboard', { replace: true });
    } catch (e2) { setErr(e2.message); } finally { setBusy(false); }
  };
  return (
    <div className="card" style={{ maxWidth: 420, margin: '24px auto' }}>
      <h1>{t('Welcome back', 'फिर से स्वागत है')}</h1>
      <form className="stack" onSubmit={submit}>
        <label className="field"><span>Email</span><input type="email" autoComplete="email" required value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></label>
        <label className="field"><span>{t('Password', 'पासवर्ड')}</span><input type="password" autoComplete="current-password" required value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} /></label>
        {err && <div className="error">{err}</div>}
        <button className="btn primary" disabled={busy}>{busy ? '…' : t('Sign in', 'साइन इन')}</button>
        <p className="small">{t('New here?', 'नए हैं?')} <Link to="/register">{t('Create an account', 'खाता बनाएँ')}</Link></p>
      </form>
    </div>
  );
}

export function Register() {
  const { login, lang, t } = useApp();
  const nav = useNavigate();
  const [consent, setConsent] = useState(null);
  const [agree, setAgree] = useState(false);
  const [f, setF] = useState({ name: '', email: '', password: '' });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  // Keep retrying until the gateway is up, so the page recovers on its own once start.ps1 has launched it.
  useEffect(() => {
    let stop = false;
    let timer;
    const load = () => api('/auth/consent')
      .then((c) => { if (!stop) { setConsent(c); setErr(''); } })
      .catch(() => {
        if (stop) return;
        setErr(t('Waiting for the Ankur gateway (port 4000)… Start all services with start.ps1 — this page will connect automatically.',
          'अंकुर गेटवे (पोर्ट 4000) की प्रतीक्षा… start.ps1 से सभी सेवाएँ शुरू करें — यह पेज अपने-आप जुड़ जाएगा।'));
        timer = setTimeout(load, 3000);
      });
    load();
    return () => { stop = true; clearTimeout(timer); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const submit = async (e) => {
    e.preventDefault();
    if (!agree) { setErr(t('Please read and accept the consent statement.', 'कृपया सहमति पढ़ें और स्वीकार करें।')); return; }
    setBusy(true); setErr('');
    try {
      const r = await api('/auth/register', { method: 'POST', body: { ...f, consent_version: consent.version, language: lang } });
      login(r.token, r.user);
      nav('/dashboard', { replace: true });
    } catch (e2) {
      setErr(e2.body?.fields?.map((x) => `${x.path}: ${x.message}`).join(' · ') || e2.message);
    } finally { setBusy(false); }
  };
  return (
    <div className="grid cols-2" style={{ alignItems: 'start', marginTop: 12 }}>
      <div className="card">
        <h1>{t('Create your family account', 'अपना पारिवारिक खाता बनाएँ')}</h1>
        <form className="stack" onSubmit={submit}>
          <label className="field"><span>{t('Your name', 'आपका नाम')}</span><input required maxLength={80} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></label>
          <label className="field"><span>Email</span><input type="email" required autoComplete="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></label>
          <label className="field"><span>{t('Password (8+ characters)', 'पासवर्ड (8+ अक्षर)')}</span><input type="password" minLength={8} required autoComplete="new-password" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} /></label>
          <label className="check"><input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} />
            <span>{t('I have read the consent statement and I am the parent or legal guardian.', 'मैंने सहमति पढ़ ली है और मैं माता-पिता/कानूनी अभिभावक हूँ।')}</span></label>
          {err && <div className="error">{err}</div>}
          <button className="btn primary" disabled={busy || !consent}>{busy ? '…' : t('Create account', 'खाता बनाएँ')}</button>
          <p className="small">{t('Already registered?', 'पहले से पंजीकृत?')} <Link to="/login">{t('Sign in', 'साइन इन')}</Link></p>
        </form>
      </div>
      <div className="card flat">
        <h3>{t('Consent statement', 'सहमति वक्तव्य')} {consent && <span className="badge tone-muted">{consent.version}</span>}</h3>
        <pre style={{ whiteSpace: 'pre-wrap', font: 'inherit', fontSize: '.92rem', margin: 0 }}>{consent?.text || '…'}</pre>
        {consent && <p className="small muted mono" style={{ marginTop: 10 }}>SHA-256 {consent.sha256.slice(0, 16)}… {t('(logged with your account)', '(आपके खाते के साथ दर्ज)')}</p>}
      </div>
    </div>
  );
}
