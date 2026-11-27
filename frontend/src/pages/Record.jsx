import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, uploadSession } from '../api.js';
import { Disclaimer, DomainCard, MovementMap, Spinner, StatusBanner } from '../components.jsx';
import { ACTIVITIES, ANSWERS, BRACKET_LABEL, QUESTIONS } from '../content.js';
import {
  frameBrightness, pickAudioMime, pickVideoMime, startLevelMeter, toWav16k, videoDuration,
} from '../media.js';
import { useApp } from '../state.jsx';
import { QualityPanel } from './ChildDetail.jsx';

const MIN_S = 30;
const TARGET_S = 35;
const MAX_S = 45;
const STEPS = ['consent', 'setup', 'record', 'questions', 'analyse', 'result'];

export default function Record() {
  const { id } = useParams();
  const { lang, t } = useApp();
  const [child, setChild] = useState(null);
  const [step, setStep] = useState('consent');
  const [consent, setConsent] = useState({ record: false, notDiag: false, retain: false });
  const [clip, setClip] = useState(null); // {video: Blob, audio: Blob|null, duration, name}
  const [answers, setAnswers] = useState({});
  const [progress, setProgress] = useState(0);
  const [result, setResult] = useState(null);
  const [err, setErr] = useState(null);

  useEffect(() => { api(`/children/${id}`).then((r) => setChild(r.child)).catch((e) => setErr({ message: e.message })); }, [id]);
  if (!child) return err ? <div className="error">{err.message}</div> : <Spinner />;
  const bracket = child.age_bracket;
  const qs = QUESTIONS[bracket];

  const submit = async () => {
    setStep('analyse'); setErr(null); setProgress(0);
    const q = { motor: [], visual: [], vocal: [], language: lang };
    qs.forEach((it) => q[it.domain].push(answers[it.id]));
    const fd = new FormData();
    fd.append('child_id', id);
    fd.append('questionnaire', JSON.stringify(q));
    if (clip.duration) fd.append('duration_s', String(Math.round(clip.duration * 100) / 100));
    fd.append('consent', 'true');
    fd.append('retain_media', String(consent.retain));
    fd.append('activity', bracket);
    fd.append('video', clip.video, clip.name);
    if (clip.audio) fd.append('audio', clip.audio, 'session.wav');
    try {
      const r = await uploadSession(fd, setProgress);
      setResult(r);
      setStep('result');
    } catch (e) {
      setErr({ message: e.message, code: e.body?.error, quality: e.body?.quality });
      setStep('analyse');
    }
  };

  const idx = STEPS.indexOf(step);
  const labels = [t('Consent', 'सहमति'), t('Set up', 'तैयारी'), t('Record', 'रिकॉर्ड'), t('Questions', 'प्रश्न'), t('Analyse', 'विश्लेषण'), t('Results', 'परिणाम')];
  return (
    <>
      <div className="row spread">
        <div>
          <h1 style={{ marginBottom: 2 }}>{t('Session for', 'सत्र')} {child.name_alias}</h1>
          <small>{BRACKET_LABEL[bracket][lang]}</small>
        </div>
        <Link className="btn ghost" to={`/children/${id}`}>{t('Back', 'वापस')}</Link>
      </div>
      <div className="steps">{labels.map((l, i) => <span key={l} className={i === idx ? 'on' : i < idx ? 'done' : ''}>{i + 1}. {l}</span>)}</div>

      {step === 'consent' && (
        <div className="card stack" style={{ maxWidth: 680 }}>
          <h2>{t('Before we start', 'शुरू करने से पहले')}</h2>
          <label className="check"><input type="checkbox" checked={consent.record} onChange={(e) => setConsent({ ...consent, record: e.target.checked })} />
            <span>{t('I agree to record a short video and audio of my child for this session. The camera stays off until I tap Start.', 'मैं इस सत्र के लिए बच्चे का छोटा वीडियो व आवाज़ रिकॉर्ड करने की सहमति देता/देती हूँ।')}</span></label>
          <label className="check"><input type="checkbox" checked={consent.notDiag} onChange={(e) => setConsent({ ...consent, notDiag: e.target.checked })} />
            <span>{t('I understand Ankur gives screening trends, not a diagnosis.', 'मैं समझता/समझती हूँ कि अंकुर निदान नहीं, केवल रुझान देता है।')}</span></label>
          <label className="check"><input type="checkbox" checked={consent.retain} onChange={(e) => setConsent({ ...consent, retain: e.target.checked })} />
            <span>{t('Optional: keep this recording encrypted (AES-256) so a doctor can review it later. If unticked, the recording is deleted right after analysis.', 'वैकल्पिक: डॉक्टर के लिए रिकॉर्डिंग एन्क्रिप्ट करके रखें। न चुनने पर विश्लेषण के तुरंत बाद मिटा दी जाएगी।')}</span></label>
          <button className="btn primary" disabled={!consent.record || !consent.notDiag} onClick={() => setStep('setup')}>{t('Continue', 'आगे बढ़ें')}</button>
        </div>
      )}

      {(step === 'setup' || step === 'record') && (
        <Capture bracket={bracket} recording={step === 'record'} onStart={() => setStep('record')}
          onDone={(c) => { setClip(c); setStep('questions'); }} onCancel={() => setStep('setup')} />
      )}

      {step === 'questions' && (
        <div className="card" style={{ maxWidth: 760 }}>
          <h2>{t('Six quick questions', 'छह छोटे प्रश्न')}</h2>
          <p className="muted">{t('Think about the past week, not just today.', 'केवल आज नहीं, पिछले पूरे हफ़्ते के बारे में सोचें।')}</p>
          {qs.map((it, i) => (
            <div className="q-item" key={it.id}>
              <div><strong>{i + 1}.</strong> {lang === 'hi' ? it.hi : it.en}</div>
              <div className="seg" role="radiogroup">
                {ANSWERS.map((a) => (
                  <button key={a.v} type="button" role="radio" aria-checked={answers[it.id] === a.v}
                    className={answers[it.id] === a.v ? 'on' : ''} onClick={() => setAnswers({ ...answers, [it.id]: a.v })}>
                    {lang === 'hi' ? a.hi : a.en}
                  </button>
                ))}
              </div>
            </div>
          ))}
          <div className="row" style={{ marginTop: 16 }}>
            <button className="btn primary" disabled={qs.some((q) => answers[q.id] == null)} onClick={submit}>{t('Analyse session', 'सत्र का विश्लेषण करें')}</button>
            <button className="btn ghost" onClick={() => setStep('setup')}>{t('Re-record', 'दोबारा रिकॉर्ड')}</button>
            <small>{clip && `${clip.name} · ${(clip.video.size / 1048576).toFixed(1)} MB${clip.audio ? ' + WAV 16 kHz' : ` · ${t('no audio', 'ऑडियो नहीं')}`}`}</small>
          </div>
        </div>
      )}

      {step === 'analyse' && (
        <div className="card stack" style={{ maxWidth: 680 }}>
          {!err ? (
            <>
              <Spinner label={progress < 1 ? `${t('Uploading securely', 'सुरक्षित अपलोड')} ${Math.round(progress * 100)}%` : t('Analysing pose, face and voice… usually under 15 seconds', 'मुद्रा, चेहरे और आवाज़ का विश्लेषण…')} />
              <div className="progress"><i style={{ width: `${Math.max(5, progress * 100)}%` }} /></div>
            </>
          ) : (
            <>
              <h2>{err.code === 'occluded' ? t('Let’s try that again', 'फिर से कोशिश करें') : t('Something went wrong', 'कुछ गड़बड़ हुई')}</h2>
              <div className={err.code === 'occluded' ? 'banner tone-watch' : 'error'}><p>{err.message}</p></div>
              {err.quality && <QualityPanel q={{ video: err.quality }} />}
              <div className="row">
                <button className="btn primary" onClick={() => { setErr(null); setStep('setup'); }}>{t('Record again', 'फिर से रिकॉर्ड करें')}</button>
                {err.code !== 'occluded' && <button className="btn ghost" onClick={submit}>{t('Retry upload', 'फिर अपलोड करें')}</button>}
              </div>
            </>
          )}
        </div>
      )}

      {step === 'result' && result && <Result r={result} childId={id} />}
    </>
  );
}

