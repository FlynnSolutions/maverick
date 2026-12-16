/**
 * Everything environment-specific lives here and is overridable by env vars, so the same
 * code runs against scratch data (tests), the real projects (daily use), or inside an
 * Electron shell later.
 */
import { homedir, platform } from "node:os";
import { join } from "node:path";

const home = homedir();
const consoleHome = process.env.SESSION_CONSOLE_HOME ?? join(home, ".claude", "session-console");

export const config = {
  port: Number(process.env.SESSION_CONSOLE_PORT ?? 8766),
  /** 127.0.0.1 by default; 0.0.0.0 opens the console to the LAN (phone), behind the access key. */
  host: process.env.SESSION_CONSOLE_HOST ?? "127.0.0.1",
  /** The user's login shell: what a plain terminal runs, and where the app learns its PATH. */
  shell: process.env.SHELL || "/bin/zsh",
  /** A random key required from any non-loopback client; created on first start. */
  keyFile: join(consoleHome, "access-key"),
  /** The project registry (see src/projects.ts). */
  projectsFile: join(consoleHome, "projects.json"),
  /** The names Cory gives sessions here (see src/names.ts). */
  namesFile: join(consoleHome, "session-names.json"),
  /** Groups of sessions flying one job together (see src/formations.ts). */
  formationsFile: join(consoleHome, "formations.json"),
  /** When each project means to ship, and how often (see src/ship-schedule.ts). */
  shipScheduleFile: join(consoleHome, "ship-schedule.json"),
  /** Which sessions touched which PR, issue, branch, worktree or item: a rebuildable cache (see src/entities.ts). */
  entitiesFile: join(consoleHome, "entities.json"),
  /** Claude Code's transcripts, one folder per working directory. Read-only; the CLI owns it. */
  claudeProjectsDir: join(home, ".claude", "projects"),
  /** Our per-session records (role, loop, parent, handoff). */
  sessionsDir: process.env.SESSION_CONSOLE_SESSIONS ?? join(home, ".claude", "console-sessions"),
  /** The Chromium browser the app sends links out to, into one reused tab (see app/browser.mjs). */
  browser: process.env.MAVERICK_BROWSER || "Google Chrome",
  /** Claude Code's own state, which holds the folders it trusts. Read-only; the CLI owns it. */
  claudeStateFile: join(process.env.CLAUDE_CONFIG_DIR ?? home, ".claude.json"),
  /** Claude Code's own live-session registry. Read-only; the CLI owns it. */
  claudeSessionsDir: join(home, ".claude", "sessions"),
  /** Claude Code's background sessions, one folder each with its `state.json`. Read-only; watched so a session that ends sweeps its project at once. */
  claudeJobsDir: join(home, ".claude", "jobs"),
  /** What the app's server printed, and every time it died and was started again (see src/supervisor.ts). */
  serverLog: process.env.MAVERICK_SERVER_LOG ?? (platform() === "darwin" ? join(home, "Library", "Logs", "Maverick", "server.log") : join(consoleHome, "server.log")),
  /** Live signals (gh, git, claude agents) are refreshed at most this often, per project. */
  liveCacheMs: 60_000,
};
