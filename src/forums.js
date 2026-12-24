// The feature request and bug forums /feature and /bug post in. Tags are found by name, so they can be renamed back,
// recoloured or reordered in Discord without touching the bot; a missing project tag is added when it starts. Posts
// get only their project's tag: staff add the moderated ones (Investigating, Fixed) by hand.

import { ChannelType } from 'discord.js';

/** The projects a post can be about, as their tags are named. */
export const PROJECTS = ['OzBays', 'OzServer', 'OzPAX', 'OzSystems', 'OzBot'];


/** Discord's limit on tags in one forum. */
const MAX_TAGS = 20;

/** The tags a forum still needs, from the names it has: one per project. */
export function missingTags(existingNames) {
  const have = new Set(existingNames.map((name) => name.toLowerCase()));
  return PROJECTS.map((name) => ({ name, moderated: false })).filter((tag) => !have.has(tag.name.toLowerCase()));
}

/** The ids of the tags named, matched without regard to case. Throws if one is missing. */
export function tagIds(availableTags, names) {
  return names.map((name) => {
    const tag = availableTags.find((candidate) => candidate.name.toLowerCase() === name.toLowerCase());
    if (!tag) {
      throw new Error(`the forum has no "${name}" tag`);
    }
    return tag.id;
  });
}

async function fetchForum(client, channelId) {
  const channel = await client.channels.fetch(channelId);
  if (channel?.type !== ChannelType.GuildForum) {
    throw new Error(`channel ${channelId} is not a forum`);
  }
  return channel;
}

/** Adds the project tags a forum is missing. Logs and carries on if it can't. */
export async function ensureForumTags(client, channelId, log) {
  if (!channelId) {
    return;
  }
  try {
    const forum = await fetchForum(client, channelId);
    const missing = missingTags(forum.availableTags.map((tag) => tag.name));
    if (missing.length === 0) {
      return;
    }
    if (forum.availableTags.length + missing.length > MAX_TAGS) {
      log.warn(`#${forum.name} has no room for the tags ${missing.map((tag) => tag.name).join(', ')} (Discord allows ${MAX_TAGS})`);
      return;
    }
    // Existing tags are sent back as they are (with their ids), so nothing on them changes
    await forum.setAvailableTags([...forum.availableTags, ...missing], 'Project tags /feature and /bug put on posts');
    log.info(`added the tags ${missing.map((tag) => tag.name).join(', ')} to #${forum.name}`);
  } catch (err) {
    log.warn(`could not check the tags in forum ${channelId}: ${err.message}`);
  }
}

/**
 * Posts in a forum as the bot, tagged with the project, mentioning the member so they follow the thread, and the
 * role to ping if there is one. Returns the new thread.
 */
export async function createForumPost(client, channelId, { title, content, embed, project, memberId, pingRole = null }) {
  const forum = await fetchForum(client, channelId);

  return forum.threads.create({
    name: title.slice(0, 100),
    appliedTags: tagIds(forum.availableTags, [project]),
    message: {
      content: pingRole ? `${content}\n<@&${pingRole}>` : content,
      embeds: [embed],
      // Only these are pinged: being mentioned adds the member to the thread, so they hear about replies
      allowedMentions: { users: [memberId], roles: pingRole ? [pingRole] : [] },
    },
    reason: `Posted with the bot by ${memberId}`,
  });
}
