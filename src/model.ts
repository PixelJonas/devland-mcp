import { pickLang, type RawBundle, type RawLocSpeaker, type RawPerson } from "./api.js";
import { localParts, parseDuration } from "./time.js";

export type Level = "beginner" | "experienced" | "advanced";
export type SessionStatus = "scheduled" | "canceled" | "tentative";

export interface Speaker {
  id: number | null;
  name: string;
  company: string | null;
  imageUrl: string | null;
  bio: string;
  links: Record<string, string>;
}

export interface Session {
  id: number;
  /** "talk" = full agenda entry; "program_item" = plenary/social item only known from the planner feed. */
  kind: "talk" | "program_item";
  title: string;
  titleAlt: string;
  abstract: string;
  start: number;
  end: number;
  date: string; // local YYYY-MM-DD
  room: string;
  roomId: number | null;
  capacity: number | null;
  track: string | null;
  languages: string[];
  simultaneousTranslation: boolean;
  level: Level | null;
  hot: boolean;
  tags: string[];
  speakers: Speaker[];
  url: string | null;
  status: SessionStatus;
}

export interface Day {
  index: number;
  date: string;
  weekday: string;
  start: number;
  end: number;
}

export interface Program {
  eventId: number;
  title: string;
  acronym: string;
  teaser: string;
  location: string;
  website: string;
  startDate: string;
  endDate: string;
  timeZone: string;
  days: Day[];
  sessions: Session[];
  fetchedAt: number;
  warnings: string[];
}

const normName = (s: string) =>
  s
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();

function mapStatus(state: string | null | undefined): SessionStatus {
  if (state === "canceled" || state === "cancelled") return "canceled";
  if (state === "submitted") return "tentative";
  return "scheduled";
}

function parseTags(slot: { difficulty?: string[] | null; featureTags?: string[] | null; crossChannelTopics?: string[] | null }) {
  const all = [...(slot.difficulty ?? []), ...(slot.featureTags ?? []), ...(slot.crossChannelTopics ?? [])].filter(
    (t): t is string => typeof t === "string",
  );
  let level: Level | null = null;
  let hot = false;
  const tags: string[] = [];
  for (const t of all) {
    const lvl = /speakerlevel_(beginner|experienced|advanced)/.exec(t);
    if (lvl) level = lvl[1] as Level;
    else if (/feature_hot$/.test(t)) hot = true;
    else tags.push(t.replace(/^eventslot_(feature_)?/, ""));
  }
  return { level, hot, tags };
}

function toSpeaker(p: RawPerson, lang: "de" | "en", companies: Map<string, string>): Speaker {
  const links: Record<string, string> = {};
  if (p.social_urls && !Array.isArray(p.social_urls)) {
    for (const [k, v] of Object.entries(p.social_urls)) {
      if (typeof v === "string" && v.trim()) links[k.replace(/_url$/, "")] = v.trim();
    }
  }
  const name = (p.public_name ?? "").trim();
  return {
    id: p.id ?? null,
    name,
    company: companies.get(normName(name)) ?? null,
    imageUrl: p.image_url ?? null,
    bio: pickLang(p.vita, lang).text,
    links,
  };
}

