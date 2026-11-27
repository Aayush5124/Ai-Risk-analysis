import { Navigate, NavLink, Route, Routes, Link, useLocation } from 'react-router-dom';
import { Disclaimer, Spinner } from './components.jsx';
import AddChild from './pages/AddChild.jsx';
import { Login, Register } from './pages/Auth.jsx';
import ChildDetail from './pages/ChildDetail.jsx';
import Dashboard from './pages/Dashboard.jsx';
import Home from './pages/Home.jsx';
import ModelCard from './pages/ModelCard.jsx';
import Record from './pages/Record.jsx';
import Report from './pages/Report.jsx';
import { useApp } from './state.jsx';

function Protected({ children }) {
  const { user, ready } = useApp();
  const loc = useLocation();
  if (!ready) return <Spinner />;
  if (!user) return <Navigate to="/login" state={{ from: loc.pathname }} replace />;
  return children;
}

export default function App() {
  const { user, logout, lang, setLang, t } = useApp();
  return (
    <>
      <header className="topbar">
        <div className="topbar-inner">
          <Link to={user ? '/dashboard' : '/'} className="brand">
            <img src="/favicon.svg" alt="" /> {t('Ankur', 'अंकुर')} <span>{t('infant development monitor', 'शिशु विकास निगरानी')}</span>
          </Link>
          <nav className="nav">
            {user && <NavLink to="/dashboard">{t('My children', 'मेरे बच्चे')}</NavLink>}
            <NavLink to="/model">{t('How it works', 'यह कैसे काम करता है')}</NavLink>
            <div className="seg" role="group" aria-label="Language">
              <button className={lang === 'en' ? 'on' : ''} onClick={() => setLang('en')}>EN</button>
              <button className={lang === 'hi' ? 'on' : ''} onClick={() => setLang('hi')}>हिं</button>
            </div>
            {user
              ? <button className="btn ghost" onClick={logout}>{t('Sign out', 'साइन आउट')}</button>
              : <NavLink to="/login">{t('Sign in', 'साइन इन')}</NavLink>}
          </nav>
        </div>
      </header>
      <main>
        <Routes>
          <Route path="/" element={user ? <Navigate to="/dashboard" replace /> : <Home />} />
          <Route path="/login" element={<Login />} />
          <Route path="/register" element={<Register />} />
          <Route path="/model" element={<ModelCard />} />
          <Route path="/dashboard" element={<Protected><Dashboard /></Protected>} />
          <Route path="/children/new" element={<Protected><AddChild /></Protected>} />
          <Route path="/children/:id" element={<Protected><ChildDetail /></Protected>} />
          <Route path="/children/:id/record" element={<Protected><Record /></Protected>} />
          <Route path="/children/:id/report" element={<Protected><Report /></Protected>} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
      <footer className="footer">
        <Disclaimer compact />
        <p>Ankur v1.0 · B.Tech CSE (AI&amp;DS) major project prototype · PIET Panipat · {t('Models are trained on synthetic data and are not clinically validated.', 'मॉडल कृत्रिम डेटा पर प्रशिक्षित हैं और चिकित्सकीय रूप से मान्य नहीं हैं।')}</p>
      </footer>
    </>
  );
}
