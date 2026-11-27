import {
  CategoryScale, Chart as ChartJS, Filler, Legend, LinearScale, LineElement, PointElement, Tooltip,
} from 'chart.js';
import { useMemo } from 'react';
import { Line } from 'react-chartjs-2';
import { DISCLAIMER, DOMAIN_LABEL, STATUS } from './content.js';
import { useApp } from './state.jsx';

ChartJS.register(LinearScale, CategoryScale, PointElement, LineElement, Tooltip, Legend, Filler);

const cssVar = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

export function StatusBadge({ status }) {
  const { lang } = useApp();
  const s = STATUS[status] || STATUS.baseline;
  return <span className={`badge tone-${s.tone}`}>{lang === 'hi' ? s.hi : s.en}</span>;
}

export function StatusBanner({ status, extra }) {
  const { lang } = useApp();
  const s = STATUS[status];
  if (!s || !(s.msgEn)) return null;
  const icon = { good: '🌱', calm: '✅', watch: '🔎', alert: '🩺', muted: '⏳' }[s.tone];
  return (
    <div className={`banner tone-${s.tone}`} role="status">
      <span className="icon" aria-hidden>{icon}</span>
      <div>
        <strong>{lang === 'hi' ? s.hi : s.en}</strong>
        <p>{lang === 'hi' ? s.msgHi : s.msgEn}</p>
        {extra}
      </div>
    </div>
  );
}

export function Disclaimer({ compact }) {
  const { lang } = useApp();
  return <p className={compact ? 'small muted' : 'notice'}>ⓘ {DISCLAIMER[lang] || DISCLAIMER.en}</p>;
}

export const fmtScore = (s) => (s == null ? '—' : Math.round(s * 100));
export const fmtBeta = (b) => (b == null ? '—' : `${b > 0 ? '+' : ''}${(b * 100).toFixed(1)} / wk`);
export const fmtDate = (iso) => (iso ? new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '—');

export function DomainCard({ domain, score, latest, drivers }) {
  const { lang, t } = useApp();
  const L = DOMAIN_LABEL[domain];
  return (
    <div className="card domain-card" style={{ '--c': `var(--${domain})` }}>
      <div className="row spread">
        <h3 style={{ margin: 0 }}>{L.icon} {lang === 'hi' ? L.hi : L.en}</h3>
        {latest && <StatusBadge status={latest.status} />}
      </div>
      <div className="row" style={{ alignItems: 'baseline', gap: 6, marginTop: 10 }}>
        <span className="score-big">{fmtScore(score)}</span><span className="muted">/ 100</span>
      </div>
      <div className="score-bar"><i style={{ width: `${(score ?? 0) * 100}%` }} /></div>
      {latest && (
        <small>
          {t('Trend (3-session slope)', 'रुझान (3-सत्र ढलान)')}: <strong>{fmtBeta(latest.beta)}</strong>
          {latest.status === 'baseline' && latest.sessions_needed > 0 && ` · ${latest.sessions_needed} ${t('more session(s) needed', 'और सत्र चाहिए')}`}
          {latest.hold && ` · ${t('alert held until trend recovers', 'रुझान सुधरने तक अलर्ट जारी')}`}
        </small>
      )}
      {drivers && drivers.length > 0 && <Drivers drivers={drivers} domain={domain} />}
    </div>
  );
}

export function Drivers({ drivers, domain }) {
  const { t } = useApp();
  return (
    <details style={{ marginTop: 10 }}>
      <summary className="small" style={{ cursor: 'pointer' }}>{t('What influenced this score?', 'इस अंक को किसने प्रभावित किया?')}</summary>
      <ul className="drivers">
        {drivers.map((d) => (
          <li key={d.feature}>
            <span>{d.label}{d.value != null && <span className="muted"> · {Number(d.value).toFixed(2)} {d.unit}</span>}</span>
            <span className={d.effect === 'raises' ? 'up' : 'down'}>{d.effect === 'raises' ? '▲' : '▼'} {Math.round(d.share * 100)}%</span>
            <span className="bar"><i style={{ width: `${Math.max(4, d.share * 100)}%`, background: `var(--${domain})` }} /></span>
          </li>
        ))}
      </ul>
      <p className="small muted" style={{ marginTop: 6 }}>{t('TreeSHAP attributions from the model. Missing values (e.g. face not visible) are handled by the model and may appear as drivers.', 'मॉडल से TreeSHAP योगदान।')}</p>
    </details>
  );
}

