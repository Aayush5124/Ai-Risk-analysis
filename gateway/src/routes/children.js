import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { config } from '../config.js';
import { db } from '../db/index.js';
import { ageWeeks, bracket } from '../lib/age.js';
import { purgeMedia } from '../lib/media.js';
import { computeTrajectory } from '../lib/trajectory.js';
import { audit, loadOwnedChild, requireAuth } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';

const router = Router();
router.use(requireAuth);

const childSchema = z.object({
  name_alias: z.string().trim().min(1).max(40),
  dob: z.string().refine((s) => !Number.isNaN(Date.parse(s)), 'invalid date'),
  gestational_weeks: z.coerce.number().int().min(22).max(44).default(40),
  sex: z.enum(['female', 'male', 'unspecified']).default('unspecified'),
  birth_notes: z.string().trim().max(500).optional().default(''),
}).refine((c) => {
  const w = ageWeeks(c.dob).chronological;
  return w >= 0 && w <= 60;
}, { message: 'Ankur supports infants from birth to about 12 months.', path: ['dob'] });

export function childView(c, sessions = []) {
  const age = ageWeeks(c.dob, new Date(), c.gestational_weeks);
  const traj = computeTrajectory(sessions, { window: config.slopeWindow, threshold: config.slopeThreshold });
  const last = sessions.length ? [...sessions].sort((a, b) => (a.recorded_at < b.recorded_at ? 1 : -1))[0] : null;
  return {
    id: c._id,
    name_alias: c.name_alias,
    dob: c.dob,
    sex: c.sex,
    gestational_weeks: c.gestational_weeks,
    birth_notes: c.birth_notes,
    demo: Boolean(c.demo),
    age_weeks: age.corrected,
    chronological_age_weeks: age.chronological,
    correction_weeks: age.correction_weeks,
    age_bracket: bracket(age.corrected),
    session_count: sessions.length,
    last_session_at: last?.recorded_at ?? null,
    latest_scores: last?.domain_scores ?? null,
    status: traj.overall,
    domain_status: Object.fromEntries(Object.entries(traj.domains).map(([d, v]) => [d, v.latest])),
    next_session_due: traj.next_session_due,
    created_at: c.created_at,
  };
}

router.get('/', async (req, res) => {
  const kids = await db('children').find({ caregiver_id: req.user.id }, { sort: { created_at: 1 } });
  const out = await Promise.all(kids.map(async (c) => childView(c, await db('sessions').find({ child_id: c._id }))));
  res.json({ children: out });
});

router.post('/', validate(childSchema), async (req, res) => {
  const child = { _id: crypto.randomUUID(), caregiver_id: req.user.id, created_at: new Date().toISOString(), ...req.body };
  await db('children').insertOne(child);
  await audit(req, 'child.create', child._id);
  const v = childView(child);
  res.status(201).json({ child: v, child_id: v.id, chronological_age_weeks: v.chronological_age_weeks, age_bracket: v.age_bracket });
});

router.get('/:childId', loadOwnedChild, async (req, res) => {
  const sessions = await db('sessions').find({ child_id: req.child._id });
  res.json({ child: childView(req.child, sessions) });
});

router.get('/:childId/trajectory', loadOwnedChild, async (req, res) => {
  const sessions = await db('sessions').find({ child_id: req.child._id }, { sort: { recorded_at: 1 } });
  const traj = computeTrajectory(sessions, { window: config.slopeWindow, threshold: config.slopeThreshold });
  res.json({
    trajectory: traj,
    history_sessions: sessions.map(sessionSummary),
    rolling_slopes_beta: Object.fromEntries(Object.entries(traj.domains).map(([d, v]) => [d, v.latest.beta])),
    alert_flags: Object.fromEntries(Object.entries(traj.domains).map(([d, v]) => [d, v.latest.status === 'alert'])),
  });
});

router.get('/:childId/sessions/:sessionId', loadOwnedChild, async (req, res) => {
  const s = await db('sessions').findOne({ _id: req.params.sessionId, child_id: req.child._id });
  if (!s) return res.status(404).json({ error: 'not_found' });
  res.json({ session: s });
});

/** Clinician-facing report payload (rendered as a printable page by the SPA). */
router.get('/:childId/report', loadOwnedChild, async (req, res) => {
  const sessions = await db('sessions').find({ child_id: req.child._id }, { sort: { recorded_at: 1 } });
  const traj = computeTrajectory(sessions, { window: config.slopeWindow, threshold: config.slopeThreshold });
  await audit(req, 'report.view', req.child._id);
  res.json({
    generated_at: new Date().toISOString(),
    child: childView(req.child, sessions),
    trajectory: traj,
    sessions: sessions.map(sessionSummary),
    latest_explanations: sessions.at(-1)?.explanations ?? null,
    method: {
      window: config.slopeWindow,
      threshold: config.slopeThreshold,
      note: 'Rolling 3-session OLS slope of model-estimated domain indices (score units/week). '
        + 'A decline is reported as "watch" first and as an alert only when two consecutive windows decline.',
    },
    disclaimer: 'Ankur is a non-diagnostic developmental surveillance aid. Scores are screening signals from '
      + 'prototype models and are not clinically validated. They do not diagnose any condition. Please '
      + 'interpret alongside a formal developmental assessment.',
  });
});

/** DPDP-style data portability: everything we hold about this child, as JSON. */
router.get('/:childId/export', loadOwnedChild, async (req, res) => {
  const sessions = await db('sessions').find({ child_id: req.child._id }, { sort: { recorded_at: 1 } });
  await audit(req, 'child.export', req.child._id);
  res.setHeader('Content-Disposition', `attachment; filename="ankur-${req.child.name_alias}-export.json"`);
  res.json({ exported_at: new Date().toISOString(), child: req.child, sessions });
});

/** Right to erasure: child profile, sessions and any retained encrypted media. */
router.delete('/:childId', loadOwnedChild, async (req, res) => {
  const sessions = await db('sessions').find({ child_id: req.child._id });
  sessions.forEach((s) => purgeMedia(s._id));
  await db('sessions').deleteMany({ child_id: req.child._id });
  await db('children').deleteMany({ _id: req.child._id });
  await audit(req, 'child.delete', req.child._id);
  res.json({ deleted: true, sessions_deleted: sessions.length });
});

export function sessionSummary(s) {
  return {
    id: s._id,
    recorded_at: s.recorded_at,
    age_weeks: s.age_weeks,
    age_bracket: s.age_bracket,
    domain_scores: s.domain_scores,
    confidence: s.quality?.confidence?.level ?? null,
    occlusion_pct: s.quality?.video?.occlusion_pct ?? null,
    media_retained: Boolean(s.media_retained),
    demo: Boolean(s.demo),
  };
}

export default router;
