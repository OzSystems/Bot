// Every slash command. To add one, make a file like status.js and list it here.
//
// A command is { data, execute, attribute?, visibleToRole?, modal?, submit? }:
//   data           a SlashCommandBuilder
//   execute        async (interaction, context) => {...}; the reply is already deferred (only the user sees it), so
//                  answer with interaction.editReply
//   attribute      the OzSystems attribute needed to see and use it, as named on the website (e.g. 'bot admin').
//                  Leave it out and anyone can use the command.
//   visibleToRole  instead of an attribute: show it only to members with this Discord role (a key of
//                  config.discord.roles). Anyone who can see it can use it.
//   modal          true for a command that opens a form: its reply is not deferred (showing the form must be the first
//                  answer), so execute answers with interaction.showModal or interaction.reply. The form's custom id
//                  starts with the command's name and a colon, and comes back to submit (async (interaction, context)),
//                  whose reply is deferred. Keep these to commands without an attribute: the database check could
//                  take longer than Discord's three seconds.

import flight from './flight.js';
import me from './me.js';
import relink from './relink.js';
import { bug, feature } from './report.js';
import restart from './restart.js';
import stats from './stats.js';
import status from './status.js';
import usage from './usage.js';

const all = [bug, feature, flight, me, relink, restart, stats, status, usage];

// Restricted commands start hidden from everyone but server admins; visibility.js then shows them to the right people
for (const command of all) {
  if (command.attribute || command.visibleToRole) {
    command.data.setDefaultMemberPermissions(0); // "0": nobody but server admins, until given
  }
}

export const commands = new Map(all.map((command) => [command.data.name, command]));
