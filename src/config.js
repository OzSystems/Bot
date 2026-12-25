// Every setting comes from the environment (.env next to package.json when run by hand, or docker-compose on the VM).

import 'dotenv/config';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function required(name) {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(`${name} is not set. See .env.example.`);
  }
  return value;
}

function optional(name, fallback = '') {
  return process.env[name]?.trim() || fallback;
}

export function loadConfig() {
  return {
    discord: {
      token: required('DISCORD_BOT_TOKEN'),
      // Commands go to this server straight away, and who sees them can only be chosen per server
      guildId: optional('DISCORD_GUILD_ID'),
      // The Discord application (the same one OzSystems signs members in with): for the one-time approval to choose
      // who sees each command. applicationId is filled in once connected.
      clientId: optional('DISCORD_CLIENT_ID'),
      clientSecret: optional('DISCORD_CLIENT_SECRET'),
      authRedirect: optional('DISCORD_AUTH_REDIRECT', 'http://localhost:53682/'),
      applicationId: null,
      // Discord roles commands can be shown to (visibleToRole)
      roles: {
        relink: optional('DISCORD_RELINK_ROLE'),
      },
    },
    ozsystems: {
      url: optional('OZSYSTEMS_URL', 'https://ozsystems.org').replace(/\/+$/, ''),
    },
    // The forums /feature and /bug post in. Each needs a tag per project; the bot adds any that are missing when it
    // starts. pingRole is mentioned on every post (the Lead Developer role); blank for none.
    forums: {
      feature: optional('DISCORD_FEATURE_FORUM'),
      bug: optional('DISCORD_BUG_FORUM'),
      pingRole: optional('DISCORD_REPORT_PING_ROLE'),
    },
    // OzPAX, for /flight and /stats, with OzPAX's OZPAX_BOT_TOKEN. Without the token, both say so.
    ozpax: {
      url: optional('OZPAX_URL', 'https://ozpax.org').replace(/\/+$/, ''),
      token: optional('OZPAX_BOT_TOKEN'),
    },
    // OzServer-API, for the controlling in /stats, with its SESSIONS_TOKEN
    ozserver: {
      url: optional('OZSERVER_API_URL', 'https://api.ozserver.org').replace(/\/+$/, ''),
      token: optional('OZSERVER_SESSIONS_TOKEN'),
    },
    // OzBays, for the bays in /stats, with OzBays' OZBAYS_BOT_TOKEN. Without the token, /stats leaves them out.
    ozbays: {
      url: optional('OZBAYS_URL', 'https://ozbays.org').replace(/\/+$/, ''),
      token: optional('OZBAYS_BOT_TOKEN'),
    },
    // OzSystems' database, read only. Without it, commands that need an attribute are refused.
    db: {
      host: optional('DB_HOST'),
      port: Number(optional('DB_PORT', '3306')),
      database: optional('DB_DATABASE'),
      user: optional('DB_USERNAME'),
      password: optional('DB_PASSWORD'),
      ssl: optional('DB_SSL', 'off'), // off, on (encrypted), or verify (encrypted, certificate checked)
    },
    visibilityMinutes: Number(optional('VISIBILITY_SYNC_MINUTES', '5')),
    dataDir: path.resolve(root, optional('DATA_DIR', 'data')),
  };
}
