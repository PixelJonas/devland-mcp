/** Turns what a participant (or the model) types into concrete days and instants. */
import type { Day, Program } from "./model.js";
import { fold } from "./planner.js";
import { localParts, zonedToMs } from "./time.js";

const WEEKDAYS: Record<string, string> = {
  monday: "Monday", mon: "Monday", montag: "Monday", mo: "Monday",
  tuesday: "Tuesday", tue: "Tuesday", dienstag: "Tuesday", di: "Tuesday",
  wednesday: "Wednesday", wed: "Wednesday", mittwoch: "Wednesday", mi: "Wednesday",
  thursday: "Thursday", thu: "Thursday", donnerstag: "Thursday", do: "Thursday",
  friday: "Friday", fri: "Friday", freitag: "Friday", fr: "Friday",
  saturday: "Saturday", sat: "Saturday", samstag: "Saturday", sa: "Saturday",
  sunday: "Sunday", sun: "Sunday", sonntag: "Sunday", so: "Sunday",
};

export class InputError extends Error {}

function dayList(program: Program) {
  return program.days.map((d) => `${d.index} = ${d.weekday} ${d.date}`).join(", ");
}

/** Accepts YYYY-MM-DD, a day number (1..n), "day 2", a weekday (en/de), "today" or "tomorrow". */
export function resolveDay(input: string, program: Program, now: number, timeZone: string): Day {
  const raw = fold(input.trim());
  let date: string | undefined;
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) date = raw;
  else if (/^(day|tag)?\s*\d+$/.test(raw)) {
    const idx = Number(raw.replace(/\D/g, ""));
    date = program.days.find((d) => d.index === idx)?.date;
  } else if (raw === "today" || raw === "heute") date = localParts(now, timeZone).date;
  else if (raw === "tomorrow" || raw === "morgen") date = localParts(now + 86400000, timeZone).date;
  else if (WEEKDAYS[raw]) date = program.days.find((d) => d.weekday === WEEKDAYS[raw])?.date;
  const day = date ? program.days.find((d) => d.date === date) : undefined;
  if (!day) throw new InputError(`"${input}" is not a conference day. Conference days: ${dayList(program)}.`);
  return day;
}

/**
 * Accepts "now", ISO with offset, "YYYY-MM-DD HH:MM" / "YYYY-MM-DDTHH:MM" (local event time),
 * or "HH:MM" combined with `day` (or today, if today is a conference day).
 */
export function resolveTime(input: string, program: Program, now: number, timeZone: string, day?: Day): number {
  const raw = input.trim();
  if (!raw || /^(now|jetzt)$/i.test(raw)) return now;
  if (/[zZ]$|[+-]\d{2}:?\d{2}$/.test(raw) && raw.includes("T")) {
    const ms = Date.parse(raw);
    if (Number.isFinite(ms)) return ms;
  }
  const full = /^(\d{4}-\d{2}-\d{2})[T ](\d{1,2}:\d{2})$/.exec(raw);
  if (full) return zonedToMs(full[1], full[2], timeZone);
  const hm = /^(\d{1,2})[:.h](\d{2})$/.exec(raw) ?? /^(\d{1,2})$/.exec(raw);
  if (hm) {
    const time = `${hm[1]}:${hm[2] ?? "00"}`;
    const d = day ?? program.days.find((x) => x.date === localParts(now, timeZone).date);
    if (!d) throw new InputError(`"${input}" needs a day: today is not a conference day. Conference days: ${dayList(program)}.`);
    return zonedToMs(d.date, time, timeZone);
  }
  throw new InputError(`Cannot read time "${input}". Use "now", "HH:MM" (with a day), or "YYYY-MM-DD HH:MM".`);
}
