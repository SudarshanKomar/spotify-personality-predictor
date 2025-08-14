import Head from 'next/head';

const API_BASE = process.env.NEXT_PUBLIC_API_BASE || 'http://127.0.0.1:3000';
const FRONTEND_BASE = process.env.NEXT_PUBLIC_FRONTEND_BASE || 'http://127.0.0.1:3001';

export default function Home() {
  const openAuthPopup = () => {
    const url = `${API_BASE}/api/auth/login`;
    const w = 600;
    const h = 720;
    const left = window.screenX + (window.innerWidth - w) / 2;
    const top = window.screenY + (window.innerHeight - h) / 2;
    // IMPORTANT: do NOT use noopener,noreferrer here — popup will update main window.location after callback
    const opts = `width=${w},height=${h},left=${left},top=${top}`;
    const popup = window.open(url, 'spotify_oauth', opts);
    if (!popup) {
      alert('Popup blocked. Please allow popups or open this link: ' + url);
    } else {
      // Focus popup for better UX
      try { popup.focus(); } catch (e) {}
    }
  };

  return (
    <>
      <Head>
        <title>PersonaTune — Your Music, Your Personality</title>
      </Head>

      <div className="page">
        <nav className="nav">
          <div className="brand">
            <span className="brand-name">PersonaTune</span>
            <span className="brand-dot" />
          </div>
          <div className="nav-links">
            <a>Home</a>
            <a>About</a>
          </div>
        </nav>

        <main className="hero">
          <div className="hero-inner">
            <h1 className="title">Your Music. Your Personality.</h1>
            <p className="subtitle">
              Connect your Spotify. We analyze liked tracks and estimate your Big Five traits using research-backed mappings.
            </p>

            <div className="cta-row">
              <button className="cta" onClick={openAuthPopup}>
                <img src="/favicon.ico" className="spotify-icon" alt="spotify" />
                Connect with Spotify
              </button>
              <a className="learn-link" href="#how">How it works</a>
            </div>

            <div className="demo-note">
              <p style={{ color: 'var(--text-secondary)' }}>
                A login popup will open. After you finish login, the site will navigate to a loading screen and then show results here.
              </p>
            </div>
          </div>
        </main>

        <section id="how" className="how">
          <div className="how-cards">
            <article className="card">
              <h4>How it works</h4>
              <p>We fetch your liked songs from Spotify, map track genres to research genres and compute Big Five scores using published correlations.</p>
            </article>
            <article className="card">
              <h4>Privacy</h4>
              <p>We only access your liked tracks to compute personality traits. No personal data is stored or shared.</p>
            </article>
            <article className="card">
              <h4>Research</h4>
              <p>Predictions are based on published correlations — the tool is educational/entertainment-focused, not a clinical assessment.</p>
            </article>
          </div>
        </section>

        <footer className="footer">
          <div>© {new Date().getFullYear()} PersonaTune — For entertainment & research. Not a diagnosis.</div>
          <div className="small">Built by Sudarshan — inspired UI by ui.aceternity.com</div>
        </footer>
      </div>
    </>
  );
}
