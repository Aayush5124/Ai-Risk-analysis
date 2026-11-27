import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, getToken } from '../api.js';
import {
  DomainCard, fmtBeta, fmtDate, fmtScore, MovementMap, Spinner, StatusBadge, StatusBanner, TrajectoryChart,
} from '../components.jsx';
import { BRACKET_LABEL, DOMAIN_LABEL } from '../content.js';
import { useApp } from '../state.jsx';

export default function ChildDetail() {
  const { id } = useParams();
  const nav = useNavigate();
  const { lang, t } = useApp();
  const [child, setChild] = useState(null);
  const [traj, setTraj] = useState(null);
  const [latest, setLatest] = useState(null);
  const [err, setErr] = useState('');

  const load = useCallback(async () => {
    try {
      const [c, tr] = await Promise.all([api(`/children/${id}`), api(`/children/${id}/trajectory`)]);
      setChild(c.child);
      setTraj(tr);
      const last = tr.history_sessions.at(-1);
      if (last && !last.demo) setLatest((await api(`/children/${id}/sessions/${last.id}`)).session);
      else setLatest(null);
    } catch (e) { setErr(e.message); }
  }, [id]);
  useEffect(() => { load(); }, [load]);

  const exportJson = async () => {
    const r = await fetch(`/api/v1/children/${id}/export`, { headers: { authorization: `Bearer ${getToken()}` } });
    const url = URL.createObjectURL(await r.blob());
    const a = Object.assign(document.createElement('a'), { href: url, download: `ankur-${child.name_alias}.json` });
    a.click();
    URL.revokeObjectURL(url);
  };
  const remove = async () => {
    if (!window.confirm(t(`Permanently delete ${child.name_alias} and all sessions? This cannot be undone.`, `${child.name_alias} और सभी सत्र स्थायी रूप से मिटाएँ?`))) return;
    await api(`/children/${id}`, { method: 'DELETE' });
    nav('/dashboard', { replace: true });
  };
  const purge = async (sid) => {
    await api(`/sessions/${sid}/media`, { method: 'DELETE' });
    load();
  };

  if (err) return <div className="error">{err}</div>;
  if (!child || !traj) return <Spinner />;
  const T = traj.trajectory;
  const alertDomains = Object.entries(T.domains).filter(([, v]) => v.latest.status === 'alert').map(([d]) => DOMAIN_LABEL[d][lang]);

  return (
    <>
      <div className="section-head" style={{ marginTop: 0 }}>
        <div className="row">
          <div className="avatar" style={{ width: 58, height: 58, fontSize: '1.5rem' }}>{child.name_alias.replace('Demo ', '').slice(0, 1)}</div>
          <div>
            <h1 style={{ margin: 0 }}>{child.name_alias} {child.demo && <span className="badge tone-muted">demo</span>}</h1>
            <small>
              {child.age_weeks} {t('weeks', 'सप्ताह')}{child.correction_weeks ? ` ${t('corrected', 'संशोधित')} (${child.chronological_age_weeks} ${t('actual', 'वास्तविक')})` : ''} · {BRACKET_LABEL[child.age_bracket]?.[lang]}
            </small>
          </div>
        </div>
        <div className="row">
          <Link className="btn primary" to={`/children/${id}/record`}>● {t('New session', 'नया सत्र')}</Link>
          <Link className="btn ghost" to={`/children/${id}/report`}>{t('Doctor report', 'डॉक्टर रिपोर्ट')}</Link>
        </div>
      </div>

      <StatusBanner
        status={T.overall === 'ok' ? 'stable' : T.overall}
        extra={alertDomains.length > 0 && <p className="small" style={{ marginTop: 6 }}>{t('Domains:', 'क्षेत्र:')} {alertDomains.join(', ')}</p>}
      />

      <div className="grid cols-3" style={{ marginTop: 16 }}>
        {Object.entries(T.domains).map(([d, v]) => (
          <DomainCard key={d} domain={d} score={v.points.at(-1)?.score} latest={v.latest} drivers={latest?.explanations?.[d]} />
        ))}
      </div>

      <div className="section-head"><h2>{t('Development trajectory', 'विकास का रुझान')}</h2>
        <small>{t('Triangles = declining window; red outline = confirmed decline', 'त्रिकोण = गिरती खिड़की; लाल किनारा = पुष्ट गिरावट')}</small></div>
      <div className="card">
        {T.n_sessions ? <TrajectoryChart trajectory={T} /> : <p className="muted">{t('No sessions yet. Record the first one to start the baseline.', 'अभी कोई सत्र नहीं।')}</p>}
        {T.next_session_due && <p className="small" style={{ marginTop: 10 }}>{t('Next session suggested from', 'अगला सत्र')} <strong>{fmtDate(T.next_session_due)}</strong></p>}
      </div>

      {latest && (
        <div className="grid cols-2" style={{ marginTop: 16 }}>
          <div className="card">
            <h3>{t('Latest session movement map', 'नवीनतम सत्र की गति')}</h3>
            <MovementMap trace={latest.movement_trace} />
          </div>
          <div className="card">
            <h3>{t('Latest session quality', 'नवीनतम सत्र की गुणवत्ता')}</h3>
            <QualityPanel q={latest.quality} timings={latest.timings} />
          </div>
        </div>
      )}

      <div className="section-head"><h2>{t('Sessions', 'सत्र')}</h2></div>
      <div className="card table-wrap">
        <table className="data">
          <thead><tr><th>{t('Date', 'तारीख')}</th><th>{t('Age (wk)', 'आयु')}</th>
            {Object.keys(DOMAIN_LABEL).map((d) => <th key={d}>{DOMAIN_LABEL[d].icon} {DOMAIN_LABEL[d][lang]}</th>)}
            <th>{t('Data confidence', 'डेटा भरोसा')}</th><th /></tr></thead>
          <tbody>
            {[...traj.history_sessions].reverse().map((s) => {
              const idx = traj.history_sessions.findIndex((x) => x.id === s.id);
              return (
                <tr key={s.id}>
                  <td>{fmtDate(s.recorded_at)}</td>
                  <td>{s.age_weeks?.toFixed(1)}</td>
                  {Object.keys(DOMAIN_LABEL).map((d) => {
                    const p = T.domains[d].points[idx];
                    return <td key={d}>{fmtScore(s.domain_scores?.[d])} {p?.beta != null && <span className="small muted">({fmtBeta(p.beta)})</span>}</td>;
                  })}
                  <td>{s.confidence ? <span className={`badge tone-${{ high: 'good', medium: 'calm', low: 'watch' }[s.confidence] || 'muted'}`}>{s.confidence}</span> : '—'}</td>
                  <td>{s.media_retained && <button className="btn ghost" onClick={() => purge(s.id)}>{t('Delete video', 'वीडियो मिटाएँ')}</button>}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="section-head"><h2>{t('Your data', 'आपका डेटा')}</h2></div>
      <div className="card flat row spread">
        <p className="small" style={{ margin: 0 }}>{t('Download everything stored about this child, or erase it permanently (DPDP Act rights).', 'इस बच्चे का सारा डेटा डाउनलोड करें या स्थायी रूप से मिटाएँ।')}</p>
        <div className="row"><button className="btn ghost" onClick={exportJson}>{t('Export JSON', 'JSON निर्यात')}</button>
          <button className="btn danger" onClick={remove}>{t('Delete child', 'बच्चा मिटाएँ')}</button></div>
      </div>
    </>
  );
}

export function QualityPanel({ q, timings }) {
  const { t } = useApp();
  if (!q) return null;
  const v = q.video || {}; const a = q.audio || {};
  return (
    <>
      {q.confidence && (
        <p><StatusBadge status={{ high: 'improving', medium: 'stable', low: 'watch' }[q.confidence.level] || 'baseline'} />{' '}
          <strong>{t('Data confidence', 'डेटा भरोसा')}: {q.confidence.level}</strong>
          {q.confidence.reasons?.length > 0 && <span className="small"> — {q.confidence.reasons.join(', ')}</span>}</p>
      )}
      <dl className="kv">
        <dt>{t('Frames analysed', 'विश्लेषित फ़्रेम')}</dt><dd>{v.frames_analyzed ?? '—'} @ {v.effective_fps ?? 25} fps · {v.duration_s ?? '—'} s</dd>
        <dt>{t('Hands/feet hidden', 'हाथ/पैर छिपे')}</dt><dd>{v.occlusion_pct ?? '—'}% <span className="muted">({t('limit 30%', 'सीमा 30%')})</span></dd>
        <dt>{t('Lighting', 'रोशनी')}</dt><dd>{v.lighting ?? '—'} {v.mean_brightness != null && <span className="muted">(luma {v.mean_brightness})</span>}</dd>
        <dt>{t('Face visible', 'चेहरा दिखा')}</dt><dd>{v.face_detect_ratio != null ? `${Math.round(v.face_detect_ratio * 100)}%` : '—'}</dd>
        <dt>{t('Vocalization', 'आवाज़')}</dt><dd>{a.vocalization_detected ? `${t('yes', 'हाँ')} · ${a.active_seconds}s · SNR ${a.snr_db} dB` : t('not detected', 'नहीं मिली')}</dd>
        {timings?.total_s != null && <><dt>{t('Analysis time', 'विश्लेषण समय')}</dt><dd>{timings.total_s}s <span className="muted">(vision {timings.vision_s}s · audio {timings.audio_s}s)</span></dd></>}
      </dl>
    </>
  );
}
