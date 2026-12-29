# PR radar

Open pull requests across the projects your agents work in, for Lobby: which ones wait for your review, which have
failing checks, and your own. It reads GitHub with your `gh` command, so it sees what your GitHub login sees and
Lobby never holds a token.

## How to use it

- **Projects** on the right lists every project your agents worked in. Switch one on to watch it: PR radar reads its
  `origin` remote once with git, and keeps the GitHub repository it names. A project whose remote is not on GitHub
  says so. **Watch all** switches on every project in turn.
- **Refresh** reads each watched repository with one `gh api graphql` call: its open pull requests, which of them
  ask for your review (directly or through a team), GitHub's review decision, and the last commit's checks with the
  name and link of each failing one, and how many lines each changes. A repository that was renamed or moved since it was watched (the project's git
  remote still says the old name) is followed to its new name, and the new name is kept. A repository that gh can't read keeps its last pull requests, with why beside
  them (gh not installed, not signed in, no such repository).
- **The tiles** count what waits for your review (never one of your own), what has failing checks, your own open
  pull requests and all of them; each tile filters the list below it. A title opens the pull request in your
  browser, and a failing check's name opens its run.
- **Auto refresh** reads again every 10 minutes while Lobby is open, from the page or the widget. Switching it on
  also asks Lobby for **Run on its own** and **Show notifications**: then it reads even while neither is open (Lobby
  wakes it every 10 minutes), and a notification tells you when a review is newly asked of you or checks newly fail
  on one of your pull requests. A refresh you start yourself never notifies, and a repository read for the first
  time tells nothing. Refuse either and auto refresh still runs while the page or the widget is open.
- **The widget**, small or medium, shows reviews waiting and failing checks. A click opens the page.

Lobby asks before each command runs. Choose **Always run this command** in its dialog and that command runs without
asking from then on: the programs are named by full path (`/usr/bin/git`, and `gh` through `/usr/bin/env`), so
Lobby can offer it. Each repository's command is its own, so each is asked about once. A command you decline stops
the refresh, and auto refresh waits its 10 minutes before asking again. With Run on its own, Lobby's dialog can come
up while PR radar is closed: choose Always run for each command, or leave auto refresh off.

## The list_prs tool

Agents can call `list_prs` (`pr-radar__list_prs` outside Lobby, with **Share tools with your agents** on). It gives
the pull requests as of the last refresh, never a new read: `filter` is `needs-review`, `failing`, `mine` or `all`
(the default), and `repo` keeps one repository (`owner/name`). Each pull request comes with its title, link, author,
review decision, whether your review is requested, whether it is yours, its checks and the names of the failing ones,
and the lines it adds and removes (`null` until the first refresh after 1.3.0).

## Install

In Lobby, open **+ › Community apps** and add PR radar. It asks for two permissions: **See your agent sessions**,
to list your projects, and **Run programs**, for git and gh. **Run on its own** and **Show notifications** are asked
for only when you switch on auto refresh. It needs [GitHub's `gh`](https://cli.github.com)
installed and signed in (`gh auth login`).

**Share tools with your agents** (`outside-tools`): lets your agent sessions on this computer (Claude Code, Codex, Grok Build, OpenCode or Antigravity) use its `list_prs` tool, once Lobby's own switch for that agent (Settings › Agents) is on too. Off until you switch it on in Settings › Microapps.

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
| `src/github.ts` | The git and gh commands, the GraphQL query, and the readers of their output |
| `src/news.ts` | What is new between two reads (reviews newly asked of you, checks newly failing on yours), and its notification |
| `src/radar.ts` | What the page and the widget share: the watched projects, the last read, the refresh and auto refresh, the counts and the `list_prs` tool |
| `src/page.ts` | The page: the tiles, the lists and the projects panel |
| `src/widget.ts` | Home screen widget |
| `src/lobby.d.ts` | Types for `window.lobby` |
| `static/` | Manifest (`lobby.json`), HTML, CSS and icon |
| `dev/` | A preview of the page and the widget outside Lobby, on made-up projects (`node dev/preview.mjs`, after a build) |
| `screens/` | The Community page's pictures, from the preview (`node dev/shots.mjs` with the preview on 4392) |
| `tests/` | End-to-end tests in the preview, and the command's fit in Lobby's dialog |
| `dist/` | Build output, committed |

## License

Apache-2.0.
