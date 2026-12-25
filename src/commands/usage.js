// /usage: how many times each command has been used in the last 24 hours, 7 days and 30 days. /feature and /bug count
// posts actually made; every other command counts each time it ran for someone allowed to use it.

import { EmbedBuilder, SlashCommandBuilder, time, TimestampStyles } from 'discord.js';
import { bar, n, times } from '../format.js';

/** The total up top, then a bar for each command used in the last 30 days, most used first. */
export function usageEmbed({ rows, since }, now = Date.now()) {
  const embed = new EmbedBuilder()
    .setColor(0x5b8cff)
    .setTitle('📊 Bot usage')
    .setFooter({ text: '/feature and /bug count posts made · Counted by the hour, in UTC' });

  const total = (window) => rows.reduce((sum, row) => sum + row[window], 0);
  const used = rows.filter((row) => row.month > 0);
  const unused = rows.filter((row) => row.month === 0);

  if (used.length === 0) {
    embed.setDescription('No commands used in the last 30 days.');
  } else {
    // Name and bar share one piece of inline code, so the bars line up
    const width = Math.max(...used.map((row) => row.command.length + 1));
    const most = Math.max(...used.map((row) => row.month));

    embed
      .setDescription([
        `## ${times(total('month'), 'command')} in 30 days`,
        `**${n(total('week'))}** in 7 days · **${n(total('day'))}** in 24 hours`,
        '',
        ...used.map((row) => `\`${`/${row.command}`.padEnd(width)} ${bar(row.month, most)}\` **${n(row.month)}** · 7d ${n(row.week)} · 24h ${n(row.day)}`),
      ].join('\n'));

    if (unused.length) {
      embed.addFields({ name: '💤 Not used in 30 days', value: unused.map((row) => `\`/${row.command}\``).join(' ') });
    }
  }

  if (since !== null && now - since < 30 * 24 * 60 * 60_000) {
    embed.addFields({ name: '🕒 Counting since', value: time(new Date(since), TimestampStyles.LongDateTime) });
  }

  return embed;
}

export default {
  attribute: 'bot admin',

  data: new SlashCommandBuilder().setName('usage').setDescription('How often each bot command has been used in the last 24 hours, 7 and 30 days'),

  async execute(interaction, { usage, commandNames = [] }) {
    await interaction.editReply({ embeds: [usageEmbed(usage.report(commandNames))] });
  },
};
