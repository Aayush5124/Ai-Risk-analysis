import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { config } from '../config.js';
import { db } from '../db/index.js';
import { audit, requireAuth, signToken } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';

export const CONSENT_TEXT = `Ankur consent (${config.consentVersion}):
1. Ankur is a developmental SURVEILLANCE aid, not a diagnostic device. It never diagnoses autism, cerebral palsy or any condition.
2. Short videos and audio of my child are analysed into numbers; raw recordings are deleted right after analysis unless I choose to keep them encrypted.
3. Any concern raised by Ankur must be discussed with a qualified pediatrician.
4. I can export or permanently delete my child's data at any time.
5. I am the parent or legal guardian of the children I register.`;

const consentHash = crypto.createHash('sha256').update(CONSENT_TEXT).digest('hex');
const DUMMY_HASH = bcrypt.hashSync(crypto.randomBytes(16).toString('hex'), config.bcryptCost);
const router = Router();
const limiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 30, standardHeaders: true, legacyHeaders: false });

const registerSchema = z.object({
  name: z.string().trim().min(1).max(80),
  email: z.string().trim().toLowerCase().email().max(120),
  password: z.string().min(8).max(128),
  consent_version: z.literal(config.consentVersion),
  language: z.enum(['en', 'hi']).default('en'),
});

const publicUser = (u) => ({ id: u._id, name: u.name, email: u.email, language: u.language, role: u.role });

router.get('/consent', (_req, res) => res.json({ version: config.consentVersion, text: CONSENT_TEXT, sha256: consentHash }));

router.post('/register', limiter, validate(registerSchema), async (req, res) => {
  const { name, email, password, language } = req.body;
  if (await db('users').findOne({ email })) {
    return res.status(409).json({ error: 'exists', message: 'An account with this email already exists.' });
  }
  const now = new Date().toISOString();
  const user = {
    _id: crypto.randomUUID(), name, email, language, role: 'caregiver', created_at: now,
    password_hash: await bcrypt.hash(password, config.bcryptCost),
  };
  await db('users').insertOne(user);
  await db('consent_log').insertOne({
    _id: crypto.randomUUID(), user_id: user._id, kind: 'account', version: config.consentVersion,
    sha256: consentHash, consent_signed_at: now, ip: req.ip,
  });
  req.user = { id: user._id };
  await audit(req, 'register');
  return res.status(201).json({ token: signToken(user), user: publicUser(user) });
});

const loginSchema = z.object({ email: z.string().trim().toLowerCase().email(), password: z.string().min(1) });

router.post('/login', limiter, validate(loginSchema), async (req, res) => {
  const user = await db('users').findOne({ email: req.body.email });
  // constant-ish time: always run bcrypt even for unknown emails
  const ok = await bcrypt.compare(req.body.password, user?.password_hash || DUMMY_HASH);
  if (!user || !ok) return res.status(401).json({ error: 'invalid_credentials', message: 'Email or password is incorrect.' });
  req.user = { id: user._id };
  await audit(req, 'login');
  return res.json({ token: signToken(user), user: publicUser(user), consent_verified: true });
});

router.get('/me', requireAuth, async (req, res) => {
  const user = await db('users').findOne({ _id: req.user.id });
  if (!user) return res.status(401).json({ error: 'unauthorized' });
  return res.json({ user: publicUser(user) });
});

router.patch('/me', requireAuth, validate(z.object({ language: z.enum(['en', 'hi']) })), async (req, res) => {
  await db('users').updateOne({ _id: req.user.id }, { language: req.body.language });
  return res.json({ ok: true });
});

export default router;
