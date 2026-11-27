import 'dotenv/config';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const env = process.env;

export const config = {
  port: Number(env.PORT || 4000),
  nodeEnv: env.NODE_ENV || 'development',
  // Tier 3
  inferenceUrl: env.INFERENCE_URL || 'http://127.0.0.1:8001',
  internalToken: env.INTERNAL_TOKEN || 'dev-internal-token-change-me',
  // Tier 4: MongoDB when MONGO_URI is set, otherwise an embedded JSON file store
  mongoUri: env.MONGO_URI || '',
  mongoDb: env.MONGO_DB || 'ankur',
  dataDir: path.resolve(root, env.DATA_DIR || 'data'),
  // Auth
  jwtSecret: env.JWT_SECRET || 'dev-only-secret-change-me-please-32b',
  jwtTtl: env.JWT_TTL || '2h',
  bcryptCost: Number(env.BCRYPT_COST || 12),
  // Media & abuse limits (Table 6.2)
  maxUploadBytes: 25 * 1024 * 1024,
  uploadsPerHourPerChild: Number(env.UPLOADS_PER_HOUR || 5),
  mediaKeyHex: env.MEDIA_KEY || '', // 64 hex chars; auto-generated into data/ if empty
  corsOrigin: (env.CORS_ORIGIN || 'http://localhost:5173').split(','),
  // Trajectory (Table 3.2)
  slopeWindow: 3,
  slopeThreshold: 0.05,
  consentVersion: env.CONSENT_VERSION || '2026-11-v1',
};

if (config.nodeEnv === 'production') {
  for (const [k, bad] of [['JWT_SECRET', 'dev-only'], ['INTERNAL_TOKEN', 'dev-internal']]) {
    if ((env[k] || '').startsWith(bad) || !env[k]) {
      throw new Error(`${k} must be set to a strong secret in production`);
    }
  }
}
