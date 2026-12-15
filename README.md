<div align="center">

# 🎢 devland-mcp

**Your personal conference planner for DevLand 2027, for any AI assistant that speaks MCP.**

Explore the program, build your agenda and plan each conference day by chatting with the AI assistant or coding agent you already use.

![Node.js](https://img.shields.io/badge/node-%E2%89%A522-339933?logo=nodedotjs&logoColor=white)
[![npm](https://img.shields.io/npm/v/devland-mcp?logo=npm&color=CB3837)](https://www.npmjs.com/package/devland-mcp)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white)
![MCP](https://img.shields.io/badge/Model_Context_Protocol-server-6E56CF)
![Event](https://img.shields.io/badge/DevLand_2027-3%E2%80%935_March-E4572E)
[![License](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

[Features](#-features) · [Quick start](#-quick-start) · [Tools](#-tools) · [Configuration](#%EF%B8%8F-configuration) · [How it works](#-how-it-works) · [Development](#-development)

</div>

---

> [!NOTE]
> This is an **unofficial community project**. It is not affiliated with or endorsed by DOAG. It only uses public, unauthenticated endpoints of the DOAG event API.

## 💬 What it feels like

> **You:** I'm at DevLand on Thursday and Friday. I care about AI agents and Kubernetes. I understand German and English. Plan my Thursday.
>
> **Assistant:** Here's a draft for Thursday, 4 March:
>
> | Time | Session | Room |
> |---|---|---|
> | 09:00 | Why Agentic Development Needs Strict Architecture, *Adam Bien* 🔥 | Das Studio |
> | 10:00 | Architektur schützen im Zeitalter von AI Coding Assistants | Das Studio |
> | 11:00 | From Vibes to Verification: Introducing an Agentic Testing Pyramid | CircusCelebration |
> | 12:00 | Agentic AI Can Modernize Your Systems. But Can You Prove it Did? 🔥 | Dome |
> | 12:45 | 🍝 Lunch (personal block) | Foyer |
> | 20:00 | 🎡 Abendevent im Park | Confertainment Center |
>
> ⚠️ *Securing Code When Agents Write It* runs in parallel at 11:00. Shall I add it as a backup ("maybe")?

The participant asks; the assistant searches the live program, checks for clashes and keeps the agenda. At the venue, *"What's next for me?"* gets an answer in seconds, even when the Wi-Fi isn't working.

## ✨ Features

<table>
<tr>
<td width="50%" valign="top">

### 🔎 Explore the program
- Full-text search across titles, abstracts, speakers and companies, in **German and English**, ignoring accents
- Filter by day, track, level, language, room, time window or *hot* flag
- Speaker bios and links, room capacities, and what runs in parallel

</td>
<td width="50%" valign="top">

### 🗓️ Build your agenda
- **must** and **maybe** priorities, so backups don't count as clashes
- Personal blocks for lunch, booth meetings and calls
- Notes per session, e.g. *"ask about the migration path"*

</td>
</tr>
<tr>
<td valign="top">

### 🧭 Plan your day
- Clash detection, from hard (must vs. must) to soft (involving a maybe)
- Warnings for **tight room changes** between back-to-back sessions
- **Suggestions for every free slot**, ranked by your interests

</td>
<td valign="top">

### 📍 At the venue
- *What's on now* and *what's next for me*
- Alerts when a session in your agenda **moves, changes room or is canceled**
- Works **offline** from the last good copy of the program
- One-click **calendar export** (`.ics`)

</td>
</tr>
</table>

## 🚀 Quick start

**Requirements:** Node.js 22 or newer and any client that supports the [Model Context Protocol](https://modelcontextprotocol.io): a desktop chat app, an IDE assistant or a coding agent. Nothing to clone or build, `npx` fetches the server on first start.

**One-liners** for agents with an `mcp add` command:

```sh
claude mcp add devland -- npx -y devland-mcp            # Claude Code
codex mcp add devland -- npx -y devland-mcp             # Codex CLI
gemini mcp add devland npx -y devland-mcp               # Gemini CLI
code --add-mcp '{"name":"devland","command":"npx","args":["-y","devland-mcp"]}'   # VS Code
```

**Everything else** (Cursor, Windsurf, Claude Desktop, Cline, Roo Code, LM Studio, …) takes this JSON in its MCP settings:

```json
{
  "mcpServers": {
    "devland": {
      "command": "npx",
      "args": ["-y", "devland-mcp"],
      "env": { "DEVLAND_LANG": "en" }
    }
  }
}
```

| Client | Where the JSON goes |
|---|---|
| Cursor | `~/.cursor/mcp.json` (global) or `.cursor/mcp.json` (project) |
| Windsurf | `~/.codeium/windsurf/mcp_config.json` |
| Claude Desktop | *Settings → Developer → Edit Config* |
| Cline, Roo Code, LM Studio and others | the client's MCP settings |

Restart the client afterwards; the DevLand tools then appear in its tool list. `env` is optional, see [Configuration](#%EF%B8%8F-configuration).

<details>
<summary><b>Run from source instead</b></summary>

```sh
git clone https://github.com/PixelJonas/devland-mcp.git
cd devland-mcp && npm install    # also builds dist/
```

Then use `node` as the command and `/absolute/path/to/devland-mcp/dist/index.js` as the only argument, e.g. `claude mcp add devland -- node /absolute/path/to/devland-mcp/dist/index.js`.

</details>

To try the server without any AI client, use the [MCP Inspector](#%EF%B8%8F-development).

Then just ask, for example:

- *"Plan my Thursday at DevLand. I'm into AI agents and Kubernetes."*
- *"Which talks about Kubernetes are on Friday morning?"*
- *"Who is Adam Bien and when does he speak?"*
- *"Show my agenda and tell me about any clashes."*
- *"Export my agenda to my calendar."*

## 🧰 Tools

| | Tool | What it does |
|---|---|---|
| 🏁 | `event_overview` | Dates, venue, program hours, tracks, levels, languages, rooms, canceled talks and your agenda at a glance |
| 🔎 | `search_sessions` | Full-text search plus filters: day, track, language, level, room, speaker, *hot*, time window, kind |
| 📄 | `get_session` | Abstract, speaker bios and links, room capacity, parallel sessions, clashes with your agenda |
| 🎤 | `find_speaker` | Speakers by name or company, with all their sessions |
| ⏱️ | `whats_on` | Running now, starting soon, your current and next item |
| ➕ | `add_to_agenda` | Add sessions as `must` or `maybe`, with an optional note; reports clashes and cancellations |
| ➖ | `remove_from_agenda` | Remove sessions or personal blocks |
| 🍝 | `add_personal_block` | Reserve time for lunch, meetings, calls or breaks |
| 🗓️ | `get_my_agenda` | Your day plan: items, clashes, tight room changes, free time and program changes |
| 💡 | `suggest_sessions` | Best options for each free time slot, ranked by your preferences |
| 🎯 | `set_preferences` | Interests, tracks, languages, levels, topics to avoid, minutes needed to change rooms |
| 🔄 | `refresh_program` | Fetch the latest program now and report changes that affect you |
| 📆 | `export_agenda_ics` | Write your agenda as an `.ics` file for Google, Outlook or Apple Calendar |

**Prompt:** `plan_my_day` (optional `day` and `interests`) walks the assistant through planning one day or the whole conference. Clients with prompt support usually offer it as a slash command; everywhere else, asking in plain words works just as well.

<details>
<summary><b>Input formats the tools understand</b></summary>

| Input | Examples |
|---|---|
| Day | `2027-03-04` · `2` · `day 2` · `thursday` · `donnerstag` · `today` · `tomorrow` |
| Time | `now` · `10:30` (with a day) · `2027-03-04 10:30` · ISO 8601 with offset |
| Session id | The DOAG agenda id, e.g. `9326`, as returned by `search_sessions` |
| Block id | `b1`, `b2`, … as returned by `add_personal_block` |

All times are local event time (Europe/Berlin).

</details>

## ⚙️ Configuration

All settings are optional environment variables.

| Variable | Default | Description |
|---|---|---|
| `DEVLAND_EVENT_ID` | `967` | DOAG event id (967 = DevLand 2027) |
| `DEVLAND_LANG` | `de` | Preferred language for titles, abstracts and bios when both exist (`de` / `en`) |
| `DEVLAND_DATA_DIR` | `~/.devland-mcp` | Where your agenda and the program cache are stored (one subfolder per event) |
| `DEVLAND_CACHE_TTL_SECONDS` | `600` | How long the program is cached before it is fetched again |
| `DEVLAND_API_BASE` | `https://meine.doag.org` | API host (`shop.doag.org/api` redirects here) |
| `DEVLAND_TIME_ZONE` | `Europe/Berlin` | Time zone for input and output |

## 🔒 Privacy

- Your agenda, notes and preferences **stay on your machine**, in `~/.devland-mcp/967/agenda.json`.
- The server only **reads** public program data. It sends no personal data anywhere and needs no login, ticket or API key.
- Because DOAG's participant endpoints require credentials, the agenda is **not synced** with your account on meine.doag.org.

## 🛡️ Supply chain

- **Zero runtime dependencies.** The MCP SDK, zod and the six small packages they need are bundled into `dist/index.js` at build time. `npx devland-mcp` downloads exactly one package, the code that was built and tested here, and never resolves or runs install scripts of other packages. The other ~85 packages the SDK would normally pull in (HTTP servers, auth) aren't used over stdio and aren't shipped.
- **Pinned and audited.** Dependencies are pinned to exact versions. CI installs from the lockfile with install scripts disabled and checks registry signatures and known vulnerabilities. Dependabot proposes updates only after a release is a week old.
- **Traceable.** Releases are published from GitHub Actions through npm trusted publishing with a provenance attestation, so npm shows which commit and workflow built each version. Every package contains an SBOM (`dist/sbom.cdx.json`, CycloneDX) and the licenses of all bundled code (`dist/THIRD_PARTY_LICENSES.md`).

## 🏗️ How it works

```mermaid
flowchart LR
    subgraph DOAG["DOAG event API (public)"]
        A["getCPEventAgenda<br/><sub>talks, abstracts, speakers</sub>"]
        B["getMyLocationEvent<br/><sub>rooms, companies, cancellations,<br/>openings & evening event</sub>"]
        C["getTypo3Events<br/><sub>venue, teaser, website</sub>"]
    end

    A & B & C --> M["model.ts<br/>merge & normalize"]
    M --> P["program-source.ts<br/>TTL cache + offline copy"]
    P --> S["service.ts<br/>planning logic"]
    G[("agenda.json<br/>your agenda")] <--> S
    S --> T["tools.ts<br/>13 MCP tools + prompt"]
    T <-->|stdio| CL["Your AI assistant<br/><sub>any MCP client</sub>"]
```

- **Two feeds, one program.** The agenda feed provides full talk details. The planner feed adds room capacities, speaker companies, cancellations and plenary items such as the day openings and the evening event. If the planner feed becomes unavailable, the server keeps working and reports a warning.
- **Change detection.** Each agenda entry stores a snapshot of its title, time and room. When the program changes, `get_my_agenda` tells you what moved.
- **Offline first.** Every successful fetch is saved to `program-cache.json`. If the API can't be reached, the server answers from that copy, marks the answer as possibly out of date, and tries the network again at most once a minute.

<details>
<summary><b>Project layout</b></summary>

```
src/
├── api.ts             raw API shapes, fetching, HTML → plain text
├── model.ts           merges the feeds into Session / Day / Program
├── program-source.ts  TTL cache with an on-disk last-good copy
├── agenda-store.ts    personal agenda (atomic, serialized writes)
├── planner.ts         pure logic: clashes, gaps, transitions, changes, search, ranking
├── resolve.ts         "thursday" / "2" / "10:30" / "now" → days and instants
├── ics.ts             iCalendar export (RFC 5545)
├── service.ts         one method per tool
├── tools.ts           MCP tool and prompt registration
└── index.ts           stdio entry point
scripts/
└── bundle.mjs         single-file build + SBOM + third-party licenses
test/
├── fixtures/          trimmed real API responses (captured 2026-12-15, speaker bios removed)
└── *.test.ts          model, planner and service tests
```

</details>

## 🛠️ Development

```sh
npm run dev      # run from source over stdio (tsx)
npm run verify   # typecheck + tests
npm run build    # bundle to dist/index.js (+ SBOM and licenses)
```

Try it interactively with the [MCP Inspector](https://github.com/modelcontextprotocol/inspector):

```sh
npx @modelcontextprotocol/inspector npx -y devland-mcp     # published package
npx @modelcontextprotocol/inspector node dist/index.js     # local build
```

**Releasing:** bump `version` in `package.json`, commit, then push a matching tag (`git tag v0.2.0 && git push origin v0.2.0`). The [release workflow](.github/workflows/release.yml) tests, builds and publishes to npm, and attaches the SBOM to a GitHub release.

Ideas, bug reports and pull requests are welcome.

## 📄 License

[MIT](LICENSE) © PixelJonas

<div align="center">
<sub>Made for the DevLand community · See you at Europa-Park 🎢</sub>
</div>
