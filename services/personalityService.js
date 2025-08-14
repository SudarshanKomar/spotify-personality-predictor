// services/personalityService.js
// Computes Big5 scores from enriched tracks (each track has genres: [string])
// Exports computeBig5FromLikedSongs(likedSongs, ageGroup)
// Uses: ../genre_map.json and ../data/personality_correlations

const genreMap = require('../genre_map.json'); // researchGenre -> [tag, ...]
const correlations = require('../data/personality_correlations'); // researchGenre -> trait -> ageGroup -> number
const logger = require('../utils/logger');

/* ---------- helpers to map tags -> research genres ---------- */

function normalizeTag(t) {
  if (!t) return '';
  return t.toString().trim().toLowerCase();
}

// Build inverse mapping: normalizedTag -> researchGenre
function buildInverseMap() {
  const inv = new Map();
  for (const researchGenre of Object.keys(genreMap)) {
    const arr = genreMap[researchGenre];
    if (!Array.isArray(arr)) continue;
    for (const raw of arr) {
      const nt = normalizeTag(raw);
      if (!nt) continue;
      if (!inv.has(nt)) inv.set(nt, researchGenre);
    }
  }
  return inv;
}
const inverseTagToGenre = buildInverseMap();

/**
 * Map a single song-level genre string to one research genre.
 * Strategy:
 *  - exact normalized match
 *  - punctuation-stripped exact match
 *  - containment match (songGenre contains mappingTag OR mappingTag contains songGenre)
 *  - null if nothing matched
 */
function mapSongGenreToResearchGenre(songGenre) {
  if (!songGenre) return null;
  const sg = normalizeTag(songGenre);
  if (!sg) return null;

  if (inverseTagToGenre.has(sg)) return inverseTagToGenre.get(sg);

  const simple = sg.replace(/[^\w\s]/g, '').trim();
  if (simple && inverseTagToGenre.has(simple)) return inverseTagToGenre.get(simple);

  for (const [tag, researchGenre] of inverseTagToGenre.entries()) {
    if (!tag) continue;
    if (sg.includes(tag) || tag.includes(sg)) return researchGenre;
  }

  return null;
}

/* ---------- compute raw weighted Big5 ---------- */

/**
 * Compute raw weighted averages per trait (not scaled).
 * Returns: { counts, mappedCount, totalCount, rawBig5 }
 */
function computeRawBig5(likedSongs = [], ageGroup = '20-39') {
  const counts = {}; // researchGenre -> count
  let mappedCount = 0;
  const totalCount = Array.isArray(likedSongs) ? likedSongs.length : 0;

  for (const s of likedSongs) {
    const topGenre = Array.isArray(s.genres) && s.genres.length ? s.genres[0] : '';
    const researchGenre = mapSongGenreToResearchGenre(topGenre);
    if (researchGenre) {
      counts[researchGenre] = (counts[researchGenre] || 0) + 1;
      mappedCount += 1;
    }
  }

  const traits = ['Openness', 'Conscientiousness', 'Extraversion', 'Agreeableness', 'Neuroticism'];
  const rawBig5 = {};

  if (mappedCount === 0) {
    traits.forEach(t => (rawBig5[t] = 0));
    return { counts, mappedCount, totalCount, rawBig5 };
  }

  for (const trait of traits) {
    let weightedSum = 0;
    for (const [researchGenre, count] of Object.entries(counts)) {
      const entry = correlations[researchGenre];
      if (!entry || !entry[trait] || typeof entry[trait][ageGroup] === 'undefined') {
        continue;
      }
      const corr = entry[trait][ageGroup];
      weightedSum += count * corr;
    }
    const avg = weightedSum / mappedCount;
    rawBig5[trait] = Math.round(avg * 10000) / 10000;
  }

  return { counts, mappedCount, totalCount, rawBig5 };
}

/* ---------- scaling to 0..10 using observed bounds ---------- */

/**
 * Find observed min/max for each trait across the correlations table for a given ageGroup.
 * Returns { trait: {min, max} }
 */
function findTraitBounds(ageGroup = '20-39') {
  const traits = ['Openness', 'Conscientiousness', 'Extraversion', 'Agreeableness', 'Neuroticism'];
  const bounds = {};
  traits.forEach(t => (bounds[t] = { min: Infinity, max: -Infinity }));

  for (const entry of Object.values(correlations)) {
    for (const trait of traits) {
      const v = entry?.[trait]?.[ageGroup];
      if (typeof v === 'number') {
        if (v < bounds[trait].min) bounds[trait].min = v;
        if (v > bounds[trait].max) bounds[trait].max = v;
      }
    }
  }

  // fallback defaults if something is missing
  for (const trait of traits) {
    if (!isFinite(bounds[trait].min) || !isFinite(bounds[trait].max)) {
      bounds[trait].min = -0.2;
      bounds[trait].max = 0.5;
    }
    if (bounds[trait].min === bounds[trait].max) {
      const v = bounds[trait].min;
      bounds[trait].min = v - 0.1;
      bounds[trait].max = v + 0.1;
    }
  }

  return bounds;
}

/**
 * Scale raw value (which sits roughly in research-correlation space) to 0..10 using bounds
 */
function scaleRawTo0to10(rawValue, bound) {
  const min = bound.min;
  const max = bound.max;
  let scaled = ((rawValue - min) / (max - min)) * 10;
  if (!Number.isFinite(scaled)) scaled = 5;
  if (scaled < 0) scaled = 0;
  if (scaled > 10) scaled = 10;
  return Math.round(scaled * 1000) / 1000;
}

/* ---------- public function exported (signature used by routes/auth.js) ---------- */

/**
 * computeBig5FromLikedSongs(likedSongs, ageGroup = '20-39')
 * Returns { counts, mappedCount, totalCount, big5 }
 * big5: { Openness, Conscientiousness, Extraversion, Agreeableness, Neuroticism } each 0..10
 */
function computeBig5FromLikedSongs(likedSongs = [], ageGroup = '20-39') {
  const { counts, mappedCount, totalCount, rawBig5 } = computeRawBig5(likedSongs, ageGroup);

  // if no mapped tracks -> neutral 5s
  const traits = ['Openness', 'Conscientiousness', 'Extraversion', 'Agreeableness', 'Neuroticism'];
  if (mappedCount === 0) {
    const neutral = {};
    traits.forEach(t => (neutral[t] = 5));
    return { counts, mappedCount, totalCount, big5: neutral };
  }

  const bounds = findTraitBounds(ageGroup);
  const scaled = {};
  for (const trait of traits) {
    const raw = rawBig5[trait] || 0;
    scaled[trait] = scaleRawTo0to10(raw, bounds[trait]);
  }

  logger.info(`computeBig5FromLikedSongs: mapped=${mappedCount}/${totalCount}, big5=${JSON.stringify(scaled)}`);

  return { counts, mappedCount, totalCount, big5: scaled };
}

/* Export */
module.exports = {
  computeBig5FromLikedSongs,
  mapSongGenreToResearchGenre, // useful elsewhere for debugging/tests
};
