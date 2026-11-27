/* End-to-end gateway test with a mock Tier-3 service (no Python needed). */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ankur-gw-'));
let mock;
let server;
let base;
let lastInferHeaders;

const WEBM = Buffer.concat([Buffer.from([0x1a, 0x45, 0xdf, 0xa3]), Buffer.alloc(200, 1)]);
const WAV = Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WAVE'), Buffer.alloc(100)]);
const EXE = Buffer.concat([Buffer.from('MZ'), Buffer.alloc(200)]);

before(async () => {
  mock = http.createServer((req, res) => {
    lastInferHeaders = req.headers;
    req.resume();
    req.on('end', () => {
      res.setHeader('content-type', 'application/json');
      if (req.url === '/health') return res.end(JSON.stringify({ models_loaded: true }));
      return res.end(JSON.stringify({
        age_bracket: '3-6M', occlusion_pct: 3.1,
        quality: { video: { occlusion_pct: 3.1 }, audio: { vocalization_detected: true }, confidence: { level: 'high', reasons: [] } },
        feature_vector_64d: { wrist_l_range: 18 }, domain_scores: { motor: 0.71, visual: 0.66, vocal: 0.62 },
        explanations: { motor: [], visual: [], vocal: [] }, movement_trace: { lw: [] }, timings: { total_s: 1 }, model_version: 'test',
      }));
    });
  });
  await new Promise((r) => mock.listen(0, r));
  Object.assign(process.env, {
    DATA_DIR: tmp, BCRYPT_COST: '4', INTERNAL_TOKEN: 'tkn', JWT_SECRET: 'test-secret',
    INFERENCE_URL: `http://127.0.0.1:${mock.address().port}`, UPLOADS_PER_HOUR: '2',
  });
  const { connect } = await import('../src/db/index.js');
  const { createApp } = await import('../src/app.js');
  await connect();
  server = createApp().listen(0);
  base = `http://127.0.0.1:${server.address().port}/api/v1`;
});

after(async () => {
  server?.close();
  mock?.close();
  const { closeDb } = await import('../src/db/index.js');
  await closeDb();
  fs.rmSync(tmp, { recursive: true, force: true });
});

const j = async (method, url, token, body) => {
  const r = await fetch(base + url, {
    method,
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: r.status, body: await r.json() };
};

async function register(email) {
  const consent = await j('GET', '/auth/consent');
  const r = await j('POST', '/auth/register', null, { name: 'Parent', email, password: 'longpassword1', consent_version: consent.body.version });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return r.body.token;
}

function uploadForm(childId, { video = WEBM, consent = 'true' } = {}) {
  const fd = new FormData();
  fd.append('child_id', childId);
  fd.append('questionnaire', JSON.stringify({ motor: [2, 1], visual: [2, 2], vocal: [1, 1] }));
  fd.append('consent', consent);
  fd.append('duration_s', '35');
  fd.append('video', new Blob([video]), 'v.webm');
  fd.append('audio', new Blob([WAV]), 'a.wav');
  return fd;
}

test('auth, child scoping, upload validation, trajectory', async () => {
  assert.equal((await j('GET', '/children')).status, 401); // TC-03

  const a = await register('a@example.com');
  const b = await register('b@example.com');
  assert.equal((await register('c@example.com')) && true, true);
  const dup = await j('POST', '/auth/register', null, { name: 'x', email: 'a@example.com', password: 'longpassword1', consent_version: 'wrong' });
  assert.equal(dup.status, 422); // stale consent version is refused

  const dob = new Date(Date.now() - 16 * 7 * 864e5).toISOString().slice(0, 10);
  const c = await j('POST', '/children', a, { name_alias: 'Baby A', dob, gestational_weeks: 34 });
  assert.equal(c.status, 201);
  assert.equal(c.body.child.correction_weeks, 6); // preterm corrected age
  assert.equal(c.body.age_bracket, '0-3M');
  const id = c.body.child_id;

  // Elevation of privilege: B cannot read A's child
  assert.equal((await j('GET', `/children/${id}`, b)).status, 404);

  const up = (fd, tok = a) => fetch(`${base}/sessions/upload`, { method: 'POST', headers: { authorization: `Bearer ${tok}` }, body: fd });

  let r = await up(uploadForm(id, { video: EXE })); // TC-04 spoofed executable
  assert.equal(r.status, 415);
  r = await up(uploadForm(id, { consent: 'false' }));
  assert.equal(r.status, 422);
  r = await up(uploadForm(id), b);
  assert.equal(r.status, 404);

  r = await up(uploadForm(id));
  const body = await r.json();
  assert.equal(r.status, 200, JSON.stringify(body));
  assert.equal(body.scores.motor, 0.71);
  assert.equal(body.trajectory.domains.motor.latest.status, 'baseline');
  assert.equal(lastInferHeaders['x-internal-token'], 'tkn');
  assert.equal(fs.existsSync(path.join(tmp, 'media')), false); // nothing retained by default

  await up(uploadForm(id));
  r = await up(uploadForm(id)); // UPLOADS_PER_HOUR = 2
  assert.equal(r.status, 429);

  const t = await j('GET', `/children/${id}/trajectory`, a);
  assert.equal(t.status, 200);
  assert.equal(t.body.history_sessions.length, 2);

  const rep = await j('GET', `/children/${id}/report`, a);
  assert.match(rep.body.disclaimer, /non-diagnostic/);

  const del = await j('DELETE', `/children/${id}`, a);
  assert.equal(del.body.sessions_deleted, 2);
});

test('demo cohort reproduces Table 5.10 outcomes', async () => {
  const tok = await register('demo@example.com');
  assert.equal((await j('POST', '/demo/seed', tok)).status, 201);
  const kids = (await j('GET', '/children', tok)).body.children;
  const by = Object.fromEntries(kids.map((k) => [k.name_alias.slice(5, 10), k]));
  assert.equal(by['CS-01'].domain_status.motor.status, 'improving');
  assert.equal(by['CS-02'].domain_status.motor.status, 'alert');
  assert.notEqual(by['CS-03'].domain_status.vocal.status, 'alert');
  assert.equal(by['CS-04'].domain_status.visual.status, 'alert');
});

test('AES-256-GCM media roundtrip and magic bytes', async () => {
  const m = await import('../src/lib/media.js');
  const plain = Buffer.from('infant video bytes');
  const enc = m.encrypt(plain);
  assert.notDeepEqual(enc.subarray(28), plain);
  assert.deepEqual(m.decrypt(enc), plain);
  enc[40] ^= 1;
  assert.throws(() => m.decrypt(enc)); // tamper detected
  assert.equal(m.sniffVideo(WEBM), 'webm');
  assert.equal(m.sniffAudio(WAV), 'wav');
  assert.equal(m.sniffVideo(EXE), null);
});
