/**
 * Raw shapes and fetchers for the public DOAG event API.
 * Endpoints (documented by DOAG):
 *  - event/action.getCPEventAgenda/eventId.{id}/   agenda with abstracts, speakers, tracks, levels
 *  - event/action.getMyLocationEvent/eventId.{id}/ planner view: rooms, companies, state, plenary items
 *  - event/action.getTypo3Events/                  event list (title, teaser, location, url)
 * The participant endpoints need a key + IP whitelist or a login and are not used.
 */

import { VERSION } from "./version.js";

type Localized = { de?: string; en?: string } | string | [] | null | undefined;

export interface RawPerson {
  id: number;
  public_name: string;
  image_url?: string | null;
  vita?: Localized;
  social_urls?: Record<string, string> | [] | null;
}

export interface RawSlot {
  id: number;
  date: string; // ISO with offset
  start: string; // HH:MM
  duration: string; // HH:MM
  room: string;
  title: Localized;
  url?: string | null;
  type?: string;
  track?: string | null;
  language?: string[] | null;
  simultaneous_translation?: boolean;
  abstract?: Localized;
  persons?: RawPerson[] | null;
  difficulty?: string[] | null;
  featureTags?: string[] | null;
  crossChannelTopics?: string[] | null;
}

export interface RawAgenda {
  schedule: {
    base_url?: string;
    conference: {
      acronym: string;
      title: string;
      start: string;
      end: string;
      time_zone_name?: string;
      days: Array<{
        index: number;
        date: string;
        day_start: string;
        day_end: string;
        rooms: Record<string, RawSlot[]> | [];
      }>;
    };
  };
}

export interface RawLocSpeaker {
  name: string;
  company?: string | null;
}

export interface RawMyLocation {
  rooms?: Record<string, { name: string; capacity: number }>;
  mainFocuses?: Record<string, string>;
  agenda?: Record<
    string,
    {
      eventSlotId?: number;
      mainFocus?: string | null;
      title?: string | null;
      speaker?: RawLocSpeaker | null;
      coSpeaker?: RawLocSpeaker[] | null;
      start: number; // unix seconds
      end: number; // unix seconds
      roomId?: number | null;
      state?: string | null;
      last_modified?: number | null;
    }
  >;
}

export interface RawTypo3Event {
  id: number;
  state?: string;
  date_begin?: number;
  date_end?: number;
  title?: Localized;
  teaser_text?: Localized;
  location?: Localized;
  url?: Localized;
  languages?: string[];
}

export interface RawBundle {
  fetchedAt: number;
  agenda: RawAgenda;
  myLocation: RawMyLocation | null;
  event: RawTypo3Event | null;
  warnings: string[];
}

const USER_AGENT = `devland-mcp/${VERSION}`;

async function getJson<T>(url: string, timeoutMs = 20000): Promise<T> {
  const res = await fetch(url, {
    headers: { accept: "application/json", "user-agent": USER_AGENT },
    redirect: "follow",
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  const text = await res.text();
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new Error(`Response from ${url} is not JSON (starts with: ${text.slice(0, 80)})`);
  }
}

export async function fetchBundle(apiBase: string, eventId: number): Promise<RawBundle> {
  const base = `${apiBase}/api/event`;
  const warnings: string[] = [];
  const [agenda, myLocation, events] = await Promise.allSettled([
    getJson<RawAgenda>(`${base}/action.getCPEventAgenda/eventId.${eventId}/`),
    getJson<RawMyLocation>(`${base}/action.getMyLocationEvent/eventId.${eventId}/`),
    getJson<RawTypo3Event[]>(`${base}/action.getTypo3Events/`),
  ]);
  if (agenda.status === "rejected") throw agenda.reason;
  if (!agenda.value?.schedule?.conference?.days) {
    throw new Error(`Agenda for event ${eventId} has no schedule (is the event id right?)`);
  }
  let loc: RawMyLocation | null = null;
  if (myLocation.status === "fulfilled" && myLocation.value && typeof myLocation.value === "object") {
    loc = myLocation.value;
  } else {
    warnings.push(
      "Room/company/cancellation data (getMyLocationEvent) unavailable; plenary items and cancellations may be missing.",
    );
  }
  let event: RawTypo3Event | null = null;
  if (events.status === "fulfilled" && Array.isArray(events.value)) {
    event = events.value.find((e) => e?.id === eventId) ?? null;
  }
  return { fetchedAt: Date.now(), agenda: agenda.value, myLocation: loc, event, warnings };
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };

/** The API returns some texts with HTML line breaks and entities: turn them into plain text. */
export function plainText(s: string): string {
  return s
    .replace(/\r\n?/g, "\n")
    .replace(/<br\s*\/?>\s*\n?/gi, "\n")
    .replace(/<\/(p|div|li|h\d)>/gi, "\n")
    .replace(/<li[^>]*>/gi, "- ")
    .replace(/<[^>]+>/g, "")
    .replace(/&(#\d+|#x[0-9a-f]+|[a-z]+);/gi, (m, e: string) => {
      if (e[0] === "#") {
        const code = e[1].toLowerCase() === "x" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
        return Number.isFinite(code) ? String.fromCodePoint(code) : m;
      }
      return ENTITIES[e.toLowerCase()] ?? m;
    })
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function pickLang(v: Localized, lang: "de" | "en"): { text: string; alt: string } {
  if (typeof v === "string") return { text: plainText(v), alt: "" };
  if (!v || Array.isArray(v)) return { text: "", alt: "" };
  const primary = plainText(v[lang] ?? "");
  const other = plainText(v[lang === "de" ? "en" : "de"] ?? "");
  return primary ? { text: primary, alt: other !== primary ? other : "" } : { text: other, alt: "" };
}
