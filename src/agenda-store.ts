import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";

export type Priority = "must" | "maybe";

export interface AgendaEntry {
  sessionId: number;
  priority: Priority;
  note?: string;
  addedAt: number;
  /** What the session looked like when it was added: used to detect program changes. */
  snapshot: { title: string; start: number; end: number; room: string };
}

export interface PersonalBlock {
  id: string; // "b1", "b2", ...
  title: string;
  start: number;
  end: number;
  location?: string;
  note?: string;
}

export interface Preferences {
  interests: string[];
  tracks: string[];
  languages: string[];
  levels: string[];
  avoid: string[];
  /** Minutes the participant wants between items in different rooms. */
  transitionBufferMin: number;
}

export interface AgendaData {
  version: 1;
  entries: AgendaEntry[];
  blocks: PersonalBlock[];
  preferences: Preferences;
  nextBlockId: number;
}

export const defaultPreferences = (): Preferences => ({
  interests: [],
  tracks: [],
  languages: [],
  levels: [],
  avoid: [],
  transitionBufferMin: 5,
});

const empty = (): AgendaData => ({
  version: 1,
  entries: [],
  blocks: [],
  preferences: defaultPreferences(),
  nextBlockId: 1,
});

/** The participant's personal agenda, stored as one JSON file. Writes are serialized and atomic. */
export class AgendaStore {
  private data: AgendaData | null = null;
  private queue: Promise<unknown> = Promise.resolve();
  readonly file: string;

  constructor(dataDir: string) {
    this.file = path.join(dataDir, "agenda.json");
  }

  async read(): Promise<AgendaData> {
    if (this.data) return this.data;
    try {
      const parsed = JSON.parse(await readFile(this.file, "utf8")) as Partial<AgendaData>;
      this.data = {
        ...empty(),
        ...parsed,
        version: 1,
        entries: parsed.entries ?? [],
        blocks: parsed.blocks ?? [],
        preferences: { ...defaultPreferences(), ...(parsed.preferences ?? {}) },
      };
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== "ENOENT") {
        throw new Error(`Cannot read agenda file ${this.file}: ${(err as Error).message}`);
      }
      this.data = empty();
    }
    return this.data;
  }

  /** Apply a mutation and persist it. Mutations run one at a time. */
  update<T>(fn: (data: AgendaData) => T): Promise<T> {
    const run = this.queue.then(async () => {
      const data = await this.read();
      const draft = structuredClone(data);
      const result = fn(draft);
      await mkdir(path.dirname(this.file), { recursive: true });
      const tmp = `${this.file}.${process.pid}.tmp`;
      await writeFile(tmp, JSON.stringify(draft, null, 2));
      await rename(tmp, this.file);
      this.data = draft;
      return result;
    });
    this.queue = run.catch(() => undefined);
    return run;
  }
}
