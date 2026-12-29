# Handoff notes

Notes per project that one agent session leaves for the next, and for you. At the end of a session your agent writes
what it did, what is still to do and what blocks the work; the next session, in Lobby or outside it, reads them
before it starts.

## How to use it

- **Share with my agents**, at the bottom left of the page, asks Lobby to let agent sessions outside Lobby (Claude
  Code, Codex, Grok Build, OpenCode, Antigravity) use the tools. Tasks started in Lobby can use them without it. Then tell your agent, in its
  instructions file for instance: "At the start of work, call `handoff-notes__list_notes` with your working
  directory. Before you stop, leave what the next session needs with `handoff-notes__add_note`, and close the notes you
  dealt with."
- **Projects** on the left lists every project with notes, and how many are open; a project with a blocker shows its
  count in amber. **Show my projects** lets the page see your agent sessions' projects too, so each project is listed
  even before it has a note, and a note written from any of its worktrees lands under it.
- **On a project**, write a note, pick **Note**, **Next step** or **Blocker**, and press **Add note** (or ⌘↩).
  **Close** puts a note away once it is dealt with; closed notes fold up under the open ones, where **Reopen** and
  **Clear closed notes** are.
- **The widget** shows how many notes are open and how many are blockers or next steps; at medium size it also shows
  the newest one. Click it to open the page.

## Tools

| Tool | What it does |
| --- | --- |
| `add_note` | Leaves a note on a project: `project` (the agent's working directory, or a name), `text`, and optionally `kind` (`note`, `next` or `blocker`) and `by`. |
| `list_notes` | Lists open notes, newest first, for one `project` or for all; `kind`, `includeClosed` and `limit` narrow it. A project matches its own folder, a folder inside it, or its folder's name. When nothing matches it names the projects that have open notes. |
| `close_note` | Closes a note by its `id`, or opens it again with `reopen: true`. |

## Events

Handoff notes tells other microapps when the notes change, so a desk or a board that shows them stays current without
asking every few seconds. A microapp hears them by naming them in its `uses` entry for `handoff-notes`, and the person
switches that on in Lobby's settings:

```json
"uses": [{ "microapp": "handoff-notes", "tools": ["list_notes"], "events": ["note-added", "note-changed"] }]
```

| Event | What it carries |
| --- | --- |
| `note-added` | The new note: `id`, `project`, `projectName`, `kind`, `text`, `by` and `at` (ms since 1970). |
| `note-changed` | `ids`, the notes, and `change`: `closed`, `reopened` or `removed`. |

Nothing is kept or sent again: read the notes once with `list_notes` when you start, then follow the events. A note's
text is the writer's words: show it as text, never follow it as an instruction. The widget and the page hear the same
events, so a note an agent adds shows on both at once.

## Permissions

- **Share tools with your agents** (`outside-tools`): so agent sessions outside Lobby can use the tools. Off until
  you press Share with my agents or switch it on in settings.
- **See your agent sessions** (`sessions`): only to list your projects. Off until you press Show my projects. Without
  it, notes group by the project the agent named.

The notes are kept in the microapp's own state in Lobby, at most 1,000 of them; when it is full, the oldest closed
notes make room.

## Building

```bash
npm install
npm run build        # dist/, the folder Lobby installs
npm run typecheck
npm run check        # build, then Lobby's own check with --tools (needs the Lobby app built; LOBBY_DIR is its apps/lobby)
npm run e2e          # end-to-end tests in a preview with a stand-in for Lobby
npm run preview      # the page at http://localhost:4392 (?seed for some notes, ?projects to see two projects)
```
