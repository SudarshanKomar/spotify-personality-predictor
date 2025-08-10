// utils/logger.js
const fs = require('fs');
const path = require('path');

const logsDir = path.join(__dirname, '..', 'logs'); // project-root/logs
if (!fs.existsSync(logsDir)) fs.mkdirSync(logsDir, { recursive: true });

const logfile = path.join(logsDir, 'app.log');

function timestamp() {
  return new Date().toISOString();
}

function write(level, msg) {
  const line = `[${timestamp()}] ${level}: ${msg}\n`;
  try {
    fs.appendFileSync(logfile, line, 'utf8');
  } catch (e) {
    // As a fallback, log this single error to console
    console.error('Failed to write log:', e);
  }
  // Removed console mirroring for normal logs
}

module.exports = {
  info: (m) => write('INFO', m),
  warn: (m) => write('WARN', m),
  error: (m) => write('ERROR', m),
};
