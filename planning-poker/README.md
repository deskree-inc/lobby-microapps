# Planning poker

Estimate stories together in Lobby. Everyone picks a card in secret; when the host reveals them, the table shows the
spread, the average and a suggested estimate. Talk it over, vote again if you need to, settle on an estimate and move
to the next story.

## How it works

- **Host a session** on the page, then **Copy invitation** and send it to the others. They press **Join a session**
  and paste it.
- The host types the story and picks the deck: Fibonacci, T-shirt sizes or powers of 2. Each deck also has **?**
  (not sure) and **☕** (I need a break), which are counted but give no size.
- While people vote, everyone sees who has voted, never what. Click your card again to take the vote back, or
  **Sit this one out** to leave the count.
- **Reveal cards** turns every card over. The lowest and highest votes are marked when most people voted something
  else, so their voters can say why. The estimate starts as the card nearest the average (the middle vote for T-shirt
  sizes); the host can settle on another.
- **Vote again** clears the cards and keeps the story. **Save and next story** keeps the estimate and clears the table.
- The widget on Home shows how many have voted, or the estimate once revealed.

The host's Lobby keeps the estimates of the sessions it ran (up to 200), listed on the page and given to agents by
the `list_estimates` tool, so an agent can copy them into a tracker. Guests keep nothing: what they see comes from
the host for as long as the session lasts.

## Install

In Lobby, open **+ › Community apps** and add Planning poker. It asks for one permission, Shared sessions, which
hosting and joining need.

**Share tools with your agents** (`outside-tools`): lets your agent sessions on this computer (Claude Code, Codex, Grok Build, OpenCode or Antigravity) use its `list_estimates` tool, once Lobby's own switch for that agent (Settings › Agents) is on too. Off until you switch it on in Settings › Microapps.

## Development

```bash
npm install
npm run build       # builds dist/
npm run typecheck
npm test            # build, then play rounds through dist/host.js with a stand-in for Lobby
npm run check       # build, then validate dist/ with Lobby's CLI (--tools)
npm run e2e         # build, then run the browser and end-to-end tests
node dev/preview.mjs   # the page in a browser at http://localhost:4380/page.html, with made-up people voting
```

`check` and `e2e` need a built Lobby checkout. They look for it at `../../lobby/apps/lobby`; set `LOBBY_DIR` to use
another path. `tests/poker.spec.ts` runs Lobby itself, so it needs macOS. `tests/preview.spec.ts` plays whole rounds
in a plain browser through `dev/preview.mjs`, since Lobby's shared sessions need a relay; set `CHROMIUM` to launch
another browser. `node dev/shots.mjs`, with the preview running, retakes the pictures in `screens/`.

### Structure

| Path | Contents |
| --- | --- |
| `src/host.ts` | The table on the host's Mac: people, votes, reveal, estimates. Built into `dist/host.js` as one classic script |
| `src/deck.ts` | Decks and the sums over a round's votes, shared by `host.js` and the page |
| `src/protocol.ts` | The messages between the pages and `host.js` |
| `src/page.ts` | The page: hosting, joining, the table and the hand |
| `src/widget.ts` | Home screen widget |
| `src/history.ts` | Estimates kept on the host's Mac, and the `list_estimates` tool |
| `static/` | Manifest (`lobby.json`), HTML, CSS and icon |
| `dist/` | Build output, committed |

## License

Apache-2.0.
