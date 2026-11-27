import crypto from 'node:crypto';
import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { config } from '../config.js';
import { db } from '../db/index.js';
import { ageWeeks, bracket } from '../lib/age.js';
import { purgeMedia, sniffAudio, sniffVideo, storeEncrypted } from '../lib/media.js';
import { computeTrajectory } from '../lib/trajectory.js';
import { audit, requireAuth } from '../middleware/auth.js';
import { childView, sessionSummary } from './children.js';

const router = Router();
router.use(requireAuth);

// Memory storage: raw media never touches disk unless the caregiver opts in, and then only encrypted.
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: config.maxUploadBytes, files: 2, fields: 10 },
}).fields([{ name: 'video', maxCount: 1 }, { name: 'audio', maxCount: 1 }]);

const item = z.coerce.number().int().min(0).max(2);
const surveySchema = z.object({
  motor: z.array(item).length(2),
  visual: z.array(item).length(2),
  vocal: z.array(item).length(2),
  language: z.enum(['en', 'hi']).optional(),
});

const fieldsSchema = z.object({
  child_id: z.string().uuid(),
  questionnaire: z.string().transform((s, ctx) => {
    try { return JSON.parse(s); } catch { ctx.addIssue({ code: 'custom', message: 'invalid JSON' }); return z.NEVER; }
  }).pipe(surveySchema),
  duration_s: z.coerce.number().min(5).max(90).optional(),
  consent: z.literal('true', { message: 'Recording consent is required for every session.' }),
  retain_media: z.enum(['true', 'false']).default('false'),
  activity: z.string().max(60).optional(),
});

function runUpload(req, res) {
  return new Promise((resolve) => {
    upload(req, res, (err) => {
      if (!err) return resolve(true);
      const tooBig = err.code === 'LIMIT_FILE_SIZE';
      res.status(tooBig ? 413 : 400).json({
        error: tooBig ? 'payload_too_large' : 'bad_upload',
        message: tooBig ? 'Recording is larger than 25 MB. Please record 30-45 seconds.' : err.message,
      });
      return resolve(false);
    });
  });
}

async function callInference({ video, videoType, audio, questionnaire, age, duration, childId }) {
  const fd = new FormData();
  fd.append('video', new Blob([video.buffer]), `session.${videoType}`);
  if (audio) fd.append('audio', new Blob([audio.buffer]), 'session.wav');
  fd.append('questionnaire', JSON.stringify({ motor: questionnaire.motor, visual: questionnaire.visual, vocal: questionnaire.vocal }));
  fd.append('age_weeks', String(age));
  if (duration) fd.append('duration_s', String(duration));
  fd.append('child_id', childId);
  const r = await fetch(`${config.inferenceUrl}/internal/v1/infer`, {
    method: 'POST',
    body: fd,
    headers: { 'X-Internal-Token': config.internalToken },
    signal: AbortSignal.timeout(150_000),
  });
  const body = await r.json().catch(() => ({}));
  return { status: r.status, body };
}

