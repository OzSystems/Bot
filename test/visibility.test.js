import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { CommandAuth } from '../src/commandAuth.js';
import { commands } from '../src/commands/index.js';
import { State } from '../src/state.js';
import { CommandVisibility, PERMISSION_TYPE } from '../src/visibility.js';

// No command uses visibleToRole at the moment
const withRoleCommand = new Map([['role-only', { data: { name: 'role-only' }, visibleToRole: 'relink' }], ...commands]);

const silent = { info() {}, warn() {}, error() {} };

function setup({ admins = ['111', '222'], dbDown = false, approved = true, discord = () => new Response('{}', { status: 200 }) } = {}) {
  const state = new State(fs.mkdtempSync(path.join(os.tmpdir(), 'ozbot-')));
  if (approved) {
    state.write('command-permissions-auth.json', { access_token: 'access', refresh_token: 'refresh', expires_at: Date.now() + 7 * 86_400_000, by: 'admin' });
  }

  const sent = [];
  const fetchImpl = async (url, options = {}) => {
    sent.push({ url, method: options.method ?? 'GET', headers: options.headers, body: options.body });
    return discord(url, options);
  };

  const config = { discord: { guildId: 'guild', applicationId: 'app', clientId: 'client', clientSecret: 'secret', authRedirect: 'http://localhost:53682/', roles: { relink: '850' } } };
  const db = {
    async discordIdsWithAttribute() {
      if (dbDown) {
        throw new Error('database down');
      }
      return admins;
    },
  };
  const auth = new CommandAuth(config.discord, state, fetchImpl);
  const visibility = new CommandVisibility({ commands: withRoleCommand, db, auth, config, log: silent, fetchImpl });
  visibility.registered = new Map([['role-only', 'c-role'], ['relink', 'c-relink'], ['bot-restart', 'c-restart'], ['bot-status', 'c-status']]);

  return { visibility, sent, state };
}

const puts = (sent) => sent.filter((request) => request.method === 'PUT');
const permissionsSentTo = (sent, commandId) => JSON.parse(puts(sent).find((request) => request.url.includes(`/commands/${commandId}/`)).body).permissions;

test('restricted commands are registered hidden from everyone but server admins', () => {
  for (const name of ['bot-restart', 'bot-status']) {
    assert.equal(commands.get(name).data.toJSON().default_member_permissions, '0', name);
  }
});

test('Bot Admin commands are shown to exactly the members with the attribute, a role command to its role, and nothing is set for /relink', async () => {
  const { visibility, sent } = setup();

  await visibility.sync();

  assert.equal(puts(sent).length, 3);
  const expected = [
    { id: '111', type: PERMISSION_TYPE.USER, permission: true },
    { id: '222', type: PERMISSION_TYPE.USER, permission: true },
  ];
  assert.deepEqual(permissionsSentTo(sent, 'c-restart'), expected);
  assert.deepEqual(permissionsSentTo(sent, 'c-status'), expected);
  assert.deepEqual(permissionsSentTo(sent, 'c-role'), [{ id: '850', type: PERMISSION_TYPE.ROLE, permission: true }]);
  assert.equal(puts(sent)[0].headers.Authorization, 'Bearer access');
  assert.match(puts(sent)[0].url, /applications\/app\/guilds\/guild\/commands\/c-\w+\/permissions$/);
});

test('nothing is sent again until someone gains or loses the attribute', async () => {
  const admins = ['111'];
  const { visibility, sent } = setup({ admins });

  await visibility.sync();
  await visibility.sync();
  assert.equal(puts(sent).length, 3);

  admins.push('333');
  await visibility.sync();
  assert.equal(puts(sent).length, 5, 'only /bot-restart and /bot-status change');
});

test('when nobody has the attribute, only server admins see the command', async () => {
  const { visibility, sent } = setup({ admins: [] });
  await visibility.sync();
  assert.deepEqual(permissionsSentTo(sent, 'c-restart'), []);
});

test('when the database cannot be read, who sees attribute commands is left as it is', async () => {
  const { visibility, sent } = setup({ dbDown: true });
  await visibility.sync();
  assert.deepEqual(puts(sent).map((request) => request.url.split('/commands/')[1]), ['c-role/permissions']);
});

test('without the one-time approval nothing is sent', async () => {
  const { visibility, sent } = setup({ approved: false });
  await visibility.sync();
  assert.equal(sent.length, 0);
});

test('a refused token is renewed once; an approval taken away is forgotten', async () => {
  let renewed = 0;
  const { visibility, sent, state } = setup({
    discord: (url, options) => {
      if (url.endsWith('/oauth2/token')) {
        renewed += 1;
        return new Response(JSON.stringify({ error: 'invalid_grant' }), { status: 400 });
      }
      return new Response('{}', { status: options.headers.Authorization === 'Bearer access' ? 401 : 200 });
    },
  });

  await visibility.sync();

  assert.equal(renewed, 1);
  assert.equal(state.read('command-permissions-auth.json'), null);
  assert.equal(puts(sent).length, 1, 'stops after the first refusal');
});

test('at most 100 members can be listed on a command', async () => {
  const { visibility, sent } = setup({ admins: Array.from({ length: 120 }, (_, i) => String(1000 + i)) });
  await visibility.sync();
  assert.equal(permissionsSentTo(sent, 'c-restart').length, 100);
});