export function normalize(bundle: RawBundle, eventId: number, lang: "de" | "en", timeZone: string): Program {
  const conf = bundle.agenda.schedule.conference;
  const loc = bundle.myLocation;
  const locRooms = loc?.rooms ?? {};
  const focuses = loc?.mainFocuses ?? {};
  const locAgenda = loc?.agenda ?? {};

  const roomByName = new Map<string, { id: number; capacity: number | null }>();
  for (const [id, r] of Object.entries(locRooms)) {
    roomByName.set(normName(r.name), { id: Number(id), capacity: r.capacity > 0 ? r.capacity : null });
  }

  // Company lookup from the planner feed, keyed by speaker name.
  const companies = new Map<string, string>();
  const addCompany = (s: RawLocSpeaker | null | undefined) => {
    if (s?.name && s.company?.trim()) companies.set(normName(s.name), s.company.trim());
  };
  for (const item of Object.values(locAgenda)) {
    addCompany(item.speaker);
    for (const c of item.coSpeaker ?? []) addCompany(c);
  }

  const sessions = new Map<number, Session>();
  for (const day of conf.days) {
    const rooms = Array.isArray(day.rooms) ? {} : day.rooms;
    for (const [roomName, slots] of Object.entries(rooms)) {
      for (const slot of slots) {
        const start = Date.parse(slot.date);
        if (!Number.isFinite(start)) continue;
        const planned = locAgenda[String(slot.id)];
        const end = planned?.end && planned.start * 1000 === start ? planned.end * 1000 : start + parseDuration(slot.duration) * 60000;
        const title = pickLang(slot.title, lang);
        const room = roomByName.get(normName(slot.room ?? roomName));
        const { level, hot, tags } = parseTags(slot);
        sessions.set(slot.id, {
          id: slot.id,
          kind: "talk",
          title: title.text || planned?.title?.trim() || "(untitled)",
          titleAlt: title.alt,
          abstract: pickLang(slot.abstract, lang).text,
          start,
          end,
          date: localParts(start, timeZone).date,
          room: (slot.room ?? roomName).trim(),
          roomId: room?.id ?? null,
          capacity: room?.capacity ?? null,
          track: slot.track && slot.track !== "noMainfocus" ? slot.track : null,
          languages: (slot.language ?? []).filter(Boolean),
          simultaneousTranslation: Boolean(slot.simultaneous_translation),
          level,
          hot,
          tags,
          speakers: (slot.persons ?? []).map((p) => toSpeaker(p, lang, companies)),
          url: slot.url ?? null,
          status: mapStatus(planned?.state),
        });
      }
    }
  }

  // Items only the planner feed knows: openings, plenary notes, evening event, canceled talks.
  for (const [key, item] of Object.entries(locAgenda)) {
    const id = Number(key);
    if (!Number.isFinite(id) || sessions.has(id) || !item.start || !item.end) continue;
    const roomEntry = item.roomId != null ? locRooms[String(item.roomId)] : undefined;
    const speakers = [item.speaker, ...(item.coSpeaker ?? [])]
      .filter((s): s is RawLocSpeaker => Boolean(s?.name?.trim()))
      .map((s) => ({
        id: null,
        name: s.name.trim(),
        company: s.company?.trim() || null,
        imageUrl: null,
        bio: "",
        links: {},
      }));
    const start = item.start * 1000;
    sessions.set(id, {
      id,
      kind: speakers.length ? "talk" : "program_item",
      title: item.title?.trim() || "(untitled program item)",
      titleAlt: "",
      abstract: "",
      start,
      end: item.end * 1000,
      date: localParts(start, timeZone).date,
      room: roomEntry?.name.trim() ?? "TBA",
      roomId: item.roomId ?? null,
      capacity: roomEntry && roomEntry.capacity > 0 ? roomEntry.capacity : null,
      track: item.mainFocus ? (focuses[item.mainFocus] ?? item.mainFocus) : null,
      languages: [],
      simultaneousTranslation: false,
      level: null,
      hot: false,
      tags: [],
      speakers,
      url: null,
      status: mapStatus(item.state),
    });
  }

  const sorted = [...sessions.values()].sort((a, b) => a.start - b.start || a.room.localeCompare(b.room));

  const days: Day[] = conf.days.map((d) => {
    const onDay = sorted.filter((s) => s.date === d.date);
    const declaredStart = Date.parse(d.day_start);
    const declaredEnd = Date.parse(d.day_end);
    const start = Math.min(declaredStart, ...onDay.map((s) => s.start));
    const end = Math.max(declaredEnd, ...onDay.map((s) => s.end));
    return { index: d.index, date: d.date, weekday: localParts(start, timeZone).weekday, start, end };
  });

  const ev = bundle.event;
  return {
    eventId,
    title: conf.title,
    acronym: conf.acronym,
    teaser: ev ? pickLang(ev.teaser_text, lang).text : "",
    location: ev ? pickLang(ev.location, lang).text : "",
    website: ev ? pickLang(ev.url, lang).text : "",
    startDate: conf.start,
    endDate: conf.end,
    timeZone: conf.time_zone_name ?? timeZone,
    days,
    sessions: sorted,
    fetchedAt: bundle.fetchedAt,
    warnings: bundle.warnings,
  };
}
