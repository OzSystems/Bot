// /flight: the four flights that would carry the most OzPAX passengers waiting right now, from OzPAX's planner (the
// dashboard's Plan a flight page, as /api/v1/plan-flight). Optionally from or to an airport, in an aircraft type, or
// within a distance.

import { ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder, SlashCommandBuilder } from 'discord.js';

export const SUGGESTIONS = 4;
const TIMEOUT_MS = 20_000;
const ICAO = /^[A-Za-z0-9]{3,4}$/;
const TYPE = /^[A-Za-z0-9]{2,4}$/;

const n = (value) => Number(value ?? 0).toLocaleString('en-AU');

/** One suggestion, as a line of the reply. */
export function routeLine(route, index) {
  const name = (icao, airport) => (airport && airport !== icao ? `${icao} (${airport})` : icao);
  const parts = [
    route.distance_nm !== null && route.distance_nm !== undefined ? `${n(route.distance_nm)} nm` : null,
    `**~${n(route.estimate)} passengers** (${n(route.direct)} going there, ${n(route.connecting)} connecting)`,
    route.flown_8w > 0 ? `flown ${n(route.flown_8w)}× in 8 weeks` : 'rarely flown',
  ].filter(Boolean);

  return `**${index + 1}. ${name(route.dep, route.dep_name)} → ${name(route.arr, route.arr_name)}**\n${parts.join(' · ')}`;
}

export function planEmbed(plan, { from, to }) {
  const seats = plan.aircraft ? `${plan.aircraft.name} (${plan.aircraft.icao}), ${n(plan.seats)} seats` : `${n(plan.seats)} seats (no aircraft chosen)`;
  const rerouted = Object.entries(plan.rerouted ?? {}).map(([end, icao]) => `${end === 'dep' ? from : to} flies as ${icao}, the nearest international gateway.`);

  return new EmbedBuilder()
    .setColor(0xff8a5b)
    .setTitle(`Flights with passengers waiting${from ? ` from ${from.toUpperCase()}` : ''}${to ? ` to ${to.toUpperCase()}` : ''}`)
    .setDescription([...plan.routes.map(routeLine), ...rerouted].join('\n\n'))
    .setFooter({ text: `${seats} · OzPAX boards passengers by these numbers when you're at the gate` })
    .setTimestamp(plan.generated_at ? new Date(plan.generated_at) : new Date());
}

export default {
  data: new SlashCommandBuilder()
    .setName('flight')
    .setDescription('Find a flight with OzPAX passengers waiting for it')
    .addStringOption((option) => option.setName('from').setDescription('Departure airport ICAO, such as YSSY').setMinLength(3).setMaxLength(4))
    .addStringOption((option) => option.setName('to').setDescription('Arrival airport ICAO').setMinLength(3).setMaxLength(4))
    .addStringOption((option) => option.setName('aircraft').setDescription('Aircraft type ICAO, such as B738, for its seats').setMinLength(2).setMaxLength(4))
    .addIntegerOption((option) => option.setName('max_distance').setDescription('Longest flight, in nautical miles').setMinValue(50).setMaxValue(10000)),

  async execute(interaction, { config, log, fetch: fetchFn = fetch }) {
    if (!config.ozpax.token) {
      await interaction.editReply("Flight suggestions aren't set up on the bot yet. Tell a developer.");
      return;
    }

    const from = interaction.options.getString('from')?.trim() || null;
    const to = interaction.options.getString('to')?.trim() || null;
    const aircraft = interaction.options.getString('aircraft')?.trim() || null;
    const maxNm = interaction.options.getInteger('max_distance');

    if ((from && !ICAO.test(from)) || (to && !ICAO.test(to))) {
      await interaction.editReply('Airports are 3 or 4 letter ICAO codes, such as YSSY.');
      return;
    }
    if (aircraft && !TYPE.test(aircraft)) {
      await interaction.editReply('Aircraft types are 2 to 4 character ICAO codes, such as B738 or A320.');
      return;
    }

    const query = new URLSearchParams({ limit: String(SUGGESTIONS) });
    for (const [key, value] of Object.entries({ dep: from, arr: to, aircraft, max_nm: maxNm })) {
      if (value !== null && value !== undefined) {
        query.set(key, String(value));
      }
    }

    let response;
    try {
      response = await fetchFn(`${config.ozpax.url}/api/v1/plan-flight?${query}`, {
        headers: { Authorization: `Bearer ${config.ozpax.token}`, Accept: 'application/json' },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch (err) {
      log.warn(`/flight could not reach OzPAX: ${err.message}`);
      await interaction.editReply("Couldn't reach OzPAX just now. Try again shortly.");
      return;
    }

    if (response.status === 401 || response.status === 404) {
      log.warn(`/flight: OzPAX refused the bot's token (${response.status}); check OZPAX_BOT_TOKEN on both`);
      await interaction.editReply("Flight suggestions aren't working just now. A developer has been told.");
      return;
    }
    if (response.status === 422) {
      await interaction.editReply('OzPAX did not accept that search. Check the airports and aircraft type.');
      return;
    }
    if (!response.ok) {
      log.warn(`/flight: OzPAX answered ${response.status}`);
      await interaction.editReply("OzPAX couldn't plan flights just now. Try again shortly.");
      return;
    }

    const plan = await response.json();

    if (!plan.routes?.length) {
      await interaction.editReply(`Nobody is waiting for a flight${from ? ` at ${from.toUpperCase()}` : ''}${to ? ` to ${to.toUpperCase()}` : ''} right now. Try another airport, or leave the options out.`);
      return;
    }

    await interaction.editReply({
      embeds: [planEmbed(plan, { from, to })],
      components: plan.plan_url
        ? [new ActionRowBuilder().addComponents(new ButtonBuilder().setStyle(ButtonStyle.Link).setLabel('Plan it on OzPAX').setURL(plan.plan_url))]
        : [],
    });
  },
};
