// /relink: a button to OzSystems that links Discord, or refreshes the connection, and brings the member's server roles
// up to date straight away. For everyone, and always offered: someone who has just taken OzSystems off their Discord
// account still looks linked here until OzSystems' next role sync.

import { ActionRowBuilder, ButtonBuilder, ButtonStyle, SlashCommandBuilder } from 'discord.js';

export default {
  data: new SlashCommandBuilder().setName('relink').setDescription('Link or refresh your Discord connection to OzSystems'),

  async execute(interaction, { db, config, log }) {
    const url = `${config.ozsystems.url}/profile/discord/refresh`;

    let member = null;
    try {
      member = await db.member(interaction.user.id);
    } catch (err) {
      log.warn(`/relink could not read the database: ${err.message}`); // the link works either way
    }

    const text = member
      ? 'Refresh your Discord connection on OzSystems. It takes one click.'
      : 'Your Discord account is not linked to OzSystems. Link it to get access to the server.';

    await interaction.editReply({
      content: `${text}\nYour server roles update straight away.`,
      components: [
        new ActionRowBuilder().addComponents(
          new ButtonBuilder().setStyle(ButtonStyle.Link).setURL(url).setLabel(member ? 'Refresh Discord connection' : 'Link Discord'),
        ),
      ],
    });
  },
};
