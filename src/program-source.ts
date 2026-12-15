import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { fetchBundle, type RawBundle } from "./api.js";
import type { Config } from "./config.js";
import { normalize, type Program } from "./model.js";

export interface LoadedProgram {
  program: Program;
  /** True when the live API failed and a cached copy is served. */
  stale: boolean;
  staleReason?: string;
}

const RETRY_BACKOFF_MS = 60_000;

export type Fetcher = (apiBase: string, eventId: number) => Promise<RawBundle>;

/**
 * Serves the event program with an in-memory TTL cache and a last-known-good copy on disk,
 * so the server still works when venue Wi-Fi is down.
 */
export class ProgramSource {
  private bundle: RawBundle | null = null;
  private program: Program | null = null;
  private inflight: Promise<LoadedProgram> | null = null;
  private lastFailure: { at: number; reason: string } | null = null;
  private readonly cacheFile: string;

  constructor(
    private readonly config: Config,
    private readonly fetcher: Fetcher = fetchBundle,
    private readonly now: () => number = Date.now,
  ) {
    this.cacheFile = path.join(config.dataDir, "program-cache.json");
  }

  async get(opts: { forceRefresh?: boolean } = {}): Promise<LoadedProgram> {
    if (!opts.forceRefresh && this.program && this.now() - this.program.fetchedAt < this.config.cacheTtlMs) {
      return { program: this.program, stale: false };
    }
    // Offline at the venue: don't make every tool call wait for a timeout.
    if (!opts.forceRefresh && this.program && this.lastFailure && this.now() - this.lastFailure.at < RETRY_BACKOFF_MS) {
      return { program: this.program, stale: true, staleReason: this.lastFailure.reason };
    }
    this.inflight ??= this.load().finally(() => {
      this.inflight = null;
    });
    return this.inflight;
  }

  private async load(): Promise<LoadedProgram> {
    try {
      const bundle = await this.fetcher(this.config.apiBase, this.config.eventId);
      this.setBundle(bundle);
      this.lastFailure = null;
      await this.persist(bundle).catch(() => undefined);
      return { program: this.program!, stale: false };
    } catch (err) {
      const reason = err instanceof Error ? err.message : String(err);
      this.lastFailure = { at: this.now(), reason };
      if (!this.bundle) {
        const disk = await this.readDisk();
        if (disk) this.setBundle(disk);
      }
      if (this.program) return { program: this.program, stale: true, staleReason: reason };
      throw new Error(`Could not load the DevLand program from the DOAG API and no cached copy exists: ${reason}`);
    }
  }

  private setBundle(bundle: RawBundle) {
    this.bundle = bundle;
    this.program = normalize(bundle, this.config.eventId, this.config.lang, this.config.timeZone);
  }

  private async persist(bundle: RawBundle) {
    await mkdir(this.config.dataDir, { recursive: true });
    const tmp = `${this.cacheFile}.${process.pid}.tmp`;
    await writeFile(tmp, JSON.stringify(bundle));
    await rename(tmp, this.cacheFile);
  }

  private async readDisk(): Promise<RawBundle | null> {
    try {
      const parsed = JSON.parse(await readFile(this.cacheFile, "utf8")) as RawBundle;
      return parsed?.agenda?.schedule ? parsed : null;
    } catch {
      return null;
    }
  }
}
