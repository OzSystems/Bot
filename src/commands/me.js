// /me: your own OzSystems account, as only you see it - name, CID, roles, the sites you use and your Discord
// connection. Never your email.

import { ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder, SlashCommandBuilder, time, TimestampStyles } from 'discord.js';
import { DatabaseUnavailable } from '../db.js';

/** How sites show the name, by the format chosen on the profile (as User::fullName in OzSystems). */
export function displayName({ cid, firstName, lastName, nameFormat }) {
  switch (nameFormat) {
    case 0:
      return cid;
    case 1:
      return firstName;
    case 3:
      return `${firstName} ${lastName}`;
    default:
      return `${firstName} ${String(lastName ?? '').slice(0, 1)}`.trim();
  }
}

const when = (date) => (date ? time(new Date(date), TimestampStyles.RelativeTime) : 'never');

export function profileEmbed(profile) {
  const status = profile.suspended ? 'Suspended' : profile.active ? 'Active' : 'Closed';
  const sites = profile.sites.length
    ? profile.sites.map((site) => `**${site.name}**: first ${when(site.firstSignedIn)}, last ${when(site.lastSignedIn)}`).join('\n')
    : 'None yet';

  return new EmbedBuilder()
    .setColor(profile.active ? 0x2fd3a4 : 0xf87171)
    .setTitle(`${profile.firstName} ${profile.lastName}`)
    .setDescription(`CID **${profile.cid}** · shown on sites as **${displayName(profile)}**`)
    .addFields(
      { name: 'Roles', value: profile.roles.length ? profile.roles.join(', ') : 'None' },
      { name: 'Sites you have signed in to', value: sites },
      { name: 'Account', value: status, inline: true },
      { name: 'Member since', value: when(profile.createdAt), inline: true },
      { name: 'Last seen', value: when(profile.lastSeen), inline: true },
      {
        name: 'Discord connection',
        value: profile.kept ? 'Linked and up to date' : 'Linked, but needs refreshing (use /relink)',
      },
    )
    .setFooter({ text: 'Only you can see this' });
}

export default {
  data: new SlashCommandBuilder().setName('me').setDescription('See your OzSystems account: CID, roles and the sites you use'),

  async execute(interaction, { db, config }) {
    const profileUrl = `${config.ozsystems.url}/profile`;

    let profile;
    try {
      profile = await db.profile(interaction.user.id);
    } catch (err) {
      if (err instanceof DatabaseUnavailable) {
        await interaction.editReply("Couldn't read your OzSystems account just now. Try again shortly.");
        return;
      }
      throw err;
    }

    if (!profile) {
      await interaction.editReply({
        content: 'Your Discord account is not linked to OzSystems yet.',
        components: [new ActionRowBuilder().addComponents(new ButtonBuilder().setStyle(ButtonStyle.Link).setLabel('Link Discord').setURL(`${config.ozsystems.url}/profile/discord/refresh`))],
      });
      return;
    }

    await interaction.editReply({
      embeds: [profileEmbed(profile)],
      components: [new ActionRowBuilder().addComponents(new ButtonBuilder().setStyle(ButtonStyle.Link).setLabel('Open your profile').setURL(profileUrl))],
    });
  },
};
