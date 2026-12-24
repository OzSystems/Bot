// The bot's Discord status, kept in the data folder so it comes back after a restart.

import { ActivityType } from 'discord.js';

const FILE = 'presence.json';

export const ACTIVITY_TYPES = {
  custom: ActivityType.Custom,
  playing: ActivityType.Playing,
  watching: ActivityType.Watching,
  listening: ActivityType.Listening,
  competing: ActivityType.Competing,
};

/** What Discord is given for a saved status. A custom status shows its text on its own; the others after "Playing" etc. */
export function presenceFor(saved) {
  if (!saved?.text) {
    return { activities: [], status: 'online' };
  }

  const type = ACTIVITY_TYPES[saved.type] ?? ActivityType.Custom;
  const activity = type === ActivityType.Custom ? { type, name: 'Custom Status', state: saved.text } : { type, name: saved.text };

  return { activities: [activity], status: 'online' };
}

export function savedPresence(state) {
  return state.read(FILE);
}

export function setPresence(client, state, saved) {
  if (saved?.text) {
    state.write(FILE, saved);
  } else {
    state.remove(FILE);
  }
  client.user.setPresence(presenceFor(saved));
}

export function restorePresence(client, state) {
  client.user.setPresence(presenceFor(savedPresence(state)));
}
