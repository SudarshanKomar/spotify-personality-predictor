// services/spotifyService.js
require('dotenv').config();
const axios = require('axios');
const logger = require('../utils/logger');
const { getTopTagForTrack, getTopTagForArtist } = require('./lastfmService');

const MAX_ARTISTS_PER_BATCH = 50;
const FALLBACK_CONCURRENCY = 12; // number of parallel Last.fm requests per chunk
const FALLBACK_CHUNK_DELAY_MS = 200; // short pause between chunks to be gentle on Last.fm

function chunkArray(arr, size) {
  const out = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
}

async function getUserProfile(access_token) {
  const response = await axios.get('https://api.spotify.com/v1/me', {
    headers: { Authorization: `Bearer ${access_token}` },
  });
  logger.info(`Fetched Spotify profile for ${response.data.display_name || response.data.id}`);
  return {
    display_name: response.data.display_name || response.data.id,
    age_group: '20-39',
  };
}

async function fetchAllSavedTracks(access_token) {
  const headers = { Authorization: `Bearer ${access_token}` };
  let items = [];
  let nextUrl = 'https://api.spotify.com/v1/me/tracks?limit=50';

  logger.info('Starting fetch of saved tracks from Spotify');
  while (nextUrl) {
    const res = await axios.get(nextUrl, { headers, timeout: 20000 });
    items.push(...(res.data.items || []));
    nextUrl = res.data.next;
  }
  logger.info(`Fetched ${items.length} saved tracks`);
  return items;
}

/**
 * Main function: returns array of { name, artist, genres: [singleGenre] }
 */
