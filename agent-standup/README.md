# Agent standup

What your agents worked on today, project by project, ready to paste into a standup.

## How to use it

It works with every agent Lobby connects: Claude Code, Codex, Grok Build, OpenCode and Antigravity. Grok Build and
Antigravity don't tell Lobby when they wait for a permission, so their sessions never count as waiting.

- **The widget** shows how many agent sessions had activity today, and how many of them are waiting on you, running,
  idle or finished (stale sessions count as finished). It comes in small and medium. Click it to open the page.
- **The page** lists today's sessions grouped by project, latest first: each session's title, its agent, its status
  and when it last did something. Only Claude's desktop app gives a session a title, so any other goes by its agent's
  name. Sessions in a folder that is not on Lobby's project list are grouped by their folder.
- **Summarize** on a project has your agent read the project's git history for today (`.git/logs/HEAD`, and each
  worktree's) and write two to five lines on what was done. It only reads; it never changes a file. The session titles
  go along as data, so the agent can mention work not yet committed. A summary is kept until the end of the day;
  **Summarize again** writes a new one.
- **Rewrite**, under a summary just written, has the same agent rewrite it as you ask ("shorter", "mention the
  tests"): Lobby keeps its session open, so it still has what it read. The rewrite replaces the summary. The session
  closes 10 minutes after the last answer, when another project's summary comes in, or when the page closes.
- **Summary to paste**, at the bottom, is the whole standup as plain text: each project with its counts, then its
  summary, or its sessions' titles when it has none, and which sessions wait on you. **Copy summary** copies it; when
  the clipboard is not available, the text is selected so ⌘C copies it.
- **The tool `today`** gives the same text back to an agent, for example one asked to post your standup.

A new day starts at local midnight. Summaries from earlier days are removed.

## Permissions

- `sessions`: to see each session's folder, title and status. Without it the widget and the page offer **Allow**.
- `agent-read` and `agent-projects`: for **Summarize**, which reads the project you click.
- **Share tools with your agents** (`outside-tools`): lets your agent sessions on this computer (Claude Code, Codex, Grok Build, OpenCode or Antigravity) use its `today` tool, once Lobby's own switch for that agent (Settings › Agents) is on too. Off until you switch it on in Settings › Microapps.

## Building and checking

The scripts are plain ES modules with no packages, so `npm run build` only copies `static/` and `src/` into `dist/`,
the folder Lobby installs.

```bash
npm run build
npm run check                   # Lobby's check of dist/; LOBBY_DIR is Lobby's app folder (default ../../lobby/apps/lobby)
npm run e2e                     # the page and the widget against a stand-in for Lobby; needs Playwright with Chromium
npm run preview                 # the same stand-in at http://localhost:4380/page.html and /widget.html
node dev/shots.mjs              # the pictures in screens/
```
