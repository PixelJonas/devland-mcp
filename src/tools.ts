import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import { InputError } from "./resolve.js";
import type { DevlandService } from "./service.js";

async function run(fn: () => Promise<unknown>): Promise<CallToolResult> {
  try {
    const result = await fn();
    return { content: [{ type: "text", text: JSON.stringify(result, null, 2) }] };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return { isError: true, content: [{ type: "text", text: err instanceof InputError ? msg : `Error: ${msg}` }] };
  }
}

const day = z
  .string()
  .describe('Conference day: "2027-03-04", day number "1".."3", a weekday ("thursday"/"donnerstag"), "today" or "tomorrow".');
const time = z.string().describe('Local event time: "now", "HH:MM" (on the given day), or "YYYY-MM-DD HH:MM".');
const ids = z.array(z.number().int()).min(1).max(30).describe("Session ids as returned by search_sessions.");

const read = { readOnlyHint: true, openWorldHint: true } as const;
const write = { readOnlyHint: false, destructiveHint: false, openWorldHint: false } as const;

export function registerTools(server: McpServer, svc: DevlandService) {
  server.registerTool(
    "event_overview",
    {
      title: "Event overview",
      description:
        "Start here. DevLand facts (dates, venue, program hours per day), tracks, levels, languages, rooms, canceled talks, and a summary of the participant's saved agenda and preferences.",
      inputSchema: {},
      annotations: read,
    },
    () => run(() => svc.overview()),
  );

  server.registerTool(
    "search_sessions",
    {
      title: "Search sessions",
      description:
        "Find talks and program items. Free-text query (all words must match title, abstract, speaker, company, track or room; German and English) plus optional filters. Without a query, results are chronological.",
      inputSchema: {
        query: z.string().optional().describe('Keywords, e.g. "kubernetes security" or "LLM agents".'),
        day: day.optional(),
        track: z.string().optional().describe('Track name or part of it, e.g. "AI Valley", "Architecture", "Security".'),
        language: z.enum(["de", "en"]).optional(),
        level: z.enum(["beginner", "experienced", "advanced"]).optional(),
        room: z.string().optional(),
        speaker: z.string().optional().describe("Speaker name or company (substring)."),
        hot_only: z.boolean().optional().describe("Only sessions the organizers flagged as hot."),
        from: time.optional().describe("Only sessions still running at or after this time."),
        to: time.optional().describe("Only sessions starting before this time."),
        kind: z.enum(["talk", "program_item"]).optional().describe("program_item = openings, plenary notes, evening event."),
        include_canceled: z.boolean().optional(),
        limit: z.number().int().min(1).max(100).optional().describe("Default 20."),
      },
      annotations: read,
    },
    (args) => run(() => svc.search(args)),
  );

  server.registerTool(
    "get_session",
    {
      title: "Session details",
      description:
        "Full details for one or more sessions: abstract, speaker bios and links, room capacity, what runs in parallel, and clashes with the participant's agenda.",
      inputSchema: { ids: ids.max(10) },
      annotations: read,
    },
    ({ ids }) => run(() => svc.getSessions(ids)),
  );

  server.registerTool(
    "find_speaker",
    {
      title: "Find speaker",
      description: "Look up speakers by name or company: bio, links and all their sessions.",
      inputSchema: { query: z.string().min(2).describe("Name or company, or part of it.") },
      annotations: read,
    },
    ({ query }) => run(() => svc.findSpeaker(query)),
  );

  server.registerTool(
    "whats_on",
    {
      title: "What's on now / next",
      description:
        "At the venue: what is running now and what starts soon, plus the participant's current and next agenda item. Use `at` to look at another moment.",
      inputSchema: {
        at: time.optional().describe('Default "now".'),
        window_minutes: z.number().int().min(5).max(240).optional().describe("How far ahead to look. Default 60."),
      },
      annotations: read,
    },
    ({ at, window_minutes }) => run(() => svc.whatsOn(at, window_minutes)),
  );

  server.registerTool(
    "add_to_agenda",
    {
      title: "Add sessions to my agenda",
      description:
        "Add sessions to the participant's personal agenda (or change priority/note of ones already in it). 'must' = definitely attending, 'maybe' = backup or undecided. Reports clashes with the rest of the agenda.",
      inputSchema: {
        ids,
        priority: z.enum(["must", "maybe"]).optional().describe("Default must."),
        note: z.string().max(500).optional().describe("Personal note, e.g. 'ask about migration path'."),
      },
      annotations: write,
    },
    ({ ids, priority, note }) => run(() => svc.addToAgenda(ids, priority ?? "must", note)),
  );

  server.registerTool(
    "remove_from_agenda",
    {
      title: "Remove from my agenda",
      description: "Remove sessions (by id) or personal blocks (by block id such as 'b2') from the agenda.",
      inputSchema: {
        refs: z.array(z.union([z.number().int(), z.string()])).min(1).max(30).describe("Session ids and/or block ids."),
      },
      annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false },
    },
    ({ refs }) => run(() => svc.removeFromAgenda(refs)),
  );

  server.registerTool(
    "add_personal_block",
    {
      title: "Add a personal block",
      description:
        "Reserve time that isn't a session: lunch, a meeting at a partner booth, a call, travel, a break. Shows up in the agenda, counts for clashes and the calendar export.",
      inputSchema: {
        title: z.string().min(1).max(200),
        day,
        start: z.string().describe('"HH:MM" local time.'),
        end: z.string().describe('"HH:MM" local time.'),
        location: z.string().max(200).optional(),
        note: z.string().max(500).optional(),
      },
      annotations: write,
    },
    (args) => run(() => svc.addBlock(args)),
  );

  server.registerTool(
    "get_my_agenda",
    {
      title: "My agenda",
      description:
        "The participant's plan per day: items in time order, clashes, tight room changes, free time, and program changes (moved, room changed, canceled) since each item was added.",
      inputSchema: { day: day.optional().describe("Omit for all days.") },
      annotations: read,
    },
    ({ day }) => run(() => svc.myAgenda(day)),
  );

  server.registerTool(
    "suggest_sessions",
    {
      title: "Suggest sessions for free time",
      description:
        "For each free stretch in the participant's day, rank the sessions that fit (grouped by start time), using saved preferences plus any interests/tracks passed here. Only 'must' items and personal blocks count as busy unless include_maybe_as_busy.",
      inputSchema: {
        day: day.optional().describe("Omit for all days."),
        interests: z.array(z.string()).optional().describe("Extra topics for this request only, e.g. ['RAG', 'platform engineering']."),
        tracks: z.array(z.string()).optional(),
        per_slot: z.number().int().min(1).max(10).optional().describe("Options per start time within a free slot. Default 3."),
        include_maybe_as_busy: z.boolean().optional(),
      },
      annotations: read,
    },
    (args) => run(() => svc.suggest(args)),
  );

  server.registerTool(
    "set_preferences",
    {
      title: "Set my preferences",
      description:
        "Save what the participant cares about; used to rank suggestions. Each field given replaces the saved value; omitted fields are kept.",
      inputSchema: {
        interests: z.array(z.string()).optional().describe("Topics/keywords, e.g. ['AI agents', 'Kubernetes', 'Java']."),
        tracks: z.array(z.string()).optional().describe("Preferred tracks, e.g. ['AI Valley', 'Cloud Cliffs']."),
        languages: z.array(z.enum(["de", "en"])).optional().describe("Languages the participant understands."),
        levels: z.array(z.enum(["beginner", "experienced", "advanced"])).optional(),
        avoid: z.array(z.string()).optional().describe("Topics to rank down."),
        transition_buffer_min: z.number().int().min(0).max(30).optional().describe("Minutes needed to change rooms. Default 5."),
      },
      annotations: { ...write, idempotentHint: true },
    },
    ({ transition_buffer_min, ...rest }) => run(() => svc.setPreferences({ ...rest, transitionBufferMin: transition_buffer_min })),
  );

  server.registerTool(
    "refresh_program",
    {
      title: "Refresh program",
      description: "Reload the program from the DOAG API now (it is otherwise cached for a few minutes) and report changes that affect the agenda.",
      inputSchema: {},
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    () => run(() => svc.refresh()),
  );

  server.registerTool(
    "export_agenda_ics",
    {
      title: "Export agenda to calendar",
      description: "Write the agenda as an .ics file that any calendar app can import. Returns the file path.",
      inputSchema: {
        file: z.string().optional().describe("Target path ending in .ics. Default: in the server's data directory."),
        include_maybe: z.boolean().optional().describe("Include 'maybe' sessions (as tentative). Default true."),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
    },
    (args) => run(() => svc.exportIcs(args)),
  );
}

export function registerPrompts(server: McpServer) {
  server.registerPrompt(
    "plan_my_day",
    {
      title: "Plan my DevLand day",
      description: "Guided planning of one conference day (or all) based on the participant's interests.",
      argsSchema: {
        day: z.string().optional().describe("Day to plan, e.g. 'thursday' or '2'. Empty = all days."),
        interests: z.string().optional().describe("Topics you care about, comma-separated."),
      },
    },
    ({ day, interests }) => ({
      messages: [
        {
          role: "user",
          content: {
            type: "text",
            text: [
              `Help me plan ${day ? `day "${day}"` : "my days"} at DevLand 2027.`,
              interests ? `My interests: ${interests}.` : "Ask me briefly about my interests, preferred languages and level first.",
              "Steps: 1) call event_overview; 2) save my interests with set_preferences; 3) look at get_my_agenda;",
              "4) use suggest_sessions and search_sessions to propose a plan slot by slot, keynotes and program items included;",
              "5) when I agree, add sessions with add_to_agenda (backups as 'maybe') and block lunch with add_personal_block;",
              "6) show the final day with get_my_agenda and point out clashes, tight room changes and free time;",
              "7) offer export_agenda_ics.",
              "Keep it short: one compact table per day, session ids visible.",
            ].join("\n"),
          },
        },
      ],
    }),
  );
}
