import assert from 'node:assert/strict';
import { test } from 'node:test';
import { commands } from '../src/commands/index.js';
import { controllerEmbed, controllerSummary, periods, pilotEmbed, positionGroup } from '../src/commands/stats.js';
import { DatabaseUnavailable } from '../src/db.js';

const now = new Date('2026-12-15T10:00:00Z');
const session = (callsign, logon_at, last_seen_at) => ({ callsign, logon_at, last_seen_at });

const sessions = [
  session('ML-BLA_CTR', '2026-12-10T08:00:00Z', '2026-12-10T10:00:00Z'),
  session('SY_TWR', '2026-11-30T23:00:00Z', '2026-12-01T01:00:00Z'), // an hour each side of the month
  session('SY_APP', '2026-10-05T08:00:00Z', '2026-10-05T11:00:00Z'),
  session('ML-BLA_CTR', '2026-03-05T08:00:00Z', '2026-03-05T09:30:00Z'),
  session('AU_FMP', '2026-03-06T08:00:00Z', '2026-03-06T08:30:00Z'),
  session('SY_GND', '2025-12-31T22:00:00Z', '2025-12-31T23:00:00Z'), // last year
];

const flying = {
  month: { flights: 1, passengers: 150, top_route: { dep: 'YSSY', arr: 'YMML', flights: 1 }, top_departure: { icao: 'YSSY', name: 'Sydney', flights: 1 }, top_arrival: { icao: 'YMML', name: null, flights: 1 }, top_aircraft: { icao: 'B738', name: 'Boeing 737-800', flights: 1 } },
  year: { flights: 40, passengers: 5120, top_route: { dep: 'YMML', arr: 'YBBN', flights: 12 }, top_departure: { icao: 'YMML', name: 'Melbourne', flights: 20 }, top_arrival: { icao: 'YBBN', name: 'Brisbane', flights: 18 }, top_aircraft: { icao: 'A320', name: 'Airbus A320', flights: 25 } },
};
const parked = {
  month: { parked: 0, assigned: 0, parked_as_assigned: 0, top_bay: null },
  year: { parked: 9, assigned: 8, parked_as_assigned: 6, top_bay: { airport: 'YSSY', bay: '12', times: 3 } },
};

test('positions fall in ADC, TMA or ENR by their suffix', () => {
  const groups = ['SY_DEL', 'SY_GND', 'SY_TWR', 'SY_APP', 'SY_DEP', 'ML-BLA_CTR', 'AU_FSS', 'AU_FMP', 'SY_ATIS'].map(positionGroup);
  assert.deepEqual(groups, ['ADC', 'ADC', 'ADC', 'TMA', 'TMA', 'ENR', 'ENR', 'ENR', 'Other']);
});

test('the periods are the calendar month, quarter and year in UTC', () => {
  assert.deepEqual(periods(now).map(({ label, from }) => [label, new Date(from).toISOString().slice(0, 10)]), [['Dec', '2026-12-01'], ['Q4', '2026-10-01'], ['2026', '2026-01-01']]);
  assert.deepEqual(periods(new Date('2026-01-01T00:00:00Z')).map(({ label }) => label), ['Jan', 'Q1', '2026']);
});

test('hours and sessions count in each period, splitting a session that crosses into it', () => {
  const [month, quarter, year] = controllerSummary(sessions, now).periods;
  assert.deepEqual(month.hours, { ADC: 1, TMA: 0, ENR: 2, Other: 0 });
  assert.equal(month.sessions, 2);
  assert.deepEqual(quarter.hours, { ADC: 2, TMA: 3, ENR: 2, Other: 0 });
  assert.equal(quarter.sessions, 3);
  assert.deepEqual(year.hours, { ADC: 2, TMA: 3, ENR: 4, Other: 0 });
  assert.equal(year.total, 9);
  assert.equal(year.sessions, 5);
});

test('the three positions worked longest this year are listed', () => {
  assert.deepEqual(controllerSummary(sessions, now).top, [
    { callsign: 'ML-BLA_CTR', hours: 3.5, sessions: 2 },
    { callsign: 'SY_APP', hours: 3, sessions: 1 },
    { callsign: 'SY_TWR', hours: 2, sessions: 1 },
  ]);
});

test('controlling shows the year up top, a column for each period and bars that line up', () => {
  const embed = controllerEmbed(sessions, now).toJSON();
  assert.match(embed.description, /9\.0 h in 2026/);
  assert.deepEqual(embed.fields.map(({ name, inline }) => [name, inline ?? false]), [['Dec', true], ['Q4', true], ['2026', true], ['🏆 Top positions in 2026', false]]);
  assert.equal(embed.fields[0].value, '**3.0 h**\n2 sessions\n\nADC · 1.0 h\nTMA · 0.0 h\nENR · 2.0 h');
  const bars = embed.fields[3].value.split('\n').map((line) => line.split('`')[1]);
  assert.equal(bars.length, 3);
  assert.equal(new Set(bars.map((text) => text.length)).size, 1);

  const other = controllerEmbed([session('SY_ATIS', '2026-12-10T08:00:00Z', '2026-12-10T09:00:00Z')], now).toJSON();
  assert.match(other.fields[0].value, /Other · 1\.0 h/);
});

