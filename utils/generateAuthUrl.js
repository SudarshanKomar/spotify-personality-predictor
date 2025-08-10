// utils/generateAuthUrl.js
const querystring = require('querystring');
module.exports = function generateAuthUrl() {
  const params = querystring.stringify({
    client_id: process.env.SPOTIFY_CLIENT_ID,
    response_type: 'code',
    redirect_uri: process.env.SPOTIFY_REDIRECT_URI,
    scope: 'user-library-read user-read-private user-read-email',
  });
  return `https://accounts.spotify.com/authorize?${params}`;
};
