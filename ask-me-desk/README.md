# Ask-me desk

Your agents leave you questions without stopping. When an agent hits a choice that is yours to make but need not
block it, it asks here with `ask_person`, says what it will do meanwhile, and keeps working. You answer when you look,
with one click on an option, a few words, or **Your call**. The agent picks the answer up with `get_answer` at its next
break, and a session that starts later picks up what was left for its project.

## How to use it

- **Share with my agents**, on the right of the page, asks Lobby to let agent sessions outside Lobby (Claude Code,
  Codex, Cursor) use the tools. Tasks started in Lobby can use them without it. Then copy the line under it into your
  agent's instructions, so it knows to ask here instead of stopping.
- **The desk** lists every open question across projects, urgent first, then the one that has waited longest. Each
  shows who asked, what the agent is doing meanwhile (its option is outlined), and the context folded away. Click an
  option, or write an answer and press **Answer** (or ⌘↩). **Your call** leaves it to the agent. With more than one
  project, the chips at the top narrow the list to one.
- **Answered and withdrawn** questions fold up under the open ones, with whether an agent has picked the answer up yet.
- **Show sessions** lets the page see your agent sessions, so each question says whether a session still runs in its
  project, or whether the answer waits for the next one.
- **Log each answer to Handoff notes**, on by default, adds every answer as a note on its project with Handoff notes'
  `add_note`, so the next session reads what you decided. It needs [Handoff notes](../handoff-notes/) installed; if it
  is not, the answer still counts and the page says why nothing was logged.
- **The widget** shows how many questions wait and how many are urgent; medium shows the first in line, and large shows
  the first two with their options as buttons, so a quick choice is answered from Home. Any other click opens the page.

## Tools

| Tool | What it does |
| --- | --- |
| `ask_person` | Leaves a question: `project` (the agent's working directory) and `question`, and optionally `options` (up to 6), `assumption` (what it does meanwhile), `context`, `urgent` and `by`. Gives back an `id`. The same open question asked again gives back the same id. |
| `get_answer` | By `id`, the question's status and the answer once there is one. By `project` alone, every answer there not yet picked up, once. `wait` holds the call up to 25 seconds for an answer. |
| `list_questions` | Open questions, newest first, for one `project` or all; `includeClosed` adds the answered and withdrawn ones with their answers, so an agent does not ask again what was decided. |
| `withdraw_question` | Takes back an open question by `id`, with a `reason`, once the agent no longer needs it. |

## Permissions

- **Share tools with your agents** (`outside-tools`): so agent sessions outside Lobby can ask. Off until you press
  Share with my agents or switch it on in settings.
- **See your agent sessions** (`sessions`): only to say whether a session still runs in each question's project. Off
  until you press Show sessions.
- **Use the tools of "Handoff notes"** (`uses:handoff-notes`): to log each answer as a decision with `add_note`.

The questions are kept in the microapp's own state in Lobby, at most 500 of them; when it is full, the oldest answered
or withdrawn ones make room.

## Building

```bash
npm install
npm run build        # dist/, the folder Lobby installs
npm run typecheck
npm run check        # build, then Lobby's own check with --tools (needs the Lobby app built; LOBBY_DIR is its apps/lobby)
npm run e2e          # end-to-end tests in a preview with a stand-in for Lobby
npm run preview      # the page at http://localhost:4396 (?seed for some questions, ?sessions to see two sessions)
```
