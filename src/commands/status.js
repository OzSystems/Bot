import { SlashCommandBuilder } from 'discord.js';
import { setPresence } from '../presence.js';

export default {
  // The OzSystems attribute needed to use it (Bot group). Leave out for a command anyone can use.
  attribute: 'bot admin',

  data: new SlashCommandBuilder()
    .setName('bot-status')
    .setDescription("Change the bot's status")
    .addStringOption((option) =>
      option.setName('text').setDescription('What the status says. Leave out to clear it.').setMaxLength(128),
    )
    .addStringOption((option) =>
      option
        .setName('type')
        .setDescription('How it is shown (default: custom status)')
        .addChoices(
          { name: 'Custom status', value: 'custom' },
          { name: 'Playing …', value: 'playing' },
          { name: 'Watching …', value: 'watching' },
          { name: 'Listening to …', value: 'listening' },
          { name: 'Competing in …', value: 'competing' },
        ),
    ),

  async execute(interaction, { state, log }) {
    const text = interaction.options.getString('text')?.trim() || null;
    const type = interaction.options.getString('type') ?? 'custom';

    setPresence(interaction.client, state, text ? { text, type, by: interaction.user.id, at: new Date().toISOString() } : null);
    log.info(`status ${text ? `set to "${text}" (${type})` : 'cleared'} by ${interaction.user.tag} (${interaction.user.id})`);

    await interaction.editReply(text ? `Status set to **${text}**.` : 'Status cleared.');
  },
};