function Capture({ bracket, recording, onStart, onDone, onCancel }) {
  const { lang, t } = useApp();
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const streamRef = useRef(null);
  const recRef = useRef({});
  const [camErr, setCamErr] = useState('');
  const [bright, setBright] = useState(null);
  const [noise, setNoise] = useState(null);
  const [count, setCount] = useState(0);
  const [elapsed, setElapsed] = useState(0);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let stopMeter = () => {};
    let briId;
    navigator.mediaDevices?.getUserMedia({
      video: { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 25, max: 30 } },
      audio: { channelCount: 1, echoCancellation: false, noiseSuppression: false, autoGainControl: false },
    }).then((s) => {
      streamRef.current = s;
      if (videoRef.current) { videoRef.current.srcObject = s; videoRef.current.play().catch(() => {}); }
      stopMeter = startLevelMeter(s, (db) => setNoise((p) => (p == null ? db : p * 0.8 + db * 0.2)));
      briId = setInterval(() => setBright(frameBrightness(videoRef.current, canvasRef.current)), 400);
    }).catch((e) => setCamErr(e.name === 'NotAllowedError'
      ? t('Camera/microphone permission was denied. Allow access in the browser address bar, or upload a video file instead.', 'कैमरा/माइक अनुमति नहीं मिली।')
      : `${t('Camera not available', 'कैमरा उपलब्ध नहीं')}: ${e.message}`));
    if (!navigator.mediaDevices) setCamErr(t('This browser cannot access the camera (needs HTTPS or localhost).', 'यह ब्राउज़र कैमरा नहीं खोल सकता।'));
    return () => {
      stopMeter(); clearInterval(briId);
      clearInterval(recRef.current.tick);
      streamRef.current?.getTracks().forEach((tr) => tr.stop());
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const begin = () => {
    onStart();
    setCount(3);
    let c = 3;
    const id = setInterval(() => {
      c -= 1; setCount(c);
      if (c === 0) { clearInterval(id); startRecording(); }
    }, 1000);
  };

  const startRecording = () => {
    const s = streamRef.current;
    const vRec = new MediaRecorder(new MediaStream(s.getVideoTracks()), { mimeType: pickVideoMime() || undefined, videoBitsPerSecond: 2_000_000 });
    const aTracks = s.getAudioTracks();
    const aRec = aTracks.length ? new MediaRecorder(new MediaStream(aTracks), { mimeType: pickAudioMime() || undefined }) : null;
    const vChunks = []; const aChunks = [];
    vRec.ondataavailable = (e) => e.data.size && vChunks.push(e.data);
    if (aRec) aRec.ondataavailable = (e) => e.data.size && aChunks.push(e.data);
    const t0 = performance.now();
    recRef.current = { vRec, aRec, vChunks, aChunks, t0 };
    vRec.start(1000); aRec?.start(1000);
    recRef.current.tick = setInterval(() => {
      const el = (performance.now() - t0) / 1000;
      setElapsed(el);
      if (el >= MAX_S) finish();
    }, 200);
  };

  const finish = async () => {
    const r = recRef.current;
    if (!r.vRec || r.finishing) return;
    r.finishing = true;
    clearInterval(r.tick);
    setBusy(true);
    const duration = (performance.now() - r.t0) / 1000;
    const stopped = (rec) => new Promise((res) => { if (!rec || rec.state === 'inactive') res(); else { rec.onstop = res; rec.stop(); } });
    await Promise.all([stopped(r.vRec), stopped(r.aRec)]);
    const type = r.vRec.mimeType || 'video/webm';
    const video = new Blob(r.vChunks, { type });
    let audio = null;
    if (r.aChunks.length) {
      try { audio = await toWav16k(new Blob(r.aChunks, { type: r.aRec.mimeType })); } catch { audio = null; }
    }
    setBusy(false);
    onDone({ video, audio, duration, name: type.includes('mp4') ? 'session.mp4' : 'session.webm' });
  };

  const cancel = () => {
    const r = recRef.current;
    clearInterval(r.tick);
    r.finishing = true;
    try { r.vRec?.stop(); r.aRec?.stop(); } catch { /* ignore */ }
    recRef.current = {};
    setElapsed(0);
    onCancel();
  };

  const onFile = async (e) => {
    const f = e.target.files?.[0];
    if (!f) return;
    setBusy(true);
    const duration = await videoDuration(f);
    let audio = null;
    try { audio = await toWav16k(f); } catch { audio = null; }
    setBusy(false);
    onDone({ video: f, audio, duration, name: f.name.toLowerCase().endsWith('.mp4') ? 'session.mp4' : f.name });
  };

  const light = bright == null ? null : bright < 55 ? ['alert', '🌑', t('Too dark — turn on a light or open curtains', 'बहुत अंधेरा — रोशनी बढ़ाएँ')]
    : bright < 85 ? ['watch', '🌥️', t('A bit dim — more light will help', 'थोड़ा मंद — और रोशनी मदद करेगी')]
      : bright > 215 ? ['watch', '☀️', t('Very bright — avoid direct sunlight', 'बहुत तेज़ — सीधी धूप से बचें')]
        : ['good', '💡', t('Lighting looks good', 'रोशनी ठीक है')];
  const quiet = noise == null ? null : noise > -30 ? ['alert', '🔊', t('Noisy — switch off TV / fan if you can', 'शोर — टीवी/पंखा बंद करें')]
    : noise > -45 ? ['watch', '🔉', t('Some background noise', 'कुछ पृष्ठभूमि शोर')] : ['good', '🔈', t('Room is quiet', 'कमरा शांत है')];

  const recordingActive = recording && count === 0 && recRef.current.vRec;
  return (
    <div className="grid cols-2" style={{ alignItems: 'start' }}>
      <div className="stack">
        <div className="stage">
          <video ref={videoRef} muted playsInline />
          <div className="frame-guide" data-label={t('Keep the whole baby inside', 'पूरा बच्चा इसके अंदर रखें')} />
          {recording && count > 0 && <div className="countdown">{count}</div>}
          {recordingActive && <div className="rec">{Math.floor(elapsed)}s</div>}
        </div>
        <canvas ref={canvasRef} hidden />
        {camErr && <div className="error">{camErr}</div>}
        {recordingActive && (
          <>
            <div className="progress"><i style={{ width: `${(elapsed / TARGET_S) * 100}%`, background: elapsed >= MIN_S ? 'var(--good)' : 'var(--brand)' }} /></div>
            <div className="row">
              <button className="btn primary" disabled={elapsed < MIN_S || busy} onClick={finish}>{elapsed < MIN_S ? `${t('Keep going', 'जारी रखें')} · ${Math.ceil(MIN_S - elapsed)}s` : t('Finish', 'समाप्त')}</button>
              <button className="btn ghost" onClick={cancel}>{t('Cancel', 'रद्द')}</button>
              <small>{t(`Aim for ${TARGET_S}s · stops automatically at ${MAX_S}s`, `${TARGET_S} सेकंड का लक्ष्य · ${MAX_S} पर अपने-आप रुकेगा`)}</small>
            </div>
          </>
        )}
        {busy && <Spinner label={t('Preparing recording…', 'रिकॉर्डिंग तैयार हो रही है…')} />}
      </div>
      <div className="stack">
        <div className="card">
          <h3>{t('Quick checks', 'त्वरित जाँच')}</h3>
          {[light, quiet].map((c, i) => (c ? (
            <div key={i} className="check-tile" style={{ marginBottom: 10 }}>
              <span className={`dot tone-${c[0]}`}>{c[1]}</span><span>{c[2]}</span>
            </div>
          ) : <p key={i} className="small muted">{t('Waiting for camera…', 'कैमरे की प्रतीक्षा…')}</p>))}
          <p className="small muted" style={{ margin: 0 }}>{t('Place the laptop about 1 m away, tilted ~45° down toward the mat.', 'लैपटॉप लगभग 1 मीटर दूर, चटाई की ओर ~45° झुकाकर रखें।')}</p>
        </div>
        <div className="card">
          <h3>{t('Play activity for this age', 'इस उम्र के लिए खेल')}</h3>
          <ol style={{ paddingLeft: 20, margin: 0 }}>{ACTIVITIES[bracket][lang].map((a) => <li key={a} style={{ marginBottom: 4 }}>{a}</li>)}</ol>
        </div>
        {!recording && (
          <div className="row">
            <button className="btn primary big" disabled={!!camErr || !streamRef.current} onClick={begin}>● {t('Start recording', 'रिकॉर्डिंग शुरू')}</button>
            <label className="btn ghost" style={{ cursor: 'pointer' }}>
              {t('Upload a video instead', 'या वीडियो अपलोड करें')}
              <input type="file" accept="video/mp4,video/webm,video/quicktime" hidden onChange={onFile} />
            </label>
          </div>
        )}
      </div>
    </div>
  );
}

