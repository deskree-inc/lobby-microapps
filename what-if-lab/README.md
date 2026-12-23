# What-if lab

A decision as hundreds of possible futures. Say what you are deciding in your own words, and your agent works out what
you cannot know yet. Then drag your doubts, move the goal line or throw in a surprise, and watch the odds change.

## How to use it

- **It opens on examples** (a second café, a thesis, a clinic's scanner, a first employee) with made-up numbers, so there
  is something to touch at once.
- **New decision**: tell it like you would tell a friend, with any numbers you know. Your agent turns it into a model: the
  one number that matters, a goal, 3 to 5 doubts, ways to go when you are weighing some, and things that could happen.
  It takes about a minute, and you can look at another decision meanwhile.
- **Each line is one future.** Blue ones reach your goal, orange ones do not, and the bars on the right show where they all
  end. Move over a line to read its story; click to keep it.
- **Drag what you're not sure about.** Each doubt has two ends, and the bar between them moves both. Click its numbers to
  type the ones you know. Under each is what the odds are at either end of its range, all else as it was, and the one that matters most is marked:
  that is the thing to find out first.
- **Drag the dashed goal line** up or down to ask for more or less. A double click puts it back.
- **Compare ways to go**: each shows its own odds, and the numbers it takes for granted are under it. Click one to change it.
- **Throw something at it**: a surprise lands on the chart as a flag, and dragging the flag makes it happen sooner or later.
- **Tell your agent** what it got wrong or missed, such as "my rent is fixed at $3,200" or "what if my best client leaves?".
  It changes the model, adds the surprise or answers, and **Undo your agent's last change** takes that back.
- **How this is worked out** shows every sum in words. **Copy** puts a summary on the clipboard.
- **The widget** shows the decision you last opened, its futures and its odds.

## How it works

The agent writes a model as JSON: names, ranges and small formulas. `src/model.ts` checks every part of it and
`src/formula.ts` reads the formulas with a parser of its own, which knows arithmetic, the model's names and a dozen
functions, and nothing else: no JavaScript is ever run from it. An answer that cannot be used goes back to the agent with
what is wrong, at most twice.

400 futures are drawn. In each, a doubt lands somewhere in its range, more often near the middle, and stays there; luck
nudges each step. The random numbers are the same every time, so a change in the odds comes from the change you made and
never from a new roll. The doubts are drawn apart from each other, so two that move together in life do not here. The odds
are as good as the guesses: this is a way to think, not a forecast.

## Tools

| Tool | What it does |
| --- | --- |
| `create_decision` | Puts a decision in the lab from a whole model, and gives its odds and what matters most. |
| `list_decisions` | Lists the person's decisions with their odds. The examples are left out. |
| `get_decision` | Gives one decision as it is set now: the odds of each way to go, what each doubt does to them, and the model. |
| `add_surprise` | Throws something that could happen into a decision, and gives the odds before and after. |
| `set_doubt` | Sets a doubt's range when something was learned, and gives the odds before and after. |

It publishes one event, `decision-changed`, with the decision's `id` and nothing else about it.

## Permissions

- **Read files with your agent** (`agent-read`): to turn your words into a model and change it when you say so. The task
  only reads, and it gets what you wrote and the decision as data. Nothing runs until you press a button.
- **Share tools with your agents** (`outside-tools`): so agent sessions outside Lobby can use the tools. Off until you press
  Share with my agents or switch it on in settings.

Decisions are kept in the microapp's own state in Lobby, at most 60.

## Building

```bash
npm install
npm run build        # dist/, the folder Lobby installs
npm run typecheck
npm test             # unit tests of the formulas, the model and the examples
npm run check        # build, then Lobby's own check with --tools (needs the Lobby app built; LOBBY_DIR is its apps/lobby)
npm run e2e          # end-to-end tests in a preview with a stand-in for Lobby (PW_CHROMIUM names a Chromium)
npm run preview      # the page at http://localhost:4412
```
