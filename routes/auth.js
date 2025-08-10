// routes/auth.js
require('dotenv').config();

const express = require('express');
const router = express.Router();
const axios = require('axios');
const querystring = require('querystring');
const logger = require('../utils/logger');
const { getUserProfile, getLikedTracksWithGenres } = require('../services/spotifyService');
const generateAuthUrl = require('../utils/generateAuthUrl');
const { computeBig5FromLikedSongs } = require('../services/personalityService');

const CLIENT_ID = process.env.SPOTIFY_CLIENT_ID;
const CLIENT_SECRET = process.env.SPOTIFY_CLIENT_SECRET;
const REDIRECT_URI = process.env.SPOTIFY_REDIRECT_URI;

router.get('/login', (req, res) => {
  const url = generateAuthUrl();
  res.redirect(url);
});

router.get('/callback', async (req, res) => {
  const code = req.query.code || null;
  if (!code) {
    logger.error('OAuth callback called without code');
    return res.status(400).send('Missing code');
  }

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
    logger.info('Spotify access token obtained');

    const user = await getUserProfile(access_token);
    const likedSongs = await getLikedTracksWithGenres(access_token);

    // Compute Big5 using default age group (20-39). You can change ageGroup later or derive from profile if available.
    const ageGroup = user.age_group || '20-39';
    const { counts, mappedCount, totalCount, big5 } = computeBig5FromLikedSongs(likedSongs, ageGroup);

    // Log to console as requested (also write a log entry)
    console.log('--- Big5 scores ---');
    console.log(big5);
    logger.info(`Big5 computed: ${JSON.stringify(big5)}`);

    // Return results for now (so you can inspect in browser)
    res.json({
      name: user.display_name,
      age_group: ageGroup,
      total_liked_tracks: totalCount,
      mapped_tracks: mappedCount,
      genre_counts: counts,
      big5,
      likedSongs,
    });
  } catch (err) {
    const detail = err.response?.data || err.message;
    logger.error(`Auth flow failed: ${JSON.stringify(detail)}`);
    console.error(detail);
    res.status(500).send('Authentication failed.');
  }
});

module.exports = router;
