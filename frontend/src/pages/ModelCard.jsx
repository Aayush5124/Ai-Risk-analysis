import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { Disclaimer } from '../components.jsx';
import { DOMAIN_LABEL } from '../content.js';
import { useApp } from '../state.jsx';

const PIPELINE = [
  ['1', 'Capture', 'Browser records 30–45 s of 720p/25 fps video and converts audio to 16 kHz mono WAV. Six age-banded questions.'],
  ['2', 'Gate', 'Gateway checks JWT, ownership, magic bytes, 25 MB cap and rate limit. Raw media stays in memory.'],
  ['3', 'Track', 'MediaPipe Pose (33 joints) + Face Mesh (468 + iris). Frames with hidden wrists/ankles (V < 0.5) are flagged; >30 % rejects the session.'],
  ['4', 'Normalise', 'Every joint is expressed in torso lengths from the mid-hip: p̂ = (p − p_hip) / L_torso, so a webcam at 0.5 m or 1.5 m gives the same numbers.'],
  ['5', 'Listen', '80 Hz high-pass → spectral gate from the quietest 15 % of frames → −20 dB activity gate → pYIN F0 (150–700 Hz) + 13 MFCCs.'],
  ['6', 'Score', '64-D vector → age-bracket standardisation → three XGBoost models → indices in [0, 1] with TreeSHAP explanations.'],
  ['7', 'Trend', 'Rolling 3-session OLS slope β. β < −0.05/wk raises “watch”; a second declining window confirms an alert, which holds until β ≥ 0.'],
  ['8', 'Forget', 'Raw video/audio is deleted after extraction unless the caregiver opts to keep it AES-256-GCM encrypted.'],
];

export default function ModelCard() {
  const { user, t } = useApp();
  const [card, setCard] = useState(null);
  const [err, setErr] = useState('');
  useEffect(() => { if (user) api('/model').then(setCard).catch((e) => setErr(e.message)); }, [user]);
  const m = card?.metrics;
  return (
    <>
      <h1>{t('How Ankur works', 'अंकुर कैसे काम करता है')}</h1>
      <p className="muted" style={{ maxWidth: 760 }}>{t('Four tiers: React caregiver app → Node.js gateway → Python AI microservice → MongoDB. Everything below runs on an ordinary quad-core laptop without a GPU.', 'चार परतें: React ऐप → Node.js गेटवे → Python AI सेवा → MongoDB।')}</p>
      <div className="grid cols-2" style={{ marginTop: 12 }}>
        {PIPELINE.map(([n, h, d]) => (
          <div className="card flat tight row" key={n} style={{ alignItems: 'flex-start', flexWrap: 'nowrap' }}>
            <div className="avatar" style={{ width: 36, height: 36, fontSize: '1rem' }}>{n}</div>
            <div><strong>{h}</strong><p className="small" style={{ margin: 0 }}>{d}</p></div>
          </div>
        ))}
      </div>

      <div className="section-head"><h2>{t('Model card', 'मॉडल कार्ड')}</h2></div>
      {!user && <p className="notice">{t('Sign in to see the live validation metrics of the loaded models.', 'मेट्रिक्स देखने के लिए साइन इन करें।')}</p>}
      {err && <div className="error">{err}</div>}
      {m && (
        <div className="stack">
          <div className="banner tone-watch"><span className="icon">⚠️</span><p><strong>{card.meta.data}.</strong> {t('These numbers show the engineering pipeline works end-to-end. Clinical accuracy requires retraining on consented, clinician-labelled infant data (e.g. against Bayley-III / GMA).', 'ये संख्याएँ केवल इंजीनियरिंग पाइपलाइन दिखाती हैं।')}</p></div>
          <div className="grid cols-2">
            <div className="card">
              <h3>{t('Subject-grouped 5-fold CV', 'विषय-समूहित 5-फ़ोल्ड CV')}</h3>
              <p className="small muted">{m.cv} · {card.meta.infants} {t('infants', 'शिशु')} · {card.meta.sessions} {t('sessions', 'सत्र')}</p>
              <table className="data"><thead><tr><th>Domain</th><th>MAE</th><th>RMSE</th><th>R²</th></tr></thead>
                <tbody>{Object.entries(m.overall).map(([d, v]) => <tr key={d}><td>{DOMAIN_LABEL[d].icon} {DOMAIN_LABEL[d].en}</td><td>{v.mae}</td><td>{v.rmse}</td><td>{v.r2}</td></tr>)}</tbody></table>
            </div>
            <div className="card">
              <h3>{t('Ablation: does fusion help?', 'क्या संयोजन मदद करता है?')}</h3>
              {Object.keys(m.ablation || {}).length ? (
                <table className="data"><thead><tr><th>Features</th><th>Dims</th><th>MAE</th><th>R²</th></tr></thead>
                  <tbody>{Object.entries(m.ablation).map(([k, v]) => (
                    <tr key={k}><td>{k.replaceAll('_', ' ')}</td><td>{v.dims}</td><td>{v.mae}</td>
                      <td><div className="row" style={{ gap: 6, flexWrap: 'nowrap' }}><div className="meter" style={{ width: 70 }}><i style={{ width: `${Math.max(0, v.r2) * 100}%`, background: 'var(--brand)' }} /></div>{v.r2}</div></td></tr>))}
                  </tbody></table>
              ) : <p className="small muted">Run <code>python -m training.train</code> (without --quick) to compute the ablation.</p>}
            </div>
          </div>
          <div className="card">
            <h3>{t('Alert rules on rolling windows', 'अलर्ट नियम')}</h3>
            <p className="small muted">{t('Ground truth = latent trend declines faster than 0.05/week (transient dips excluded).', 'सत्य = छिपा रुझान 0.05/सप्ताह से तेज़ गिरता है।')}</p>
            <table className="data"><thead><tr><th>Rule</th><th>False-alarm rate</th><th>Sensitivity</th><th>Windows</th></tr></thead>
              <tbody>{Object.entries(m.trajectory_alerts).map(([k, v]) => (
                <tr key={k}><td>{{ single_drop: 'Single-session drop > 0.10', ols: '3-session OLS β < −0.05', ols_confirmed: 'OLS + confirmation (Ankur)' }[k] || k}</td>
                  <td>{(v.false_alarm_rate * 100).toFixed(1)}%</td><td>{(v.sensitivity * 100).toFixed(1)}%</td><td>{v.windows}</td></tr>))}
              </tbody></table>
            <p className="small" style={{ marginTop: 8 }}>{t('Confirmation trades some sensitivity (and one week of delay) for far fewer false alarms — the right trade-off for a parent-facing screening tool, as alerts persist once confirmed.', 'पुष्टि से झूठे अलार्म बहुत कम होते हैं।')}</p>
          </div>
          <p className="small muted mono">model v{card.meta.version} · trained {card.meta.trained_at} · XGBoost {JSON.stringify(card.meta.params)}</p>
        </div>
      )}
      <div style={{ marginTop: 20 }}><Disclaimer /></div>
    </>
  );
}
