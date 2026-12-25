// Shared pieces for replies that show numbers.

/** A number as members read it: 5120 is '5,120'. */
export const n = (value) => Number(value ?? 0).toLocaleString('en-AU');

/** '1 flight', '1,200 flights'. */
export const times = (count, noun) => `${n(count)} ${noun}${Number(count) === 1 ? '' : 's'}`;

/** A bar of a fixed width, for inline code. Anything above zero shows at least one block. */
export function bar(value, max, width = 10) {
  const filled = value > 0 && max > 0 ? Math.min(width, Math.max(1, Math.round((value / max) * width))) : 0;
  return '█'.repeat(filled) + '░'.repeat(width - filled);
}
