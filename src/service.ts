import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import type { AgendaStore, Preferences, Priority } from "./agenda-store.js";
import type { Config } from "./config.js";
import { toIcs } from "./ics.js";
import type { Day, Program, Session } from "./model.js";
import {
  findConflicts,
  fold,
  freeGaps,
  overlaps,
  resolveAgenda,
  searchSessions,
  suggestForDay,
  tightTransitions,
  type PlanItem,
  type SearchFilters,
} from "./planner.js";
import type { ProgramSource } from "./program-source.js";
import { InputError, resolveDay, resolveTime } from "./resolve.js";
import { localParts, toLocalIso } from "./time.js";

type Obj = Record<string, unknown>;

/** Drop null/undefined/false/empty values so tool output stays compact. */
function compact<T extends Obj>(o: T): T {
  for (const k of Object.keys(o)) {
    const v = o[k];
    if (v == null || v === false || v === "" || (Array.isArray(v) && v.length === 0)) delete o[k];
  }
  return o;
}

export interface SearchArgs {
  query?: string;
  day?: string;
  track?: string;
  language?: string;
  level?: string;
  room?: string;
  speaker?: string;
  hot_only?: boolean;
  from?: string;
  to?: string;
  include_canceled?: boolean;
  kind?: "talk" | "program_item";
  limit?: number;
}

/** All participant-facing operations. Tool handlers are thin wrappers around this class. */
export class DevlandService {
  constructor(
    private readonly config: Config,
    private readonly source: ProgramSource,
    private readonly store: AgendaStore,
    private readonly clock: () => number = Date.now,
  ) {}

  private get tz() {
    return this.config.timeZone;
  }

  private hm(ms: number) {
    return localParts(ms, this.tz).time;
  }

  /** End times at midnight read as "24:00" so "20:00–24:00" isn't mistaken for a backwards range. */
  private hmEnd(ms: number) {
    const t = this.hm(ms);
    return t === "00:00" ? "24:00" : t;
  }

  private span(start: number, end: number) {
    const p = localParts(start, this.tz);
    return `${p.weekday.slice(0, 3)} ${p.date} ${p.time}–${this.hmEnd(end)}`;
  }

  private async load() {
    const loaded = await this.source.get();
    const data = await this.store.read();
    const agendaIndex = new Map(data.entries.map((e) => [e.sessionId, e.priority]));
    const meta = compact({
      stale_data: loaded.stale ? `Showing cached program from ${toLocalIso(loaded.program.fetchedAt, this.tz)} (live API failed: ${loaded.staleReason})` : undefined,
      warnings: loaded.program.warnings,
    });
    return { program: loaded.program, data, agendaIndex, meta };
  }

  private speakerLine(s: Session) {
    return s.speakers.map((p) => (p.company ? `${p.name} (${p.company})` : p.name)).join("; ");
  }

  summary(s: Session, agendaIndex?: Map<number, Priority>) {
    return compact({
      id: s.id,
      title: s.title,
      when: this.span(s.start, s.end),
      room: s.room,
      track: s.track,
      level: s.level,
      language: s.languages.join("/"),
      speakers: this.speakerLine(s),
      hot: s.hot,
      kind: s.kind === "program_item" ? "program item" : undefined,
      status: s.status !== "scheduled" ? s.status : undefined,
      in_my_agenda: agendaIndex?.get(s.id),
    });
  }

  private itemView(i: PlanItem) {
    return compact({
      time: `${this.hm(i.start)}–${this.hmEnd(i.end)}`,
      ref: i.type === "session" ? Number(i.ref.split(":")[1]) : i.ref.split(":")[1],
      title: i.title,
      where: i.where,
      priority: i.priority,
      track: i.session?.track,
      speakers: i.session ? this.speakerLine(i.session) : undefined,
      note: i.note,
      changes: i.changes,
    });
  }

  private resolveDay(program: Program, day: string) {
    return resolveDay(day, program, this.clock(), this.tz);
  }

  // ---------- program exploration ----------

