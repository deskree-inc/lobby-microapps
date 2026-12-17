# Change replay

What each agent session changed while you were away, for Lobby: a timeline of its commits with the files each one
touched, what is still not committed in its folder, the totals, and a plain summary your agent writes on request.
It reads git with your own `git` command, in the session's folder, and never changes anything.

## How to use it

- **Sessions** on the left lists the sessions of the last week, newest first, by day. The ones that finished since
  you last looked at the page are marked **New**, and the page opens on the newest of them.
- **Click a session** to replay it. The first click reads its folder's last 8 days of commits with `git log`, and
  what is not committed yet with `git status`. Lobby asks before each; the two commands of a folder never change, so
  **Always run this command** in Lobby's dialog makes later reads silent. **Read again** reads anew; **Read all**
  reads every listed folder in turn.
- **The timeline** runs from the session's start to its last event: each commit made in that time with its time,
  subject, short hash, and its files with lines added and removed (folded when there are many). For the latest
  session in a folder, the files not committed yet come last. The tiles add it up: commits, files, lines added and
  removed.
- **Summarize** reads the session's diff with `git diff` (from the parent of its first commit to its last one, or to
  the files as they are now for the latest session), then starts a read-only task on your agent that reads the
  project and writes one sentence on what the session achieved, a few lines on the main changes, and what to check.
  The summary is kept with the session.
- **Ask your agent about these changes** shows under a summary just written: Lobby keeps the agent's session open, so
  a question such as "why did it add quiet hours?" goes to the same agent, which still has the project, the commits
  and the diff. Each question and answer is kept under the summary (the last 10). The session closes 10 minutes after
  the last answer, when you press **Done**, summarize again or close the page.
- **The widget**, small or medium, shows how many sessions ran while you were away and how many commits they made,
  as last read. It never runs git itself. A click opens the page.

### When a session ran

Lobby gives each session its last event, not its start. Change replay notes when it first sees each session while
its page or widget is open, and takes that as the start. For a session it first saw already under way, the start is
the end of the previous session in the same folder, and at most 12 hours before its last event; the page says
"From no later than". A commit counts for a session when it was made between its start and five minutes after its
last event. Two sessions working in the same folder at once both show the commits of that time.

## The what_changed tool

Agents can call `what_changed` (`change-replay__what_changed` outside Lobby, with **Share tools with your agents**
on). It gives the recent sessions as of each folder's last read, never a new read: each with its folder, harness,
status, start and last event, its commits (time, subject, lines added and removed, files), the files not committed
yet, and its summary. `hours` (1 to 168, default 24) keeps the sessions active in that time, and `folder` keeps the
sessions in that folder or below it.

## Install

In Lobby, open **+ › Community apps** and add Change replay. It asks for **See your agent sessions**, to list them;
**Run programs**, for git; **Read files with your agent** and **Read your projects with your agent**, for the
summary; and **Share tools with your agents**, to offer `what_changed` to sessions outside Lobby.

## Development

```bash
npm install
npm run build       # builds dist/
npm run typecheck
npm run check       # build, then validate dist/ with Lobby's CLI, tools included
npm run e2e         # build, then drive the page and the widget in the preview with Playwright (uses the Mac's Chrome)
```

`check` needs a built Lobby checkout. It looks for it at `../../lobby/apps/lobby`; set `LOBBY_DIR` to use another
path. `e2e` and `dev/shots.mjs` use the Mac's Chrome; set `CHROMIUM` to a browser's path to use that instead.

### Structure

| Path | Contents |
| --- | --- |
| `src/git.ts` | The git commands and the readers of their output |
| `src/replay.ts` | What the page and the widget share: when each session ran, the reads, which commits are whose, the summaries and the `what_changed` tool |
| `src/page.ts` | The page: the sessions, the timeline and the summary |
| `src/widget.ts` | Home screen widget |
| `src/lobby.d.ts` | Types for `window.lobby` |
| `static/` | Manifest (`lobby.json`), HTML, CSS and icon |
| `dev/` | A preview of the page and the widget outside Lobby, on made-up sessions (`node dev/preview.mjs`, after a build) |
| `screens/` | The Community page's pictures, from the preview (`node dev/shots.mjs` with the preview on 4392) |
| `tests/` | End-to-end tests in the preview, the readers of git's output, and the commands' fit in Lobby's dialog |
| `dist/` | Build output, committed |

## License

Apache-2.0.
