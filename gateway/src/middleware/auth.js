import jwt from 'jsonwebtoken';
import { config } from '../config.js';
import { db } from '../db/index.js';

export function signToken(user) {
  return jwt.sign({ sub: user._id, role: user.role || 'caregiver' }, config.jwtSecret, {
    expiresIn: config.jwtTtl,
    algorithm: 'HS256',
    issuer: 'ankur-gateway',
  });
}

export function requireAuth(req, res, next) {
  const h = req.headers.authorization || '';
  const token = h.startsWith('Bearer ') ? h.slice(7) : null;
  if (!token) return res.status(401).json({ error: 'unauthorized', message: 'Please sign in.' });
  try {
    const p = jwt.verify(token, config.jwtSecret, { algorithms: ['HS256'], issuer: 'ankur-gateway' });
    req.user = { id: p.sub, role: p.role };
    return next();
  } catch {
    return res.status(401).json({ error: 'unauthorized', message: 'Session expired. Please sign in again.' });
  }
}

/** Elevation-of-privilege guard (Table 6.2): every child lookup is scoped to the caller. */
export async function loadOwnedChild(req, res, next) {
  const id = req.params.childId || req.body?.child_id;
  const child = id ? await db('children').findOne({ _id: id, caregiver_id: req.user.id }) : null;
  if (!child) return res.status(404).json({ error: 'not_found', message: 'Child profile not found.' });
  req.child = child;
  return next();
}

export async function audit(req, action, target) {
  await db('audit').insertOne({
    _id: crypto.randomUUID(),
    at: new Date().toISOString(),
    user_id: req.user?.id ?? null,
    action,
    target: target ?? null,
    ip: req.ip,
  });
}
