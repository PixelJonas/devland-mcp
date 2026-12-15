import os from "node:os";
import path from "node:path";

export interface Config {
  eventId: number;
  apiBase: string;
  dataDir: string;
  cacheTtlMs: number;
  timeZone: string;
  /** Preferred language for titles/abstracts when both exist. */
  lang: "de" | "en";
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const eventId = Number(env.DEVLAND_EVENT_ID ?? 967);
  if (!Number.isInteger(eventId) || eventId <= 0) {
    throw new Error(`DEVLAND_EVENT_ID must be a positive integer, got "${env.DEVLAND_EVENT_ID}"`);
  }
  const lang = (env.DEVLAND_LANG ?? "de").toLowerCase() === "en" ? "en" : "de";
  const ttlSeconds = Number(env.DEVLAND_CACHE_TTL_SECONDS ?? 600);
  const baseDir = env.DEVLAND_DATA_DIR ?? path.join(os.homedir(), ".devland-mcp");
  return {
    eventId,
    // shop.doag.org/api redirects here; calling it directly saves a round trip.
    apiBase: (env.DEVLAND_API_BASE ?? "https://meine.doag.org").replace(/\/+$/, ""),
    dataDir: path.join(baseDir, String(eventId)),
    cacheTtlMs: (Number.isFinite(ttlSeconds) && ttlSeconds >= 0 ? ttlSeconds : 600) * 1000,
    timeZone: env.DEVLAND_TIME_ZONE ?? "Europe/Berlin",
    lang,
  };
}