  async overview() {
    const { program, data, meta } = await this.load();
    const count = <K extends string>(vals: (K | null)[]) => {
      const m = new Map<string, number>();
      for (const v of vals) if (v) m.set(v, (m.get(v) ?? 0) + 1);
      return Object.fromEntries([...m.entries()].sort((a, b) => b[1] - a[1]));
    };
    const active = program.sessions.filter((s) => s.status !== "canceled");
    const talks = active.filter((s) => s.kind === "talk");
    const rooms = new Map<string, { capacity: number | null; sessions: number }>();
    for (const s of active) {
      const r = rooms.get(s.room) ?? { capacity: s.capacity, sessions: 0 };
      r.sessions++;
      rooms.set(s.room, r);
    }
    return compact({
      event: compact({
        title: program.title,
        dates: `${program.startDate} – ${program.endDate}`,
        location: program.location,
        website: program.website,
        about: program.teaser,
        time_zone: program.timeZone,
        now_local: toLocalIso(this.clock(), this.tz),
      }),
      days: program.days.map((d) => ({
        day: d.index,
        weekday: d.weekday,
        date: d.date,
        program_hours: `${this.hm(d.start)}–${this.hmEnd(d.end)}`,
        sessions: active.filter((s) => s.date === d.date).length,
      })),
      talks: talks.length,
      tracks: count(talks.map((s) => s.track)),
      levels: count(talks.map((s) => s.level)),
      languages: count(talks.flatMap((s) => s.languages)),
      hot_talks: talks.filter((s) => s.hot).length,
      canceled: program.sessions.filter((s) => s.status === "canceled").map((s) => this.summary(s)),
      rooms: Object.fromEntries([...rooms.entries()].map(([k, v]) => [k, compact({ capacity: v.capacity, sessions: v.sessions })])),
      my_agenda: {
        sessions: data.entries.length,
        personal_blocks: data.blocks.length,
        preferences: data.preferences,
      },
      ...meta,
    });
  }

  async search(args: SearchArgs) {
    const { program, agendaIndex, meta } = await this.load();
    const day = args.day ? this.resolveDay(program, args.day) : undefined;
    const filters: SearchFilters = {
      query: args.query,
      date: day?.date,
      track: args.track,
      language: args.language,
      level: args.level,
      room: args.room,
      speaker: args.speaker,
      hotOnly: args.hot_only,
      includeCanceled: args.include_canceled,
      kind: args.kind,
      from: args.from ? resolveTime(args.from, program, this.clock(), this.tz, day) : undefined,
      to: args.to ? resolveTime(args.to, program, this.clock(), this.tz, day) : undefined,
    };
    const hits = searchSessions(program, filters);
    const limit = Math.min(Math.max(args.limit ?? 20, 1), 100);
    const shown = hits.slice(0, limit);
    // Present chronologically when there is no query to rank by.
    if (!args.query) shown.sort((a, b) => a.session.start - b.session.start);
    return compact({
      total: hits.length,
      shown: shown.length,
      results: shown.map((h) => this.summary(h.session, agendaIndex)),
      hint: hits.length > shown.length ? "Narrow with day/track/time filters or raise limit." : undefined,
      ...meta,
    });
  }

  async getSessions(ids: number[]) {
    const { program, data, agendaIndex, meta } = await this.load();
    const items = resolveAgenda(data, program, this.tz);
    const byId = new Map(program.sessions.map((s) => [s.id, s]));
    const sessions = ids.map((id) => {
      const s = byId.get(id);
      if (!s) return { id, error: "No session with this id. Use search_sessions to find ids." };
      const entry = data.entries.find((e) => e.sessionId === id);
      return compact({
        ...this.summary(s, agendaIndex),
        title_other_language: s.titleAlt,
        abstract: s.abstract,
        start_iso: toLocalIso(s.start, this.tz),
        end_iso: toLocalIso(s.end, this.tz),
        duration_min: Math.round((s.end - s.start) / 60000),
        room_capacity: s.capacity,
        simultaneous_translation: s.simultaneousTranslation,
        tags: s.tags,
        url: s.url,
        speaker_details: s.speakers.map((p) =>
          compact({ name: p.name, company: p.company, bio: p.bio, links: Object.keys(p.links).length ? p.links : undefined }),
        ),
        my_note: entry?.note,
        clashes_with_my_agenda: items
          .filter((i) => !i.inactive && i.ref !== `session:${id}` && overlaps(i, s))
          .map((i) => this.itemView(i)),
        in_parallel: program.sessions
          .filter((o) => o.id !== id && o.status !== "canceled" && overlaps(o, s))
          .map((o) => compact({ id: o.id, title: o.title, time: `${this.hm(o.start)}–${this.hmEnd(o.end)}`, room: o.room, track: o.track, in_my_agenda: agendaIndex.get(o.id) })),
      });
    });
    return compact({ sessions, ...meta });
  }

