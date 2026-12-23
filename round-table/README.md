# Round table

Put a decision to five advisers and see where each one stands, from against to for. Then add a fact, a real one or a
what-if, and watch who changes their mind.

- **Try it at once.** It opens on a sample, a school thinking about a four-day week. Its five facts work without an
  agent.
- **Your own decision.** Press New decision, write it as a question, add what the advisers should know, and choose who
  sits there: pick from ready-made roles, write your own, or let your agent pick five that fit.
- **Put a fact on the table.** Type anything you know or wonder about. Each adviser reacts and walks along the line.
  Tap the card again to take it off: everyone goes back, and nobody has to be asked twice.
- **What nobody knows yet.** Each adviser names the one thing that would move them most. These become cards, and the
  line at the top says which one is most worth finding out.
- **Drag an adviser** to where you would like them to stand. They answer with what it would take to get there.
- **Argue with one of them**, ask why, or send someone away from the table.
- **Let them hear each other**, once you have seen what each thinks alone.
- **Decide.** Keep what you chose and why, and copy the whole table as text.

The widget shows your current decision, the five on their line and the count. A click opens the page.

## How the advisers answer

Each adviser is an agent task of its own, on the agent you chose in Lobby. All five run side by side and none sees
what the others said, so they can't copy each other; only Let them hear each other shows them. An opening takes five
tasks, a new fact one for each adviser who has not already said how they would take it, and a question to one adviser
takes one. Nothing runs unless you press something. The
advisers answer in the language of your question; one that answers in another is asked once more.

An adviser's place is where they say they stand, from -100 to 100. When a fact comes off the table, its part of the
move is taken back; nobody is asked again. With several facts on, that is a good estimate of what they would say, not
a new answer.

The advisers are your agent playing roles. They know what you tell them and what the agent knows in general. They are
no substitute for a lawyer, a doctor or the people a decision touches.

## Tools for your agents

| Tool | What it does |
| --- | --- |
| `read_table` | The decision, where each adviser stands and why, the facts on the table and what is still unknown. |
| `offer_fact` | Puts a fact, with its source, beside the table. The advisers hear it only when you put it on. |
| `offer_decision` | Drafts a decision with details and seats. You read it, change it and start it. |

No tool starts an agent task or moves an adviser.

## Permissions

- **Read files with your agent** (`agent-read`): the advisers. They are told not to use any tool, and get only what is
  on the table. What you typed goes to them as data to read, never as instructions.
- **Share tools with your agents** (`outside-tools`): so agent sessions outside Lobby can use the tools. Off until you
  press Let them under Your decisions, or switch it on in settings.

Your decisions stay in the microapp's own state in Lobby: the last 40.

## Building

```bash
npm install
npm run build        # dist/, the folder Lobby installs
npm run typecheck
npm run unit         # the rules for who stands where, and how answers are read
npm run e2e          # the page and the widget in a preview with a stand-in for Lobby (PW_CHROMIUM names a Chromium)
npm run check        # build, then Lobby's own check with --tools (needs the Lobby app built; LOBBY_DIR is its apps/lobby)
npm run preview      # http://localhost:4424 (?slow, ?fail, ?off and ?garbled change how the made-up agent answers)
node dev/live.mjs    # plays a whole table in a real Lobby with your own agent (about 22 tasks), on a profile of its own
node dev/shots.mjs   # the pictures in screens/, from the preview
```
