// /stats: your own controlling and flying, as only you see it. Controlling is added up here from the connections
// OzServer-API recorded (/api/v1/controller-sessions, as the website's My stats reads them); flying comes from OzPAX
// and the bays parked at from OzBays (/api/v1/pilot-stats on each). Each is read on its own, so one being down only
// loses its own part. Months, quarters and years are UTC, as on the websites.

import { EmbedBuilder, SlashCommandBuilder } from 'discord.js';
import { DatabaseUnavailable } from '../db.js';

const TIMEOUT_MS = 20_000;
export const TOP_POSITIONS = 3;

const GROUPS = {
  ADC: ['DEL', 'GND', 'TWR', 'RMP'],
  TMA: ['APP', 'DEP'],
  ENR: ['CTR', 'FSS', 'FMP'],
};

const n = (value) => Number(value ?? 0).toLocaleString('en-AU');
const times = (count, noun) => `${n(count)} ${noun}${count === 1 ? '' : 's'}`;
const pad = (value, width) => String(value).padStart(width);

/** ADC, TMA or ENR, from the callsign's suffix; Other for anything else. */
export function positionGroup(callsign) {
  const suffix = callsign.toUpperCase().split('_').pop();
  return Object.keys(GROUPS).find((group) => GROUPS[group].includes(suffix)) ?? 'Other';
}

/** This month, quarter and year so far, each with when it began. */
export function periods(now) {
  const year = now.getUTCFullYear();
  const month = now.getUTCMonth();
  const quarter = Math.floor(month / 3);
  return [
    { label: now.toLocaleString('en-AU', { month: 'short', timeZone: 'UTC' }).slice(0, 3), from: Date.UTC(year, month) },
    { label: `Q${quarter + 1}`, from: Date.UTC(year, quarter * 3) },
    { label: String(year), from: Date.UTC(year, 0) },
  ];
}

/**
 * Hours by group and connections in each period, and the positions worked longest this year. A connection that began
 * before a period counts in it for the time since the period began.
 */
export function controllerSummary(sessions, now = new Date()) {
  const connections = sessions.map((session) => ({ callsign: session.callsign, group: positionGroup(session.callsign), start: Date.parse(session.logon_at), end: Date.parse(session.last_seen_at) }));
  const since = (connection, from) => Math.max(0, connection.end - Math.max(connection.start, from)) / 3_600_000;

  const totals = periods(now).map(({ label, from }) => {
    const hours = { ADC: 0, TMA: 0, ENR: 0, Other: 0 };
    const inPeriod = connections.filter((connection) => connection.end >= from);
    for (const connection of inPeriod) {
      hours[connection.group] += since(connection, from);
    }
    return { label, from, hours, total: Object.values(hours).reduce((sum, value) => sum + value, 0), sessions: inPeriod.length };
  });

  const yearStart = totals.at(-1).from;
  const positions = new Map();
  for (const connection of connections.filter(({ end }) => end >= yearStart)) {
    const position = positions.get(connection.callsign) ?? { callsign: connection.callsign, hours: 0, sessions: 0 };
    position.hours += since(connection, yearStart);
    position.sessions += 1;
    positions.set(connection.callsign, position);
  }

  return { periods: totals, top: [...positions.values()].sort((a, b) => b.hours - a.hours || b.sessions - a.sessions).slice(0, TOP_POSITIONS) };
}

/** The hours and sessions as a fixed-width table, for a code block. */
export function controllerTable({ periods: totals }) {
  const line = (label, values) => `${label.padEnd(8)}${values.map((value) => pad(value, 8)).join('')}`;
  const groups = Object.keys(GROUPS);
  if (totals.some(({ hours }) => hours.Other > 0)) {
    groups.push('Other');
  }

  return [
    line('Hours', totals.map(({ label }) => label)),
    ...groups.map((group) => line(group, totals.map(({ hours }) => hours[group].toFixed(1)))),
    line('Total', totals.map(({ total }) => total.toFixed(1))),
    '-'.repeat(32),
    line('Sessions', totals.map(({ sessions }) => n(sessions))),
  ].join('\n');
}

/** @param sessions the connections, or null if they could not be read */
export function controllerEmbed(sessions, now = new Date()) {
  const embed = new EmbedBuilder().setColor(0x5b8cff).setTitle('Controlling');

  if (sessions === null) {
    return embed.setDescription("Couldn't read your controlling from OzServer just now. Try again shortly.");
  }

  const summary = controllerSummary(sessions, now);
  if (summary.periods.at(-1).sessions === 0) {
    return embed.setDescription('No controlling recorded this year.');
  }

  return embed
    .setDescription(`\`\`\`\n${controllerTable(summary)}\n\`\`\``)
    .addFields({
      name: `Top positions in ${summary.periods.at(-1).label}`,
      value: summary.top.map(({ callsign, hours, sessions: count }, index) => `${index + 1}. **${callsign}**: ${hours.toFixed(1)} h, ${times(count, 'session')}`).join('\n'),
    });
}