  async findSpeaker(query: string) {
    const { program, agendaIndex, meta } = await this.load();
    const q = fold(query.trim());
    if (!q) throw new InputError("query must not be empty");
    const people = new Map<string, { name: string; company: string | null; bio: string; links: Record<string, string>; image: string | null; sessions: Session[] }>();
    for (const s of program.sessions) {
      for (const p of s.speakers) {
        if (!fold(`${p.name} ${p.company ?? ""}`).includes(q)) continue;
        const key = fold(p.name);
        const entry = people.get(key) ?? { name: p.name, company: p.company, bio: p.bio, links: p.links, image: p.imageUrl, sessions: [] };
        entry.company ??= p.company;
        if (!entry.bio && p.bio) entry.bio = p.bio;
        entry.sessions.push(s);
        people.set(key, entry);
      }
    }
    const speakers = [...people.values()].slice(0, 20).map((p) =>
      compact({
        name: p.name,
        company: p.company,
        bio: p.bio,
        links: Object.keys(p.links).length ? p.links : undefined,
        photo: p.image,
        sessions: p.sessions.map((s) => this.summary(s, agendaIndex)),
      }),
    );
    return compact({
      matches: people.size,
      speakers,
      hint: people.size === 0 ? "No speaker or company matches. Try a last name or a shorter company name." : undefined,
      ...meta,
    });
  }

  async whatsOn(at?: string, windowMinutes = 60) {
    const { program, data, agendaIndex, meta } = await this.load();
    const t = resolveTime(at ?? "now", program, this.clock(), this.tz);
    const horizon = t + windowMinutes * 60000;
    const active = program.sessions.filter((s) => s.status !== "canceled");
    const running = active.filter((s) => s.start <= t && s.end > t);
    const soon = active.filter((s) => s.start > t && s.start <= horizon);
    const items = resolveAgenda(data, program, this.tz).filter((i) => !i.inactive);
    const mine = items.filter((i) => i.start <= t && i.end > t);
    const next = items.find((i) => i.start > t);
    const first = program.days[0];
    const last = program.days[program.days.length - 1];
    let note: string | undefined;
    if (t < first.start) {
      note = `${program.title} starts on ${first.weekday} ${first.date} at ${this.hm(first.start)} (in ${Math.ceil((first.start - t) / 86400000)} day(s)).`;
    } else if (t > last.end) note = `${program.title} is over.`;
    else if (!running.length && !soon.length) note = `Nothing scheduled in the next ${windowMinutes} minutes.`;
    return compact({
      at: toLocalIso(t, this.tz),
      note,
      my_current: mine.map((i) => this.itemView(i)),
      my_next: next ? { ...this.itemView(next), starts_in_min: Math.round((next.start - t) / 60000) } : undefined,
      running_now: running.map((s) => this.summary(s, agendaIndex)),
      starting_soon: soon.map((s) => ({ ...this.summary(s, agendaIndex), starts_in_min: Math.round((s.start - t) / 60000) })),
      ...meta,
    });
  }

  // ---------- personal agenda ----------

