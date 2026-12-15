/** Pure planning logic: no I/O, so it is easy to test. */
import type { AgendaData, Preferences, Priority } from "./agenda-store.js";
import type { Day, Program, Session } from "./model.js";
import { localParts } from "./time.js";

export const fold = (s: string) =>
  s
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();

export const overlaps = (a: { start: number; end: number }, b: { start: number; end: number }) =>
  a.start < b.end && b.start < a.end;

export interface PlanItem {
  ref: string; // "session:9326" or "block:b1"
  type: "session" | "block";
  title: string;
  start: number;
  end: number;
  where: string;
  priority: Priority | "block";
  note?: string;
  session?: Session;
  /** Differences between when the participant saved it and the current program. */
  changes: string[];
  /** Canceled or no longer in the program: excluded from conflict and gap computation. */
  inactive: boolean;
}

export function resolveAgenda(data: AgendaData, program: Program, timeZone: string): PlanItem[] {
  const byId = new Map(program.sessions.map((s) => [s.id, s]));
  const hhmm = (ms: number) => {
    const p = localParts(ms, timeZone);
    return `${p.weekday} ${p.time}`;
  };
  const items: PlanItem[] = [];
  for (const e of data.entries) {
    const s = byId.get(e.sessionId);
    const changes: string[] = [];
    if (!s) {
      changes.push("no longer in the published program");
      items.push({
        ref: `session:${e.sessionId}`,
        type: "session",
        title: e.snapshot.title,
        start: e.snapshot.start,
        end: e.snapshot.end,
        where: e.snapshot.room,
        priority: e.priority,
        note: e.note,
        changes,
        inactive: true,
      });
      continue;
    }
    if (s.status === "canceled") changes.push("canceled");
    if (s.start !== e.snapshot.start || s.end !== e.snapshot.end) {
      changes.push(`time changed from ${hhmm(e.snapshot.start)} to ${hhmm(s.start)}`);
    }
    if (s.room !== e.snapshot.room) changes.push(`room changed from ${e.snapshot.room} to ${s.room}`);
    if (s.title !== e.snapshot.title) changes.push(`title changed (was "${e.snapshot.title}")`);
    items.push({
      ref: `session:${s.id}`,
      type: "session",
      title: s.title,
      start: s.start,
      end: s.end,
      where: s.room,
      priority: e.priority,
      note: e.note,
      session: s,
      changes,
      inactive: s.status === "canceled",
    });
  }
  for (const b of data.blocks) {
    items.push({
      ref: `block:${b.id}`,
      type: "block",
      title: b.title,
      start: b.start,
      end: b.end,
      where: b.location ?? "",
      priority: "block",
      note: b.note,
      changes: [],
      inactive: false,
    });
  }
  return items.sort((a, b) => a.start - b.start || a.end - b.end);
}

export interface Conflict {
  a: PlanItem;
  b: PlanItem;
  overlapMin: number;
  /** "hard" when both are firm commitments (must or personal block), "soft" when one is only a maybe. */
  severity: "hard" | "soft";
}

export function findConflicts(items: PlanItem[]): Conflict[] {
  const active = items.filter((i) => !i.inactive).sort((a, b) => a.start - b.start);
  const out: Conflict[] = [];
  for (let i = 0; i < active.length; i++) {
    for (let j = i + 1; j < active.length && active[j].start < active[i].end; j++) {
      const a = active[i];
      const b = active[j];
      if (!overlaps(a, b)) continue;
      const overlapMin = Math.round((Math.min(a.end, b.end) - Math.max(a.start, b.start)) / 60000);
      const firm = (p: PlanItem) => p.priority !== "maybe";
      out.push({ a, b, overlapMin, severity: firm(a) && firm(b) ? "hard" : "soft" });
    }
  }
  return out;
}

export interface Transition {
  from: PlanItem;
  to: PlanItem;
  minutes: number;
}

/** Back-to-back items in different places with less than `bufferMin` minutes between them. */
export function tightTransitions(items: PlanItem[], bufferMin: number): Transition[] {
  const firm = items.filter((i) => !i.inactive && i.priority !== "maybe").sort((a, b) => a.start - b.start);
  const out: Transition[] = [];
  for (let i = 0; i + 1 < firm.length; i++) {
    const from = firm[i];
    const to = firm[i + 1];
    const minutes = Math.round((to.start - from.end) / 60000);
    if (minutes < 0 || minutes >= bufferMin) continue;
    if (from.where && to.where && fold(from.where) !== fold(to.where)) out.push({ from, to, minutes });
  }
  return out;
}

export interface Gap {
  start: number;
  end: number;
  minutes: number;
}

/** Free windows within the day's program hours not covered by firm items (must + blocks), or by any item if includeMaybe. */
export function freeGaps(items: PlanItem[], day: Day, opts: { minMinutes?: number; includeMaybe?: boolean } = {}): Gap[] {
  const minMinutes = opts.minMinutes ?? 15;
  const busy = items
    .filter((i) => !i.inactive && (opts.includeMaybe || i.priority !== "maybe"))
    .filter((i) => i.end > day.start && i.start < day.end)
    .sort((a, b) => a.start - b.start);
  const gaps: Gap[] = [];
  let cursor = day.start;
  for (const i of busy) {
    if (i.start > cursor) gaps.push({ start: cursor, end: i.start, minutes: Math.round((i.start - cursor) / 60000) });
    cursor = Math.max(cursor, i.end);
  }
  if (day.end > cursor) gaps.push({ start: cursor, end: day.end, minutes: Math.round((day.end - cursor) / 60000) });
  return gaps.filter((g) => g.minutes >= minMinutes);
}

