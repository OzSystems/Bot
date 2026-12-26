import assert from 'node:assert/strict';
import { test } from 'node:test';
import { commands } from '../src/commands/index.js';
import { planEmbed, routeLine } from '../src/commands/flight.js';
import { displayName, profileEmbed } from '../src/commands/me.js';
import { cooldownLeft, COOLDOWN_MS, resetCooldowns } from '../src/commands/report.js';
import { DatabaseUnavailable } from '../src/db.js';
import { missingTags, PROJECTS, tagIds } from '../src/forums.js';
import { usageEmbed } from '../src/commands/usage.js';
import { hourKey, Usage } from '../src/usage.js';

const config = { ozsystems: { url: 'https://oz.test' }, ozpax: { url: 'https://pax.test', token: 'bot_key' }, forums: { feature: 'F1', bug: 'B1', pingRole: 'R1' } };
const log = { info() {}, warn() {}, error() {} };

test('/me, /flight, /feature and /bug are open to everyone; /feature and /bug open a form', () => {
  for (const name of ['me', 'flight', 'feature', 'bug']) {
    const command = commands.get(name);
    assert.ok(command, `/${name} is registered`);
    assert.equal(command.attribute, undefined);
    assert.equal(command.data.toJSON().default_member_permissions, undefined, `/${name} is shown to everyone`);
  }
  assert.equal(commands.get('feature').modal, true);
  assert.equal(commands.get('bug').modal, true);
  assert.deepEqual(commands.get('bug').data.toJSON().options[0].choices.map((choice) => choice.value), ['OzBays', 'OzServer', 'OzPAX', 'OzSystems', 'OzBot']);
});

// --- forums ---

test('a forum is given the project tags it lacks, matched without case, and nothing else', () => {
  assert.deepEqual(missingTags(['ozbays', 'OzServer', 'OzPAX', 'OzBot', 'Fixed']), [{ name: 'OzSystems', moderated: false }]);
  assert.deepEqual(missingTags(PROJECTS), []);
});

test('tags are found by name, and a missing one is an error', () => {
  const tags = [{ id: '1', name: 'OzBays' }, { id: '2', name: 'Investigating' }];
  assert.deepEqual(tagIds(tags, ['ozbays', 'Investigating']), ['1', '2']);
  assert.throws(() => tagIds(tags, ['OzPAX']), /no "OzPAX" tag/);
});

// --- /me ---

const profile = {
  cid: '1234567', firstName: 'Jane', lastName: 'Smith', nameFormat: 2, active: true, suspended: false, kept: true,
  createdAt: new Date('2026-01-01T00:00:00Z'), lastSeen: null, roles: ['Maintainer', 'VATSIM Member'],
  sites: [{ name: 'OzBays', firstSignedIn: new Date('2026-02-01T00:00:00Z'), lastSignedIn: new Date('2026-12-01T00:00:00Z') }],
};

test('the name is shown as the member chose on their profile', () => {
  assert.equal(displayName({ ...profile, nameFormat: 0 }), '1234567');
  assert.equal(displayName({ ...profile, nameFormat: 1 }), 'Jane');
  assert.equal(displayName({ ...profile, nameFormat: 2 }), 'Jane S');
  assert.equal(displayName({ ...profile, nameFormat: 3 }), 'Jane Smith');
});

test('/me shows the account, roles in order and sites, but never an email', () => {
  const json = JSON.stringify(profileEmbed(profile).toJSON());
  assert.match(json, /CID \*\*1234567\*\*/);
  assert.match(json, /Maintainer, VATSIM Member/);
  assert.match(json, /\*\*OzBays\*\*/);
  assert.doesNotMatch(json, /@/);
});

async function run(name, { db, fetch, options = {} } = {}) {
  let reply;
  const interaction = {
    user: { id: '111', tag: 'jane' },
    options: { getString: (key) => options[key] ?? null, getInteger: (key) => options[key] ?? null },
    editReply: async (value) => (reply = value),
  };
  await commands.get(name).execute(interaction, { db, config, log, fetch });
  return reply;
}

