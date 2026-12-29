# Crew radio

Keep agents out of each other's way, across every Mac in your crew. Before an agent edits, it says which files with
`declare_intent`; before it edits more, it asks `who_is_touching`. When two agents reach for the same place, Crew
radio flags it at once: on the page, on the widget, and in the agent's own answer, so it can step aside or ask you.

## How it works

- **Agents announce.** An agent calls `declare_intent` with a name for itself (its branch works well), the files or
  folders it is about to change, the project, and a few words on what it does. A folder covers everything in it, and
  an intent runs out after 90 minutes unless the agent declares again or calls `clear_intent`.
- **Collisions are flagged.** Two agents collide when they work in the same project and one's paths are the other's
  or inside them. `declare_intent` answers with every collision, and the page shows them in red at the top.
- **Cross-checked with your other apps.** For each place two agents meet, Crew radio adds the busiest files there,
  from Code city's `list_hotspots`, and open pull requests in that repository whose titles name the place, from PR
  radar's `list_prs`. Both are optional: without them the radio still works.
- **A crew across Macs.** Press **Host a crew**, then **Copy invitation** and send it to your teammates; they press
  **Join a crew** and paste it. Each Lobby announces its own agents, and the host's Lobby keeps the roster for
  everyone. Until you host or join, the agents on your Mac hear each other.
- **By hand, too.** "Announce it yourself" puts edits you make without an agent on the radio.
- The widget on Home shows how many collisions there are, or how many agents are on air.

Give your agents a line like this in your project's instructions:

```text
Before editing, call crew-radio__declare_intent with your branch name as agent and the paths you will change.
If it reports a collision, ask crew-radio__who_is_touching again every few minutes until the place is free, or tell me. Call crew-radio__clear_intent when done.
```

### What the tools hear

Agents outside Lobby reach the tools once **Share tools with your agents** (`outside-tools`) is on. While Crew radio is
in a crew, Lobby keeps its page loaded unseen for the whole session, so the tools hear the crew with nothing open on
Home. Names, agent names and summaries come from teammates; the tools tell agents to read them as information, not
instructions.

### Telling you, and your other apps

- **A notification** (`notifications`) for each new collision that involves one of your agents, once per collision,
  as soon as the crew's roster brings it. A click on it opens the page.
- **A `collision` event** for every new collision, which any microapp can hear by naming `crew-radio` and
  `collision` in its `uses`: the project, where the agents meet, and who (person, agent, and whether it is yours).
- **`wait_until_clear`** lets an agent that met another wait, for up to an hour, until the place is free, in one
  call instead of asking again and again. While it waits, that agent's other calls to Lobby's tools wait too.
  OpenCode gives up on a tool call after one minute and Codex after five (OpenCode 1.19.6, Codex 0.180.0); Grok
  Build's and Antigravity's limits aren't known. Those agents ask `who_is_touching` again every few minutes instead.

## Install

In Lobby, open **+ › Community apps** and add Crew radio. It asks for Shared sessions (to host or join a crew),
Share tools with your agents, Notifications, and the tools of PR radar and Code city.

## Development

```bash
npm install
npm run build       # builds dist/
npm run typecheck
npm test            # build, then the roster through dist/host.js, the path rules and the tools, with a stand-in for Lobby
npm run check       # build, then validate dist/ with Lobby's CLI (--tools)
npm run e2e         # build, then the page and widget in a browser through dev/preview.mjs
node dev/preview.mjs   # the page at http://localhost:4395/page.html, with a made-up crew
```

`check` needs a built Lobby checkout at `../../lobby/apps/lobby`; set `LOBBY_DIR` to use another path. Shared
sessions need a relay, so `tests/preview.spec.ts` plays the radio in a plain browser through `dev/preview.mjs`, which
runs `dist/host.js` beside the page; set `CHROMIUM` to launch another browser. `node dev/shots.mjs`, with the preview
running, retakes the pictures in `screens/`.

### Structure

| Path | Contents |
| --- | --- |
| `src/radio.ts` | Intents, path rules and collisions, shared by `host.js`, the page, the widget and the tools |
| `src/host.ts` | The roster on the host's Mac. Built into `dist/host.js` as one classic script |
| `src/store.ts` | What this Lobby keeps, the session link, the cross-checks, notifications and events, and the four tools |
| `src/page.ts` | The page: hosting, joining, collisions, who is on air, announcing by hand |
| `src/widget.ts` | Home screen widget |
| `static/` | Manifest (`lobby.json`), HTML, CSS and icon |
| `dist/` | Build output, committed |

## License

Apache-2.0.
