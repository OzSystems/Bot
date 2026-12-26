import assert from 'node:assert/strict';
import { test } from 'node:test';
import { attributeLabel, checkAccess } from '../src/access.js';
import { DatabaseUnavailable } from '../src/db.js';

const URL = 'https://oz.test';

/** Stands in for the database: members by Discord ID. */
function fakeDb(members = {}, { down = false } = {}) {
  const asked = [];
  return {
    asked,
    async member(discordId, attribute) {
      asked.push(discordId);
      if (down) {
        throw new DatabaseUnavailable('could not read the OzSystems database: ECONNREFUSED');
      }
      const member = members[discordId];
      return member ? { cid: member.cid, active: member.active, kept: false, hasAttribute: member.active && member.attributes.includes(attribute) } : null;
    },
  };
}

const db = fakeDb({
  111: { cid: '1', active: true, attributes: ['bot admin'] },
  222: { cid: '2', active: true, attributes: [] },
  333: { cid: '3', active: false, attributes: ['bot admin'] },
});

const open = { data: { name: 'ping' } };
const admin = { data: { name: 'bot-restart' }, attribute: 'bot admin' };

test('a command without an attribute is open to anyone, without reading the database', async () => {
  const quiet = fakeDb();
  assert.deepEqual(await checkAccess(open, '222', quiet, URL), { allowed: true });
  assert.equal(quiet.asked.length, 0);
});

test('a command with an attribute needs it on an active, linked account', async () => {
  assert.equal((await checkAccess(admin, '111', db, URL)).allowed, true);

  const member = await checkAccess(admin, '222', db, URL);
  assert.equal(member.allowed, false);
  assert.match(member.message, /Bot Admin/);

  assert.equal((await checkAccess(admin, '333', db, URL)).allowed, false, 'suspended');
});

test('someone with no linked account is sent to link it', async () => {
  const result = await checkAccess(admin, '999', db, URL);
  assert.equal(result.allowed, false);
  assert.match(result.message, /oz\.test\/profile\/discord\/refresh/);
});

test('when the database cannot be read, the answer is no', async () => {
  const result = await checkAccess(admin, '111', fakeDb({}, { down: true }), URL);
  assert.equal(result.allowed, false);
  assert.match(result.message, /Couldn't check/);
});

test('attribute labels read as on the website', () => {
  assert.equal(attributeLabel('bot admin'), 'Bot Admin');
});