test('nothing recorded and nothing read are told apart', () => {
  assert.match(controllerEmbed([], now).toJSON().description, /No controlling recorded/);
  assert.match(controllerEmbed(null, now).toJSON().description, /Couldn't read/);
  const none = { flights: 0, passengers: 0, top_route: null, top_departure: null, top_arrival: null, top_aircraft: null };
  assert.match(pilotEmbed({ month: none, year: none }, undefined, now).toJSON().description, /No flights recorded/);
  assert.match(pilotEmbed(null, undefined, now).toJSON().description, /Couldn't read your flights/);
});

test('flying shows the year up top, then a tile for each top with the year and the month', () => {
  const embed = pilotEmbed(flying, parked, now).toJSON();
  assert.match(embed.description, /40 flights in 2026/);
  assert.match(embed.description, /\*\*5,120\*\* passengers/);
  assert.match(embed.description, /Dec: \*\*1\*\* flight · \*\*150\*\* passengers/);
  assert.deepEqual(embed.fields.map((field) => field.value), [
    '2026: **YMML → YBBN** · 12×\nDec: **YSSY → YMML** · 1×',
    '2026: **YMML** · 20×\nDec: **YSSY** · 1×',
    '2026: **YBBN** · 18×\nDec: **YMML** · 1×',
    '2026: **A320** · 25×\nDec: **B738** · 1×',
    '2026: **YSSY 12** · 3×',
    '2026: **75%** · 6 of 8',
  ]);
  // Either site down loses only its own part
  assert.match(pilotEmbed(flying, null, now).toJSON().description, /bays/);
  assert.equal(pilotEmbed(flying, null, now).toJSON().fields.length, 4);
  assert.match(pilotEmbed(null, parked, now).toJSON().description, /Couldn't read your flights/);
  assert.equal(pilotEmbed(null, parked, now).toJSON().fields.length, 2);
});

const config = { ozserver: { url: 'https://api.test', token: 'srv' }, ozpax: { url: 'https://pax.test', token: 'pax' }, ozbays: { url: 'https://bays.test', token: 'bays' } };

async function run({ db = { member: async () => ({ cid: '1234567' }) }, fetch, settings = config } = {}) {
  let reply;
  const warnings = [];
  const interaction = { user: { id: '111', tag: 'jane' }, editReply: async (value) => (reply = value) };
  await commands.get('stats').execute(interaction, { db, config: settings, log: { warn: (line) => warnings.push(line) }, fetch, now });
  return { reply, warnings };
}

test('/stats is open to everyone and asks each site, with its own token, for the member only', async () => {
  assert.equal(commands.get('stats').attribute, undefined);
  const asked = {};
  const fetch = async (url, init) => {
    const { origin, pathname, searchParams } = new URL(url);
    asked[origin] = [pathname, searchParams.get('cid'), init.headers.Authorization];
    return { ok: true, status: 200, json: async () => ({ 'https://api.test': sessions, 'https://pax.test': flying, 'https://bays.test': parked })[origin] };
  };

  const { reply, warnings } = await run({ fetch });
  assert.deepEqual(asked, {
    'https://api.test': ['/api/v1/controller-sessions', '1234567', 'Bearer srv'],
    'https://pax.test': ['/api/v1/pilot-stats', '1234567', 'Bearer pax'],
    'https://bays.test': ['/api/v1/pilot-stats', '1234567', 'Bearer bays'],
  });
  assert.deepEqual(reply.embeds.map((embed) => embed.toJSON().title), ['🎧 Controlling', '✈️ Flying']);
  assert.deepEqual(warnings, []);
});

test('one site down, refusing or not set up leaves the rest', async () => {
  const fetch = async (url) => {
    if (url.startsWith('https://api.test')) throw new Error('timeout');
    if (url.startsWith('https://bays.test')) return { ok: false, status: 401 };
    return { ok: true, status: 200, json: async () => flying };
  };
  const { reply, warnings } = await run({ fetch });
  assert.match(reply.embeds[0].toJSON().description, /Couldn't read/);
  assert.equal(reply.embeds[1].toJSON().fields.length, 4);
  assert.equal(warnings.length, 2);

  const without = await run({ fetch, settings: { ...config, ozbays: { url: 'https://bays.test', token: '' } } });
  assert.doesNotMatch(without.reply.embeds[1].toJSON().description, /Couldn't read/);
});

test('/stats says so when the member is not linked or the database is down', async () => {
  assert.match((await run({ db: { member: async () => null } })).reply, /not linked/);
  assert.match((await run({ db: { member: async () => { throw new DatabaseUnavailable('down'); } } })).reply, /Couldn't read/);
});
