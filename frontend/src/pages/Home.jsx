import { Link } from 'react-router-dom';
import { Disclaimer } from '../components.jsx';
import { useApp } from '../state.jsx';

function HeroArt() {
  // A stylised weekly trajectory: the idea of Ankur in one picture.
  const pts = [[20, 150], [80, 138], [140, 126], [200, 132], [260, 108], [320, 94], [380, 80]];
  const d = pts.map((p, i) => `${i ? 'L' : 'M'}${p[0]},${p[1]}`).join(' ');
  return (
    <svg viewBox="0 0 400 200" role="img" aria-label="Weekly development trajectory">
      <defs>
        <linearGradient id="g" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="var(--brand)" stopOpacity=".25" /><stop offset="1" stopColor="var(--brand)" stopOpacity="0" /></linearGradient>
      </defs>
      <path d={`${d} L380,190 L20,190 Z`} fill="url(#g)" />
      <path d={d} fill="none" stroke="var(--brand)" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
      {pts.map((p, i) => <circle key={i} cx={p[0]} cy={p[1]} r={i === 3 ? 7 : 5} fill={i === 3 ? 'var(--watch)' : 'var(--surface)'} stroke={i === 3 ? 'var(--watch)' : 'var(--brand)'} strokeWidth="3" />)}
      <text x="200" y="160" textAnchor="middle" fontSize="12" fill="var(--ink-2)">teething dip — absorbed by the 3-week trend</text>
      <path d="M200,148 L200,142" stroke="var(--ink-3)" />
    </svg>
  );
}

export default function Home() {
  const { t } = useApp();
  return (
    <>
      <section className="hero">
        <div>
          <h1>{t('Watch your baby grow — one 35-second play session a week.', 'हर हफ़्ते 35 सेकंड का खेल — बच्चे के विकास पर नज़र।')}</h1>
          <p className="lead">{t(
            'Ankur turns short home videos, baby sounds and six simple questions into motor, visual and vocal trends. It looks at the direction of travel over weeks — not one fussy day — and tells you calmly when it is worth talking to a doctor.',
            'अंकुर घर के छोटे वीडियो, बच्चे की आवाज़ और छह आसान सवालों से गतिविधि, दृष्टि और आवाज़ के रुझान बनाता है। यह एक दिन नहीं, कई हफ़्तों की दिशा देखता है — और शांत तरीके से बताता है कि कब डॉक्टर से बात करना अच्छा रहेगा।',
          )}</p>
          <div className="row">
            <Link className="btn primary big" to="/register">{t('Get started', 'शुरू करें')}</Link>
            <Link className="btn ghost big" to="/login">{t('I have an account', 'मेरा खाता है')}</Link>
          </div>
        </div>
        <div className="hero-art"><HeroArt /></div>
      </section>
      <div className="pillars">
        <div className="card flat pillar">
          <h3>🎥 {t('Any laptop webcam', 'कोई भी लैपटॉप कैमरा')}</h3>
          <p className="small">{t('33-point body pose and 468-point face mesh, normalised to your baby’s torso length so camera distance does not matter.', '33 बिंदु शरीर-मुद्रा और 468 बिंदु चेहरा; कैमरे की दूरी से फ़र्क नहीं पड़ता।')}</p>
        </div>
        <div className="card flat pillar">
          <h3>🔊 {t('Fan-noise resilient audio', 'पंखे के शोर में भी')}</h3>
          <p className="small">{t('Spectral noise gating, infant-range pitch tracking (150–700 Hz) and 13 MFCCs capture cooing and babbling.', 'शोर हटाकर 150–700 Hz पिच और 13 MFCC से कूकना और बड़बड़ाना पकड़ता है।')}</p>
        </div>
        <div className="card flat pillar">
          <h3>📈 {t('Trends, not snapshots', 'रुझान, एक तस्वीर नहीं')}</h3>
          <p className="small">{t('A rolling 3-session slope with confirmation means one sleepy session never triggers an alarm.', '3-सत्र ढलान व पुष्टि — एक सुस्त दिन से कभी अलार्म नहीं।')}</p>
        </div>
        <div className="card flat pillar">
          <h3>🔒 {t('Private by design', 'निजता पहले')}</h3>
          <p className="small">{t('Raw video is deleted right after analysis. Only 64 numbers per session are kept. Export or erase anytime.', 'विश्लेषण के बाद वीडियो मिटा दिया जाता है; केवल 64 संख्याएँ रखी जाती हैं।')}</p>
        </div>
      </div>
      <div style={{ marginTop: 24 }}><Disclaimer /></div>
    </>
  );
}
