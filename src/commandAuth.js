// The Discord sign-in the bot uses to choose who sees each command. Discord only lets a person with Manage Server do
// that, not a bot, so a server admin approves it once (npm run authorise, see the README). It is kept in the data
// folder and renewed before it runs out; it is read from disk each time, so a new approval is picked up straight away.

const FILE = 'command-permissions-auth.json';
const SCOPES = 'identify applications.commands.permissions.update';
const API = 'https://discord.com/api/v10';

export class CommandAuth {
  constructor({ clientId, clientSecret, authRedirect }, state, fetchImpl = fetch) {
    this.clientId = clientId;
    this.clientSecret = clientSecret;
    this.redirectUri = authRedirect;
    this.state = state;
    this.fetch = fetchImpl;
  }

  get configured() {
    return Boolean(this.clientId && this.clientSecret);
  }

  get approved() {
    return Boolean(this.state.read(FILE)?.refresh_token);
  }

  /** Who approved it, for the logs. */
  get approvedBy() {
    return this.state.read(FILE)?.by ?? null;
  }

  authorizeUrl() {
    return `https://discord.com/oauth2/authorize?${new URLSearchParams({
      client_id: this.clientId,
      response_type: 'code',
      redirect_uri: this.redirectUri,
      scope: SCOPES,
      prompt: 'consent',
    })}`;
  }

  /** Swaps the code (or the whole address Discord sent the browser to) for a sign-in, and keeps it. */
  async approve(codeOrUrl) {
    const code = codeOrUrl.includes('code=') ? new URL(codeOrUrl).searchParams.get('code') : codeOrUrl.trim();
    const tokens = await this.#token({ grant_type: 'authorization_code', code, redirect_uri: this.redirectUri });

    const me = await this.fetch(`${API}/oauth2/@me`, { headers: { Authorization: `Bearer ${tokens.access_token}` } });
    const by = me.ok ? (await me.json()).user : null;

    this.#keep(tokens, by ? `${by.username} (${by.id})` : 'unknown');
    return by;
  }

  /** A current access token, or null if nobody has approved it or the approval was taken away. */
  async accessToken() {
    const kept = this.state.read(FILE);
    if (!kept?.refresh_token) {
      return null;
    }

    if (Date.now() < kept.expires_at - 24 * 60 * 60_000) {
      return kept.access_token;
    }

    try {
      const tokens = await this.#token({ grant_type: 'refresh_token', refresh_token: kept.refresh_token });
      this.#keep(tokens, kept.by);
      return tokens.access_token;
    } catch (err) {
      if (err.revoked) {
        this.forget();
        return null;
      }
      throw err;
    }
  }

  /** After Discord refused the token: renew it now rather than at its expiry. */
  expire() {
    const kept = this.state.read(FILE);
    if (kept) {
      this.state.write(FILE, { ...kept, expires_at: 0 });
    }
  }

  forget() {
    this.state.remove(FILE);
  }

  #keep(tokens, by) {
    this.state.write(FILE, {
      access_token: tokens.access_token,
      refresh_token: tokens.refresh_token,
      expires_at: Date.now() + (tokens.expires_in ?? 604800) * 1000,
      by,
    });
  }

  async #token(params) {
    const response = await this.fetch(`${API}/oauth2/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ client_id: this.clientId, client_secret: this.clientSecret, ...params }),
      signal: AbortSignal.timeout(10_000),
    });
    const body = await response.json().catch(() => ({}));

    if (!response.ok) {
      const err = new Error(`Discord refused the sign-in: ${body.error_description ?? body.error ?? `HTTP ${response.status}`}`);
      err.revoked = body.error === 'invalid_grant';
      throw err;
    }
    return body;
  }
}
