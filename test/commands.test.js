import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ActivityType } from 'discord.js';
import { commands } from '../src/commands/index.js';
import { presenceFor } from '../src/presence.js';

test('/restart and /status need Bot Admin; /relink is for the relink role', () => {
  assert.equal(commands.get('restart').attribute, 'bot admin');
  assert.equal(commands.get('status').attribute, 'bot admin');
  assert.equal(commands.get('relink').attribute, undefined);
  assert.equal(commands.get('relink').visibleToRole, 'relink');
});

test('every command builds a valid definition', () => {
  for (const command of commands.values()) {
    const json = command.data.toJSON();
    assert.ok(json.name && json.description, `${json.name} has a name and description`);
    assert.equal(typeof command.execute, 'function');
  }
});

test('a custom status shows its text alone; other types show it after Playing etc.', () => {
  assert.deepEqual(presenceFor({ text: 'Watching the skies', type: 'custom' }).activities, [
    { type: ActivityType.Custom, name: 'Custom Status', state: 'Watching the skies' },
  ]);
  assert.deepEqual(presenceFor({ text: 'vatSys', type: 'playing' }).activities, [{ type: ActivityType.Playing, name: 'vatSys' }]);
  assert.deepEqual(presenceFor(null).activities, []);
});

/** Runs /relink for someone the database describes as given, and returns what they were shown. */
async function relinkFor(member, { dbDown = false } = {}) {
  let reply;
  const interaction = { user: { id: '111' }, editReply: async (value) => (reply = value) };
  const db = {
    async member() {
      if (dbDown) {
        throw new Error('down');
      }
      return member;
    },
  };
  await commands.get('relink').execute(interaction, { db, config: { ozsystems: { url: 'https://oz.test' } }, log: { warn() {} } });
  return reply;
}

const button = (reply) => reply.components[0].toJSON().components[0];

test('/relink gives a refresh link to members whose sign-in is not kept, and a link link to those not linked', async () => {
  const refresh = await relinkFor({ cid: '1', kept: false });
  assert.equal(button(refresh).url, 'https://oz.test/profile/discord/refresh');
  assert.equal(button(refresh).label, 'Refresh Discord connection');

  assert.equal(button(await relinkFor(null)).label, 'Link Discord');
  assert.equal(button(await relinkFor(null, { dbDown: true })).url, 'https://oz.test/profile/discord/refresh');
});

test('/relink tells members who are up to date there is nothing to do', async () => {
  assert.match(await relinkFor({ cid: '1', kept: true }), /up to date/);
});
