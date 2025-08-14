import { useRouter } from 'next/router';
import { useEffect, useState } from 'react';

const API_BASE = process.env.NEXT_PUBLIC_API_BASE || 'http://127.0.0.1:3000';

export default function Results() {
  const router = useRouter();
  const { jobId } = router.query;
  const [payload, setPayload] = useState(null);
  const [status, setStatus] = useState('loading'); // loading | ready | error

  useEffect(() => {
    if (!jobId) return;
    const fetchOne = async () => {
      try {
        const res = await fetch(`${API_BASE}/api/auth/result?jobId=${encodeURIComponent(jobId)}`);
        const data = await res.json();
        if (data.status === 'done') {
          setPayload(data.result);
          setStatus('ready');
        } else if (data.status === 'error') {
          setStatus('error');
        } else {
          // if still pending, wait a tiny bit then re-fetch
          setTimeout(fetchOne, 800);
        }
      } catch (e) {
        console.error(e);
        setStatus('error');
      }
    };
    fetchOne();
  }, [jobId]);

  if (status === 'loading') {
    return <div className="result-page">Loading results…</div>;
  }
  if (status === 'error' || !payload) {
    return <div className="result-page">Failed to load results. Try again.</div>;
  }

  return (
    <div className="result-page">
      <header className="result-header">
        <h1 className="title">PersonaTune results</h1>
        <p className="subtitle">Nice — here’s the snapshot of your music personality.</p>
      </header>

      <section className="result-card">
        <h2>{payload.name || 'You'}</h2>
        <div className="meta">
          <div>Age group: {payload.age_group}</div>
          <div>Liked tracks: {payload.total_liked_tracks}</div>
          <div>Mapped tracks: {payload.mapped_tracks}</div>
        </div>

        <table className="result-table">
          <thead>
            <tr><th>Trait</th><th>Score (0–10)</th></tr>
          </thead>
          <tbody>
            {Object.entries(payload.big5 || {}).map(([trait, score]) => (
              <tr key={trait}>
                <td>{trait}</td>
                <td>
                  <div className="bar-wrap">
                    <div className="bar" style={{ width: `${(score/10)*100}%` }} />
                  </div>
                  <span className="score">{score}</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>

        <details style={{ marginTop: 12 }}>
          <summary>Show genre counts</summary>
          <pre style={{ color: 'var(--text-secondary)' }}>{JSON.stringify(payload.genre_counts || {}, null, 2)}</pre>
        </details>
      </section>

      <footer className="footer">
        © {new Date().getFullYear()} PersonaTune — For entertainment & research.
      </footer>
    </div>
  );
}
