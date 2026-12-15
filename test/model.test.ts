import { describe, expect, it } from "vitest";
import { plainText } from "../src/api.js";
import { cet, fixtureProgram } from "./helpers.js";

describe("normalize (real DOAG API data)", () => {
  const program = fixtureProgram();
  const byId = (id: number) => program.sessions.find((s) => s.id === id)!;

  it("reads event facts and three days", () => {
    expect(program.title).toBe("DevLand 2027");
    expect(program.location).toBe("Rust, Europa-Park");
    expect(program.days.map((d) => [d.index, d.date, d.weekday])).toEqual([
      [1, "2027-03-03", "Wednesday"],
      [2, "2027-03-04", "Thursday"],
      [3, "2027-03-05", "Friday"],
    ]);
  });

  it("joins agenda talks with planner data: times, room capacity, company, level, hot", () => {
    const s = byId(9326);
    expect(s.start).toBe(cet("2027-03-03", "14:00"));
    expect(s.end).toBe(cet("2027-03-03", "14:20"));
    expect(s).toMatchObject({ room: "Dome", capacity: 760, track: "AI Valley", hot: true, kind: "talk", status: "scheduled" });
    expect(s.speakers[0]).toMatchObject({ name: "Frank Szilinski", company: "Gofore" });
  });

  it("turns HTML in abstracts into plain text", () => {
    // Shape of the live abstract of session 9367.
    const raw = "Die Frage ist: Wie bleibt die Entwicklung schnell?<br />\r\n<br />\r\nWir haben &amp; bauen&#8230;";
    expect(plainText(raw)).toBe("Die Frage ist: Wie bleibt die Entwicklung schnell?\n\nWir haben & bauen\u2026");
  });

  it("falls back to the other language when the preferred title is empty", () => {
    expect(byId(9353)).toMatchObject({ title: "Redefining the Software Development Lifecycle", level: "beginner", languages: ["en"] });
  });

  it("adds planner-only items (openings, evening event) and keeps cancellations", () => {
    expect(byId(9607)).toMatchObject({ kind: "program_item", title: "Abendevent im Park", room: "Confertainment Center" });
    expect(byId(9379).status).toBe("canceled");
    expect(byId(9344).status).toBe("tentative");
    expect(program.sessions.find((s) => s.track === "noMainfocus")).toBeUndefined();
  });

  it("extends a day's hours to cover the evening event", () => {
    const thursday = program.days[1];
    expect(thursday.start).toBe(cet("2027-03-04", "08:40")); // "Eröffnung des zweiten Tages"
    expect(thursday.end).toBe(byId(9607).end);
  });

  it("still works without the planner feed, with a warning from the fetcher", () => {
    const bare = fixtureProgram({ myLocation: null, warnings: ["x"] });
    expect(bare.sessions.find((s) => s.id === 9607)).toBeUndefined();
    expect(bare.sessions.find((s) => s.id === 9326)?.speakers[0].company).toBeNull();
    expect(bare.warnings).toEqual(["x"]);
  });
});
