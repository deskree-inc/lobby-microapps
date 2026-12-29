# Spend meter

How much work your agents did: the tokens of your Claude Code sessions and what they would cost at Anthropic's API
prices, per day, per project and per model. It adds up Claude Code's own logs on your computer; nothing leaves it.

**It works with Claude Code only, on a Mac or Linux.** What Codex, Grok Build, OpenCode
and Antigravity use isn't counted. It needs `/usr/bin/perl`, which Windows doesn't have. The other apps that use its numbers (Pit crew, Day bingo) then count Claude Code's sessions alone.

## How to use it

- **Read my usage** runs one command that adds up the logs (see below). Lobby asks before it runs it; choose
  **Always run this command** so the widget can keep the numbers current without asking again.
- **The page** shows today, yesterday, the last 7 and 30 days, a bar per day for the last 30 days, and the spend per
  project and per model over the range you pick (today, 7, 30 or 60 days). Claude Code's worktrees
  (`<repo>/.claude/worktrees/<name>`) count as their repository.
- **Daily budget** fills a bar with today's spend and draws a line on the chart. Agents see it through `get_spend`.
- **Keep it current** lets the widget read the logs again when the last read is more than 15 minutes old. Without it,
  only Refresh reads them. If you answer Don't run, it switches itself off. Ticking it also asks Lobby for **Run on
  its own** and **Show notifications**: then Spend meter reads every 15 minutes even while neither the page nor the
  widget is open, so agents calling `get_spend` see fresh numbers, and a notification tells you once a day when
  today passes 80 % of your daily budget, and again when it goes over. Refuse either and the widget still keeps it
  current while it is on show.
- **The widget** shows today's cost, its tokens and the budget bar; at medium size, also a bar per day for the last
  7 days. Click it to open the page.

## Tools

| Tool | What it does |
| --- | --- |
| `get_spend` | Today's spend, the last `days` days (default 7, at most 60), and the spend per project, per day and per model, with the daily budget and what is left of it today. `project` (a folder or a name) narrows it to one project. It reads the last scan only, never the logs, so it never brings up a dialog; `asOf` says when the logs were read. |

Tell your agent, in its instructions file for instance: "Before starting large work, call `spend-meter__get_spend`
and stop to ask me if `budget.over` is true."

## How it reads the logs

Claude Code keeps each session as a JSONL file under `~/.claude/projects/` (or `~/.config/claude/projects/`), and every
assistant message in it carries its token use. The logs can run to gigabytes and a command's output is capped at 1 MB,
so the adding up happens on your computer in one `/usr/bin/perl` run, which macOS and most Linux systems have. It reads the files changed in
the last 62 days and prints one line per day, folder and model: never a prompt, a reply or a tool's input. Each
message counts once, however many times it was written (once per content block, and again when a session is resumed).
The script is `SCAN_SCRIPT` in [src/spend.ts](src/spend.ts); Lobby's dialog shows it in full under Show command.

## Costs

Costs are estimates at Anthropic's API list prices per million tokens, with cache writes at 1.25 times the input price
(2 times for the 1-hour cache) and cache reads at each model's cache price. The prices are in `PRICES` in
[src/spend.ts](src/spend.ts); a model it doesn't know counts as $0 and is named under the page. On a Claude plan you
don't pay per token, so read the figures as how much work your agents did.

## Permissions

- **Run programs** (`commands`): to run the perl command that reads the logs. Lobby asks before each run unless you
  choose Always run.
- **Run on its own** (`background`) and **Show notifications** (`notifications`): asked for when you tick Keep it
  current, to read every 15 minutes while Spend meter is closed and to tell you about the budget. With Run on its
  own, Lobby's dialog for the command can come up while Spend meter is closed: choose Always run, or leave Keep it
  current off.
- **Share tools with your agents** (`outside-tools`): so agent sessions outside Lobby can call `get_spend`. Tasks
  started in Lobby can call it without it.

## Building

```bash
npm install
npm run build        # dist/, the folder Lobby installs
npm run typecheck
npm test             # the perl scan on a made-up ~/.claude, the parsing, prices and sums (needs perl)
npm run check        # build, then Lobby's own check with --tools (needs the Lobby app built; LOBBY_DIR is its apps/lobby)
npm run e2e          # end-to-end tests in a preview with a stand-in for Lobby
npm run preview      # the page at http://localhost:4393 (?seed for 40 days of made-up usage, ?budget=40 for a budget)
```
