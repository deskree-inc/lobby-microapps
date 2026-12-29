# Day bingo

A bingo card for your workday that ticks itself. Each square is something real: an agent you answered within a
minute, a blocker note closed, every pull request of yours green, still under budget after 5 PM. Day bingo watches
your agent sessions and the microapps you use, and marks the squares as the work happens. There is nothing to click
to tick one, so the only way to win is to do the work.

## How it plays

- **A new card each day.** At the first look of the day Day bingo deals a card from the squares it can actually see:
  5 by 5 with a free middle when at least 24 squares can tick, 4 by 4 with 16, 3 by 3 with 8. Squares that need a
  microapp you don't have are left out. While nothing on the card is ticked, connecting another microapp deals the
  card again with its squares in.
- **It ticks itself.** Each ticked square gets a stamp and the time it happened; click a square to see what it takes
  and how it was ticked. The squares that would finish the closest line get a gold dashed edge, and a done line turns
  gold.
- **Bingo** is said once a day: a banner, a notification, and a `bingo` event for other microapps. A blackout (every
  square) is said on the page too. Past days and your streak of days with a bingo are kept.
- **Race a crew.** Press **Race a crew**, then **Copy invitation** and send it; teammates press **Join a race** and
  paste it. Everyone plays the host's card of the day, each Lobby ticks from its own work, and the host's Lobby decides
  who reached a line first. The standings show on the page and the widget.
- **The widget** shows the card as dots and how many squares to bingo (small), adds the next squares worth chasing
  (medium), or shows the whole card with each square's name (large). Click it to open the page.

## The squares

| Square | It ticks when | From |
| --- | --- | --- |
| Quick draw | You answer an agent waiting on a permission within 1 minute | Agent sessions |
| Hot streak | Three agents in a row go again within 2 minutes of needing you | Agent sessions |
| Next please | You send an agent its next prompt within 2 minutes of its turn ending | Agent sessions |
| Ten turns | Agents finish ten turns today | Agent sessions |
| Full house / Crowded | Three / four agents run at once | Agent sessions |
| Globetrotter | Agents work in three projects today | Agent sessions |
| Hands free | An agent works 20 minutes without needing you | Agent sessions |
| Calm hour | A whole hour with agents running and none waiting on you | Agent sessions |
| Early bird | An agent is at work before 9 AM | Agent sessions |
| Note left / Unblocked / Tidy up | A handoff note is left / a blocker is closed / three notes are closed | Handoff notes |
| Fast answer / Desk clear / Your call | A question answered within 5 minutes / every question of today answered (two or more) / one left to the agent | Ask-me desk |
| All green / Reviewed / Shipped | All your pull requests pass / a review asked of you is done / one of yours leaves the radar | PR radar |
| Under budget / Lean start | Under your daily budget after 5 PM / under a quarter of it by noon | Spend meter |
| Heads up | Crew radio catches two agents about to edit the same files | Crew radio |
| City tour / Sightseer | An agent flies Code city to a file / you do | Code city |
| Estimated | An estimate is settled | Planning poker |
| Stood up | A standup is held | Standup room |

Every agent Lobby connects ticks the session squares. **Quick draw** is the exception: it needs an agent that says it
waits for a permission, as Claude Code, Codex and OpenCode do. Grok Build and Antigravity don't.

Session squares count only what Day bingo saw happen: a change while Lobby was closed, or while no Day bingo widget or
page was open, is not counted. The other microapps are asked every few minutes (and at once when Handoff notes or
Ask-me desk say something changed), and Crew radio's and Code city's events tick their squares the moment they come.

## Tools and events

| Tool | What it does |
| --- | --- |
| `get_card` | Today's card: each square, what it takes, which are done and how, the squares that would finish a line, the streak, and the race standings. Nothing an agent calls ticks a square. |

| Event | What it carries |
| --- | --- |
| `square-ticked` | `square` (its id), `label`, `what`, `note` (how it was ticked) and `day`, for each square ticked on the card being played |
| `bingo` | `day`, `line` (such as "Row 3"), `ticked`, `of` and `race` (whether it was on a race card), once per card and day |

## Permissions

- **See your agent sessions** (`sessions`): for the session squares. Off until you press **Let it see my agent
  sessions**; without it the card is dealt from the other microapps alone.
- **Use the tools of** Handoff notes, Ask-me desk, PR radar, Spend meter, Crew radio, Code city, Planning poker and
  Standup room (`uses`), and hear the events of the first two, Crew radio and Code city. Each only reads.
- **Notifications** (`notifications`): bingo, once a day.
- **Run on its own** (`background`): a look every 15 minutes while no widget or page is open, so time-of-day squares
  such as Under budget still tick. Off until you press **Keep score in the background**.
- **Shared sessions**: to race a crew. Names come from teammates and are only ever shown as text.
- **Share tools with your agents** (`outside-tools`): lets your agent sessions on this computer (Claude Code, Codex, Grok Build, OpenCode or Antigravity) use its `get_card` tool, once Lobby's own switch for that agent (Settings › Agents) is on too. Off until you switch it on in Settings › Microapps.

When the widget and the page are both open, only one of them keeps score (the page, else the widget, else the page
Lobby loads unseen), so each square, bingo and notification is said once.

## Development

```bash
npm install
npm run build       # builds dist/
npm run typecheck
npm test            # build, then the card, the facts, the race through dist/host.js, and who keeps score
npm run check       # build, then validate dist/ with Lobby's CLI (--tools)
npm run e2e         # build, then the page and widget in a browser through dev/preview.mjs
node dev/preview.mjs   # the page at http://localhost:4398/page.html, with a made-up day (?as=host races a made-up crew)
```

`check` needs a built Lobby checkout at `../../lobby/apps/lobby`; set `LOBBY_DIR` to use another path. Lobby runs only
on macOS and shared sessions need a relay, so `tests/preview.spec.ts` plays the game in a plain browser with a fixed
clock, through `dev/preview.mjs`, which runs `dist/host.js` beside the page; set `CHROMIUM` to launch another browser.
`node dev/shots.mjs`, with the preview running, retakes the pictures in `screens/`.

### Structure

| Path | Contents |
| --- | --- |
| `src/squares.ts` | The squares, dealing a day's card, lines and the score |
| `src/facts.ts` | What ticks a square: the session feed and each microapp's answer, as pure functions |
| `src/race.ts` | The race's messages and standings, shared by `host.js` and the pages |
| `src/host.ts` | The race on the host's Mac. Built into `dist/host.js` as one classic script |
| `src/store.ts` | What this Lobby keeps, who keeps score, asking the other microapps, the race link, bingo, and `get_card` |
| `src/page.ts` | The page: the card, a square's details, the race, sources and past days |
| `src/widget.ts` | Home screen widget |
| `static/` | Manifest (`lobby.json`), HTML, CSS and icon |
| `dist/` | Build output, committed |

## License

Apache-2.0.
