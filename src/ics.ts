import type { PlanItem } from "./planner.js";

const esc = (s: string) => s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");

const utc = (ms: number) => new Date(ms).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");

/** Fold content lines at 75 octets (RFC 5545 §3.1) without splitting UTF-8 sequences. */
function fold(line: string): string {
  const out: string[] = [];
  let cur = "";
  let bytes = 0;
  for (const ch of line) {
    const n = Buffer.byteLength(ch);
    if (bytes + n > (out.length ? 74 : 75)) {
      out.push(cur);
      cur = "";
      bytes = 0;
    }
    cur += ch;
    bytes += n;
  }
  out.push(cur);
  return out.join("\r\n ");
}

export function toIcs(items: PlanItem[], opts: { eventId: number; calendarName: string; now?: number }): string {
  const stamp = utc(opts.now ?? Date.now());
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//devland-mcp//personal agenda//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    `X-WR-CALNAME:${esc(opts.calendarName)}`,
  ];
  for (const i of items) {
    const s = i.session;
    const desc: string[] = [];
    if (s?.speakers.length) desc.push(`Speakers: ${s.speakers.map((p) => (p.company ? `${p.name} (${p.company})` : p.name)).join(", ")}`);
    if (s?.track) desc.push(`Track: ${s.track}`);
    if (i.priority === "maybe") desc.push("Priority: maybe");
    if (i.note) desc.push(`Note: ${i.note}`);
    if (i.changes.length) desc.push(`Changes: ${i.changes.join("; ")}`);
    if (s?.url) desc.push(s.url);
    const summary = `${i.priority === "maybe" ? "(maybe) " : ""}${i.session?.status === "canceled" ? "CANCELED: " : ""}${i.title}`;
    lines.push(
      "BEGIN:VEVENT",
      `UID:devland-${opts.eventId}-${i.ref.replace(":", "-")}@devland-mcp`,
      `DTSTAMP:${stamp}`,
      `DTSTART:${utc(i.start)}`,
      `DTEND:${utc(i.end)}`,
      `SUMMARY:${esc(summary)}`,
    );
    if (i.where) lines.push(`LOCATION:${esc(i.where)}`);
    if (desc.length) lines.push(`DESCRIPTION:${esc(desc.join("\n"))}`);
    if (s?.url) lines.push(`URL:${s.url}`);
    lines.push(`STATUS:${i.inactive ? "CANCELLED" : i.priority === "maybe" ? "TENTATIVE" : "CONFIRMED"}`);
    lines.push("END:VEVENT");
  }
  lines.push("END:VCALENDAR");
  return lines.map(fold).join("\r\n") + "\r\n";
}
