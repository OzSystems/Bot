// The OzSystems Discord bot: stays connected to Discord, answers slash commands, and keeps who sees each command in
// step with OzSystems.

import { Client, Events, GatewayIntentBits, MessageFlags, Routes, Status } from 'discord.js';
import { checkAccess } from './access.js';
import { CommandAuth } from './commandAuth.js';
import { commands } from './commands/index.js';
import { ensureForumTags } from './forums.js';
import { PENDING_RESTART } from './commands/restart.js';
import { loadConfig } from './config.js';
import { Database } from './db.js';
import { log } from './log.js';
import { restorePresence } from './presence.js';
import { State } from './state.js';
import { Usage } from './usage.js';
import { CommandVisibility } from './visibility.js';

const HEARTBEAT_MS = 60_000;

const config = loadConfig();
const state = new State(config.dataDir);
const usage = new Usage(state);
const db = new Database(config.db);
const auth = new CommandAuth(config.discord, state);
const visibility = new CommandVisibility({ commands, db, auth, config, log });
const client = new Client({ intents: [GatewayIntentBits.Guilds] });

let heartbeat = null;
let visibilityTimer = null;
let stopping = false;

async function shutdown(reason, code = 0) {
  if (stopping) {
    return;
  }
  stopping = true;
  log.info(`stopping: ${reason}`);
  clearInterval(heartbeat);
  clearInterval(visibilityTimer);
  state.remove('.heartbeat');
  await client.destroy().catch(() => {});
  await db.close().catch(() => {});
  process.exit(code);
}

const context = { client, config, state, db, log, shutdown, usage, commandNames: [...commands.keys()] };

async function registerCommands() {
  const definitions = [...commands.values()].map((command) => command.data.toJSON());

  const registered = config.discord.guildId
    ? await client.application.commands.set(definitions, config.discord.guildId)
    : await client.application.commands.set(definitions);

  visibility.registered = new Map(registered.map((command) => [command.name, command.id]));
  log.info(
    config.discord.guildId
      ? `registered ${definitions.length} commands in server ${config.discord.guildId}`
      : `registered ${definitions.length} global commands (Discord can take up to an hour to show them, and who sees them can't be chosen)`,
  );
}

/** After /bot-restart, change "Restarting…" on the same reply to say the bot is back. */
async function finishRestart() {
  const pending = state.read(PENDING_RESTART);
  if (!pending) {
    return;
  }
  state.remove(PENDING_RESTART);

  if (Date.now() - pending.at > 14 * 60_000) {
    return; // the interaction's token has run out
  }

  const seconds = Math.max(1, Math.round((Date.now() - pending.at) / 1000));
  await client.rest
    .patch(Routes.webhookMessage(pending.applicationId, pending.token), { body: { content: `Restarted. Back online after ${seconds}s.` }, auth: false })
    .catch((err) => log.warn(`could not update the restart reply: ${err.message}`));
}

client.once(Events.ClientReady, async () => {
  log.info(`connected to Discord as ${client.user.tag}`);
  config.discord.applicationId = client.application.id;

  restorePresence(client, state);
  state.heartbeat();
  heartbeat = setInterval(() => {
    if (client.ws.status === Status.Ready) {
      state.heartbeat();
    }
  }, HEARTBEAT_MS);

  if (!db.configured) {
    log.warn('the OzSystems database is not set up (DB_HOST etc.): commands that need an attribute will be refused');
  }
  if (!auth.configured) {
    log.warn('DISCORD_CLIENT_ID / DISCORD_CLIENT_SECRET are not set: restricted commands show only to server admins');
  }

  try {
    await registerCommands();
  } catch (err) {
    log.error('could not register commands', err);
  }

  await finishRestart();

  for (const forumId of [config.forums.feature, config.forums.bug]) {
    await ensureForumTags(client, forumId, log);
  }

  const syncVisibility = () => visibility.sync().catch((err) => log.error('could not update who sees commands', err));
  await syncVisibility();
  visibilityTimer = setInterval(syncVisibility, config.visibilityMinutes * 60_000);
});

/** A form sent back: to the submit of the command whose name starts its custom id. */
async function handleModalSubmit(interaction) {
  const command = commands.get(interaction.customId.split(':')[0]);
  if (!command?.submit) {
    return;
  }

  const who = `${interaction.user.tag} (${interaction.user.id})`;

  try {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    await command.submit(interaction, context);
  } catch (err) {
    log.error(`/${command.data.name} form failed for ${who}`, err);
    await interaction.editReply({ content: 'Something went wrong posting that. Try again shortly.' }).catch(() => {});
  }
}

client.on(Events.InteractionCreate, async (interaction) => {
  if (interaction.isModalSubmit()) {
    await handleModalSubmit(interaction);
    return;
  }

  if (!interaction.isChatInputCommand()) {
    return;
  }

  const command = commands.get(interaction.commandName);
  if (!command) {
    return;
  }

  const who = `${interaction.user.tag} (${interaction.user.id})`;

  try {
    // Answer within Discord's three seconds; reading the database can take longer. A command that opens a form
    // answers with the form itself instead.
    if (!command.modal) {
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    }

    const access = await checkAccess(command, interaction.user.id, db, config.ozsystems.url);
    if (!access.allowed) {
      log.info(`/${command.data.name} refused for ${who}: ${access.reason}`);
      await (interaction.deferred ? interaction.editReply(access.message) : interaction.reply({ content: access.message, flags: MessageFlags.Ephemeral }));
      return;
    }

    await command.execute(interaction, context);

    // A form command is counted when its form is posted (in its submit), not when the form is opened
    if (!command.modal) {
      usage.record(command.data.name);
    }
  } catch (err) {
    log.error(`/${command.data.name} failed for ${who}`, err);
    const reply = { content: 'Something went wrong. Try again shortly.' };
    await (interaction.deferred || interaction.replied ? interaction.editReply(reply) : interaction.reply({ ...reply, flags: MessageFlags.Ephemeral })).catch(() => {});
  }
});

client.on(Events.ShardDisconnect, () => log.warn('disconnected from Discord; reconnecting'));
client.on(Events.ShardResume, () => log.info('reconnected to Discord'));
client.on(Events.Error, (err) => log.error('Discord client error', err));

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('unhandledRejection', (err) => log.error('unhandled rejection', err));

log.info(`starting; OzSystems database ${db.configured ? `${config.db.host}/${config.db.database}` : 'not set up'}`);
await client.login(config.discord.token);