/** Privacy-preserving "movement map": wrist & ankle paths in torso units (no image data). */
export function MovementMap({ trace }) {
  const { t } = useApp();
  const paths = useMemo(() => {
    if (!trace) return null;
    const series = { lw: '#2f6fa8', rw: '#6a4fb3', la: '#1f6f5c', ra: '#c06a1b' };
    const all = Object.values(trace).flat().filter(Boolean);
    if (!all.length) return null;
    const xs = all.map((p) => p[0]); const ys = all.map((p) => p[1]);
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    const pad = 0.15; const w = Math.max(x1 - x0, 0.5) + 2 * pad; const h = Math.max(y1 - y0, 0.5) + 2 * pad;
    const sx = (x) => ((x - x0 + pad) / w) * 400; const sy = (y) => ((y - y0 + pad) / h) * 260;
    return Object.entries(series).map(([k, color]) => {
      let d = ''; let pen = false;
      for (const p of trace[k] || []) {
        if (!p) { pen = false; continue; }
        d += `${pen ? 'L' : 'M'}${sx(p[0]).toFixed(1)},${sy(p[1]).toFixed(1)} `;
        pen = true;
      }
      return { k, d, color };
    });
  }, [trace]);
  if (!paths) return null;
  const names = { lw: t('Left wrist', 'बायाँ कलाई'), rw: t('Right wrist', 'दायाँ कलाई'), la: t('Left ankle', 'बायाँ टखना'), ra: t('Right ankle', 'दायाँ टखना') };
  return (
    <div className="trace">
      <svg viewBox="0 0 400 260" role="img" aria-label={t('Movement map of wrists and ankles', 'कलाई व टखनों की गति')}>
        {paths.map((p) => <path key={p.k} d={p.d} fill="none" stroke={p.color} strokeWidth="1.6" strokeLinejoin="round" opacity=".85" />)}
      </svg>
      <div className="row small" style={{ marginTop: 6 }}>
        {paths.map((p) => <span key={p.k}><span style={{ color: p.color }}>●</span> {names[p.k]}</span>)}
      </div>
      <p className="small muted">{t('Paths are in torso-length units, so camera distance does not change them. No video is stored.', 'पथ धड़-लंबाई इकाइयों में हैं; कोई वीडियो संग्रहीत नहीं होता।')}</p>
    </div>
  );
}

export function TrajectoryChart({ trajectory, height = 300 }) {
  const { lang } = useApp();
  const data = useMemo(() => {
    const ds = Object.entries(trajectory.domains).map(([d, v]) => {
      const color = cssVar(`--${d}`) || '#1f6f5c';
      return {
        label: lang === 'hi' ? DOMAIN_LABEL[d].hi : DOMAIN_LABEL[d].en,
        data: v.points.filter((p) => p.score != null).map((p) => ({ x: p.age_weeks, y: Math.round(p.score * 100), beta: p.beta, trend: p.trend, confirmed: p.confirmed })),
        borderColor: color,
        backgroundColor: color,
        tension: 0.25,
        pointRadius: (ctx) => (ctx.raw?.trend === 'declining' ? 6 : 4),
        pointStyle: (ctx) => (ctx.raw?.trend === 'declining' ? 'triangle' : 'circle'),
        pointBorderColor: (ctx) => (ctx.raw?.confirmed ? cssVar('--alert') : color),
        pointBorderWidth: (ctx) => (ctx.raw?.confirmed ? 3 : 1),
      };
    });
    return { datasets: ds };
  }, [trajectory, lang]);
  const ink = cssVar('--ink-2'); const grid = cssVar('--line');
  const options = {
    responsive: true,
    maintainAspectRatio: false,
    interaction: { mode: 'nearest', intersect: false },
    scales: {
      x: { type: 'linear', title: { display: true, text: lang === 'hi' ? 'आयु (सप्ताह)' : 'Age (weeks, corrected)', color: ink }, ticks: { color: ink }, grid: { color: grid } },
      y: { min: 0, max: 100, title: { display: true, text: lang === 'hi' ? 'विकास सूचकांक' : 'Domain index', color: ink }, ticks: { color: ink }, grid: { color: grid } },
    },
    plugins: {
      legend: { labels: { color: ink, usePointStyle: true } },
      tooltip: {
        callbacks: {
          label: (c) => `${c.dataset.label}: ${c.raw.y}${c.raw.beta != null ? `  (β ${fmtBeta(c.raw.beta)})` : ''}`,
        },
      },
    },
  };
  return <div style={{ height }}><Line data={data} options={options} /></div>;
}

export function Spinner({ label }) {
  return <div className="row" style={{ gap: 14 }}><div className="spinner" />{label && <span>{label}</span>}</div>;
}
