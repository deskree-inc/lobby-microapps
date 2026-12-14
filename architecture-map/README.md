# Architecture map

A map of how a project works, for Lobby: what the folders don't say. Pick a project, and your agent reads it and
names what runs, what keeps state and what is outside, what passes between them, the choices built into the code,
where it is weak and what must stay true. Each of those carries the line of the project that shows it. The map is
kept until you rebuild it.

## How to use it

- **Projects** on the left lists every project your agents worked in. Filter it by agent or search it by name, and
  fold the panel away to give the map the full width.
- **Build map** has your agent read the project. It reads only; it never changes a file. This usually takes a few
  minutes.
- **On the map**, each block is a part: something that runs, something that keeps state, something outside the
  project, or shared code. Blocks in the same place are ringed together. A line is a link, and says what passes and
  how; a dashed line is a guess, with no line of the project behind it.
  - Pinch, or hold ⌘ and scroll, to zoom round the pointer. Drag, or scroll with two fingers, to move.
  - Double-click the floor, or press 0, to fit it again. + and − zoom too.
  - Point at a block or a line to light its links.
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
```

`check` needs a built Lobby checkout. It looks for it at `../../lobby/apps/lobby`; set `LOBBY_DIR` to use another path.

### Structure

| Path | Contents |
| --- | --- |
| `src/read.ts` | The map's shape, the agent's prompt, the check of its answer, and what a change touches |
| `src/draw.ts` | The layout and the drawing: blocks, rings and links |
| `src/iso-kit.ts` | Isometric geometry |
| `src/view.ts` | Pan and zoom |
| `src/card.ts` | The panel for the project, and for a part |
| `src/page.ts` | The projects panel, building a map, and keeping it |
| `src/widget.ts` | Home screen widget |
| `src/icons.ts` | The icons the page draws |
| `src/lobby.d.ts` | Types for `window.lobby` |
| `static/` | Manifest (`lobby.json`), HTML, CSS and icon |
| `dist/` | Build output, committed |

## License

Apache-2.0. Icons from [Lucide](https://lucide.dev) under the ISC license (`static/LICENSE.txt`).
