# Review roulette

A quick review game on your agents' real work, for Lobby. It deals one hunk your agents changed, and you call it
**Ship it** or **Needs work** before 30 seconds run out. Then your agent reviewer gives its own verdict and why. Agree
to build a streak; when you two disagree, the hunk becomes a note for the project's next session. Every round is a
hunk actually reviewed.

## How to play

- **Deal a hunk** (or press <kbd>Space</kbd>). The first deal shuffles the deck: Review roulette reads the last three
  days of commits in each folder your agents worked in with `git log --patch`, and, where a session is still open,
  what is not committed yet with `git diff HEAD`. Lobby asks before each; a folder's two commands never change, so
  **Always run this command** makes later shuffles silent. **Shuffle the deck** reads again.
- **Only your agents' changes are dealt.** With [Change replay](../change-replay/) installed and the folder read there,
  the deck holds the commits Change replay tied to a session. Without it, a commit counts when a session in its folder
  ran at the time (up to 12 hours before the session's last event). Lockfiles, built files, maps, images and hunks over
  60 lines are left out.
- **Call it** with <kbd>S</kbd> (ship it) or <kbd>N</kbd> (needs work), or the buttons. The bar and the clock show the
  time left.
- **Your agent reviews the same hunk** from the moment it is dealt, read-only: the hunk goes to it as data, and it may
  read the project around it. Its verdict stays hidden until you call. If it gives none within two minutes, the round
  ends without it.
- **Scoring.** Agreeing is worth 100, plus up to 60 for speed, times your streak (up to 2x after four in a row).
  Disagreeing is worth 50: one of you saw something. Running out of time is worth nothing and ends the streak. The top
  bar shows today's score, the streak, your best streak and how often you agree with your agent.
- **A disagreement becomes a note.** Review roulette leaves a "next step" note in [Handoff notes](../handoff-notes/)
  for that project, naming the file, the commit and both calls with the agent's reason, and publishes a `dispute`
  event that other microapps can hear. **Show in Code city** flies [Code city](../code-city/) to the file.
- **Recent calls** on the right lists your calls, disagreements marked.
- **The widget**, small or medium, shows today's score, the disagreements or the streak, and your last call. It never
  runs git or the agent. A click opens the page.

Each deal starts one task on your agent, on your plan; a cap you set in Lobby on Review roulette's tasks an hour
applies.

## The list_calls tool

Agents can call `list_calls` (`review-roulette__list_calls` outside Lobby, with **Share tools with your agents** on).
It gives your recent calls, newest first: the project, file, commit and subject, your call, the agent reviewer's call
and why, and whether the two disagreed, with today's score. `disputes_only` keeps the disagreements, `project` keeps
one project's calls (its folder or its name), and `limit` (1 to 100, default 20) caps the list. It reads saved calls
only.

## Install

In Lobby, open **+ › Community apps** and add Review roulette. It asks for **See your agent sessions**, to know where
your agents worked; **Run programs**, for git; **Read files with your agent** and **Read your projects with your
agent**, for the second verdict; **Share tools with your agents**, to offer `list_calls` outside Lobby; and to use the
tools of Change replay, Handoff notes and Code city.

## Development

```bash
npm install
npm run build       # builds dist/
npm run typecheck
npm test            # unit tests: hunks cut from a real throwaway git repository, the score, the note, the tool
npm run check       # build, then validate dist/ with Lobby's CLI, tools included
npm run preview     # the page at http://localhost:4405/ with a stand-in for Lobby that runs git on a throwaway repository
npm run e2e         # build, then drive the page and the widget in the preview with Playwright (uses the Mac's Chrome)
node dev/shots.mjs  # the catalog's screenshots, with the preview running
```
