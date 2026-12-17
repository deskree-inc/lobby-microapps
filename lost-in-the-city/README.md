# Lost in the city

A guessing game on your own code, for Lobby. The camera flies over your project, seen from above as a city (folders
are districts, files are buildings), and stops on one building with no name on it. Your agent reads that file and
writes a one-line clue, and you pick the file from four. Files your agents changed lately come up most, so a few
rounds teach you the code you never read yourself.

## How to play

- **Pick a project** at the top: any project your agents worked in with Lobby watching. **Play** (or **Read the
  city**) reads it with your own `git`: the files of the last commit (`git ls-tree`), the files changed in the last
  two weeks (`git log`) and the edits not committed yet (`git diff`). Lobby asks before each; the three commands of a
  project never change, so **Always run this command** in Lobby's dialog makes later reads silent. Nothing is changed.
- **Play** then picks five buildings and starts one read-only task on your agent, which reads the five files and
  writes a clue for each, plus a line on what the file is for. Round one starts as soon as its clue is in.
- **Each round**, the camera flies to the building and it pulses, unnamed. Pick the file from the four names (or
  press 1 to 4). The wrong answers are files of the same kind: one from the same folder, one from the same part of
  the city. **Hint** (or H) outlines and names the building's folder, for half the points.
- **The answer** is named on the map, with your wrong guess beside it, and the agent's line on what the file is for.
  If [Code city](../code-city/) is installed and its page is open, it flies to the same file. Press **Next
  building** (or Enter).
- **Scoring**: 100 for a right guess, 50 with the hint, plus 10 for each right guess before it in a row. A game of
  five is worth up to 600: Tourist, Commuter, Local, Cab driver, Mayor.
- **Which files come up**: first any file an agent asked you to learn (below), then four rounds in five from the
  edits not committed yet and the files changed lately (the newer the likelier), and the rest from anywhere in the
  city. Code, styles, docs and config only: never generated, vendored or lock files, pictures, or files over 200 KB.
  A file asked in your last 30 rounds on a project waits its turn.
- **Still to learn** lists the files you missed and have not named right since, with what each is for.
- **The widget**, small or medium, shows your best game, today's right guesses, and how many files are left to
  learn. A click opens the page.

## Tools and events

- `quiz_me_on` (`lost-in-the-city__quiz_me_on` outside Lobby, with **Share tools with your agents** on): an agent
  puts a file it wrote or changed in your next game, with a short note on why you should know it. It keeps coming up
  until you name it right.
- `get_city_scores`: your games, rounds, best score, today's rounds, the last rounds, and the files you still have to
  learn, so an agent can explain the ones you keep missing.
- Events: `round-scored` (`project`, `path`, `correct`, `points`, `streak`, `hint`) after each guess, and `game-over`
  (`project`, `score`, `rounds`, `correct`, `best`) after each game, for any microapp that lists them under its
  `uses`, such as a daily bingo card.

## Install

In Lobby, open **+ › Community apps** and add Lost in the city. It asks for **Run programs**, for git; **Read files
with your agent** and **Read your projects with your agent**, for the clues; **Share tools with your agents**, to
offer its tools to sessions outside Lobby; and **Use the tools of "Code city"**, to fly Code city to each answer.

## Development

```bash
npm install
npm run build       # builds dist/
npm run typecheck
npm test            # build, then the rules, the city's plan and git's answers in node
npm run check       # build, then validate dist/ with Lobby's CLI, tools included
npm run preview     # the page and the widget at http://localhost:4398 with a stand-in for Lobby, git and the agent
npm run e2e         # build, then drive the page and the widget in the preview with Playwright (uses the Mac's Chrome)
```

The preview and the end-to-end tests run on a made-up project (`dev/fixture.json`). `dev/shots.mjs` takes the
pictures in `screens/` from the preview.
