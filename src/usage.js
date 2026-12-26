// How often each command is used, for /usage: counts by the hour (UTC), kept for 31 days in usage.json in the data
// folder, so they survive restarts and deploys. Nothing about who used a command is kept.

const FILE = 'usage.json';
const HOUR_MS = 60 * 60_000;
const DAY_MS = 24 * HOUR_MS;

/** The windows /usage shows, in days. */
export const WINDOWS = { day: 1, week: 7, month: 30 };
const KEEP_DAYS = 31;

/** Commands since renamed, so uses counted under the old name still show under the new one. */
const RENAMED = { restart: 'bot-restart', status: 'bot-status' };

/** '2026-12-24T10': the UTC hour a moment falls in. */
export const hourKey = (ms) => new Date(ms).toISOString().slice(0, 13);
const hourStart = (key) => Date.parse(`${key}:00:00Z`);

export class Usage {
  constructor(state, { now = () => Date.now() } = {}) {
    this.state = state;
    this.now = now;
    this.hours = state.read(FILE) ?? {}; // hour -> { command: count }
  }

  /** Counts one use of a command. Never throws: usage is not worth failing a command over. */
  record(command) {
    try {
      const key = hourKey(this.now());
      this.hours[key] ??= {};
      this.hours[key][command] = (this.hours[key][command] ?? 0) + 1;

      const oldest = hourKey(this.now() - KEEP_DAYS * DAY_MS);
      for (const hour of Object.keys(this.hours)) {
        if (hour < oldest) {
          delete this.hours[hour];
        }
      }

      this.state.write(FILE, this.hours);
    } catch {
      // the count is lost; the command carries on
    }
  }

  /**
   * Uses of each command in the last day, week and month, by whole hour (the current hour included), most used in
   * the month first. Commands never used are listed with zeros when named.
   *
   * @returns {{ rows: Array<{command: string, day: number, week: number, month: number}>, since: number|null }}
   */
  report(commandNames = []) {
    const now = this.now();
    const counts = Object.fromEntries(commandNames.map((name) => [name, { day: 0, week: 0, month: 0 }]));

    for (const [hour, byCommand] of Object.entries(this.hours)) {
      const age = now - hourStart(hour);
      for (const [name, n] of Object.entries(byCommand)) {
        const command = RENAMED[name] ?? name;
        counts[command] ??= { day: 0, week: 0, month: 0 };
        for (const [window, days] of Object.entries(WINDOWS)) {
          if (age < days * DAY_MS) {
            counts[command][window] += n;
          }
        }
      }
    }

    const hours = Object.keys(this.hours).sort();
    const rows = Object.entries(counts)
      .map(([command, c]) => ({ command, ...c }))
      .sort((a, b) => b.month - a.month || b.week - a.week || a.command.localeCompare(b.command));

    return { rows, since: hours.length ? hourStart(hours[0]) : null };
  }
}
