// Small JSON files in the data folder (a Docker volume on the VM), so the bot's status and a pending restart reply
// survive a restart.

import fs from 'node:fs';
import path from 'node:path';

export class State {
  constructor(dataDir) {
    this.dataDir = dataDir;
    fs.mkdirSync(dataDir, { recursive: true });
  }

  path(name) {
    return path.join(this.dataDir, name);
  }

  read(name) {
    try {
      return JSON.parse(fs.readFileSync(this.path(name), 'utf8'));
    } catch {
      return null;
    }
  }

  write(name, value) {
    const file = this.path(name);
    fs.writeFileSync(`${file}.tmp`, JSON.stringify(value, null, 2));
    fs.renameSync(`${file}.tmp`, file);
  }

  remove(name) {
    fs.rmSync(this.path(name), { force: true });
  }

  /** For the Docker healthcheck: the bot is connected to Discord as of now. */
  heartbeat() {
    fs.writeFileSync(this.path('.heartbeat'), String(Date.now()));
  }
}
