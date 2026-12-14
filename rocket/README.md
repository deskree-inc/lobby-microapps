# Rocket

A Lobby microapp: land the Apollo on one pad after another, some down in pits, some in the dark. On your own, or in a
game with others that you host from Lobby.

## Playing

| Key | |
| --- | --- |
| Up or W | fire the engine |
| Left and right, or A and D | turn |
| M | sound on or off |
| N | night or auto |
| H | host a game, or leave the one you're in |
| R | ready, while a game waits to start |
| S | start the game, or play again once it's over (the host) |

The pad's lamp turns green while you're coming in within the rocket's limits. Each pad you land on in a row adds to
your run; a crash ends it, and you stand on the last pad again 2.5 seconds later with a full tank.

**Night.** At night every pad is in the dark; on auto, only some are. In the dark your rocket pings sonar, which lights
the ground it reaches for a moment, and a readout beside it shows how fast you're going down and across and how high
your feet are. A new Rocket starts at night.

**Playing together.** H hosts a game through Lobby's shared sessions; the copy button, top right, puts the invitation
on your clipboard for others to join from their Lobby. Up to 6 fly and anyone past that watches. A game is 10 pads,
one at a time: points go by who lands first, and once someone is down the rest have 30 seconds to lift off. Everyone
flies the Apollo, and the host's night or auto is everyone's. The host leaving ends the game for everyone.

Your best run, the sound and night are kept in Lobby's state for the microapp, so the page and the widget share them.

Six more rockets are built in the code (`src/game/flight.ts`), each flying its own way, but none is flown for now: the
Falcon R-27 booster, the Kestrel K-4, Mercury, the Flying Bedstead, Luna 16 and Surveyor.

## Add it to your Lobby

Settings › Microapps › Add a microapp › From git: this repository's address, and `rocket/dist` as the subfolder. It
asks for no permission. It needs a Lobby with shared sessions and the page's own session controls
(`"sessionControls": "page"` in `lobby.json`).

## Layout

- `src/game/`: the game engine: physics (`flight.ts`, `land.ts`, `vehicle.ts`), drawing (`paint.ts`, `plume.ts`,
  `fire.ts`, `fx.ts`, `heatWake.ts`, `drawing.ts`), sound (`audio.ts`, `sound.ts`, `tune.ts`) and the numbers it was
  tuned to (`gas.ts`).
- `src/page.ts`: the page: the game loop, the keys, the fuel meter, your best, the buttons, and a game together.
- `src/state.ts`: what's kept in Lobby's state.
- `src/widget.ts`: the widget: the rocket icon; a click opens the page.
- `static/`: `lobby.json`, `host.js` (which runs a game together on the host's Mac), the HTML, the CSS, the icon and
  the icons' license, copied as they are.
- `dist/`: what `npm run build` makes, committed. This is the folder Lobby adds.

## Commands

```bash
npm install
npm run build        # dist/
npm run typecheck
npm run check        # builds, then Lobby's own check of dist/, with --tools
npm run e2e          # builds, then the end-to-end tests in a real Lobby
```

`check` and `e2e` use a built Lobby checkout beside this repository, by default `../../lobby/apps/lobby`; set
`LOBBY_DIR` to its `apps/lobby` folder if it is elsewhere. Build Lobby first with
`pnpm --filter lobby exec electron-vite build`.

The tests add `dist/` through Settings › Microapps › Add a microapp › From a folder, put the widget on Home, open the
page from it, fly, mute, and read the best back, each in a Lobby with a temp profile and home folder.

`ROCKET_DEV=1 npm run build` builds in a frame-time readout (P) and a tuning panel (T), for working on the game.
