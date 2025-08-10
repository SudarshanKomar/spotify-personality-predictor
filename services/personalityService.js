// services/personalityService.js
const genreMap = require('../genre_map.json');
const big5Table = require('../big5_table.json'); // assuming we saved the table from research paper
const logger = require('../utils/logger');

/**
 * Calculates Big Five scores based on mapped genres and research paper correlations.
 * Output scores are scaled to 0–10.
 * 
 * @param {Array} enrichedTracks - Array of { name, artist, genres: [genre] }
 * @param {string} userName 
 * @param {string} ageGroup - '12-19', '20-39', or '40-65'
 */
function calculatePersonality(enrichedTracks, userName, ageGroup) {
  // Count genre occurrences after mapping to our 18 standard genres
  const genreCounts = {};
  let mappedTracksCount = 0;

  for (const track of enrichedTracks) {
    if (!track.genres || !track.genres.length) continue;
    const songGenre = track.genres[0];
    const mappedGenre = genreMap[songGenre];
    if (mappedGenre) {
      genreCounts[mappedGenre] = (genreCounts[mappedGenre] || 0) + 1;
      mappedTracksCount++;
    }
  }

  // Initialize Big Five scores
  const big5Raw = {
    Openness: 0,
    Conscientiousness: 0,
    Extraversion: 0,
    Agreeableness: 0,
    Neuroticism: 0
  };

  // Calculate raw scores by summing (genre count × correlation from table)
  for (const genre in genreCounts) {
    const count = genreCounts[genre];
    const correlations = big5Table[genre]?.[ageGroup];
    if (!correlations) continue;

    for (const trait in big5Raw) {
      big5Raw[trait] += correlations[trait] * count;
    }
  }

  // Normalize raw scores to -1 to 1
  // Find max possible absolute score for scaling
  const totalMapped = mappedTracksCount;
  const big5Normalized = {};
  for (const trait in big5Raw) {
    // Dividing by totalMapped ensures range stays roughly within -1 to 1
    big5Normalized[trait] = totalMapped ? big5Raw[trait] / totalMapped : 0;
  }

  // Scale normalized scores (-1 to 1) → (0 to 10)
  const big5Scaled = {};
  for (const trait in big5Normalized) {
    big5Scaled[trait] = ((big5Normalized[trait] + 1) / 2) * 10;
  }

  // Prepare final output
  const result = {
    name: userName,
    age_group: ageGroup,
    total_liked_tracks: enrichedTracks.length,
    mapped_tracks: mappedTracksCount,
    genre_counts: genreCounts,
    big5: big5Scaled
  };

  logger.info(`Final Big Five (0–10) for ${userName}: ${JSON.stringify(big5Scaled)}`);
  return result;
}

module.exports = { calculatePersonality };
