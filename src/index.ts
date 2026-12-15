#!/usr/bin/env node
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { AgendaStore } from "./agenda-store.js";
import { loadConfig } from "./config.js";
import { ProgramSource } from "./program-source.js";
import { DevlandService } from "./service.js";
import { registerPrompts, registerTools } from "./tools.js";
import { VERSION } from "./version.js";

const INSTRUCTIONS = `Helps a DevLand 2027 participant (DOAG conference, Europa-Park Rust, 3-5 March 2027) explore the program and plan their days.
- Data comes live from the public DOAG event API and is cached; times are local event time (Europe/Berlin).
- The personal agenda (sessions with must/maybe priority, personal blocks, preferences) is stored locally for this participant.
- Typical flow: event_overview -> set_preferences -> search_sessions / suggest_sessions -> get_session -> add_to_agenda -> get_my_agenda -> export_agenda_ics.
- At the venue: whats_on for now/next, refresh_program to pick up room or time changes.
- Always check clashes and "needs_attention" in results and tell the participant about them.`;

async function main() {
  const config = loadConfig();
  const server = new McpServer({ name: "devland-mcp", version: VERSION }, { instructions: INSTRUCTIONS });
  const service = new DevlandService(config, new ProgramSource(config), new AgendaStore(config.dataDir));
  registerTools(server, service);
  registerPrompts(server);
  await server.connect(new StdioServerTransport());
  console.error(`devland-mcp ${VERSION} ready (event ${config.eventId}, data in ${config.dataDir})`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
