import { ActionRowBuilder, ButtonBuilder, ButtonStyle, SlashCommandBuilder } from 'discord.js';

export default {
  // Shown only to members with the relink role, which OzSystems' hourly role sync gives to members not linked and to
  // linked members whose Discord sign-in it does not keep yet. Anyone who can see it can use it.
  visibleToRole: 'relink',

  data: new SlashCommandBuilder().setName('relink').setDescription('Link or refresh your Discord connection to OzSystems'),

  async execute(interaction, { db, config, log }) {
    const url = `${config.ozsystems.url}/profile/discord/refresh`;

    let member = null;
    try {
      member = await db.member(interaction.user.id);
    } catch (err) {
      log.warn(`/relink could not read the database: ${err.message}`); // the link works either way
    }

    if (member?.kept) {
      await interaction.editReply('Your Discord connection to OzSystems is up to date. Nothing to do.');
      return;
    }

    const text = member
      ? 'Refresh your Discord connection on OzSystems. It takes one click, and nothing else about your account changes.'
      : 'Your Discord account is not linked to OzSystems. Link it to get access to the server.';

    await interaction.editReply({
      content: `${text}\nYour roles follow within the hour.`,
      components: [
        new ActionRowBuilder().addComponents(
          new ButtonBuilder().setStyle(ButtonStyle.Link).setURL(url).setLabel(member ? 'Refresh Discord connection' : 'Link Discord'),
        ),
      ],
    });
  },
};