test('/me sends someone not linked to link, and says so when the database is down', async () => {
  const notLinked = await run('me', { db: { profile: async () => null } });
  assert.match(notLinked.content, /not linked/);
  assert.equal(notLinked.components[0].toJSON().components[0].url, 'https://oz.test/profile/discord/refresh');

  const down = await run('me', { db: { profile: async () => { throw new DatabaseUnavailable('down'); } } });
  assert.match(down, /Couldn't read/);

  const linked = await run('me', { db: { profile: async () => profile } });
  assert.equal(linked.embeds[0].toJSON().title, 'Jane Smith');
});

// --- /flight ---

const plan = {
  seats: 180, aircraft: { icao: 'B738', name: 'Boeing 737-800', max_pax: 180 }, rerouted: {},
  routes: [
    { dep: 'YSSY', arr: 'YMML', dep_name: 'Sydney', arr_name: 'Melbourne', distance_nm: 382, waiting: 300, wanting: 200, direct: 150, connecting: 50, estimate: 180, flown_8w: 420 },
  ],
  plan_url: 'https://pax.test/dashboard/plan-flight?aircraft=B738', generated_at: '2026-12-24T10:00:00Z',
};

test('each suggestion shows the route, distance, passengers and how often it is flown', () => {
  const line = routeLine(plan.routes[0], 0);
  assert.match(line, /1\. YSSY \(Sydney\) → YMML \(Melbourne\)/);
  assert.match(line, /382 nm/);
  assert.match(line, /~180 passengers\*\* \(150 going there, 50 connecting\)/);
  assert.match(line, /flown 420× in 8 weeks/);
  assert.match(planEmbed(plan, { from: 'yssy', to: null }).toJSON().title, /from YSSY/);
});

test('/flight asks OzPAX for four suggestions with the bot token and the options given', async () => {
  let asked;
  const fetch = async (url, init) => {
    asked = { url, init };
    return { ok: true, status: 200, json: async () => plan };
  };

  const reply = await run('flight', { fetch, options: { from: 'yssy', aircraft: 'B738', max_distance: 800 } });

  const url = new URL(asked.url);
  assert.equal(url.origin + url.pathname, 'https://pax.test/api/v1/plan-flight');
  assert.deepEqual(Object.fromEntries(url.searchParams), { limit: '4', dep: 'yssy', aircraft: 'B738', max_nm: '800' });
  assert.equal(asked.init.headers.Authorization, 'Bearer bot_key');
  assert.equal(reply.components[0].toJSON().components[0].url, plan.plan_url);
});

test('/flight checks its options, and explains when OzPAX has nothing or refuses', async () => {
  const answer = (status, body = {}) => async () => ({ ok: status === 200, status, json: async () => body });

  assert.match(await run('flight', { options: { from: 'SYDNEY' } }), /ICAO/);
  assert.match(await run('flight', { fetch: answer(200, { ...plan, routes: [] }), options: { from: 'YBAS' } }), /Nobody is waiting.*YBAS/);
  assert.match(await run('flight', { fetch: answer(401) }), /aren't working/);
  assert.match(await run('flight', { fetch: answer(500) }), /couldn't plan/);
  assert.match(await run('flight', { fetch: async () => { throw new Error('timeout'); } }), /Couldn't reach OzPAX/);
});

// --- /feature and /bug ---

test('/bug opens a form for the project chosen', async () => {
  resetCooldowns();
  let modal;
  const interaction = { user: { id: '111' }, options: { getString: () => 'OzPAX' }, showModal: async (value) => (modal = value.toJSON()) };

  await commands.get('bug').execute(interaction, { config, log });

  assert.equal(modal.custom_id, 'bug:OzPAX');
  assert.equal(modal.title, 'Bug report for OzPAX');
  assert.deepEqual(modal.components.map((row) => row.components[0].custom_id), ['title', 'what', 'steps', 'where']);
});

test('a submitted form is posted in the forum with its project tag only, pinging the role, then counted and cooled down', async () => {
  resetCooldowns();
  let created;
  const forum = {
    type: 15, // GuildForum
    name: 'feature-requests',
    availableTags: [{ id: 't1', name: 'OzSystems' }, { id: 't2', name: 'Investigating' }],
    threads: { create: async (options) => ((created = options), { id: '999', url: 'https://discord.test/thread/999' }) },
  };
  const client = { channels: { fetch: async (id) => (id === 'F1' ? forum : null) } };
  const values = { title: 'Dark mode', idea: 'A dark theme', why: '' };
  let reply;
  const interaction = {
    customId: 'feature:OzSystems',
    user: { id: '111', tag: 'jane' },
    fields: { getTextInputValue: (id) => values[id] },
    editReply: async (value) => (reply = value),
  };

  const recorded = [];
  await commands.get('feature').submit(interaction, { client, config, db: { member: async () => ({ cid: '1234567' }) }, log, usage: { record: (name) => recorded.push(name) } });

  assert.equal(created.name, 'Dark mode');
  assert.deepEqual(created.appliedTags, ['t1'], 'no Investigating tag');
  assert.equal(created.message.content, 'Posted by <@111> (CID 1234567)\n<@&R1>');
  assert.deepEqual(created.message.allowedMentions, { users: ['111'], roles: ['R1'] });
  assert.deepEqual(recorded, ['feature']);
  const embed = created.message.embeds[0].toJSON();
  assert.equal(embed.description, 'A dark theme');
  assert.deepEqual(embed.fields.map((field) => field.name), ['Project'], 'an empty optional field is left out');
  assert.match(reply, /discord\.test\/thread\/999/);

  assert.ok(cooldownLeft('feature', '111') > 0);
  assert.equal(cooldownLeft('feature', '111', Date.now() + COOLDOWN_MS + 1000), 0);
  assert.equal(cooldownLeft('bug', '111'), 0, 'each kind has its own cooldown');
});

// --- /usage ---

/** A State kept in memory. */
const memoryState = () => {
  const files = {};
  return { read: (name) => files[name] ?? null, write: (name, value) => (files[name] = JSON.parse(JSON.stringify(value))), files };
};

test('/usage needs Bot Admin', () => {
  assert.equal(commands.get('usage').attribute, 'bot admin');
});

test('uses are counted by the hour and reported for the last day, week and month', () => {
  let now = Date.parse('2026-12-24T10:30:00Z');
  const state = memoryState();
  const usage = new Usage(state, { now: () => now });

  usage.record('me');
  usage.record('me');
  now -= 3 * 24 * 60 * 60_000; // three days ago
  usage.record('flight');
  now -= 20 * 24 * 60 * 60_000; // 23 days ago
  usage.record('me');
  now = Date.parse('2026-12-24T10:30:00Z');

  const { rows } = new Usage(state, { now: () => now }).report(['me', 'flight', 'bug']); // read back from the file
  assert.deepEqual(rows, [
    { command: 'me', day: 2, week: 2, month: 3 },
    { command: 'flight', day: 0, week: 1, month: 1 },
    { command: 'bug', day: 0, week: 0, month: 0 },
  ]);
});

test('uses counted before a command was renamed show under its new name', () => {
  const now = Date.parse('2026-12-24T10:30:00Z');
  const state = memoryState();
  state.write('usage.json', { [hourKey(now)]: { restart: 2, 'bot-restart': 1, status: 1 } });
  assert.deepEqual(new Usage(state, { now: () => now }).report(['bot-restart', 'bot-status']).rows, [
    { command: 'bot-restart', day: 3, week: 3, month: 3 },
    { command: 'bot-status', day: 1, week: 1, month: 1 },
  ]);
});

test('counts older than 31 days are dropped', () => {
  let now = Date.parse('2026-11-01T00:00:00Z');
  const state = memoryState();
  const usage = new Usage(state, { now: () => now });
  usage.record('me');
  now = Date.parse('2026-12-24T00:00:00Z');
  usage.record('flight');

  assert.deepEqual(Object.keys(state.files['usage.json']), [hourKey(now)]);
});

test('/usage shows the totals, a bar for each command used, and those not used', () => {
  const now = Date.parse('2026-12-24T10:00:00Z');
  const rows = [{ command: 'flight', day: 2, week: 5, month: 10 }, { command: 'me', day: 0, week: 1, month: 1 }, { command: 'bug', day: 0, week: 0, month: 0 }];
  const embed = usageEmbed({ rows, since: now - 60 * 60_000 }, now).toJSON();
  assert.match(embed.description, /11 commands in 30 days/);
  assert.match(embed.description, /\*\*6\*\* in 7 days · \*\*2\*\* in 24 hours/);
  assert.match(embed.description, /`\/flight █{10}` \*\*10\*\* · 7d 5 · 24h 2/);
  assert.match(embed.description, /`\/me     █░{9}` \*\*1\*\* · 7d 1 · 24h 0/);
  assert.equal(embed.fields[0].value, '`/bug`');
  assert.match(embed.fields[1].name, /Counting since/);

  const quiet = usageEmbed({ rows: [rows[2]], since: null }, now).toJSON();
  assert.match(quiet.description, /No commands used/);
});

test('a form for a project that no longer exists is refused', async () => {
  let reply;
  await commands.get('bug').submit({ customId: 'bug:Nope', editReply: async (value) => (reply = value) }, { config, log });
  assert.match(reply, /out of date/);
});