/** One period's flying, with its bays when OzBays gave any. */
function pilotLines(flying, bays) {
  const airport = (top) => `${top.icao}${top.name ? ` (${top.name})` : ''}, ${n(top.flights)}×`;
  const { top_route: route, top_departure: from, top_arrival: to, top_aircraft: aircraft } = flying ?? {};

  return [
    flying ? `Flights: **${n(flying.flights)}**` : null,
    flying ? `Passengers moved: **${n(flying.passengers)}**` : null,
    route ? `Top route: **${route.dep} → ${route.arr}**, ${n(route.flights)}×` : null,
    from ? `Top departure: ${airport(from)}` : null,
    to ? `Top arrival: ${airport(to)}` : null,
    aircraft ? `Top aircraft: ${airport(aircraft)}` : null,
    bays?.top_bay ? `Top bay: ${bays.top_bay.airport} bay ${bays.top_bay.bay}, ${n(bays.top_bay.times)}×` : null,
    bays?.assigned > 0 ? `Parked at the assigned bay: ${n(bays.parked_as_assigned)} of ${n(bays.assigned)}` : null,
  ].filter(Boolean).join('\n');
}

/** @param pax, bays what OzPAX and OzBays answered; null if one could not be read, undefined if it isn't set up */
export function pilotEmbed(pax, bays, now = new Date()) {
  const embed = new EmbedBuilder().setColor(0xff8a5b).setTitle('Flying');
  const notes = [];
  if (!pax) {
    notes.push("Couldn't read your flights from OzPAX just now. Try again shortly.");
  }
  if (bays === null) {
    notes.push("Couldn't read your bays from OzBays just now.");
  }

  if (pax?.year.flights === 0 && !bays?.year.parked) {
    notes.unshift('No flights recorded this year.');
  } else if (pax || bays?.year.parked) {
    const month = now.toLocaleString('en-AU', { month: 'long', timeZone: 'UTC' });
    embed.addFields(
      { name: month, value: pilotLines(pax?.month, bays?.month) || 'Nothing yet' },
      { name: String(now.getUTCFullYear()), value: pilotLines(pax?.year, bays?.year) || 'Nothing yet' },
    );
  }

  return notes.length ? embed.setDescription(notes.join('\n')) : embed;
}

/** What a site answered, or null (and a line in the log) if it didn't or has no token here. */
async function read(site, { url, token }, path, { log, fetch: fetchFn }) {
  if (!token) {
    log.warn(`/stats: no token is set for ${site}`);
    return null;
  }
  try {
    const response = await fetchFn(`${url}${path}`, {
      headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) {
      log.warn(`/stats: ${site} answered ${response.status}${[401, 404].includes(response.status) ? '; check its token on both sides' : ''}`);
      return null;
    }
    return await response.json();
  } catch (err) {
    log.warn(`/stats could not read ${site}: ${err.message}`);
    return null;
  }
}

export default {
  data: new SlashCommandBuilder().setName('stats').setDescription('See your controlling hours and flights this month and this year'),

  async execute(interaction, { db, config, log, fetch: fetchFn = fetch, now = new Date() }) {
    let member;
    try {
      member = await db.member(interaction.user.id);
    } catch (err) {
      if (err instanceof DatabaseUnavailable) {
        await interaction.editReply("Couldn't read your OzSystems account just now. Try again shortly.");
        return;
      }
      throw err;
    }

    if (!member) {
      await interaction.editReply('Your Discord account is not linked to OzSystems yet. Use /relink to link it.');
      return;
    }

    const context = { log, fetch: fetchFn };
    const query = `?cid=${encodeURIComponent(member.cid)}`;
    const [sessions, pax, bays] = await Promise.all([
      read('OzServer', config.ozserver, `/api/v1/controller-sessions${query}&limit=5000`, context),
      read('OzPAX', config.ozpax, `/api/v1/pilot-stats${query}`, context),
      // Only an extra: without its token, the bays are left out and nothing is said
      config.ozbays.token ? read('OzBays', config.ozbays, `/api/v1/pilot-stats${query}`, context) : undefined,
    ]);

    await interaction.editReply({
      embeds: [controllerEmbed(sessions, now), pilotEmbed(pax, bays, now).setFooter({ text: `CID ${member.cid} · Times in UTC · Only you can see this` })],
    });
  },
};
