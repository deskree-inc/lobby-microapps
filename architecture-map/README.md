# Architecture map

A map of a project's parts and how they connect, for Lobby. Pick a project, and your agent reads it and names its
parts: the apps, APIs, services, libraries, data, outside services and tooling, with what each uses and what uses it.
The map is kept until you rebuild it.

## How to use it

- **Projects** on the left lists every project Claude Code or Codex worked in. Filter it by agent at the top, and fold
  the panel away to give the map the full width.
- **Build the map** has your agent read the project. It reads only; it never changes a file. A big project takes a few
  minutes.
- **On the map**, each block is a part, in a column by its role, its size by how much of the code it holds. Lines are
  the links between parts.
  - Pinch, or hold ⌘ and scroll, to zoom round the pointer. Drag, or scroll with two fingers, to move.
  - Double-click the floor, or press 0, to fit it again. + and − zoom too.
  - Point at a block or a line to light its links. Click a block for its card: where it lives, what it does, what it
    uses and what uses it, the routes it serves, the tables it makes, the settings it reads, its biggest files and its
    packages.
- **Rebuild** reads the project again. Parts already on the map keep their names.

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
| `src/map.ts` | The map's shape, the agent's prompt, and the check of its answer |
| `src/draw.ts` | The layout and the drawing: blocks, rings and links |
| `src/iso-kit.ts` | Isometric geometry |
| `src/view.ts` | Pan and zoom |
| `src/card.ts` | The card for a part |
| `src/page.ts` | The projects panel, building a map, and keeping it |
| `src/widget.ts` | Home screen widget |
| `static/` | Manifest (`lobby.json`), HTML, CSS and icon |
| `dist/` | Build output, committed |

## License

Apache-2.0. Icons from [Lucide](https://lucide.dev) under the ISC license (`static/LICENSE.txt`).
