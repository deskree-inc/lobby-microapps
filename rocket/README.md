# Rocket

A lunar-landing game for Lobby. Land on one pad after another — some in pits, some in the dark — or host a game and
race friends to each pad.

## Controls

| Key | Action |
| --- | --- |
| ↑ / W | Fire engine |
| ← → / A D | Turn |
| M | Sound on/off |
| N | Night / auto |
| H | Host a game (asks your name first), or leave one |
| J | Join a game: paste the invitation you were sent |
| R | Ready (before a game starts) |
| S | Start, or play again (host only) |

## How to play

- The pad's light turns green when your approach is within safe limits.
- Each landing in a row extends your run. A crash ends it, and you restart on the last pad.
- At night every pad is dark. Sonar pings reveal the ground, and a readout shows your speed and altitude.
- Your best run, sound and night settings are saved in Lobby.

### Multiplayer

Press **H**, type the name others will see, and press Enter to host. Then use the copy button to share the
invitation. Friends press **J** and paste it to join. Beside the green dot, top right: round trip to the host in
ms (the host sees "host"), whether Lobby reaches the others directly or through its relay, and frames per second.
If you crash after landing on a pad, you start again from that pad.
Scroll, swipe with two fingers, or drag to look back along the course; the view returns to your rocket when you
fire or turn. Pads you've left stay where they were, grey; you can land on one and refuel.
Up to 6 players fly; others watch. A game is 10 pads, scored by landing order. Everyone flies the same lander, and
the host's night setting applies to all. The course is the same size for everyone, whatever their screen, so
a pad is as far, and takes as much fuel, on a laptop as on a big monitor.

## Install

In Lobby, open **+ › Community apps** and add Rocket. It asks for one permission, Shared sessions, which multiplayer needs.

## Development

```bash
npm install
npm run build       # builds dist/
npm run typecheck
npm run check       # build, then validate dist/ with Lobby's CLI
npm run e2e         # build, then run end-to-end tests in Lobby
```

`check` and `e2e` need a built Lobby checkout. They look for it at `../../lobby/apps/lobby`; set `LOBBY_DIR` to use
another path.

`ROCKET_DEV=1 npm run build` adds a performance readout (P) and a tuning panel (T).

### Structure

| Path | Contents |
| --- | --- |
| `src/game/` | Physics, rendering and audio |
| `src/page.ts` | Game loop, input, HUD and multiplayer client |
| `src/widget.ts` | Home screen widget |
| `static/` | Manifest (`lobby.json`), HTML, CSS, icon and multiplayer host (`host.js`) |
| `dist/` | Build output, committed |

## License

Apache-2.0. Icons from [Lucide](https://lucide.dev) under the ISC license (`static/LICENSE.txt`).