  async addToAgenda(ids: number[], priority: Priority = "must", note?: string) {
    const { program, meta } = await this.load();
    const byId = new Map(program.sessions.map((s) => [s.id, s]));
    const added: number[] = [];
    const updated: number[] = [];
    const notFound: number[] = [];
    const warnings: string[] = [];
    await this.store.update((d) => {
      for (const id of ids) {
        const s = byId.get(id);
        if (!s) {
          notFound.push(id);
          continue;
        }
        if (s.status === "canceled") warnings.push(`${id} "${s.title}" is canceled.`);
        const snapshot = { title: s.title, start: s.start, end: s.end, room: s.room };
        const existing = d.entries.find((e) => e.sessionId === id);
        if (existing) {
          existing.priority = priority;
          if (note !== undefined) existing.note = note;
          existing.snapshot = snapshot;
          updated.push(id);
        } else {
          d.entries.push(compact({ sessionId: id, priority, note, addedAt: this.clock(), snapshot }));
          added.push(id);
        }
      }
    });
    const data = await this.store.read();
    const items = resolveAgenda(data, program, this.tz);
    const touched = new Set([...added, ...updated].map((id) => `session:${id}`));
    const conflicts = findConflicts(items)
      .filter((c) => touched.has(c.a.ref) || touched.has(c.b.ref))
      .map((c) => this.conflictView(c));
    return compact({
      added: added.map((id) => this.summary(byId.get(id)!)),
      updated: updated.map((id) => this.summary(byId.get(id)!)),
      not_found: notFound,
      heads_up: warnings,
      conflicts,
      hint: conflicts.some((c) => c.severity === "hard")
        ? "Hard clash: ask the participant which one to keep, or make one of them 'maybe'."
        : undefined,
      ...meta,
    });
  }

  private conflictView(c: ReturnType<typeof findConflicts>[number]) {
    return {
      severity: c.severity,
      overlap_min: c.overlapMin,
      items: [this.itemView(c.a), this.itemView(c.b)],
    };
  }

  async removeFromAgenda(refs: Array<number | string>) {
    const removed: string[] = [];
    const notFound: string[] = [];
    await this.store.update((d) => {
      for (const ref of refs) {
        const r = String(ref).trim().replace(/^(session|block):/, "");
        if (/^\d+$/.test(r)) {
          const before = d.entries.length;
          d.entries = d.entries.filter((e) => e.sessionId !== Number(r));
          (d.entries.length < before ? removed : notFound).push(r);
        } else {
          const before = d.blocks.length;
          d.blocks = d.blocks.filter((b) => b.id !== r);
          (d.blocks.length < before ? removed : notFound).push(r);
        }
      }
    });
    return compact({ removed, not_found: notFound });
  }

  async addBlock(args: { title: string; day: string; start: string; end: string; location?: string; note?: string }) {
    const { program, meta } = await this.load();
    const day = this.resolveDay(program, args.day);
    const start = resolveTime(args.start, program, this.clock(), this.tz, day);
    const end = resolveTime(args.end, program, this.clock(), this.tz, day);
    if (end <= start) throw new InputError("end must be after start");
    const block = await this.store.update((d) => {
      const b = compact({ id: `b${d.nextBlockId++}`, title: args.title, start, end, location: args.location, note: args.note });
      d.blocks.push(b);
      return b;
    });
    const items = resolveAgenda(await this.store.read(), program, this.tz);
    const conflicts = findConflicts(items)
      .filter((c) => c.a.ref === `block:${block.id}` || c.b.ref === `block:${block.id}`)
      .map((c) => this.conflictView(c));
    return compact({ block: { id: block.id, title: block.title, when: this.span(start, end), location: block.location }, conflicts, ...meta });
  }

  async myAgenda(dayArg?: string) {
    const { program, data, meta } = await this.load();
    const items = resolveAgenda(data, program, this.tz);
    const days: Day[] = dayArg ? [this.resolveDay(program, dayArg)] : program.days;
    const buffer = data.preferences.transitionBufferMin;
    const out = days.map((day) => {
      const own = items.filter((i) => localParts(i.start, this.tz).date === day.date);
      return compact({
        day: day.index,
        weekday: day.weekday,
        date: day.date,
        program_hours: `${this.hm(day.start)}–${this.hmEnd(day.end)}`,
        items: own.map((i) => this.itemView(i)),
        clashes: findConflicts(own).map((c) => this.conflictView(c)),
        tight_room_changes: tightTransitions(own, buffer).map((t) => ({
          from: `${t.from.title} (${t.from.where}, ends ${this.hm(t.from.end)})`,
          to: `${t.to.title} (${t.to.where}, starts ${this.hm(t.to.start)})`,
          minutes_between: t.minutes,
        })),
        free_time: freeGaps(own, day, { minMinutes: 20 }).map((g) => ({ from: this.hm(g.start), to: this.hmEnd(g.end), minutes: g.minutes })),
      });
    });
    const attention = items
      .filter((i) => i.changes.length)
      .map((i) => `${i.title} (${i.ref}): ${i.changes.join("; ")}`);
    const outside = items.filter((i) => !program.days.some((d) => d.date === localParts(i.start, this.tz).date));
    return compact({
      needs_attention: attention,
      days: out,
      outside_conference_days: outside.map((i) => this.itemView(i)),
      empty: items.length === 0 ? "The agenda is empty. Use search_sessions or suggest_sessions, then add_to_agenda." : undefined,
      ...meta,
    });
  }

