// Who sees each command in Discord's / list, kept in step with OzSystems every few minutes:
//   a command with an attribute     only members with that attribute (up to Discord's 100 per command)
//   a command with visibleToRole    only members with that Discord role (/relink: the relink role)
//   any other command               everyone
// Restricted commands are registered hidden by default, so until this has run (or while the database can't be read)
// they show only to server admins. Discord always shows every command to server admins.

const API = 'https://discord.com/api/v10';
const MAX_PERMISSIONS = 100;

export const PERMISSION_TYPE = { ROLE: 1, USER: 2 };

export class CommandVisibility {
  #applied = new Map(); // command ID -> the permissions last sent, as JSON
  #warned = new Set();

  constructor({ commands, db, auth, config, log, fetchImpl = fetch }) {
    this.commands = commands;
    this.db = db;
    this.auth = auth;
    this.config = config;
    this.log = log;
    this.fetch = fetchImpl;
    this.registered = new Map(); // command name -> Discord's command ID
  }

  /** The permissions a command should have, or null for one everyone sees. */
  async permissionsFor(command) {
    if (command.attribute) {
      const ids = await this.db.discordIdsWithAttribute(command.attribute);
      if (ids.length > MAX_PERMISSIONS) {
        this.#warnOnce(`limit:${command.data.name}`, `/${command.data.name}: ${ids.length} members have ${command.attribute}, but Discord shows a command to at most ${MAX_PERMISSIONS}; the rest can still use it, they just won't see it`);
      }
      return ids.slice(0, MAX_PERMISSIONS).map((id) => ({ id, type: PERMISSION_TYPE.USER, permission: true }));
    }

    if (command.visibleToRole) {
      const roleId = this.config.discord.roles[command.visibleToRole];
      return roleId ? [{ id: roleId, type: PERMISSION_TYPE.ROLE, permission: true }] : [];
    }

    return null;
  }

  async sync() {
    const { guildId, applicationId } = this.config.discord;
    if (!guildId || !applicationId) {
      return;
    }

    let token = await this.auth.accessToken();
    if (!token) {
      this.#warnOnce('auth', 'nobody has approved choosing who sees commands yet (npm run authorise): restricted commands show only to server admins');
      return;
    }
    this.#warned.delete('auth');

    for (const command of this.commands.values()) {
      const commandId = this.registered.get(command.data.name);
      if (!commandId) {
        continue;
      }

      let permissions;
      try {
        permissions = await this.permissionsFor(command);
      } catch (err) {
        // Keep what Discord has rather than hiding the command from everyone
        this.#warnOnce('db', `could not work out who sees commands: ${err.message}`);
        return;
      }
      this.#warned.delete('db');

      if (permissions === null) {
        continue;
      }

      const json = JSON.stringify(permissions);
      if (this.#applied.get(commandId) === json) {
        continue;
      }

      let response = await this.#put(applicationId, guildId, commandId, permissions, token);
      if (response.status === 401) {
        this.auth.expire();
        token = await this.auth.accessToken();
        if (!token) {
          this.log.warn('the approval to choose who sees commands was taken away: run npm run authorise again');
          return;
        }
        response = await this.#put(applicationId, guildId, commandId, permissions, token);
      }

      if (!response.ok) {
        const body = await response.text().catch(() => '');
        this.log.warn(`could not set who sees /${command.data.name}: HTTP ${response.status} ${body.slice(0, 200)}`);
        continue;
      }

      this.#applied.set(commandId, json);
      this.log.info(`/${command.data.name} is now shown to ${describe(permissions)}`);
    }
  }

  #put(applicationId, guildId, commandId, permissions, token) {
    return this.fetch(`${API}/applications/${applicationId}/guilds/${guildId}/commands/${commandId}/permissions`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ permissions }),
      signal: AbortSignal.timeout(10_000),
    });
  }

  #warnOnce(key, message) {
    if (!this.#warned.has(key)) {
      this.#warned.add(key);
      this.log.warn(message);
    }
  }
}

function describe(permissions) {
  if (permissions.length === 0) {
    return 'server admins only';
  }
  const users = permissions.filter((p) => p.type === PERMISSION_TYPE.USER).length;
  const roles = permissions.filter((p) => p.type === PERMISSION_TYPE.ROLE).length;
  return [users && `${users} member${users === 1 ? '' : 's'}`, roles && `${roles} role${roles === 1 ? '' : 's'}`].filter(Boolean).join(' and ') + ' (and server admins)';
}
