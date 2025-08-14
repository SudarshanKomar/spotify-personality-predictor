// frontend/pages/loading.js
import { useRouter } from 'next/router';
import { useEffect, useRef, useState } from 'react';

const API_BASE = process.env.NEXT_PUBLIC_API_BASE || 'http://127.0.0.1:3000';

export default function Loading() {
  const router = useRouter();
  const { jobId } = router.query;
  const [error, setError] = useState(null);
  const [elapsed, setElapsed] = useState(0);
  const pollRef = useRef(null);
  const timerRef = useRef(null);

  useEffect(() => {
    if (!jobId) return;

    // simple timer
    timerRef.current = setInterval(() => setElapsed((e) => e + 1), 1000);

    const poll = async () => {
      try {
        const res = await fetch(`${API_BASE}/api/auth/result?jobId=${encodeURIComponent(jobId)}`);
        if (!res.ok) {
          if (res.status === 404) return; // not ready
          throw new Error(`Failed (${res.status})`);
        }
        const data = await res.json();
        if (data.status === 'done') {
          clearInterval(pollRef.current);
          clearInterval(timerRef.current);
          router.replace(`/results?jobId=${encodeURIComponent(jobId)}`);
        } else if (data.status === 'error') {
          clearInterval(pollRef.current);
          clearInterval(timerRef.current);
          setError(data.error || 'Processing error.');
        }
      } catch (e) {
        // network blip: ignore, keep polling
      }
    };

    poll(); // immediate
    pollRef.current = setInterval(poll, 1500);

    // safety timeout
    const failTO = setTimeout(() => {
      if (pollRef.current) {
        clearInterval(pollRef.current);
        setError('Timed out. Please try again.');
      }
    }, 120000);

    return () => {
      clearInterval(pollRef.current);
      clearInterval(timerRef.current);
      clearTimeout(failTO);
    };
  }, [jobId, router]);

  return (
    <div style={{
      minHeight:'100vh', display:'grid', placeItems:'center',
      background:'#0A0A0A', color:'#F5F5F5'
    }}>
      {!error ? (
        <div style={{ textAlign:'center' }}>
          <div style={{
            width:120, height:120, borderRadius:'50%',
            border:'3px solid rgba(255,255,255,0.08)',
            position:'relative', overflow:'hidden',
            boxShadow:'0 0 15px rgba(59,130,246,0.25)'
          }}>
            {/* subtle grid + glow vibe */}
            <div style={{
              position:'absolute', inset:0,
              background:'linear-gradient(to right, rgba(255,255,255,0.03) 1px, transparent 1px)'
            }} />
            <div className="spin" style={{
              position:'absolute', inset:-8, borderRadius:'50%',
              background:'conic-gradient(from 0deg, rgba(59,130,246,0.0), rgba(59,130,246,0.6), rgba(139,92,246,0.0))',
              filter:'blur(8px)', animation:'spin 1.4s linear infinite'
            }} />
          </div>
          <h1 style={{
            marginTop:18, fontWeight:800, lineHeight:1.1,
            background:'linear-gradient(90deg,#3B82F6,#8B5CF6)',
            WebkitBackgroundClip:'text', backgroundClip:'text', color:'transparent'
          }}>
            Analyzing your vibe…
          </h1>
          <p style={{ color:'#A3A3A3' }}>Pulling liked tracks, mapping genres, crunching Big Five. {elapsed}s</p>
          <style jsx global>{`
            @keyframes spin { to { transform: rotate(360deg); } }
          `}</style>
        </div>
      ) : (
        <div style={{ textAlign:'center' }}>
          <h2 style={{ color:'#F5F5F5' }}>Something went sideways.</h2>
          <p style={{ color:'#A3A3A3' }}>{error}</p>
          <a href="/" style={{ color:'#3B82F6' }}>Back to home</a>
        </div>
      )}
    </div>
  );
}
