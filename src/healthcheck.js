// Used by the Dockerfile's HEALTHCHECK. The bot writes a heartbeat once connected and then every minute while it
// still is. A stale one means the connection to Discord is stuck.

import fs from 'node:fs';
import path from 'node:path';
import { loadConfig } from './config.js';

const MAX_AGE_MS = 3 * 60_000; // three missed heartbeats

try {
  const stamp = Number(fs.readFileSync(path.join(loadConfig().dataDir, '.heartbeat'), 'utf8'));
  const age = Date.now() - stamp;
  if (!Number.isFinite(stamp) || age > MAX_AGE_MS) {
    console.error(`stale heartbeat (${Math.round(age / 1000)}s old)`);
    process.exit(1);
  }
  process.exit(0);
} catch (err) {
  console.error(`no heartbeat: ${err.message}`);
  process.exit(1);
}
