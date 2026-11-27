/**
 * Longitudinal trajectory engine (Report Section 3.7, Eq. 3.13, Table 3.2).
 *
 * beta_d = sum (tau_j - tau_bar)(S_j - S_bar) / sum (tau_j - tau_bar)^2  over the k = 3 most
 * recent sessions, in score units per week.
 *
 * Extension beyond the report: a declining window is first reported as "watch" (amber,
 * re-record soon) and only becomes a *confirmed* "declining" alert when the previous window
 * also declined. A single bad session therefore can never by itself produce a referral
 * prompt, while a genuine multi-week decline is still flagged one session later.
 *
 * Hysteresis: once confirmed, an alert stays on while the slope remains negative and clears
 * only when beta >= 0. Without this, a decline that merely decelerates (e.g. report CS-02,
 * week 6: beta = -0.045 after falling from 0.64 to 0.36) would flip to "stable" - exactly the
 * false-reassurance hazard of Section 6.2.
 */
export const DOMAINS = ['motor', 'visual', 'vocal'];

export function olsSlope(tau, s) {
  const n = tau.length;
  if (n < 2) return 0;
  const tb = tau.reduce((a, b) => a + b, 0) / n;
  const sb = s.reduce((a, b) => a + b, 0) / n;
  let num = 0;
  let den = 0;
  for (let j = 0; j < n; j += 1) {
    num += (tau[j] - tb) * (s[j] - sb);
    den += (tau[j] - tb) ** 2;
  }
  return den > 0 ? num / den : 0;
}

export function classify(beta, threshold = 0.05) {
  if (beta > threshold) return 'improving';
  if (beta < -threshold) return 'declining';
  return 'stable';
}

/**
 * @param sessions array of {age_weeks, recorded_at, domain_scores:{motor,visual,vocal}}
 * @returns per-domain series + latest status
 */
export function computeTrajectory(sessions, { window = 3, threshold = 0.05, minSpanWeeks = 0.9 } = {}) {
  const ordered = [...sessions].sort((a, b) => (a.recorded_at < b.recorded_at ? -1 : 1));
  const domains = {};
  for (const d of DOMAINS) {
    const points = [];
    let prevDeclining = false;
    let latched = false;
    ordered.forEach((s, i) => {
      const p = { session_id: s._id, age_weeks: s.age_weeks, recorded_at: s.recorded_at, score: s.domain_scores?.[d] ?? null };
      if (i >= window - 1) {
        const w = ordered.slice(i - window + 1, i + 1).filter((x) => x.domain_scores?.[d] != null);
        const tau = w.map((x) => x.age_weeks);
        const span = Math.max(...tau) - Math.min(...tau);
        if (w.length === window && span >= minSpanWeeks) {
          const beta = olsSlope(tau, w.map((x) => x.domain_scores[d]));
          const trend = classify(beta, threshold);
          const declining = trend === 'declining';
          p.beta = Math.round(beta * 10000) / 10000;
          p.trend = trend;
          p.confirmed = declining && (prevDeclining || latched);
          if (p.confirmed) latched = true;
          else if (latched && beta < 0) p.alert_hold = true; // still falling, just more slowly
          else if (beta >= 0) latched = false;
          prevDeclining = declining;
        } else if (w.length === window) {
          p.trend = 'spacing';
        }
      }
      points.push(p);
    });
    const last = points[points.length - 1];
    domains[d] = { points, latest: summarize(last, points.length, window) };
  }
  const statuses = DOMAINS.map((d) => domains[d].latest.status);
  return {
    window,
    threshold,
    n_sessions: ordered.length,
    domains,
    overall: statuses.includes('alert') ? 'alert' : statuses.includes('watch') ? 'watch'
      : statuses.every((s) => s === 'baseline') ? 'baseline' : 'ok',
    next_session_due: ordered.length
      ? new Date(new Date(ordered.at(-1).recorded_at).getTime() + 7 * 864e5).toISOString()
      : null,
  };
}

function summarize(last, n, window) {
  if (!last || n < window || !last.trend) {
    return { status: 'baseline', sessions_needed: Math.max(0, window - n), beta: null };
  }
  if (last.trend === 'spacing') return { status: 'spacing', beta: null };
  if (last.alert_hold) return { status: 'alert', beta: last.beta, confirmed: true, hold: true };
  if (last.trend === 'declining') {
    return { status: last.confirmed ? 'alert' : 'watch', beta: last.beta, confirmed: last.confirmed };
  }
  return { status: last.trend, beta: last.beta };
}