  async suggest(args: { day?: string; interests?: string[]; tracks?: string[]; per_slot?: number; include_maybe_as_busy?: boolean }) {
    const { program, data, meta } = await this.load();
    const prefs: Preferences = {
      ...data.preferences,
      interests: [...new Set([...data.preferences.interests, ...(args.interests ?? [])])],
      tracks: [...new Set([...data.preferences.tracks, ...(args.tracks ?? [])])],
    };
    const items = resolveAgenda(data, program, this.tz);
    const busyItems = args.include_maybe_as_busy ? items.map((i) => (i.priority === "maybe" ? { ...i, priority: "must" as const } : i)) : items;
    const days = args.day ? [this.resolveDay(program, args.day)] : program.days;
    const result = days.map((day) => ({
      day: day.index,
      weekday: day.weekday,
      date: day.date,
      free_slots: suggestForDay(program, busyItems, day, prefs, { perSlot: args.per_slot ?? 3 }).map((g) => ({
        free: `${this.hm(g.gap.start)}–${this.hmEnd(g.gap.end)}`,
        choices: g.slots.map((slot) => ({
          at: this.hm(slot.start),
          options: slot.options.map((o) => ({
            ...this.summary(o.session),
            score: Math.round(o.score * 10) / 10,
            why: o.reasons.join(", ") || "fits the free slot",
          })),
        })),
      })),
    }));
    return compact({
      based_on: compact({ interests: prefs.interests, tracks: prefs.tracks, languages: prefs.languages, levels: prefs.levels, avoid: prefs.avoid }),
      days: result,
      hint:
        !prefs.interests.length && !prefs.tracks.length
          ? "No interests saved: ranking uses only the 'hot' flag. Ask the participant about their interests and call set_preferences."
          : undefined,
      ...meta,
    });
  }

  async setPreferences(p: Partial<Preferences>) {
    const saved = await this.store.update((d) => {
      for (const [k, v] of Object.entries(p)) if (v !== undefined) (d.preferences as unknown as Obj)[k] = v;
      return d.preferences;
    });
    return { preferences: saved };
  }

  async refresh() {
    const loaded = await this.source.get({ forceRefresh: true });
    const data = await this.store.read();
    const items = resolveAgenda(data, loaded.program, this.tz);
    return compact({
      refreshed: !loaded.stale,
      stale_reason: loaded.staleReason,
      fetched_at: toLocalIso(loaded.program.fetchedAt, this.tz),
      sessions: loaded.program.sessions.length,
      changes_in_my_agenda: items.filter((i) => i.changes.length).map((i) => `${i.title} (${i.ref}): ${i.changes.join("; ")}`),
      warnings: loaded.program.warnings,
    });
  }

  async exportIcs(args: { file?: string; include_maybe?: boolean }) {
    const { program, data, meta } = await this.load();
    const items = resolveAgenda(data, program, this.tz).filter((i) => args.include_maybe !== false || i.priority !== "maybe");
    if (!items.length) throw new InputError("The agenda is empty; nothing to export.");
    const file = path.resolve(args.file ?? path.join(this.config.dataDir, `${program.acronym || "devland"}-my-agenda.ics`));
    if (!file.endsWith(".ics")) throw new InputError("file must end with .ics");
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, toIcs(items, { eventId: program.eventId, calendarName: `${program.title} – my agenda`, now: this.clock() }));
    return compact({ file, events: items.length, hint: "Import this file into any calendar app (Google, Outlook, Apple).", ...meta });
  }
}
