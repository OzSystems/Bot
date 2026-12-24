// Every slash command. To add one, make a file like status.js and list it here.
//
// A command is { data, execute, attribute?, visibleToRole? }:
//   data           a SlashCommandBuilder
//   execute        async (interaction, context) => {...}; the reply is already deferred (only the user sees it), so
//                  answer with interaction.editReply
//   attribute      the OzSystems attribute needed to see and use it, as named on the website (e.g. 'bot admin').
//                  Leave it out and anyone can use the command.
//   visibleToRole  instead of an attribute: show it only to members with this Discord role (a key of
//                  config.discord.roles). Anyone who can see it can use it.

import relink from './relink.js';
import restart from './restart.js';
import status from './status.js';

const all = [relink, restart, status];

// Restricted commands start hidden from everyone but server admins; visibility.js then shows them to the right people
for (const command of all) {
  if (command.attribute || command.visibleToRole) {
    command.data.setDefaultMemberPermissions(0); // "0": nobody but server admins, until given
  }
}

export const commands = new Map(all.map((command) => [command.data.name, command]));