router.post('/upload', async (req, res) => {
  if (!(await runUpload(req, res))) return undefined;
  const parsed = fieldsSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(422).json({
      error: 'validation_failed',
      message: parsed.error.issues[0]?.message || 'Invalid session fields.',
      fields: parsed.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
    });
  }
  const f = parsed.data;
  const child = await db('children').findOne({ _id: f.child_id, caregiver_id: req.user.id });
  if (!child) return res.status(404).json({ error: 'not_found', message: 'Child profile not found.' });

  const video = req.files?.video?.[0];
  const audio = req.files?.audio?.[0];
  if (!video) return res.status(422).json({ error: 'missing_video', message: 'A video recording is required.' });
  const videoType = sniffVideo(video.buffer);
  if (!videoType) return res.status(415).json({ error: 'unsupported_media', message: 'Video must be WebM, MP4 or MOV.' });
  if (audio && !sniffAudio(audio.buffer)) {
    return res.status(415).json({ error: 'unsupported_media', message: 'Audio must be WAV, FLAC or OGG.' });
  }

  // DoS guard (Table 6.2): N uploads / hour / child
  const hourAgo = Date.now() - 3600_000;
  const recent = (await db('sessions').find({ child_id: child._id })).filter((s) => Date.parse(s.recorded_at) > hourAgo && !s.demo);
  if (recent.length >= config.uploadsPerHourPerChild) {
    return res.status(429).json({ error: 'rate_limited', message: 'Too many sessions this hour for this child. Weekly sessions work best.' });
  }

  const now = new Date();
  const age = ageWeeks(child.dob, now, child.gestational_weeks);
  if (age.chronological > 60) {
    return res.status(422).json({ error: 'out_of_scope', message: 'Ankur supports infants up to 12 months.' });
  }

  let inf;
  try {
    inf = await callInference({
      video, videoType, audio, questionnaire: f.questionnaire, age: age.corrected, duration: f.duration_s, childId: child._id,
    });
  } catch (e) {
    return res.status(503).json({ error: 'inference_unavailable', message: 'The analysis service is not reachable. Please try again shortly.', detail: e.message });
  }
  if (inf.status === 422 && inf.body?.error) {
    await audit(req, 'session.rejected', child._id);
    return res.status(422).json({ error: inf.body.error, message: inf.body.message, quality: inf.body.quality });
  }
  if (inf.status !== 200) {
    return res.status(502).json({ error: 'inference_failed', message: 'Analysis failed. Please try recording again.', detail: inf.body?.detail });
  }

  const sessionId = crypto.randomUUID();
  const retain = f.retain_media === 'true';
  if (retain) {
    storeEncrypted(sessionId, 'video', video.buffer);
    if (audio) storeEncrypted(sessionId, 'audio', audio.buffer);
  }
  const r = inf.body;
  const session = {
    _id: sessionId,
    child_id: child._id,
    caregiver_id: req.user.id,
    recorded_at: now.toISOString(),
    age_weeks: age.corrected,
    chronological_age_weeks: age.chronological,
    age_bracket: bracket(age.corrected),
    activity: f.activity ?? null,
    questionnaire: f.questionnaire,
    domain_scores: r.domain_scores,
    explanations: r.explanations,
    quality: r.quality,
    feature_vector_64d: r.feature_vector_64d,
    movement_trace: r.movement_trace,
    timings: r.timings,
    model_version: r.model_version,
    media_retained: retain,
    consent: { recording: true, at: now.toISOString(), version: config.consentVersion },
  };
  await db('sessions').insertOne(session);
  await audit(req, 'session.create', sessionId);

  const all = await db('sessions').find({ child_id: child._id }, { sort: { recorded_at: 1 } });
  const trajectory = computeTrajectory(all, { window: config.slopeWindow, threshold: config.slopeThreshold });
  return res.json({
    session_id: sessionId,
    session,
    scores: r.domain_scores,
    slopes: Object.fromEntries(Object.entries(trajectory.domains).map(([d, v]) => [d, v.latest.beta])),
    status: trajectory.overall,
    trajectory,
    child: childView(child, all),
  });
});

router.delete('/:sessionId/media', async (req, res) => {
  const s = await db('sessions').findOne({ _id: req.params.sessionId, caregiver_id: req.user.id });
  if (!s) return res.status(404).json({ error: 'not_found' });
  const removed = purgeMedia(s._id);
  await db('sessions').updateOne({ _id: s._id }, { media_retained: false });
  await audit(req, 'session.media_purge', s._id);
  res.json({ raw_media_purged: true, files_removed: removed, feature_vector_retained: true });
});

router.delete('/:sessionId', async (req, res) => {
  const s = await db('sessions').findOne({ _id: req.params.sessionId, caregiver_id: req.user.id });
  if (!s) return res.status(404).json({ error: 'not_found' });
  purgeMedia(s._id);
  await db('sessions').deleteMany({ _id: s._id });
  await audit(req, 'session.delete', s._id);
  res.json({ deleted: true });
});

router.get('/recent', async (req, res) => {
  const s = await db('sessions').find({ caregiver_id: req.user.id }, { sort: { recorded_at: -1 }, limit: 20 });
  res.json({ sessions: s.map(sessionSummary) });
});

export default router;
