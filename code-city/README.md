# Code city

Each project your agents work in, as a 3D city. Folders are districts, raised a little more at each level; files are
buildings. A building is taller the bigger its file is (by the logarithm, so one huge file doesn't flatten the rest), and glows brighter the more it changed in the last three
weeks. Press **Live** while an agent works, and every file it edits turns amber under a beam of light.

## How to use it

- **Pick a project** at the top left, from the projects your agent sessions worked in, and press **Build city**. A
  project with worktrees has a second list beside it: its main folder first, then each worktree by branch. Folders
  outside git are listed apart and can't be chosen, since there is no history to draw. The page opens on the last
  project you looked at, or on the first git repository.
  Code city reads the project with git, in two commands Lobby asks you about first: one lists the files and their
  sizes, the other which files the last 30 days of commits touched (their times and file names, never their messages
  or authors). The city is kept, so it is drawn again at once next time; press **Build city** to read it afresh.
- **Look around**: drag to turn, right-drag to move, scroll to zoom. Hover a building for its path, kind, size and
  commits; click it to keep it in the panel, where **Show folder** opens its folder in Finder. **Whole city** brings
  the view back.
- **Busiest in 30 days** lists the files with the most commits; click one to fly to it.
- **Live** watches the working tree while an agent works in the project. Each time one of its sessions there moves,
  Code city asks git what changed since the last commit (`git diff --numstat` and the new untracked files), and the
  files edited since the last look light up for 45 seconds and join **Being edited now**. In Lobby's dialog, choose
  **Always run** for those two commands to keep Live quiet.
- **The widget** shows the last city drawn as a skyline, with its file count, how many files changed lately, and how
  many agents are building there now. Click it to open the page.

Colours are by kind of file: TypeScript, JavaScript, Python, Go, Rust, docs, config, tests and so on.

## Tools

| Tool | What it does |
| --- | --- |
| `go_to_file` | Flies the view to one file and marks it with a cyan beam: `path` (the project's path, an absolute one, or only its end, like `page.ts`, when one file ends that way), and optionally `project` (folder or name; the city drawn last otherwise) and `why`, a short note shown beside it. An open page flies at once; a page opened in the next 10 minutes flies when it opens; the widget says which file. When a path is ambiguous it answers with the candidates. |
| `list_hotspots` | The files that changed most often in the last 30 days, and the largest files, of the project last drawn. Useful before a refactor. |

## Events

Code city publishes `file-focused`, `{ project, path, by, why? }`, each time the view goes to a file: `by` is `"agent"`
after `go_to_file`, and `"person"` when the person clicks a building. Another microapp hears it by naming the event in
its `uses` entry for `code-city`, for instance to follow along in a walkthrough, and points everyone at a file by
calling `go_to_file` through `tools.call`. Project and path are the only things it carries, never the project's folder.

## Permissions

- **See your agent sessions** (`sessions`): to list your projects, and for Live to know when an agent works there.
- **Run programs** (`commands`): only `/usr/bin/git`, by its full path, so Lobby can offer **Always run**. Every
  command reads; none changes the project.
- **Share tools with your agents** (`outside-tools`): lets your agent sessions on this computer (Claude Code, Codex, Grok Build, OpenCode or Antigravity) use its `go_to_file` and `list_hotspots` tools, once Lobby's own switch for that agent (Settings › Agents) is on too. Off until you switch it on in Settings › Microapps.

## Building it

The page bundles [three.js](https://threejs.org) (MIT, see `static/LICENSE.txt`) with esbuild, since a microapp loads
no script from outside its folder.

```bash
npm install
npm run build        # dist/, the folder Lobby installs
npm test             # unit tests of the git parsers and the city's plan
npm run e2e          # the page and widget in a browser, with a stand-in for Lobby that runs git for real
npm run preview      # the same stand-in, to look at it: http://localhost:4393/
npm run check        # Lobby's own check, with --tools (LOBBY_DIR is Lobby's apps/lobby)
```

`dev/preview.mjs` runs only git, only in the repositories named in `PREVIEW_REPOS` (by default this repository and a
Lobby checkout beside it). Set `PW_CHROMIUM` to a Chromium to run the end-to-end tests without Chrome.
