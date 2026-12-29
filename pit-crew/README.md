# Pit crew

A racing game for Lobby that runs on your real work. Each agent session at work is a car on the track. It moves on
what the session really does: a step for each line changed and 25 for each commit, with 250 to a lap. When a
session waits on you, its car pulls into the pit and a stopwatch starts. How fast you unblock it is your score.

## How to play

- **The track** shows every session that is working. The car with the most work leads. A car moves when its
  project's folder is read with your own `git`. Nothing is made up, so a session that is only thinking stays put.
- **Read the track** reads the folder of each car once: `git log` for the commits and `git diff --numstat HEAD` for
  what isn't committed yet. Lobby asks before each one. A folder's two commands are always the same, so if you
  choose **Always run this command** in Lobby's dialog, later reads happen without asking.
- **Live timing** reads a folder again when its session has done something since the last read, at most every 40
  seconds. If you answer Don't run, it turns itself off.
- **The pit wall** shows a big stopwatch for each session that waits on you, along with the tool it wants to use.
  **Copy resume command** copies the command that opens the session in a terminal. When the session runs again, the
  stop is scored:
  **Lightning** (15 s or less), **Quick** (a minute), **Slow** (5 minutes) or **Asleep at the wall**. A stop earns 100
  points with no wait, 50 at 30 seconds and about 9 at 5 minutes. A stop only counts if Pit crew was open, on the
  page or on Home's widget, both when it began and when it ended. Otherwise it is listed as **Not clocked**.
- **Today's crew**, at the top, shows how many pit stops you made today, the fastest, the average and your crew points.
- **Bet** on a car while it races. You can guess how long the run takes in minutes, how many files it touches and
  what it costs in USD, and you can skip any of the three. Each guess earns 100 points if it is within a tenth of
  the real number, 60 within a quarter and 25 within a half.
  - *Length* counts from the start of the run to its end. You can only bet on it if Pit crew saw the run start.
  - *Files* counts the files in the run's commits plus the files not committed yet, read once the run has ended.
  - *Cost* is how much more [Spend meter](../spend-meter/) says the project spent today than when you placed the
    bet. It settles once Spend meter has read your usage after the run ended. Spend meter counts by project, so
    other sessions working in the same project at the same time add to the cost.
- **Finished** lists the runs that ended, with their time, their pit stops and their work. If a run was on a branch,
  **Look for the pull request** finds the branch's GitHub repository with `git remote get-url origin` and asks `gh pr
  list` for its pull requests. A merged pull request takes the **chequered flag**.
- **The widget** (small or medium) shows the stopwatch of the session that has waited longest, or how many cars are
  racing, plus today's crew points. It keeps the race as well, since Home is open more often than the page, but it
  never runs git. Clicking it opens the page.

### What a run is

A run starts when a session starts working (Lobby shows it as running) and ends when it stops: idle, finished, or
gone from Lobby's list. While a run is going, every time the session waits on you is a pit stop. Pit crew uses the
time of the session's own events wherever it can: the event that made the session wait, and the first event after
you answered. A commit counts for a run if it was made between the start of the run and five minutes after its end.
Two sessions working in the same folder at the same time both get the commits made in that time.

Every agent Lobby connects races: Claude Code, Codex, Grok Build, OpenCode and Antigravity. **Pit stops need an agent
that says it waits for a permission.** Claude Code, Codex and OpenCode do. Grok Build and Antigravity don't, so their
cars never pit and never score. Only Claude's desktop app gives a session a title; any other car goes by its agent and
its folder.

## The pit_board tool and the events

Agents can call `pit_board` (`pit-crew__pit_board` outside Lobby, with **Share tools with your agents** turned on).
It returns:

- the cars, each with its laps, its commits and lines, and whether it is in the pit, for how long and on which tool
- today's pit stops
- the latest finished runs
- your bets

It reads only what Pit crew has already kept, so a call never runs git. `project` limits it to one project.

Other microapps can listen to these events by naming `pit-crew` in their own `uses`:

- `pit-in` (session, title, project, at, tool)
- `pit-out` (also seconds and clocked)
- `race-finished` (also minutes, startSeen, pitStops and pitSeconds)

Each event carries the run's id. The page and the widget both keep the race, so if they publish the same event, a
listener can use the id to drop the copy.

## Install

In Lobby, open **+ › Community apps** and add Pit crew. It asks for three permissions:

- **See your agent sessions**, to know who is racing and who is in the pit
- **Run programs**, for git and gh
- **Share tools with your agents**, to offer `pit_board` to sessions outside Lobby

To bet on cost, add Spend meter too and turn on Pit crew's switch for using it.

## Development

```bash
npm install
npm run build       # builds dist/
npm run typecheck
npm run check       # build, then check dist/ with Lobby's CLI, tools included
npm run e2e         # build, then test the page, the widget and the rules in the preview with Playwright
```

`check` needs a built copy of Lobby. It looks for one at `../../lobby/apps/lobby`; set `LOBBY_DIR` to use another
path. `e2e` and `dev/shots.mjs` use the Mac's Chrome; set `CHROMIUM` to a browser's path to use that one instead.
In the preview (`node dev/preview.mjs`), `window.setStatus(key, status, tool?)` changes a session the way Lobby's
feed would, and `?seed` starts from a day of racing that is already kept.

### Structure

| Path | Contents |
| --- | --- |
| `src/git.ts` | The git and gh commands, and the readers of their output |
| `src/rules.ts` | The rules: runs and pit stops from the sessions' status, distance, points, and how bets settle |
| `src/race.ts` | What the page and the widget share: state, folder reads, Spend meter, the events, and the `pit_board` tool |
| `src/track.ts` | The track, drawn on a canvas |
| `src/page.ts` | The page |
| `src/widget.ts` | The Home widget |
| `src/lobby.d.ts` | Types for `window.lobby` |
| `static/` | Manifest (`lobby.json`), HTML, CSS and icon |
| `dev/` | A preview outside Lobby with made-up sessions, plus the script for the screenshots |
| `screens/` | The Community page's pictures |
| `tests/` | End-to-end tests in the preview, and tests of the rules and readers |
| `dist/` | Build output, committed |

## License

Apache-2.0.
