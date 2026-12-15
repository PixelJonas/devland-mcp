import { readFileSync } from "node:fs";
import { mkdtempSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import type { RawBundle } from "../src/api.js";
import type { Config } from "../src/config.js";
import { normalize } from "../src/model.js";

const fx = (name: string) => JSON.parse(readFileSync(path.join(import.meta.dirname, "fixtures", name), "utf8"));

/** Real (trimmed) responses of the DOAG API for event 967, captured 2026-12-15. */
export function fixtureBundle(overrides: Partial<RawBundle> = {}): RawBundle {
  return {
    fetchedAt: Date.parse("2026-12-15T12:00:00Z"),
    agenda: fx("agenda.json"),
    myLocation: fx("mylocation.json"),
    event: fx("events.json")[0],
    warnings: [],
    ...overrides,
  };
}

export const TZ = "Europe/Berlin";

export function fixtureProgram(overrides: Partial<RawBundle> = {}) {
  return normalize(fixtureBundle(overrides), 967, "de", TZ);
}

export function testConfig(): Config {
  return {
    eventId: 967,
    apiBase: "http://invalid.test",
    dataDir: mkdtempSync(path.join(os.tmpdir(), "devland-mcp-test-")),
    cacheTtlMs: 600_000,
    timeZone: TZ,
    lang: "de",
  };
}

/** Local Berlin wall time -> epoch ms (March 2027 is CET, UTC+1). */
export const cet = (date: string, time: string) => Date.parse(`${date}T${time}:00+01:00`);