export interface SearchFilters {
  query?: string;
  date?: string;
  track?: string;
  language?: string;
  level?: string;
  room?: string;
  speaker?: string;
  hotOnly?: boolean;
  from?: number;
  to?: number;
  includeCanceled?: boolean;
  kind?: "talk" | "program_item";
}

function haystack(s: Session): { title: string; all: string } {
  const title = fold(`${s.title} ${s.titleAlt}`);
  const all = fold(
    [
      s.title,
      s.titleAlt,
      s.abstract,
      s.track ?? "",
      s.room,
      s.tags.join(" "),
      ...s.speakers.map((p) => `${p.name} ${p.company ?? ""}`),
    ].join(" \n "),
  );
  return { title, all };
}

const tokens = (q: string) => fold(q).split(/[\s,;]+/).filter((t) => t.length > 0);

/** Text search with AND semantics over title, abstract, track, room, speakers and companies; ranked by relevance. */
export function searchSessions(program: Program, f: SearchFilters): Array<{ session: Session; score: number }> {
  const q = f.query ? tokens(f.query) : [];
  const out: Array<{ session: Session; score: number }> = [];
  for (const s of program.sessions) {
    if (!f.includeCanceled && s.status === "canceled") continue;
    if (f.kind && s.kind !== f.kind) continue;
    if (f.date && s.date !== f.date) continue;
    if (f.track && !fold(s.track ?? "").includes(fold(f.track))) continue;
    if (f.language && !s.languages.includes(f.language.toLowerCase())) continue;
    if (f.level && s.level !== f.level) continue;
    if (f.room && !fold(s.room).includes(fold(f.room))) continue;
    if (f.speaker && !s.speakers.some((p) => fold(`${p.name} ${p.company ?? ""}`).includes(fold(f.speaker!)))) continue;
    if (f.hotOnly && !s.hot) continue;
    // Time window: sessions that are (at least partly) inside [from, to].
    if (f.from != null && s.end <= f.from) continue;
    if (f.to != null && s.start >= f.to) continue;
    let score = 0;
    if (q.length) {
      const h = haystack(s);
      if (!q.every((t) => h.all.includes(t))) continue;
      for (const t of q) score += h.title.includes(t) ? 3 : 1;
    }
    if (s.hot) score += 0.5;
    out.push({ session: s, score });
  }
  return out.sort((a, b) => b.score - a.score || a.session.start - b.session.start);
}

export interface ScoredSuggestion {
  session: Session;
  score: number;
  reasons: string[];
}

export function scoreSession(s: Session, prefs: Preferences): ScoredSuggestion {
  const h = haystack(s);
  let score = 0;
  const reasons: string[] = [];
  for (const interest of prefs.interests) {
    const ts = tokens(interest);
    if (!ts.length) continue;
    if (ts.every((t) => h.title.includes(t))) {
      score += 3;
      reasons.push(`title matches "${interest}"`);
    } else if (ts.every((t) => h.all.includes(t))) {
      score += 1.5;
      reasons.push(`about "${interest}"`);
    }
  }
  if (s.track && prefs.tracks.some((t) => fold(s.track!).includes(fold(t)))) {
    score += 2;
    reasons.push(`track ${s.track}`);
  }
  if (prefs.languages.length && s.languages.length) {
    if (s.languages.some((l) => prefs.languages.includes(l))) score += 0.5;
    else {
      score -= 3;
      reasons.push(`language ${s.languages.join("/")} not preferred`);
    }
  }
  if (prefs.levels.length && s.level) {
    if (prefs.levels.includes(s.level)) {
      score += 1;
      reasons.push(`level ${s.level}`);
    } else score -= 1;
  }
  for (const a of prefs.avoid) {
    if (tokens(a).every((t) => h.all.includes(t))) {
      score -= 4;
      reasons.push(`mentions "${a}" (avoided)`);
    }
  }
  if (s.hot) {
    score += 1;
    reasons.push("marked hot by the organizers");
  }
  if (s.kind === "program_item") {
    score += 0.5;
    reasons.push("plenary/program item");
  }
  return { session: s, score, reasons };
}

export interface SlotSuggestions {
  /** Start time shared by the options. */
  start: number;
  options: ScoredSuggestion[];
}

export interface GapSuggestions {
  gap: Gap;
  slots: SlotSuggestions[];
}

/**
 * For each free window of a day, the best-matching sessions that fit entirely inside it,
 * grouped by start time so a long free stretch yields one choice per time slot.
 */
export function suggestForDay(
  program: Program,
  items: PlanItem[],
  day: Day,
  prefs: Preferences,
  opts: { perSlot?: number; minGapMinutes?: number } = {},
): GapSuggestions[] {
  const inAgenda = new Set(items.filter((i) => i.session).map((i) => i.session!.id));
  const gaps = freeGaps(items, day, { minMinutes: opts.minGapMinutes ?? 20 });
  return gaps
    .map((gap) => {
      const bySlot = new Map<number, ScoredSuggestion[]>();
      for (const s of program.sessions) {
        if (s.status === "canceled" || inAgenda.has(s.id)) continue;
        if (s.start < gap.start || s.end > gap.end) continue;
        const list = bySlot.get(s.start) ?? [];
        list.push(scoreSession(s, prefs));
        bySlot.set(s.start, list);
      }
      const slots = [...bySlot.entries()]
        .sort((a, b) => a[0] - b[0])
        .map(([start, list]) => ({
          start,
          options: list.sort((a, b) => b.score - a.score).slice(0, opts.perSlot ?? 3),
        }));
      return { gap, slots };
    })
    .filter((g) => g.slots.length > 0);
}
