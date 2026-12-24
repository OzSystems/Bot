// Runs the bot on your own computer and starts it again whenever it exits, as Docker does on the VM, so /restart
// works here too. Ctrl+C stops both.

import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let child = null;
let stopping = false;

function start() {
  child = spawn(process.execPath, ['src/index.js'], { cwd: root, stdio: 'inherit' });
  child.on('exit', (code) => {
    if (stopping) {
      process.exit(code ?? 0);
    }
    console.log(`bot exited (${code}); starting it again in 2s`);
    setTimeout(start, 2000);
  });
}

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    stopping = true;
    child?.kill('SIGTERM');
  });
}

start();
