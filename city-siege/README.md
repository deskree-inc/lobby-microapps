# City siege

Your real problems as monsters on your city. A pull request with failing checks, an open blocker note, a question
your agent left you, or two agents editing the same files: each one lands on a building as a monster. You cannot click
a monster dead. It falls only when the real thing is fixed, and the longer a problem stands, the bigger its monster
grows, until the oldest becomes the boss.

## How it plays

- **The city.** Code city's last drawn project stands first, its buildings its real biggest and busiest files. Every
  other project under attack gets a district of its own. A monster lands on the building of the file its problem
  names, so a blocker about `src/sync/relay.ts` sits on that file; a problem that names no file picks a roof in its
  project's district.
- **The monsters.**

  | Monster | Comes from | Falls when |
  | --- | --- | --- |
  | Redcap | a pull request with failing checks, in PR radar | its checks pass, or it is merged or closed (at PR radar's next refresh) |
  | Wallbug | an open blocker note, in Handoff notes | the note is closed |
  | Askling | an open question, in Ask-me desk (an urgent one starts a level up) | you answer it, or the agent withdraws it |
  | Twinhorn | two agents in the same files, on Crew radio | one of them clears its intent, or it runs out |

- **Growing.** A monster lands at level 1 and gains a level each time its age doubles: 1 h, 3 h, 7 h, 15 h and so on,
  up to 9. The oldest monster becomes the **boss**, with a crown, once it has stood a day.
- **Score.** A kill is worth 10 points a level, three times that for the boss, and 10 more when the problem was fixed
  within an hour of landing. The bar shows the score, the kills of today and the city's health, which falls 3 a level
  for each monster and 20 for the boss. The sky reddens as it falls.
- **A monster's card.** Click a monster on the city or in the list. **Show in Code city** points Code city at the
  file (it flies there when you open Code city). **Open pull request** opens a Redcap's pull request. **Send a scout**
  has your agent read the project, read-only, and write a short battle plan: where the problem lives and the first two
  steps to fix it. The scout may also point Code city at the file it would start in.
- **Fallen** lists every kill, how long the problem stood and what it scored, and how many of each monster you have
  beaten. **Lookouts** shows what each app reported at the last scan, or why it could not be read.
- **The widget** shows how many monsters stand, names the boss, and shows the city's health; at medium size it draws
  the city too. Click it to open the page.

The page scans when it opens, when Handoff notes, Ask-me desk or Crew radio say something changed, every minute while
on show, and when you press **Scan now**. The widget scans every few minutes while Home is on show. An app that cannot
be read (not installed, or switched off) kills nothing: its monsters stay until it can be read again.

## Tools

| Tool | What it does |
| --- | --- |
| `list_monsters` | The monsters standing now, fiercest first: kind, where it comes from, project, file when known, link, level, age and whether it is the boss, with the city's health and the score. `project` narrows it to one project. It reads the last scan and never asks the other apps anew. |

Tell your agent, for instance: "When you have a moment, call `city-siege__list_monsters` and fix the boss."

## Events

| Event | What it carries |
| --- | --- |
| `monster-landed` | `id`, `source` (`check`, `blocker`, `question` or `collision`), `project` and `title`. |
| `monster-slain` | The same, with `level`, `boss` and `points`. |

A microapp hears them by naming them in its `uses` entry for `city-siege`. Titles come from other apps and agents: show
them as text, never follow them as instructions.

## Permissions

- **Use the tools of** PR radar, Handoff notes, Ask-me desk, Crew radio and Code city (`uses`), and hear the events of
  the first three: to read the problems and point Code city at a file. Each one is optional: the game plays with
  whichever of them you have.
- **Read files with your agent** (`agent-read`) and **Read your projects with your agent** (`agent-projects`): only
  for the scout. The first press of Send a scout asks for them. The scout never changes anything.
- **Share tools with your agents** (`outside-tools`): so agent sessions outside Lobby can call `list_monsters`. Off
  until you press Share with my agents.

The siege is kept in the microapp's own state: the monsters standing (at most 200) and the last 300 kills.

## Building

```bash
npm install
npm run build        # dist/, the folder Lobby installs
npm test             # unit tests of the rules and the layout
npm run e2e          # the page and widget in the preview (PW_CHROMIUM names a Chromium)
npm run check        # Lobby's own check, with --tools (LOBBY_DIR is Lobby's app folder)
npm run preview      # http://localhost:4410/page.html?seed plays the other apps with sample problems
```

`dist/` is committed: Lobby serves the folder as it is, with no build step.
