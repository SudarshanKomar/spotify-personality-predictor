// routes/auth.js
require('dotenv').config();

const express = require('express');
const router = express.Router();
const axios = require('axios');
const querystring = require('querystring');
const { v4: uuidv4 } = require('uuid');
const path = require('path');
const fs = require('fs');

// Ensure logs directory exists
const logDir = path.join(__dirname, '..', 'logs');
if (!fs.existsSync(logDir)) {
  fs.mkdirSync(logDir);
}

// Simple file logger
const logFilePath = path.join(logDir, 'app.log');
function logError(message) {
  const line = `[${new Date().toISOString()}] ERROR: ${message}\n`;
  fs.appendFileSync(logFilePath, line, { encoding: 'utf8' });
}

// Service imports (fixed paths)
const { getUserProfile, getLikedTracksWithGenres } = require('../services/spotifyService');
const generateAuthUrl = require('../utils/generateAuthUrl');
const { computeBig5FromLikedSongs } = require('../services/personalityService');

const CLIENT_ID = process.env.SPOTIFY_CLIENT_ID;
const CLIENT_SECRET = process.env.SPOTIFY_CLIENT_SECRET;
const REDIRECT_URI = process.env.SPOTIFY_REDIRECT_URI || 'http://127.0.0.1:3000/api/auth/callback';

// In-memory job store
const jobs = new Map();

// 1) Start login
router.get('/login', (_req, res) => {
  const url = generateAuthUrl();
  res.redirect(url);
});

// 2) OAuth callback → spawn job → respond with popup-closer HTML
router.get('/callback', async (req, res) => {
  const code = req.query.code;
  if (!code) return res.status(400).send('Missing code');

  try {
    const tokenRes = await axios.post(
      'https://accounts.spotify.com/api/token',
      querystring.stringify({
        grant_type: 'authorization_code',
        code,
        redirect_uri: REDIRECT_URI,
      }),
      {
        headers: {
          Authorization: `Basic ${Buffer.from(`${CLIENT_ID}:${CLIENT_SECRET}`).toString('base64')}`,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
      }
    );

    const access_token = tokenRes.data.access_token;

    // Create job
    const jobId = uuidv4();
    jobs.set(jobId, { status: 'pending', result: null, error: null });

    // Background work
    (async () => {
      try {
        const user = await getUserProfile(access_token);
        const likedSongs = await getLikedTracksWithGenres(access_token);

        const ageGroup = user.age_group || '20-39';
        const { counts, mappedCount, totalCount, big5 } = computeBig5FromLikedSongs(likedSongs, ageGroup);

        jobs.set(jobId, {
          status: 'done',
          result: {
            name: user.display_name,
            age_group: ageGroup,
            total_liked_tracks: totalCount,
            mapped_tracks: mappedCount,
            genre_counts: counts,
            big5,
          },
          error: null,
        });
      } catch (err) {
        jobs.set(jobId, { status: 'error', result: null, error: err.message || 'Processing failed' });
        logError(err.stack || err.message || 'Unknown error in background processing');
      }
    })();

    // HTML to redirect opener to /loading and close popup
    const frontendBase = 'http://127.0.0.1:3001';
    const loadingUrl = `${frontendBase}/loading?jobId=${encodeURIComponent(jobId)}`;
    res.set('Content-Type', 'text/html').send(`
<!doctype html><html><head><meta charset="utf-8"><title>Login complete</title></head>
<body style="background:#0a0a0a;color:#f5f5f5;font-family:system-ui,Segoe UI,Inter">
<script>
  (function(){
    try{
      if (window.opener && !window.opener.closed) {
        window.opener.location = "${loadingUrl}";
        window.close();
      } else {
        document.body.innerHTML = "<p>Login successful. Returning to the app…</p><p>Open this link: <a href='${loadingUrl}'>Continue</a></p><p><small>(No opener window detected.)</small></p>";
      }
    }catch(e){
      document.body.innerHTML = "<p>Login successful. Please <a href='${loadingUrl}'>click here</a> to continue.</p>";
    }
  })();
</script>
</body></html>`);
  } catch (err) {
    const detail = err.response?.data || err.message;
    logError(`Auth flow failed: ${JSON.stringify(detail)}`);
    res.status(500).send('Authentication failed');
  }
});

// 3) Polling endpoint
router.get('/result', (req, res) => {
  const jobId = req.query.jobId;
  if (!jobId) return res.status(400).json({ error: 'Missing jobId' });
  const job = jobs.get(jobId);
  if (!job) return res.status(404).json({ error: 'Job not found' });
  res.json(job);
});

module.exports = router;
