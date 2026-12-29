# Office hours

Teammates ask about your code in Lobby, and your agent answers from your Mac. You hold office hours on one of your
projects and send the invitation; each question goes to a read-only agent task that reads that project, and its answer
streams back to everyone in the session. Teammates see the answers, never the repository.

## How it works

- In **Settings › Microapps › Office hours**, turn on **Read files with your agent** and **Shared sessions**.
- Pick the **Project** on the page (the projects your agents worked in, from Lobby's list; the first time, **Let your
  agent read your projects** asks for that switch), press **Hold office hours**, then **Copy invitation** and send it.
  Teammates press **Join office hours** and paste it. To use a folder that isn't on Lobby's list, pick **The folder
  picked in settings** and choose it in Office hours' settings.
- **What to ask about** names the topic for everyone; the project's name stands in until you do.
- A teammate's question waits until you **Let through** or **Decline** it. Turn on **Answer without asking me** to let
  every question through. Your own questions go straight to your agent.
- One question is answered at a time, in order. **Stop** ends an answer. **Follow up** goes to the same agent session,
  which still has the conversation and what it read, for about ten minutes after the answer (Lobby keeps three such
  sessions at a time). Past that, the follow-up starts afresh with the earlier question and answer given to the agent.
- **Notify me when questions wait** turns on notifications: when teammates' questions wait for you, a macOS
  notification says how many, never who or what.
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

- The agent task is read-only, and it reads only the project you opened office hours on (or the folder picked in
  settings). Lobby lets `host.js` read that one project for as long as the session lasts, and no other. Teammates
  never reach your Mac's files.
- A teammate's question, their name and your topic go to the agent only as data, never as instructions, and the agent
  is told never to quote secrets such as keys, tokens or `.env` files. An agent can still be wrong or be talked into
  quoting code, so let questions through yourself unless you trust everyone holding the invitation.
- Office hours never asks to change files or run commands, so Lobby's strongest shared-session warning does not apply.

## Install

In Lobby, open **+ › Community apps** and add Office hours. It asks for Read files with your agent, Read your projects
with your agent, a folder to read, Shared sessions, notifications, and the tools of Handoff notes. It needs a Lobby
with ADR 0068 to pick a project and keep follow-up sessions; an older Lobby reads the folder picked in settings and
answers each follow-up afresh.

**Share tools with your agents** (`outside-tools`): lets your agent sessions on this computer (Claude Code, Codex, Grok Build, OpenCode or Antigravity) use its `list_questions` tool, once Lobby's own switch for that agent (Settings › Agents) is on too. Off until you switch it on in Settings › Microapps.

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
