import { describe, expect, it } from "vitest";
import { defaultPreferences, type AgendaData } from "../src/agenda-store.js";
import { findConflicts, freeGaps, resolveAgenda, searchSessions, suggestForDay, tightTransitions } from "../src/planner.js";
import { cet, fixtureProgram, TZ } from "./helpers.js";

const program = fixtureProgram();
const s = (id: number) => program.sessions.find((x) => x.id === id)!;

function agenda(entries: Array<[number, "must" | "maybe"]>, blocks: AgendaData["blocks"] = []): AgendaData {
  return {
    version: 1,
    entries: entries.map(([id, priority]) => ({
      sessionId: id,
      priority,
      addedAt: 0,
      snapshot: { title: s(id).title, start: s(id).start, end: s(id).end, room: s(id).room },
    })),
    blocks,
    preferences: defaultPreferences(),
    nextBlockId: 1,
  };
}

describe("clashes, transitions and free time", () => {
  // Thursday: 9352 runs 11:00-12:45 (Traumpalast); 9367 11:00-11:45 (Dome); 9347 12:00-12:45 (Dome).
  it("flags must/must overlaps as hard and must/maybe as soft", () => {
    const items = resolveAgenda(agenda([[9352, "must"], [9367, "must"], [9347, "maybe"]]), program, TZ);
    const c = findConflicts(items).map((x) => [x.a.ref, x.b.ref, x.severity, x.overlapMin]);
    expect(c).toEqual([
      ["session:9367", "session:9352", "hard", 45],
      ["session:9352", "session:9347", "soft", 45],
    ]);
  });

  it("ignores canceled sessions in clashes", () => {
    const canceled = s(9379);
    const parallel = program.sessions.find((x) => x.id !== 9379 && x.start === canceled.start && x.status === "scheduled")!;
    const items = resolveAgenda(agenda([[9379, "must"], [parallel.id, "must"]]), program, TZ);
    expect(findConflicts(items)).toEqual([]);
    expect(items.find((i) => i.ref === "session:9379")?.changes).toContain("canceled");
  });

  it("reports back-to-back items in different rooms", () => {
    // 9355 CircusCelebration 10:00-10:45 then a block at 10:47 elsewhere.
    const items = resolveAgenda(
      agenda([[9355, "must"]], [{ id: "b1", title: "Booth chat", start: cet("2027-03-04", "10:47"), end: cet("2027-03-04", "11:15"), location: "Foyer" }]),
      program,
      TZ,
    );
    expect(tightTransitions(items, 5).map((t) => t.minutes)).toEqual([2]);
    expect(tightTransitions(items, 2)).toEqual([]);
  });

  it("computes free windows within the day's program hours, ignoring maybes", () => {
    const day = program.days[0]; // Wed 14:00-16:45 (plus welcome 13:30)
    const items = resolveAgenda(agenda([[9327, "must"], [9328, "maybe"]]), program, TZ);
    const gaps = freeGaps(items, day, { minMinutes: 15 }).map((g) => [g.start, g.end]);
    expect(gaps).toEqual([
      [day.start, s(9327).start],
      [s(9327).end, day.end],
    ]);
  });
});

describe("program change detection", () => {
  it("reports moved and room-changed sessions and sessions that disappeared", () => {
    const data = agenda([[9326, "must"]]);
    data.entries[0].snapshot = { ...data.entries[0].snapshot, start: cet("2027-03-03", "13:00"), room: "Bellevue" };
    data.entries.push({ sessionId: 1, priority: "must", addedAt: 0, snapshot: { title: "Gone", start: 0, end: 1, room: "X" } });
    const items = resolveAgenda(data, program, TZ);
    expect(items.find((i) => i.ref === "session:9326")?.changes).toEqual([
      "time changed from Wednesday 13:00 to Wednesday 14:00",
      "room changed from Bellevue to Dome",
    ]);
    expect(items.find((i) => i.ref === "session:1")).toMatchObject({ inactive: true, changes: ["no longer in the published program"] });
  });
});

describe("search and suggestions", () => {
  it("matches all words across title/abstract/speakers, case- and accent-insensitively", () => {
    const hits = searchSessions(program, { query: "SZILINSKI keynote" }).map((h) => h.session.id);
    expect(hits).toEqual([9326]);
    expect(searchSessions(program, { query: "kubernetes gateway" }).map((h) => h.session.id)).toContain(9385);
  });

  it("filters by day, level and time window", () => {
    const from = cet("2027-03-05", "10:30");
    const res = searchSessions(program, { date: "2027-03-05", from }).map((h) => h.session);
    expect(res.length).toBeGreaterThan(0);
    expect(res.every((x) => x.date === "2027-03-05" && x.end > from)).toBe(true);
    expect(searchSessions(program, { level: "beginner" }).every((h) => h.session.level === "beginner")).toBe(true);
  });

  it("suggests only sessions that fit entirely in a free slot and ranks interests first", () => {
    const day = program.days[2];
    const items = resolveAgenda(agenda([[9359, "must"]]), program, TZ); // Fri 09:00-09:45
    const prefs = { ...defaultPreferences(), interests: ["kubernetes"] };
    const gaps = suggestForDay(program, items, day, prefs);
    const all = gaps.flatMap((g) => g.slots.flatMap((sl) => sl.options.map((o) => o.session)));
    expect(all.some((x) => x.id === 9359)).toBe(false);
    expect(all.every((x) => x.start >= s(9359).end || x.end <= s(9359).start)).toBe(true);
    // One choice per start time, so a long free morning still offers the 10:00 and 11:00 slots.
    const starts = gaps.flatMap((g) => g.slots.map((sl) => sl.start));
    expect(starts).toEqual(expect.arrayContaining([cet("2027-03-05", "10:00"), cet("2027-03-05", "11:00")]));
    const eleven = gaps.flatMap((g) => g.slots).find((sl) => sl.start === cet("2027-03-05", "11:00"))!;
    expect(eleven.options[0].session.id).toBe(9385);
  });
});
