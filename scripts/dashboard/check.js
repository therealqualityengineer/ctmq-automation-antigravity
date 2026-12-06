#!/usr/bin/env node
/**
 * Checks whether the QA-SDLC Live Dashboard server is running on 127.0.0.1:5174.
 * Exits 0 if running (printing the direct verification URL), exits 1 if stopped.
 *
 * Usage:
 *   npm run dashboard:status
 *   npm run dashboard:status -- --ticket CTMQ-82
 */

const http = require('http');

const PORT = Number(process.env.DASHBOARD_PORT || 5174);
const HOST = process.env.DASHBOARD_HOST || '127.0.0.1';

let ticket = '';
for (let i = 2; i < process.argv.length; i++) {
  if (process.argv[i] === '--ticket' && process.argv[i + 1]) {
    ticket = process.argv[i + 1].trim().toUpperCase();
    i++;
  }
}

const baseUrl = `http://${HOST}:${PORT}`;
const targetUrl = ticket ? `${baseUrl}/?ticket=${encodeURIComponent(ticket)}` : baseUrl;

const req = http.get(`${baseUrl}/api/state`, { timeout: 1500 }, (res) => {
  res.resume();
  if (res.statusCode && res.statusCode >= 200 && res.statusCode < 400) {
    console.log(`RUNNING: ${targetUrl}`);
    process.exit(0);
  } else {
    console.log(`STOPPED (HTTP ${res.statusCode}): ${targetUrl}`);
    process.exit(1);
  }
});

req.on('timeout', () => {
  req.destroy();
  console.log(`STOPPED (timeout): ${targetUrl}`);
  process.exit(1);
});

req.on('error', () => {
  console.log(`STOPPED: ${targetUrl}`);
  process.exit(1);
});