function Result({ r, childId }) {
  const { t } = useApp();
  const T = r.trajectory;
  return (
    <div className="stack">
      <StatusBanner status={T.overall === 'ok' ? 'stable' : T.overall} />
      <div className="grid cols-3">
        {Object.entries(T.domains).map(([d, v]) => (
          <DomainCard key={d} domain={d} score={r.scores[d]} latest={v.latest} drivers={r.session.explanations?.[d]} />
        ))}
      </div>
      <div className="grid cols-2">
        <div className="card"><h3>{t('Movement map', 'गति मानचित्र')}</h3><MovementMap trace={r.session.movement_trace} /></div>
        <div className="card"><h3>{t('Session quality', 'सत्र गुणवत्ता')}</h3><QualityPanel q={r.session.quality} timings={r.session.timings} />
          <p className="small" style={{ marginTop: 10 }}>{r.session.media_retained ? t('🔒 Recording kept encrypted (AES-256-GCM).', '🔒 रिकॉर्डिंग एन्क्रिप्ट करके रखी गई।') : t('🗑️ Raw recording deleted — only 64 numbers were kept.', '🗑️ रिकॉर्डिंग मिटा दी गई — केवल 64 संख्याएँ रखी गईं।')}</p></div>
      </div>
      <Disclaimer />
      <div className="row"><Link className="btn primary" to={`/children/${childId}`}>{t('See trajectory', 'रुझान देखें')}</Link></div>
    </div>
  );
}
