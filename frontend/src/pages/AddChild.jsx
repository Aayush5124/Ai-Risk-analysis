import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api.js';
import { useApp } from '../state.jsx';

export default function AddChild() {
  const { t } = useApp();
  const nav = useNavigate();
  const [f, setF] = useState({ name_alias: '', dob: '', gestational_weeks: 40, sex: 'unspecified', birth_notes: '' });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const today = new Date().toISOString().slice(0, 10);
  const minDob = new Date(Date.now() - 60 * 7 * 864e5).toISOString().slice(0, 10);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true); setErr('');
    try {
      const r = await api('/children', { method: 'POST', body: f });
      nav(`/children/${r.child_id}`, { replace: true });
    } catch (e2) {
      setErr(e2.body?.fields?.map((x) => x.message).join(' · ') || e2.message);
    } finally { setBusy(false); }
  };
  const preterm = Number(f.gestational_weeks) < 37;
  return (
    <div className="card" style={{ maxWidth: 560, margin: '0 auto' }}>
      <h1>{t('Add a child', 'बच्चा जोड़ें')}</h1>
      <p className="muted">{t('Use a nickname — Ankur does not need your child’s real name.', 'उपनाम का उपयोग करें — असली नाम की ज़रूरत नहीं।')}</p>
      <form className="stack" onSubmit={submit}>
        <label className="field"><span>{t('Nickname', 'उपनाम')}</span><input required maxLength={40} value={f.name_alias} onChange={(e) => setF({ ...f, name_alias: e.target.value })} /></label>
        <label className="field"><span>{t('Date of birth', 'जन्म तिथि')}</span><input type="date" required min={minDob} max={today} value={f.dob} onChange={(e) => setF({ ...f, dob: e.target.value })} /></label>
        <label className="field"><span>{t('Weeks of pregnancy at birth (40 = full term)', 'जन्म के समय गर्भावस्था के सप्ताह (40 = पूर्ण अवधि)')}</span>
          <input type="number" min={22} max={44} value={f.gestational_weeks} onChange={(e) => setF({ ...f, gestational_weeks: e.target.value })} /></label>
        {preterm && <div className="notice">🍼 {t(`Born early: Ankur will use corrected age (actual age minus ${40 - Number(f.gestational_weeks)} weeks) so your baby is compared fairly.`, `समय से पहले जन्म: अंकुर संशोधित आयु (${40 - Number(f.gestational_weeks)} सप्ताह घटाकर) का उपयोग करेगा।`)}</div>}
        <label className="field"><span>{t('Sex (optional)', 'लिंग (वैकल्पिक)')}</span>
          <select value={f.sex} onChange={(e) => setF({ ...f, sex: e.target.value })}>
            <option value="unspecified">{t('Prefer not to say', 'नहीं बताना')}</option>
            <option value="female">{t('Female', 'लड़की')}</option>
            <option value="male">{t('Male', 'लड़का')}</option>
          </select></label>
        <label className="field"><span>{t('Birth notes for your doctor (optional)', 'डॉक्टर के लिए जन्म संबंधी नोट (वैकल्पिक)')}</span>
          <textarea rows={3} maxLength={500} value={f.birth_notes} onChange={(e) => setF({ ...f, birth_notes: e.target.value })} /></label>
        {err && <div className="error">{err}</div>}
        <div className="row"><button className="btn primary" disabled={busy}>{t('Save', 'सहेजें')}</button>
          <button type="button" className="btn ghost" onClick={() => nav(-1)}>{t('Cancel', 'रद्द करें')}</button></div>
      </form>
    </div>
  );
}
