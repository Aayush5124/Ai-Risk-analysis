/**
 * Demo cohort: recreates the four six-week case studies of Report Table 5.10 so the
 * dashboard, trajectory engine and clinician report can be explored without recording a
 * real infant. Everything created here is flagged `demo: true` and labelled in the UI.
 */
import crypto from 'node:crypto';
import { Router } from 'express';
import { db } from '../db/index.js';
import { bracket } from '../lib/age.js';
import { audit, requireAuth } from '../middleware/auth.js';

const router = Router();
router.use(requireAuth);

const CASES = [
  { alias: 'Demo CS-01 (Aarav)', startWeek: 4, domain: 'motor', note: 'Typical writhing-phase maturation',
    scores: [0.58, 0.61, 0.65, 0.70, 0.76, 0.82] },
  { alias: 'Demo CS-02 (Meera)', startWeek: 14, domain: 'motor', note: 'Progressive flattening of fidgety movements',
    scores: [0.64, 0.58, 0.51, 0.45, 0.40, 0.36] },
  { alias: 'Demo CS-03 (Kabir)', startWeek: 27, domain: 'vocal', note: 'Week-4 cold/cough dip, then recovery',
    scores: [0.72, 0.74, 0.75, 0.59, 0.745, 0.765] },
  { alias: 'Demo CS-04 (Ishita)', startWeek: 40, domain: 'visual', note: 'Declining joint-attention trajectory',
    scores: [0.69, 0.63, 0.56, 0.49, 0.43, 0.38] },
];

function rng(seed) {
  let s = seed;
  return () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
}

router.post('/seed', async (req, res) => {
  const existing = await db('children').find({ caregiver_id: req.user.id });
  const demoKids = existing.filter((c) => c.demo);
  for (const c of demoKids) {
    await db('sessions').deleteMany({ child_id: c._id });
    await db('children').deleteMany({ _id: c._id });
  }
  const now = Date.now();
  const WEEK = 7 * 864e5;
  const created = [];
  for (const [ci, cs] of CASES.entries()) {
    const rand = rng(ci + 7);
    const lastSession = now - 2 * 864e5;
    const firstSession = lastSession - 5 * WEEK;
    const dob = new Date(firstSession - cs.startWeek * WEEK);
    const child = {
      _id: crypto.randomUUID(), caregiver_id: req.user.id, created_at: new Date(firstSession).toISOString(),
      name_alias: cs.alias, dob: dob.toISOString().slice(0, 10), gestational_weeks: 40, sex: 'unspecified',
      birth_notes: `${cs.note} (synthetic demo profile from report Table 5.10)`, demo: true,
    };
    await db('children').insertOne(child);
    for (let i = 0; i < 6; i += 1) {
      const at = new Date(firstSession + i * WEEK);
      const age = (at - dob) / WEEK;
      const scores = {};
      for (const d of ['motor', 'visual', 'vocal']) {
        scores[d] = d === cs.domain ? cs.scores[i] : Math.round((0.7 + (rand() - 0.5) * 0.06 + i * 0.006) * 1000) / 1000;
      }
      await db('sessions').insertOne({
        _id: crypto.randomUUID(), child_id: child._id, caregiver_id: req.user.id, demo: true,
        recorded_at: at.toISOString(), age_weeks: Math.round(age * 100) / 100,
        chronological_age_weeks: Math.round(age * 100) / 100, age_bracket: bracket(age),
        domain_scores: scores, explanations: null, feature_vector_64d: null, movement_trace: null,
        questionnaire: null, media_retained: false,
        quality: { confidence: { level: 'demo', reasons: ['synthetic demo session'] } },
        model_version: 'demo',
      });
    }
    created.push(child._id);
  }
  await audit(req, 'demo.seed');
  res.status(201).json({ created: created.length, replaced: demoKids.length });
});

router.delete('/', async (req, res) => {
  const kids = (await db('children').find({ caregiver_id: req.user.id })).filter((c) => c.demo);
  for (const c of kids) {
    await db('sessions').deleteMany({ child_id: c._id });
    await db('children').deleteMany({ _id: c._id });
  }
  res.json({ deleted: kids.length });
});

export default router;
