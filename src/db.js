// OzSystems' database, read only. Everything the bot knows about members comes from here: who is linked to which
// Discord account, whether they are active, and their attributes (given to them directly or through a role, as on
// the website; Lead Developers have every attribute).

import mysql from 'mysql2/promise';

const USER_MODEL = 'App\\Models\\User';
const LEAD_ROLE = 'Lead Developer';

export class DatabaseUnavailable extends Error {}

/** SQL that is true when the user aliased u has the attribute given as the next parameter. */
const HAS_ATTRIBUTE = `(
  EXISTS (SELECT 1 FROM model_has_permissions mp JOIN permissions p ON p.id = mp.permission_id
          WHERE mp.model_type = '${USER_MODEL.replace(/\\/g, '\\\\')}' AND mp.model_id = u.id AND p.name = ?)
  OR EXISTS (SELECT 1 FROM model_has_roles mr JOIN role_has_permissions rp ON rp.role_id = mr.role_id
             JOIN permissions p ON p.id = rp.permission_id
             WHERE mr.model_type = '${USER_MODEL.replace(/\\/g, '\\\\')}' AND mr.model_id = u.id AND p.name = ?)
  OR EXISTS (SELECT 1 FROM model_has_roles mr JOIN roles r ON r.id = mr.role_id
             WHERE mr.model_type = '${USER_MODEL.replace(/\\/g, '\\\\')}' AND mr.model_id = u.id AND r.name = '${LEAD_ROLE}')
)`;

const ACTIVE = 'u.deleted = 0 AND u.suspended_at IS NULL';

export class Database {
  constructor({ host, port, database, user, password, ssl }) {
    this.configured = Boolean(host && database && user);
    this.pool = this.configured
      ? mysql.createPool({
          host,
          port,
          database,
          user,
          password,
          ssl: ssl === 'verify' ? { rejectUnauthorized: true } : ssl === 'on' ? { rejectUnauthorized: false } : undefined,
          connectionLimit: 2,
          connectTimeout: 10_000,
          enableKeepAlive: true,
          supportBigNumbers: true,
          bigNumberStrings: true,
        })
      : null;
  }

  /**
   * The member linked to a Discord user, or null if nobody is: their CID, whether their account is active, whether
   * OzSystems keeps their Discord sign-in, and (given an attribute) whether they have it.
   */
  async member(discordId, attribute = null) {
    const rows = await this.#query(
      `SELECT u.id AS cid, (${ACTIVE}) AS active, (u.discord_refresh_token IS NOT NULL) AS kept,
              ${attribute ? HAS_ATTRIBUTE : 'FALSE'} AS has_attribute
       FROM users u WHERE u.discord_user_id = ? LIMIT 1`,
      attribute ? [attribute, attribute, discordId] : [discordId],
    );

    if (rows.length === 0) {
      return null;
    }

    const [row] = rows;
    return { cid: String(row.cid), active: Boolean(row.active), kept: Boolean(row.kept), hasAttribute: Boolean(row.active && row.has_attribute) };
  }

  /** The Discord IDs of every active, linked member with the attribute. */
  async discordIdsWithAttribute(attribute) {
    const rows = await this.#query(
      `SELECT u.discord_user_id AS discord_id FROM users u
       WHERE u.discord_user_id IS NOT NULL AND ${ACTIVE} AND ${HAS_ATTRIBUTE}
       ORDER BY u.id`,
      [attribute, attribute],
    );
    return rows.map((row) => String(row.discord_id));
  }

  async close() {
    await this.pool?.end();
  }

  async #query(sql, params) {
    if (!this.pool) {
      throw new DatabaseUnavailable('the OzSystems database is not set up (DB_HOST, DB_DATABASE, DB_USERNAME)');
    }
    try {
      const [rows] = await this.pool.query(sql, params);
      return rows;
    } catch (err) {
      throw new DatabaseUnavailable(`could not read the OzSystems database: ${err.code ?? err.message}`);
    }
  }
}
