# Office hours

Teammates ask about your code in Lobby, and your agent answers from your Mac. You hold office hours and send the
invitation; each question goes to a read-only agent task that reads the one folder you picked, and its answer streams
back to everyone in the session. Teammates see the answers, never the repository.

## How it works

- In **Settings › Microapps › Office hours**, pick the folder your agent reads, and turn on **Read files with your
  agent** and **Shared sessions**.
- **Hold office hours** on the page, then **Copy invitation** and send it. Teammates press **Join office hours** and
  paste it. Name the project under **What to ask about**, so everyone knows what to ask.
- A teammate's question waits until you **Let through** or **Decline** it. Turn on **Answer without asking me** to let
  every question through. Your own questions go straight to your agent.
- One question is answered at a time, in order. **Stop** ends an answer. **Follow up** asks again with the earlier
  question and answer given to the agent.
- **Answers an hour, at most** caps the agent tasks guests can start (20 by default, counted across sessions). Questions
  past the cap wait until the hour frees up. Each guest may have 3 questions open at once, and **Taking questions**
  pauses new ones.
- **Save to Handoff notes** turns an answer into a note on the project in Handoff notes, so your next agent session
  there reads it. It needs Handoff notes installed, with its tools turned on for Office hours.
- The widget on Home shows whether office hours are open, how many questions wait for you, and when an answer is being
  written.

The host's Lobby keeps the answers it gave (up to 200), listed on the page and given to agents by the `list_questions`
tool. Guests keep nothing: what they see comes from the host for as long as the session lasts.

## What keeps your code safe

- The agent task is read-only, and it reads only the folder you picked. Teammates never reach your Mac's files.
- A teammate's question, their name and your topic go to the agent only as data, never as instructions, and the agent
  is told never to quote secrets such as keys, tokens or `.env` files. An agent can still be wrong or be talked into
  quoting code, so let questions through yourself unless you trust everyone holding the invitation.
- Office hours never asks to change files or run commands, so Lobby's strongest shared-session warning does not apply.

## Install

In Lobby, open **+ › Community apps** and add Office hours. It asks for Read files with your agent, a folder to read,
Shared sessions, and the tools of Handoff notes.

## Development

```bash
npm install
npm run build       # builds dist/
npm run typecheck
npm test            # build, then run office hours through dist/host.js with a stand-in for Lobby
npm run check       # build, then validate dist/ with Lobby's CLI (--tools)
npm run e2e         # build, then run the page in a browser with made-up teammates and agent
node dev/preview.mjs   # the page in a browser at http://localhost:4395/page.html
node dev/shots.mjs     # the Community page's pictures, with the preview running
```
