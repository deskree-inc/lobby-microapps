# Agent control room

A 3D room where each of your agent sessions is a robot at a desk. A robot types while its session works, puts a hand
up and waves while the session waits on you, and nods off at its desk while it is idle. Finished sessions lean back
with their hands behind their heads; sessions that have gone quiet slump over, grey.

## How to use it

- **The room** shows every session that is working, waiting or idle, those that need you first. Drag to turn the
  view, scroll or pinch to zoom, and **Whole room** brings it all back into view. Each robot's screen floats behind it:
  scrolling code while it works, **NEEDS YOU** and the tool it is waiting on while it waits.
- **Click a robot**, its name or its row in the list, and the view flies to its desk. Beside the room you see its
  project, folder, agent and when it was last heard from, with **Copy resume command** (Claude Code sessions: paste
  it in a terminal to pick the session up) and **Show folder**.
- **Finished too** adds finished sessions and those gone quiet. The chest plate shows the agent: orange for Claude
  Code, green for Codex, violet for Grok Build, pink for OpenCode, blue for Antigravity.
- **The widget** has a square for each session at work, waving in amber while it needs you, and how many need you; at
  medium size it names them and the tool each waits on. Click it to open the room.

## Which agents it works with

Every agent connected in Lobby takes a desk: Claude Code, Codex, Grok Build, OpenCode and Antigravity. What Lobby
hears from them differs:

- **A hand up** needs the agent to say that it waits for a permission. Claude Code, Codex and OpenCode do. Grok Build
  and Antigravity don't, so their robots never raise a hand.
- **Codex and OpenCode** only say that a turn ended, not that the session waits for its next prompt. For an hour after
  its last word such a session stays at its desk as idle; after that it is finished.
- **Titles** come from Claude's desktop app only. Any other session goes by its project's name.
- **Copy resume command** is there for Claude Code sessions only.

At most 30 desks are drawn; any more sessions are in the list only. With reduced motion switched on in the system, the
robots move gently and the view moves without flying.

## Permissions

- **See your agent sessions** (`sessions`): the only one it asks for, when you press **Let me see my sessions**. It
  sees each session's folder, title, agent and status, and the name of a tool waiting for you; never what a tool was
  asked to do.

Nothing is saved but whether **Finished too** is ticked.

## Building

The room is drawn with [three.js](https://threejs.org) (MIT), bundled into `page.js`, since Lobby's pages load no
script from elsewhere.

```bash
npm install
npm run build        # dist/, the folder Lobby installs
npm run typecheck
npm run check        # build, then Lobby's own check with --tools (needs the Lobby app built; LOBBY_DIR is its apps/lobby)
npm run e2e          # end-to-end tests in a preview with a stand-in for Lobby (PW_CHROMIUM names a Chromium to use)
npm run preview      # the page at http://localhost:4394 (?many for 24 sessions, ?live to watch them change, ?denied, ?empty)
```
