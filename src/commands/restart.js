import { SlashCommandBuilder } from 'discord.js';

// Read by index.js once the bot is back, to say so on the same reply. Interaction tokens last 15 minutes.
export const PENDING_RESTART = 'restart.json';

export default {
  // The OzSystems attribute needed to use it (Bot group). Leave out for a command anyone can use.
  attribute: 'bot admin',

  data: new SlashCommandBuilder().setName('bot-restart').setDescription('Restart the bot'),

  async execute(interaction, { state, log, shutdown }) {
    log.info(`restart requested by ${interaction.user.tag} (${interaction.user.id})`);

    await interaction.editReply('Restarting…');
    state.write(PENDING_RESTART, {
      applicationId: interaction.applicationId,
      token: interaction.token,
      at: Date.now(),
    });

    // Docker (restart: unless-stopped) or scripts/dev.js starts it again
    await shutdown('restart command', 0);
  },
};
