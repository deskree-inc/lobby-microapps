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
- **Maps**, the layers button at the map's top right, draws the same read another way. **System**, where the map
  opens, is how the project runs. **Folders** is where its code is: a block for each folder or file a part names,
  in that part's colour and with its name under the path, ringed by top folder, and no lines. A part with three
  folders is three blocks; point at one to light the others, and click it for the part's panel. A block's size is
  the part's files shared out over its folders, so it is a rough one. What you picked stays picked when you switch.
  **Dependencies** is what the project leans on and does not own: its parts on the left, then the services and
  system APIs it reaches, then the packages its manifests name, each with the version asked for and bigger the more
  parts import it; a line runs from each part to what it uses. The packages need a second, shorter read by your
  agent, made the first time you pick this map (the menu says so) and kept until you Rebuild. Click a package for
  what the project uses it for, the manifest line that names it, and the parts that import it. Packages only for
  building and testing are one block.
  Under those three, the menu lists the project's flows. Pick one and the map draws that flow alone, step by step:
  the parts it passes through in a row, in the order it reaches them, a lane from each, and each step a numbered
  arrow across the lanes with its words on it, one row after the last; before the first, what starts the flow. Its
  row opens in the panel, and opening another flow's row there draws that one.
- **Show on the map**, the eye button beside Maps, counts one thing on the blocks: decisions, weak spots or rules.
  Each block that has any carries the number after its name, and the rest stand back until you pick something. On
  Folders the number goes to the folder that holds the file the finding stands on, so it says which folder is weak,
  not only which part. The matching list opens in the panel. Pick Nothing to put it away.
- **The panel on the right** holds the project's folder and what it is, what each colour on the map stands for, and
  **Rebuild**; then its flows, decisions, weak spots and rules. Each list folds under its title; all start
  folded but the one of what the map counts. Open a row to light its place on the map, move in on it, and see the line of the project it stands on; a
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
```

`check` needs a built Lobby checkout. It looks for it at `../../lobby/apps/lobby`; set `LOBBY_DIR` to use another path.

### Structure

| Path | Contents |
| --- | --- |
| `src/read.ts` | The map's shape, the agent's prompts (the map, and what it depends on), the check of its answers, and what a change touches |
| `src/draw.ts` | The layout and the drawing, as the system, as folders, as what it depends on or as one flow: blocks, rings, links and steps |
| `src/iso-kit.ts` | Isometric geometry |
| `src/view.ts` | Pan and zoom |
| `src/card.ts` | The panel for the project, for a part, and for a package |
| `src/page.ts` | The projects panel, building a map, and keeping it |
| `src/widget.ts` | Home screen widget |
| `src/icons.ts` | The icons the page draws |
| `src/lobby.d.ts` | Types for `window.lobby` |
| `static/` | Manifest (`lobby.json`), HTML, CSS and icon |
| `dev/` | A preview of the page outside Lobby, on a made-up project (`node dev/preview.mjs`, after a build) |
| `dist/` | Build output, committed |

## License

Apache-2.0. Icons from [Lucide](https://lucide.dev) under the ISC license (`static/LICENSE.txt`).
