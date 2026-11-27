import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import { fmtDate, fmtScore, Spinner, StatusBadge } from '../components.jsx';
import { BRACKET_LABEL, DOMAIN_LABEL } from '../content.js';
import { useApp } from '../state.jsx';

export default function Dashboard() {
  const { user, lang, t } = useApp();
  const [kids, setKids] = useState(null);
  const [health, setHealth] = useState(null);
  const [err, setErr] = useState('');
  const [seeding, setSeeding] = useState(false);

  const load = useCallback(() => api('/children').then((r) => setKids(r.children)).catch((e) => setErr(e.message)), []);
  useEffect(() => {
    load();
    fetch('/api/v1/health').then((r) => r.json()).then(setHealth).catch(() => setHealth({ inference: 'down' }));
  }, [load]);

  const seed = async () => {
    setSeeding(true);
    try { await api('/demo/seed', { method: 'POST' }); await load(); } catch (e) { setErr(e.message); } finally { setSeeding(false); }
  };

  const due = (k) => k.next_session_due && new Date(k.next_session_due) <= new Date();

  return (
    <>
      <div className="section-head" style={{ marginTop: 0 }}>
        <div>
          <h1>{t('Namaste', 'नमस्ते')}, {user?.name?.split(' ')[0]}</h1>
          <p className="muted" style={{ margin: 0 }}>{t('Weekly home sessions build a reliable picture of development.', 'साप्ताहिक सत्रों से विकास की भरोसेमंद तस्वीर बनती है।')}</p>
        </div>
        <div className="row">
          <button className="btn ghost" onClick={seed} disabled={seeding}>{seeding ? '…' : t('Load demo cohort', 'डेमो प्रोफ़ाइल जोड़ें')}</button>
          <Link className="btn primary" to="/children/new">+ {t('Add child', 'बच्चा जोड़ें')}</Link>
        </div>
      </div>

      {health && health.inference !== 'ok' && (
        <div className="banner tone-watch" style={{ marginBottom: 16 }}>
          <span className="icon">⚙️</span>
          <p>{t('The analysis service is', 'विश्लेषण सेवा')} <strong>{health.inference}</strong>. {t('You can browse trends, but new recordings need the Python inference service on port 8001.', 'नई रिकॉर्डिंग के लिए पोर्ट 8001 पर Python सेवा चाहिए।')}</p>
        </div>
      )}
      {err && <div className="error">{err}</div>}
      {!kids && !err && <Spinner />}
      {kids && kids.length === 0 && (
        <div className="card" style={{ textAlign: 'center', padding: 40 }}>
          <div style={{ fontSize: 48 }}>🌱</div>
          <h2>{t('Add your first child', 'पहला बच्चा जोड़ें')}</h2>
          <p className="muted">{t('Or load the four demo case studies from the project report to explore trends right away.', 'या रिपोर्ट के चार डेमो केस देखें।')}</p>
          <div className="row" style={{ justifyContent: 'center' }}>
            <Link className="btn primary" to="/children/new">{t('Add child', 'बच्चा जोड़ें')}</Link>
            <button className="btn ghost" onClick={seed}>{t('Load demo cohort', 'डेमो प्रोफ़ाइल')}</button>
          </div>
        </div>
      )}
      <div className="grid cols-2">
        {kids?.map((k) => (
          <Link key={k.id} to={`/children/${k.id}`} className="card child-card">
            <div className="row spread">
              <div className="row">
                <div className="avatar">{k.name_alias.replace('Demo ', '').slice(0, 1)}</div>
                <div>
                  <h3 style={{ margin: 0 }}>{k.name_alias}</h3>
                  <small>{Math.floor(k.age_weeks)} {t('weeks', 'सप्ताह')}{k.correction_weeks ? ` (${t('corrected', 'संशोधित')})` : ''} · {BRACKET_LABEL[k.age_bracket]?.[lang]}</small>
                </div>
              </div>
              <StatusBadge status={k.status === 'ok' ? 'stable' : k.status} />
            </div>
            <div className="domain-pills">
              {Object.entries(k.domain_status).map(([d, s]) => (
                <span key={d} className="badge tone-muted" title={s.status}>
                  {DOMAIN_LABEL[d].icon} {fmtScore(k.latest_scores?.[d])}
                  {s.status === 'alert' && ' ⚠'}{s.status === 'watch' && ' ·'}
                </span>
              ))}
            </div>
            <p className="small" style={{ margin: '10px 0 0' }}>
              {k.session_count} {t('sessions', 'सत्र')} · {t('last', 'पिछला')} {fmtDate(k.last_session_at)}
              {due(k) && <strong style={{ color: 'var(--brand)' }}> · {t('session due', 'सत्र बाकी')}</strong>}
              {k.demo && <span className="badge tone-muted" style={{ marginLeft: 8 }}>demo</span>}
            </p>
          </Link>
        ))}
      </div>
    </>
  );
}
