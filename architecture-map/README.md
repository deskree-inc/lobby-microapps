# Architecture map

A map of how a project works, for Lobby: what the folders don't say. Pick a project, and your agent reads it and
names what runs, what keeps state and what is outside, what passes between them, the choices built into the code,
where it is weak and what must stay true. Each of those carries the line of the project that shows it. The map is
kept until you rebuild it.

## How to use it

- **Projects** on the left lists every project your agents worked in. Filter it by agent or search it by name, and
  fold the panel away to give the map the full width.
- **Build map** has your agent read the project. It reads only; it never changes a file. This usually takes a few
  minutes. While it reads, the page says which of the read's seven steps the agent is on (what starts work, the
  parts, the links, the flows, the decisions, the weak spots, the rules), and then that it is writing the map.
- **On the map**, each block is a part: something that runs, something that keeps state, something outside the
  project, or shared code. Blocks in the same place are ringed together. A line is a link, and says what passes and
  how; a dashed line is a guess, with no line of the project behind it.
  - Pinch, or hold ⌘ and scroll, to zoom round the pointer. Drag, or scroll with two fingers, to move.
  - Double-click the floor, or press 0, to fit it again. + and − zoom too.
  - Point at a block or a line to light its links.
- **Maps**, the button at the map's top right that names the map drawn, draws the project another way. **System**,
  where the map opens, is how the project runs. **Code** is how its code is split up: its parts the way its folders group them,
  and which imports which. It comes from the code first: two git commands, each asked for in Lobby's dialog, list
  its files and find what each file imports, its own packages and tsconfig's aliases. Your agent, given that, only
  groups the folders into parts and names them; the lines, with how many imports each, the outside services its
  code imports (Supabase, Stripe, AWS…), and each block's size come from the code. The panel says how much of the
  code the parts hold, and lists any folder left in none. It is read the first time you pick it (the menu says so),
  and again from its panel's Read again. Lines the agent named that imports can't show, such as a call over IPC, are
  dashed. What you picked stays picked when you switch to a map that has it. It draws for any project: a folder
  that is not a git repository is listed with `find`; if the imports can't be read the parts are drawn without
  lines; and if your agent stops or can't start, the folders themselves are the parts, named as they are, and the
  panel says so. (Both git commands are kept short enough for Lobby's dialog, which refuses a command over 40 rows.)
  **Data** is where state lives: what keeps it (a store, or something outside a part reads from or writes to) on
  the right, with how many parts write it and read it, and the parts that touch it on the left. It comes from the
  System map's own links, with no read; its panel also lists state written from more than one part, and state
  nothing reads. A project that keeps no state has no Data map.
  **Dependencies** is what the project leans on and does not own: its parts on the left, then the services and
  system APIs it reaches, then the packages its manifests name, each with the version asked for and bigger the more
  parts import it; a line runs from each part to what it uses. The packages need a second, shorter read by your
  agent, made the first time you pick this map (the menu says so) and kept until you Rebuild. Click a package for
  what the project uses it for, the manifest line that names it, and the parts that import it. Packages only for
  building and testing are one block.
  **Changes** is which parts change most and which change together, over the last 90 days: each part as big as the
  commits that touched it, how many under its name, and a line between two parts that one commit often touches
  both. It comes from git alone, with no agent: one `git log`, asked for in Lobby's dialog, lists each commit's time
  and files (never its message or who made it). Click a part for the files changed most and the parts it changes
  with. It is read the first time you pick it, and again from its panel's Read again. A project with no git history,
  or no commits in 90 days, has none, and says so.
  **Screens** is what a person sees and how they move between its screens: each page, window or dialog with work of
  its own, the path it opens by under its name, in columns by how many moves it is from where the product opens,
  and a line for each move with what the person does; dashed when it is a guess. It needs a short read by your
  agent, made the first time you pick it. Click a screen for what a person does there, the part that makes it (a
  link to that part on the System map), the file that declares it, where it goes and what reaches it. A project with nothing a person opens has none, and says so.
  A read that fails says so over the page, with Try again; one that needs commands and finds them switched off
  asks there too, with the way to Lobby's settings. Saying Don't run to a command just stops the read.
- **Flows** are in the panel. Open a flow's row and its path lights on the map, numbered in order; **Draw step by
  step**, in the open row, draws that flow alone: the parts it passes through in a row, in the order it reaches
  them, a lane from each in its block's colour, and each step a numbered arrow across the lanes with its words on
  it, one row after the last; before the first, what starts the flow. Opening another flow's row draws that one;
  shutting the row, or Back in it, returns to the map it was drawn over. A read finds 3 to 6 flows; **Find more
  flows**, under the list, has your agent look for up to 6 more that follow the map's links. They are kept with
  the map.
- **The panel on the right** holds the project's folder and what it is, what each colour on the map stands for, and
  **Rebuild**; then its flows, decisions, weak spots and rules. Each list folds under its title, and all start
  folded. Open a row to light its place on the map, move in on it, and see the line of the project it stands on; a
  flow lights its path, numbered in order. Click a block for the same rows for that part alone, what starts it, what
  it reaches, and what a change to it touches. Drag the panel's left edge to resize it, and put it away with the
  button at its top. The project's name stays over the map.
- **Rebuild** reads the project again. Parts already on the map keep their names, and the panel lists what changed
  since the last read.

## Install

In Lobby, open **+ › Community apps** and add Architecture map. It asks for two permissions: **Read files with your
agent**, and **Read your projects with your agent**, which lets your agent read the project you click.

It needs a Lobby with the `agent-projects` permission (ADR 0058).

## Development

```bash
npm install
npm run build       # builds dist/
npm run typecheck
npm run check       # build, then validate dist/ with Lobby's CLI
npm run e2e         # build, then drive the page in the preview with Playwright (uses the Mac's Chrome)
```

`check` needs a built Lobby checkout. It looks for it at `../../lobby/apps/lobby`; set `LOBBY_DIR` to use another path.

### Structure

| Path | Contents |
| --- | --- |
| `src/read.ts` | The map's shape, the agent's prompts (the map, and what it depends on), the check of its answers, and what a change touches |
| `src/code.ts` | The Code map: the survey from git's output, the agent's grouping and its check, and the map worked out from both |
| `src/changes.ts` | The Changes map: git's log read into what each part changed and which parts change together |
| `src/screens.ts` | The Screens map: the agent's prompt, the check of its answer, and how far each screen is from where the product opens |
| `src/draw.ts` | The layout and the drawing, as the system, its code, where state lives, what it depends on, what changes, its screens or one flow: blocks, rings, links and steps |
| `src/iso-kit.ts` | Isometric geometry |
| `src/view.ts` | Pan and zoom |
| `src/card.ts` | The panel for the project, for a part, for a package, and those of the Code, Data, Changes and Screens maps |
| `src/page.ts` | The projects panel, building a map, and keeping it |
| `src/widget.ts` | Home screen widget |
| `src/icons.ts` | The icons the page draws |
| `src/lobby.d.ts` | Types for `window.lobby` |
| `static/` | Manifest (`lobby.json`), HTML, CSS and icon |
| `dev/` | A preview of the page outside Lobby, on a made-up project (`node dev/preview.mjs`, after a build) |
| `screens/` | The Community page's pictures, from the preview's made-up projects (`node dev/shots.mjs` with the preview on 4379) |
| `tests/` | End-to-end tests of the page in the preview: each map read and drawn, and each way a read can fail (`?fail`, `?nogit`, `?nocommands`) |
| `dist/` | Build output, committed |

## License

Apache-2.0. Icons from [Lucide](https://lucide.dev) under the ISC license (`static/LICENSE.txt`).
