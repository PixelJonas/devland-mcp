<div align="center">

# 🎢 devland-mcp

**Your personal conference planner for DevLand 2027.**

Ask your AI assistant what to see, build your agenda and get through the conference days without missing the talks you care about.

[![npm](https://img.shields.io/npm/v/devland-mcp?logo=npm&color=CB3837)](https://www.npmjs.com/package/devland-mcp)
![Event](https://img.shields.io/badge/DevLand_2027-3%E2%80%935_March-E4572E)
[![License](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

[Get started](#-get-started) · [What you can ask](#%EF%B8%8F-what-you-can-ask) · [Settings](#%EF%B8%8F-settings) · [Privacy](#-privacy)

</div>

---

> [!NOTE]
> This is an **unofficial community project**. It is not affiliated with or endorsed by DOAG. It uses the public DevLand program.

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

## ✨ What it does

- 🔎 **Finds talks** by topic, speaker, company, day or language, in German and English
- 🗓️ **Keeps your agenda**, with *must* and *maybe* picks, notes and your own blocks for lunch, calls or booth meetings
- 🧭 **Plans your day**: spots clashes and tight room changes, and suggests talks for your free slots based on your interests
- 📍 **Helps at the venue**: what's on now, what's next for you, and where it is
- 🔔 **Tells you about changes** when a talk in your agenda moves, changes room or is canceled
- 📶 **Keeps working** when the venue Wi-Fi doesn't
- 📆 **Exports to your calendar** (Google, Outlook, Apple)

## 🚀 Get started

You need [Node.js](https://nodejs.org) 22 or newer and an AI app or coding agent that supports MCP (Model Context Protocol). There is nothing else to download or set up.

**With a single command:**

```sh
claude mcp add devland -- npx -y devland-mcp            # Claude Code
codex mcp add devland -- npx -y devland-mcp             # Codex CLI
gemini mcp add devland npx -y devland-mcp               # Gemini CLI
code --add-mcp '{"name":"devland","command":"npx","args":["-y","devland-mcp"]}'   # VS Code
```

**Everything else** (Cursor, Windsurf, Claude Desktop, Cline, Roo Code, LM Studio, …): add this to the app's MCP settings.

```json
{
  "mcpServers": {
    "devland": {
      "command": "npx",
      "args": ["-y", "devland-mcp"]
    }
  }
}
```

| App | Where it goes |
|---|---|
| Cursor | `~/.cursor/mcp.json` |
| Windsurf | `~/.codeium/windsurf/mcp_config.json` |
| Claude Desktop | *Settings → Developer → Edit Config* |
| Others | the app's MCP or tools settings |

Restart the app, and you're ready to plan.

## 🗣️ What you can ask

Just talk to your assistant as you would to a friend who knows the program by heart.

**Before the conference**
- *"Plan my Thursday. I'm into AI agents and Kubernetes, and I prefer English talks."*
- *"Which talks about security are on Friday morning?"*
- *"Who is Adam Bien and when does he speak?"*
- *"Add the second one as a maybe and block 12:30–13:30 for lunch."*
- *"I have nothing planned Wednesday afternoon. What would you recommend?"*
- *"Export my agenda to my calendar."*

**At the venue**
- *"What's next for me, and where is it?"*
- *"What's on right now?"*
- *"Did anything in my agenda change?"*

> [!TIP]
> If your app shows MCP prompts (often as a `/` command), pick **plan_my_day** for a guided planning session.

## ⚙️ Settings

Optional. Add an `env` block to the configuration above, e.g. `"env": { "DEVLAND_LANG": "en" }`.

| Setting | Default | What it does |
|---|---|---|
| `DEVLAND_LANG` | `de` | Preferred language for titles and descriptions when both German and English exist (`de` or `en`) |
| `DEVLAND_DATA_DIR` | `~/.devland-mcp` | Where your agenda is saved |

## 🔒 Privacy

- Your agenda, notes and preferences **stay on your computer**, in `~/.devland-mcp`.
- No login, ticket or API key is needed, and **no personal data is sent anywhere**. Only the public program is downloaded.
- Your agenda is **not synced** with your DOAG account.
- The package is published straight from this repository with npm provenance and installs **without any other dependencies**.

## 🤝 Feedback

Found a bug or have an idea? [Open an issue](https://github.com/PixelJonas/devland-mcp/issues). Want to build it yourself? See [CONTRIBUTING.md](CONTRIBUTING.md).

## 📄 License

[MIT](LICENSE) © PixelJonas

<div align="center">
<sub>Made for the DevLand community · See you at Europa-Park 🎢</sub>
</div>
