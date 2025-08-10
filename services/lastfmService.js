// services/lastfmService.js
require('dotenv').config();
const axios = require('axios');
const logger = require('../utils/logger');

const LASTFM_KEY = process.env.LASTFM_API_KEY || '';

// Tags we consider useless for personality prediction
const IRRELEVANT_TAGS = new Set([
  'seen live', 'favorites', 'favourite', 'favorite',
  'under 2000 listeners', 'love', 'my love',
  'awesome', 'best', 'good', 'new', 'beautiful',
  'male vocalists', 'female vocalists', 'singer-songwriter',
  'heard on last.fm', 'spotify', 'albums i own',
  '00s', '90s', '80s', '70s', '60s', '50s'
]);

/**
 * Normalize a Last.fm tag:
 * - Lowercase
 * - Trim whitespace
 * - Remove junk tags
 */
function normalizeTag(tag) {
  if (!tag) return '';
  const clean = tag.toString().trim().toLowerCase();
  if (!clean || IRRELEVANT_TAGS.has(clean)) return '';
  return clean;
}

/**
 * Fetch top tag from Last.fm for a given track.
 * If not useful, returns ''.
 */
async function getTopTagForTrack(trackName, artistName, retries = 1) {
  if (!LASTFM_KEY) {
    logger.warn('LASTFM_API_KEY not set — skipping Last.fm track lookup.');
    return '';
  }

  try {
    const res = await axios.get('http://ws.audioscrobbler.com/2.0/', {
      params: {
        method: 'track.gettoptags',
        artist: artistName,
        track: trackName,
        autocorrect: 1,
        api_key: LASTFM_KEY,
        format: 'json',
      },
      timeout: 8000,
    });

    const tags = res.data?.toptags?.tag;
    let top = '';

    if (Array.isArray(tags) && tags.length) {
      top = normalizeTag(tags[0].name || '');
    } else if (tags && typeof tags === 'object' && tags.name) {
      top = normalizeTag(tags.name);
    }

    if (top) {
      logger.info(`Last.fm (track) tag: "${top}" for "${trackName}" - "${artistName}"`);
      return top;
    }
    return '';
  } catch (err) {
    logger.warn(`Last.fm track.gettoptags failed for "${trackName}" - "${artistName}": ${err.message}`);
    if (retries > 0) {
      await new Promise(r => setTimeout(r, 800));
      return getTopTagForTrack(trackName, artistName, retries - 1);
    }
    logger.error(`Last.fm track.gettoptags permanent error for "${trackName}" - "${artistName}": ${err.stack || err.message}`);
    return '';
  }
}

/**
 * Fetch top tag from Last.fm for a given artist.
 * If not useful, returns ''.
 */
async function getTopTagForArtist(artistName, retries = 1) {
  if (!LASTFM_KEY) {
    logger.warn('LASTFM_API_KEY not set — skipping Last.fm artist lookup.');
    return '';
  }

  try {
    const res = await axios.get('http://ws.audioscrobbler.com/2.0/', {
      params: {
        method: 'artist.gettoptags',
        artist: artistName,
        autocorrect: 1,
        api_key: LASTFM_KEY,
        format: 'json',
      },
      timeout: 8000,
    });

    const tags = res.data?.toptags?.tag;
    let top = '';

    if (Array.isArray(tags) && tags.length) {
      top = normalizeTag(tags[0].name || '');
    } else if (tags && typeof tags === 'object' && tags.name) {
      top = normalizeTag(tags.name);
    }

    if (top) {
      logger.info(`Last.fm (artist) tag: "${top}" for "${artistName}"`);
      return top;
    }
    return '';
  } catch (err) {
    logger.warn(`Last.fm artist.gettoptags failed for "${artistName}": ${err.message}`);
    if (retries > 0) {
      await new Promise(r => setTimeout(r, 800));
      return getTopTagForArtist(artistName, retries - 1);
    }
    logger.error(`Last.fm artist.gettoptags permanent error for "${artistName}": ${err.stack || err.message}`);
    return '';
  }
}

/**
 * Main helper: Get best tag for a track with artist fallback
 */
async function getBestTag(trackName, artistName) {
  let tag = await getTopTagForTrack(trackName, artistName);
  if (tag) return tag;

  tag = await getTopTagForArtist(artistName);
  if (tag) return tag;

  return ''; // unknown
}

module.exports = { getTopTagForTrack, getTopTagForArtist, getBestTag };
