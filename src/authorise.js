// The one-time approval that lets the bot choose who sees each command (Discord only lets someone with Manage Server
// do that). Run by a server admin:
//
//   npm run authorise                  prints the address to open
//   npm run authorise -- "<address>"   after approving, paste the address the browser ended up on (it won't load)
//
// On the VM: docker compose exec bot node src/authorise.js [address]

import { CommandAuth } from './commandAuth.js';
import { loadConfig } from './config.js';
import { State } from './state.js';

const config = loadConfig();
const auth = new CommandAuth(config.discord, new State(config.dataDir));

if (!auth.configured) {
  console.error('DISCORD_CLIENT_ID and DISCORD_CLIENT_SECRET need setting first (see .env.example).');
  process.exit(1);
}

const pasted = process.argv[2];

if (!pasted) {
  console.log(`1. Open this, signed in to Discord as a server admin, and approve:\n\n   ${auth.authorizeUrl()}\n`);
  console.log(`2. The browser then goes to ${config.discord.authRedirect}... and shows an error. That's expected.`);
  console.log('   Copy that whole address and run this again with it:\n\n   npm run authorise -- "<the address>"\n');
  console.log(`(${config.discord.authRedirect} must be listed under OAuth2 > Redirects in the Discord developer portal.)`);
  if (auth.approved) {
    console.log(`\nCurrently approved by ${auth.approvedBy}. Approving again replaces it.`);
  }
  process.exit(0);
}

try {
  const by = await auth.approve(pasted);
  console.log(`Approved${by ? ` by ${by.username}` : ''}. The bot shows each command to the right people within ${config.visibilityMinutes} minutes.`);
} catch (err) {
  console.error(err.message);
  console.error('Codes work once and for ten minutes: run npm run authorise again for a new one.');
  process.exit(1);
}
