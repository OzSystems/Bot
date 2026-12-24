// /usage: how many times each command has been used in the last 24 hours, 7 days and 30 days. /feature and /bug count
// posts actually made; every other command counts each time it ran for someone allowed to use it.

import { EmbedBuilder, SlashCommandBuilder, time, TimestampStyles } from 'discord.js';

const pad = (value, width) => String(value).padStart(width);

/** The counts as a fixed-width table, for a code block. */
export function usageTable(rows) {
  const total = rows.reduce((sum, row) => ({ day: sum.day + row.day, week: sum.week + row.week, month: sum.month + row.month }), { day: 0, week: 0, month: 0 });
  const name = Math.max(7, ...rows.map((row) => row.command.length + 1));
  const line = (label, c) => `${label.padEnd(name)} ${pad(c.day, 6)} ${pad(c.week, 6)} ${pad(c.month, 7)}`;

  return [
    `${'Command'.padEnd(name)} ${pad('24h', 6)} ${pad('7d', 6)} ${pad('30d', 7)}`,
    ...rows.map((row) => line(`/${row.command}`, row)),
    '-'.repeat(name + 22),
    line('Total', total),
  ].join('\n');
}

export default {
  attribute: 'bot admin',

  data: new SlashCommandBuilder().setName('usage').setDescription('How often each bot command has been used in the last 24 hours, 7 and 30 days'),

  async execute(interaction, { usage, commandNames = [] }) {
    const { rows, since } = usage.report(commandNames);
    const embed = new EmbedBuilder()
      .setColor(0x5b8cff)
      .setTitle('Bot command usage')
      .setDescription(`\`\`\`\n${usageTable(rows)}\n\`\`\``)
      .setFooter({ text: '/feature and /bug count posts made. Counted by the hour, in UTC.' });

    if (since !== null && Date.now() - since < 30 * 24 * 60 * 60_000) {
      embed.addFields({ name: 'Counting since', value: time(new Date(since), TimestampStyles.LongDateTime) });
    }

    await interaction.editReply({ embeds: [embed] });
  },
};
