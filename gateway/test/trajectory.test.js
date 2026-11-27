import assert from 'node:assert/strict';
import { test } from 'node:test';
import { classify, computeTrajectory, olsSlope } from '../src/lib/trajectory.js';

const near = (a, b, eps = 1e-4) => assert.ok(Math.abs(a - b) < eps, `${a} != ${b}`);

test('Table 3.4 worked examples', () => {
  near(olsSlope([12, 13, 14], [0.62, 0.685, 0.75]), 0.065);
  near(olsSlope([26, 27, 28], [0.71, 0.55, 0.72]), 0.005);
  near(olsSlope([16, 17, 18], [0.64, 0.575, 0.5]), -0.07);
  assert.equal(classify(0.065), 'improving');
  assert.equal(classify(0.005), 'stable');
  assert.equal(classify(-0.07), 'declining');
});

const mk = (scores, domain = 'motor', start = 14) => scores.map((s, i) => ({
  _id: `s${i}`,
  age_weeks: start + i,
  recorded_at: new Date(Date.UTC(2026, 0, 1 + 7 * i)).toISOString(),
  domain_scores: { motor: 0.7, visual: 0.7, vocal: 0.7, [domain]: s },
}));

test('baseline until three sessions', () => {
  const t = computeTrajectory(mk([0.6, 0.6]));
  assert.equal(t.domains.motor.latest.status, 'baseline');
  assert.equal(t.domains.motor.latest.sessions_needed, 1);
  assert.equal(t.overall, 'baseline');
});

test('CS-02 sustained decline: watch first, confirmed alert next window', () => {
  const t = computeTrajectory(mk([0.64, 0.58, 0.51]));
  assert.equal(t.domains.motor.latest.status, 'watch');
  const t2 = computeTrajectory(mk([0.64, 0.58, 0.51, 0.45]));
  assert.equal(t2.domains.motor.latest.status, 'alert');
  assert.equal(t2.overall, 'alert');
});

test('CS-03 single-session cold dip never becomes a confirmed alert', () => {
  const series = [0.72, 0.74, 0.75, 0.59, 0.745, 0.765];
  for (let n = 3; n <= series.length; n += 1) {
    const t = computeTrajectory(mk(series.slice(0, n), 'vocal', 27));
    assert.notEqual(t.domains.vocal.latest.status, 'alert', `alert at n=${n}`);
  }
  const t = computeTrajectory(mk(series, 'vocal', 27));
  assert.equal(t.domains.vocal.latest.status, 'improving');
});

test('alert hysteresis: decelerating decline stays an alert, recovery clears it', () => {
  const t = computeTrajectory(mk([0.64, 0.58, 0.51, 0.45, 0.40, 0.36])); // CS-02, last beta -0.045
  assert.equal(t.domains.motor.latest.status, 'alert');
  assert.equal(t.domains.motor.latest.hold, true);
  const r = computeTrajectory(mk([0.64, 0.58, 0.51, 0.45, 0.50, 0.58]));
  assert.notEqual(r.domains.motor.latest.status, 'alert');
});

test('sessions recorded too close together are not sloped', () => {
  const s = mk([0.7, 0.5, 0.3]).map((x, i) => ({ ...x, age_weeks: 14 + i * 0.1 }));
  assert.equal(computeTrajectory(s).domains.motor.latest.status, 'spacing');
});
