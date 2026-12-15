/** Timezone helpers. All internal instants are epoch milliseconds (UTC). */

const formatters = new Map<string, Intl.DateTimeFormat>();

function fmt(timeZone: string): Intl.DateTimeFormat {
  let f = formatters.get(timeZone);
  if (!f) {
    f = new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
      weekday: "long",
    });
    formatters.set(timeZone, f);
  }
  return f;
}

export interface LocalParts {
  date: string; // YYYY-MM-DD
  time: string; // HH:MM
  weekday: string; // English weekday name
  offsetMinutes: number;
}

export function localParts(ms: number, timeZone: string): LocalParts {
  const p: Record<string, string> = {};
  for (const part of fmt(timeZone).formatToParts(new Date(ms))) p[part.type] = part.value;
  const asUtc = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second);
  const offsetMinutes = Math.round((asUtc - Math.floor(ms / 1000) * 1000) / 60000);
  return {
    date: `${p.year}-${p.month}-${p.day}`,
    time: `${p.hour}:${p.minute}`,
    weekday: p.weekday,
    offsetMinutes,
  };
}

/** ISO 8601 with the zone's offset, e.g. 2027-03-04T09:00:00+01:00 */
export function toLocalIso(ms: number, timeZone: string): string {
  const { date, time, offsetMinutes } = localParts(ms, timeZone);
  const sign = offsetMinutes >= 0 ? "+" : "-";
  const abs = Math.abs(offsetMinutes);
  const oh = String(Math.floor(abs / 60)).padStart(2, "0");
  const om = String(abs % 60).padStart(2, "0");
  return `${date}T${time}:00${sign}${oh}:${om}`;
}

/** Convert a wall-clock time in `timeZone` to an instant. */
export function zonedToMs(date: string, time: string, timeZone: string): number {
  const dm = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  const tm = /^(\d{1,2}):(\d{2})$/.exec(time);
  if (!dm || !tm) throw new Error(`Invalid date/time "${date} ${time}" (expected YYYY-MM-DD and HH:MM)`);
  const guess = Date.UTC(+dm[1], +dm[2] - 1, +dm[3], +tm[1], +tm[2]);
  let ms = guess - localParts(guess, timeZone).offsetMinutes * 60000;
  // Second pass handles a guess and result that straddle a DST switch.
  ms = guess - localParts(ms, timeZone).offsetMinutes * 60000;
  return ms;
}

export function minutesBetween(a: number, b: number): number {
  return Math.round((b - a) / 60000);
}

/** "00:45" -> 45 */
export function parseDuration(d: string | null | undefined): number {
  const m = /^(\d+):(\d{2})$/.exec(d ?? "");
  return m ? +m[1] * 60 + +m[2] : 0;
}
