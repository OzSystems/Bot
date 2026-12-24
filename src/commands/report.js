// /feature and /bug: pick the project, fill in a form, and the bot posts it in the forum tagged with the project,
// pinging the Lead Developers. Both are made here, as they differ only in their form and forum.

import { ActionRowBuilder, EmbedBuilder, MessageFlags, ModalBuilder, SlashCommandBuilder, TextInputBuilder, TextInputStyle } from 'discord.js';
import { createForumPost, PROJECTS } from '../forums.js';

/** One post per member per kind this often, so a double submit or a flood doesn't fill the forum. */
export const COOLDOWN_MS = 2 * 60_000;

const lastPosted = new Map(); // `${kind}:${discordId}` -> when

/** Left of the cooldown for this member, in seconds, or 0. */
export function cooldownLeft(kind, discordId, now = Date.now()) {
  const at = lastPosted.get(`${kind}:${discordId}`);
  return at === undefined ? 0 : Math.max(0, Math.ceil((at + COOLDOWN_MS - now) / 1000));
}

export function resetCooldowns() {
  lastPosted.clear();
}

function input(id, label, style, { required = true, max, placeholder }) {
  const field = new TextInputBuilder().setCustomId(id).setLabel(label).setStyle(style).setRequired(required).setMaxLength(max);
  if (placeholder) {
    field.setPlaceholder(placeholder);
  }
  return new ActionRowBuilder().addComponents(field);
}

/**
 * @param kind      'feature' or 'bug': the command's name and the forum (config.forums[kind])
 * @param fields    the form after its title, as [id, label, style, options]; the first is the post's main text and
 *                  the rest become embed fields when filled in
 */
function reportCommand({ kind, description, noun, colour, fields }) {
  return {
    // Opens a form, so the reply isn't deferred: showing the form must be the first answer
    modal: true,

    data: new SlashCommandBuilder()
      .setName(kind)
      .setDescription(description)
      .addStringOption((option) =>
        option
          .setName('project')
          .setDescription('Which project it is for')
          .setRequired(true)
          .addChoices(...PROJECTS.map((project) => ({ name: project, value: project }))),
      ),

    async execute(interaction) {
      const wait = cooldownLeft(kind, interaction.user.id);
      if (wait > 0) {
        await interaction.reply({ content: `You posted a ${noun} a moment ago. You can post another in ${wait}s.`, flags: MessageFlags.Ephemeral });
        return;
      }

      const project = interaction.options.getString('project', true);
      const modal = new ModalBuilder()
        .setCustomId(`${kind}:${project}`)
        .setTitle(`${noun[0].toUpperCase()}${noun.slice(1)} for ${project}`)
        .addComponents(
          input('title', 'Title', TextInputStyle.Short, { max: 100, placeholder: 'A few words that sum it up' }),
          ...fields.map(([id, label, style, options]) => input(id, label, style, options)),
        );

      await interaction.showModal(modal);
    },

    /** The form, sent back. The reply is already deferred (only the member sees it). */
    async submit(interaction, { client, config, db, log, usage }) {
      const [, project] = interaction.customId.split(':');
      if (!PROJECTS.includes(project)) {
        await interaction.editReply('That form is out of date. Run the command again.');
        return;
      }

      const forumId = config.forums[kind];
      if (!forumId) {
        await interaction.editReply(`The ${noun} forum isn't set up on the bot yet. Tell a developer.`);
        return;
      }

      const value = (id) => interaction.fields.getTextInputValue(id)?.trim() ?? '';
      const [main, ...extra] = fields;

      let cid = null;
      try {
        cid = (await db.member(interaction.user.id))?.cid ?? null;
      } catch (err) {
        log.warn(`/${kind} could not read the database: ${err.message}`); // the post goes up either way
      }

      const embed = new EmbedBuilder()
        .setColor(colour)
        .setTitle(value('title'))
        .setDescription(value(main[0]))
        .addFields(
          ...extra.filter(([id]) => value(id) !== '').map(([id, label]) => ({ name: label, value: value(id) })),
          { name: 'Project', value: project, inline: true },
        )
        .setTimestamp();

      const thread = await createForumPost(client, forumId, {
        title: value('title'),
        content: `Posted by <@${interaction.user.id}>${cid ? ` (CID ${cid})` : ''}`,
        embed,
        project,
        memberId: interaction.user.id,
        pingRole: config.forums.pingRole || null,
      });

      lastPosted.set(`${kind}:${interaction.user.id}`, Date.now());
      usage?.record(kind);
      log.info(`/${kind} for ${project} posted by ${interaction.user.tag} (${interaction.user.id}): ${thread.id}`);

      await interaction.editReply(`Thanks! Your ${noun} is up: ${thread.url}\nIt's tagged **${project}**, and the Lead Developers have been told. Replies there will notify you.`);
    },
  };
}

export const feature = reportCommand({
  kind: 'feature',
  description: 'Suggest a feature for one of the OzSystems projects',
  noun: 'feature request',
  colour: 0x2fd3a4,
  fields: [
    ['idea', 'The idea', TextInputStyle.Paragraph, { max: 1500, placeholder: 'What would you like it to do?' }],
    ['why', 'Why it would help', TextInputStyle.Paragraph, { required: false, max: 1000 }],
  ],
});

export const bug = reportCommand({
  kind: 'bug',
  description: 'Report a bug in one of the OzSystems projects',
  noun: 'bug report',
  colour: 0xf87171,
  fields: [
    ['what', 'What went wrong', TextInputStyle.Paragraph, { max: 1500, placeholder: 'What happened, and what you expected' }],
    ['steps', 'Steps to make it happen again', TextInputStyle.Paragraph, { required: false, max: 1000, placeholder: '1. Open …\n2. Click …' }],
    ['where', 'Where (page, airport, callsign, version)', TextInputStyle.Short, { required: false, max: 200 }],
  ],
});
