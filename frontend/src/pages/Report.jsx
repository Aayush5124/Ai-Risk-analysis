import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../api.js';
import { fmtBeta, fmtDate, fmtScore, Spinner, StatusBadge, TrajectoryChart } from '../components.jsx';
import { BRACKET_LABEL, DOMAIN_LABEL, STATUS } from '../content.js';
import { useApp } from '../state.jsx';

/** Printable one-page summary a parent can carry to a PHC / DEIC visit (Section 7.3, Tier-C). */
export default function Report() {
  const { id } = useParams();
  const { t } = useApp();
  const [r, setR] = useState(null);
  const [err, setErr] = useState('');
  useEffect(() => { api(`/children/${id}/report`).then(setR).catch((e) => setErr(e.message)); }, [id]);
  if (err) return <div className="error">{err}</div>;
  if (!r) return <Spinner />;
  const c = r.child; const T = r.trajectory;
  return (
    <>
      <div className="row no-print" style={{ marginBottom: 16 }}>
        <button className="btn primary" onClick={() => window.print()}>🖨 {t('Print / Save as PDF', 'प्रिंट / PDF')}</button>
        <Link className="btn ghost" to={`/children/${id}`}>{t('Back', 'वापस')}</Link>
      </div>
      <article className="report">
        <header>
          <div className="row spread">
            <div>
              <h1 style={{ margin: 0 }}>Developmental surveillance summary</h1>
              <small>Ankur home monitoring · generated {fmtDate(r.generated_at)} · non-diagnostic</small>
            </div>
            <img src="/favicon.svg" alt="" width="44" />
          </div>
        </header>
        <dl className="kv" style={{ marginBottom: 16 }}>
          <dt>Child (alias)</dt><dd>{c.name_alias}{c.demo ? ' — DEMO DATA' : ''}</dd>
          <dt>Date of birth</dt><dd>{c.dob} · gestation {c.gestational_weeks} wk</dd>
          <dt>Age</dt><dd>{c.chronological_age_weeks} wk chronological{c.correction_weeks ? ` · ${c.age_weeks} wk corrected` : ''} · {BRACKET_LABEL[c.age_bracket].en}</dd>
          <dt>Sessions</dt><dd>{T.n_sessions} home sessions{r.sessions[0] ? ` from ${fmtDate(r.sessions[0].recorded_at)} to ${fmtDate(r.sessions.at(-1).recorded_at)}` : ''}</dd>
          <dt>Overall status</dt><dd><StatusBadge status={T.overall === 'ok' ? 'stable' : T.overall} /></dd>
          {c.birth_notes && <><dt>Caregiver notes</dt><dd>{c.birth_notes}</dd></>}
        </dl>

        <table className="data" style={{ marginBottom: 18 }}>
          <thead><tr><th>Domain</th><th>Latest index</th><th>3-session slope β</th><th>Status</th><th>Interpretation</th></tr></thead>
          <tbody>
            {Object.entries(T.domains).map(([d, v]) => (
              <tr key={d}>
                <td>{DOMAIN_LABEL[d].en}</td>
                <td>{fmtScore(v.points.at(-1)?.score)} / 100</td>
                <td>{fmtBeta(v.latest.beta)}</td>
                <td><StatusBadge status={v.latest.status} /></td>
                <td className="small">{STATUS[v.latest.status]?.msgEn}</td>
              </tr>
            ))}
          </tbody>
        </table>

        {T.n_sessions > 0 && <div className="card flat" style={{ marginBottom: 18 }}><TrajectoryChart trajectory={T} height={260} /></div>}

        {r.latest_explanations && (
          <>
            <h3>Most influential measurements (latest session)</h3>
            <div className="grid cols-3" style={{ marginBottom: 18 }}>
              {Object.entries(r.latest_explanations).map(([d, list]) => (
                <div key={d}>
                  <strong>{DOMAIN_LABEL[d].en}</strong>
                  <ul className="small" style={{ paddingLeft: 18, margin: '4px 0' }}>
                    {list.slice(0, 4).map((x) => <li key={x.feature}>{x.label} {x.effect === 'raises' ? '▲' : '▼'} ({Math.round(x.share * 100)}%)</li>)}
                  </ul>
                </div>
              ))}
            </div>
          </>
        )}

        <h3>Session log</h3>
        <table className="data" style={{ marginBottom: 18 }}>
          <thead><tr><th>Date</th><th>Age (wk)</th><th>Motor</th><th>Visual</th><th>Vocal</th><th>Data confidence</th></tr></thead>
          <tbody>{r.sessions.map((s) => (
            <tr key={s.id}><td>{fmtDate(s.recorded_at)}</td><td>{s.age_weeks?.toFixed(1)}</td>
              <td>{fmtScore(s.domain_scores?.motor)}</td><td>{fmtScore(s.domain_scores?.visual)}</td><td>{fmtScore(s.domain_scores?.vocal)}</td>
              <td>{s.confidence ?? '—'}</td></tr>))}
          </tbody>
        </table>

        <h3>Method</h3>
        <p className="small">Each weekly home session (30–45 s webcam video, 16 kHz audio, 6 age-banded caregiver items) is converted into a 64-dimensional feature vector: torso-length-normalised limb kinematics (travel range, bilateral velocity correlation, mean squared jerk), face-mesh gaze stability, pYIN pitch and MFCC acoustics. Age-stratified gradient-boosted models map it to three indices in [0, 100]. {r.method.note}</p>
        <p className="small"><strong>Important:</strong> {r.disclaimer}</p>
        <p className="small muted">Clinician notes: ____________________________________________________________</p>
      </article>
    </>
  );
}