async function getLikedTracksWithGenres(access_token) {
  const headers = { Authorization: `Bearer ${access_token}` };

  // Step 1: fetch saved tracks
  const items = await fetchAllSavedTracks(access_token);

  // Step 2: build tracks and dedupe artistIds
  const tracks = items.map(it => {
    const t = it.track || {};
    const artist = (t.artists && t.artists[0]) || {};
    return {
      name: t.name || 'Unknown Track',
      artistName: artist.name || 'Unknown Artist',
      artistId: artist.id || null,
    };
  });

  const uniqueArtistIds = [...new Set(tracks.map(t => t.artistId).filter(Boolean))];
  logger.info(`Unique artist IDs: ${uniqueArtistIds.length}`);

  // Step 3: query Spotify /artists in batches (fast)
  const artistGenresMap = {}; // id -> genreString[] (we will keep single item arrays)
  const batches = chunkArray(uniqueArtistIds, MAX_ARTISTS_PER_BATCH);

  await Promise.all(batches.map(async batch => {
    try {
      const res = await axios.get(`https://api.spotify.com/v1/artists?ids=${batch.join(',')}`, { headers, timeout: 15000 });
      (res.data.artists || []).forEach(a => {
        const g = (a.genres && a.genres.length) ? a.genres[0].toLowerCase() : '';
        artistGenresMap[a.id] = g ? [g] : []; // single genre preferred
        if (!g) logger.warn(`Spotify returned NO genres for artist: ${a.name} (${a.id})`);
        else logger.info(`Spotify genre for ${a.name}: ${g}`);
      });
    } catch (err) {
      // log, but do not mark whole batch as unknown
      logger.error(`Spotify artists batch failed for ${batch.length} ids: ${err.response?.data || err.message}`);
      batch.forEach(id => { artistGenresMap[id] = artistGenresMap[id] || []; });
    }
  }));

  // Build maps for fallback: trackKey => [trackName, artistName], and artistName map
  const trackKeyToInfo = {}; // key: artist||track => { artistName, trackName }
  const artistNameSet = new Set();
  tracks.forEach(t => {
    const key = `${t.artistName}|||${t.name}`;
    trackKeyToInfo[key] = { artistName: t.artistName, trackName: t.name, artistId: t.artistId };
    if (t.artistName) artistNameSet.add(t.artistName);
  });

  // Step 4: figure out which tracks still need genre (spotify empty or artist not found)
  const trackKeysNeedingLastFm = Object.entries(trackKeyToInfo)
    .filter(([key, info]) => {
      const artistId = info.artistId;
      const spotifyHas = artistId && artistGenresMap[artistId] && artistGenresMap[artistId].length > 0;
      return !spotifyHas;
    })
    .map(([k]) => k);

  logger.info(`Tracks needing Last.fm fallback (count keys): ${trackKeysNeedingLastFm.length}`);

  // In-run caches to avoid repeated Last.fm calls
  const trackTagCache = {};   // key artist|||track -> tag
  const artistTagCache = {};  // artistName -> tag

  // Helper to run fallback in controlled chunks
  const trackKeyChunks = chunkArray(trackKeysNeedingLastFm, FALLBACK_CONCURRENCY);

  for (let i = 0; i < trackKeyChunks.length; i++) {
    const chunk = trackKeyChunks[i];

    // For each key in chunk, spawn a promise to lookup track tag then fallback to artist tag
    const promises = chunk.map(async (key) => {
      const { artistName, trackName, artistId } = trackKeyToInfo[key];
      // skip if cache filled by other parallel task
      if (trackTagCache[key]) return;

      // 1) if we already have artist fallback tag, assign it directly
      if (artistId && artistGenresMap[artistId] && artistGenresMap[artistId].length > 0) {
        trackTagCache[key] = artistGenresMap[artistId][0];
        return;
      }

      // 2) try Last.fm track tag
      try {
        const trackTag = await getTopTagForTrack(trackName, artistName);
        if (trackTag) {
          trackTagCache[key] = trackTag;
          return;
        }
      } catch (e) {
        logger.warn(`Unexpected error in track tag lookup for "${trackName}" - "${artistName}": ${e.message}`);
      }

      // 3) if track tag missing, try artist tag (dedupe via artistTagCache)
      try {
        if (artistTagCache[artistName]) {
          trackTagCache[key] = artistTagCache[artistName] || '';
          return;
        }

        const artTag = await getTopTagForArtist(artistName);
        artistTagCache[artistName] = artTag || '';
        if (artTag) {
          trackTagCache[key] = artTag;
          return;
        } else {
          // leave as empty for now
          trackTagCache[key] = '';
          return;
        }
      } catch (e) {
        logger.error(`Unexpected error in artist tag lookup for "${artistName}": ${e.stack || e.message}`);
        trackTagCache[key] = '';
        return;
      }
    });

    // wait for this chunk
    const settled = await Promise.allSettled(promises);
    // log any rejects fully for debugging
    settled.forEach(s => {
      if (s.status === 'rejected') {
        logger.error(`One fallback promise rejected: ${JSON.stringify(s.reason)}`);
      }
    });

    // small pause between chunks to be gentle on Last.fm if many chunks
    if (i < trackKeyChunks.length - 1) {
      await new Promise(r => setTimeout(r, FALLBACK_CHUNK_DELAY_MS));
    }
  }

  // Step 5: one quick retry pass for keys which still empty (try artist-level only once more)
  const stillEmptyKeys = Object.keys(trackKeyToInfo).filter(k => !trackTagCache[k] || trackTagCache[k] === '');
  if (stillEmptyKeys.length > 0) {
    logger.info(`Retrying artist-level fallback for ${stillEmptyKeys.length} keys`);
    const artNamesToTry = [...new Set(stillEmptyKeys.map(k => trackKeyToInfo[k].artistName))].filter(Boolean);

    const artChunks = chunkArray(artNamesToTry, FALLBACK_CONCURRENCY);
    for (const chunk of artChunks) {
      await Promise.all(chunk.map(async (artistName) => {
        if (artistTagCache[artistName]) return;
        const tag = await getTopTagForArtist(artistName);
        artistTagCache[artistName] = tag || '';
      }));
      // small delay
      await new Promise(r => setTimeout(r, 150));
    }

    // fill trackTagCache from artistTagCache where possible
    stillEmptyKeys.forEach(k => {
      const art = trackKeyToInfo[k].artistName;
      if (artistTagCache[art]) trackTagCache[k] = artistTagCache[art];
    });
  }

  // Step 6: assemble final enriched list (single-genre-per-song)
  const enriched = tracks.map(t => {
    const spotifyGenre = (t.artistId && artistGenresMap[t.artistId] && artistGenresMap[t.artistId].length) ? artistGenresMap[t.artistId][0] : '';
    if (spotifyGenre) return { name: t.name, artist: t.artistName, genres: [spotifyGenre] };

    const key = `${t.artistName}|||${t.name}`;
    const lfTag = trackTagCache[key] || '';
    if (lfTag) return { name: t.name, artist: t.artistName, genres: [lfTag] };

    return { name: t.name, artist: t.artistName, genres: ['unknown'] };
  });

  const unknownCount = enriched.reduce((acc, s) => acc + (s.genres[0] === 'unknown' ? 1 : 0), 0);
  logger.info(`Enrichment complete. Unknown genre count: ${unknownCount} / ${enriched.length}`);

  return enriched;
}

module.exports = { getUserProfile, getLikedTracksWithGenres };
