import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { AgendaStore } from "../src/agenda-store.js";
import { ProgramSource } from "../src/program-source.js";
import { resolveDay, resolveTime } from "../src/resolve.js";
import { DevlandService } from "../src/service.js";
import { zonedToMs } from "../src/time.js";
import { cet, fixtureBundle, fixtureProgram, testConfig, TZ } from "./helpers.js";

function setup(now = cet("2027-03-04", "10:30")) {
  const config = testConfig();
  const source = new ProgramSource(config, async () => fixtureBundle({ fetchedAt: now }), () => now);
  const store = new AgendaStore(config.dataDir);
  return { config, store, svc: new DevlandService(config, source, store, () => now) };
}

describe("time and day input", () => {
  const program = fixtureProgram();
  it("converts Berlin wall time to instants across DST", () => {
    expect(new Date(zonedToMs("2027-03-04", "10:00", TZ)).toISOString()).toBe("2027-03-04T09:00:00.000Z");
    expect(new Date(zonedToMs("2027-07-01", "10:00", TZ)).toISOString()).toBe("2027-07-01T08:00:00.000Z");
  });
  it("understands day numbers, weekdays in English and German, and dates", () => {
    const now = cet("2027-03-04", "08:00");
    for (const input of ["2", "day 2", "Thursday", "donnerstag", "2027-03-04", "today"]) {
      expect(resolveDay(input, program, now, TZ).date).toBe("2027-03-04");
    }
    expect(() => resolveDay("sunday", program, now, TZ)).toThrow(/not a conference day/);
  });
  it("needs a day for a bare HH:MM outside the conference", () => {
    expect(() => resolveTime("10:00", program, cet("2027-01-01", "10:00"), TZ)).toThrow(/needs a day/);
    expect(resolveTime("10:00", program, cet("2027-03-05", "08:00"), TZ)).toBe(cet("2027-03-05", "10:00"));
  });
});

describe("DevlandService", () => {
  it("persists the agenda, reports hard clashes and the free time left", async () => {
    const { svc, store } = setup();
    const res = await svc.addToAgenda([9352, 9367], "must", "ask about Timefold");
    expect(res.added).toHaveLength(2);
    expect((res.conflicts as Array<{ severity: string }>)[0].severity).toBe("hard");

    const reread = await new AgendaStore(path.dirname(store.file)).read();
    expect(reread.entries.map((e) => e.sessionId)).toEqual([9352, 9367]);

    const plan = await svc.myAgenda("thursday");
    const day = (plan.days as Array<Record<string, unknown>>)[0];
    expect(day.clashes).toHaveLength(1);
    expect(day.free_time).toBeDefined();
  });

  it("updates priority instead of duplicating, and removes sessions and blocks", async () => {
    const { svc, store } = setup();
    await svc.addToAgenda([9326]);
    const again = await svc.addToAgenda([9326], "maybe");
    expect(again.updated).toHaveLength(1);
    const block = await svc.addBlock({ title: "Lunch", day: "3", start: "12:00", end: "12:45" });
    expect((block.block as { id: string }).id).toBe("b1");
    const removed = await svc.removeFromAgenda([9326, "b1", 42]);
    expect(removed).toEqual({ removed: ["9326", "b1"], not_found: ["42"] });
    expect((await store.read()).entries).toEqual([]);
  });

  it("shows what runs now and the participant's next item", async () => {
    const { svc } = setup(cet("2027-03-04", "10:30"));
    await svc.addToAgenda([9367]); // Thu 11:00 Dome
    const res = await svc.whatsOn();
    expect((res.running_now as unknown[]).length).toBeGreaterThan(0);
    expect(res.my_next).toMatchObject({ ref: 9367, starts_in_min: 30 });
  });

  it("exports a valid calendar file", async () => {
    const { svc, config } = setup();
    await svc.addToAgenda([9326]);
    await svc.addToAgenda([9327], "maybe");
    const res = await svc.exportIcs({});
    const ics = readFileSync(res.file as string, "utf8");
    expect(res.file).toContain(config.dataDir);
    expect(ics).toContain("DTSTART:20270303T130000Z");
    expect(ics).toContain("STATUS:TENTATIVE");
    expect(ics.split("\r\n").every((l) => Buffer.byteLength(l) <= 75)).toBe(true);
  });
});

describe("ProgramSource offline fallback", () => {
  it("serves the last good copy from disk when the API is down", async () => {
    const config = testConfig();
    let now = Date.parse("2027-03-04T09:00:00Z");
    await new ProgramSource(config, async () => fixtureBundle({ fetchedAt: now }), () => now).get();

    now += 3_600_000;
    let calls = 0;
    const offline = new ProgramSource(config, async () => {
      calls++;
      throw new Error("ENOTFOUND");
    }, () => now);
    const first = await offline.get();
    expect(first).toMatchObject({ stale: true, staleReason: "ENOTFOUND" });
    expect(first.program.sessions.length).toBeGreaterThan(40);
    await offline.get(); // within backoff: no second network attempt
    expect(calls).toBe(1);
  });

  it("fails clearly when there is neither network nor cache", async () => {
    const offline = new ProgramSource(testConfig(), async () => {
      throw new Error("ENOTFOUND");
    });
    await expect(offline.get()).rejects.toThrow(/no cached copy/);
  });
});
