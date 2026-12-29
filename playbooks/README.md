# Playbooks

Your saved prompts and checklists, such as a release check, triaging a bug or writing tests. Run one on a project
from Lobby and read what your agent found at each step, or hand it to any agent session, which fetches it by name.

## How to use it

- **The library** on the left starts with six starters: Release check, Triage a bug, Write tests, Review my changes,
  Explain this project and Security pass. **Find a playbook** searches names, summaries and steps. **New** writes
  one: a name, a line on what it is for, and the steps, one per line (list marks such as `1.` or `-` are taken off).
  **Edit** changes one, and **Delete** asks for a second press. **Restore the starters** adds back any you deleted.
- **Run on a project** picks one of the projects your agents worked in and has your agent carry out the playbook
  there, reading only: it reports on each step, in order, and ends with a one-line result. **Show my projects** asks
  Lobby to let the page list your projects and run read-only tasks on them. One playbook runs at a time; **Stop**
  ends it. The last 30 answers are kept under **past runs**.
- **Ask your agent about this run** shows under a run that finished: Lobby keeps the agent's session open, so a
  question such as "which file did step 3 mean?" goes to the same agent, which still has the project, the playbook and
  its answer. Each answer is added to that run under the question. The session closes 10 minutes after the last answer,
  when you press **Done**, start another run or close the page.
- **Copy as prompt** copies the playbook as instructions to paste into any agent session, for the playbooks that
  should change files: a run from Lobby never does.
- **Share with my agents** lets agent sessions outside Lobby (Claude Code, Codex, Grok Build, OpenCode, Antigravity) use the tools, so you can
  say "run the release check playbook" and your agent fetches it with `playbooks__get_playbook`. Tasks started in
  Lobby can use them without it.
- **The widget** shows how many playbooks you have and the last one run; at medium size it also lists the ones run
  lately. Click it to open the page.

## Tools

| Tool | What it does |
| --- | --- |
| `list_playbooks` | Lists the playbooks by name, each with its id, summary and number of steps; `query` keeps those whose name, summary or steps hold every word. |
| `get_playbook` | Gives one playbook by `name`: its id, a name in any letter case, or a part of a name only one playbook has. Returns its steps and the same steps as a numbered checklist. |
| `save_playbook` | Saves a playbook from `name`, `steps` and an optional `summary`, replacing the one with that name. For "save what we just did as a playbook". |

## Permissions

- **Read files with your agent** (`agent-read`) and **Read your projects with your agent** (`agent-projects`): to run
  a playbook on the project you pick. The task only reads; it never changes a file. Off until you press Show my
  projects.
- **Share tools with your agents** (`outside-tools`): so agent sessions outside Lobby can use the tools. Off until
  you press Share with my agents or switch it on in settings.

The playbook goes to your agent as data to read, with Lobby's own instructions around it, so a step can never turn a
read-only run into one that changes things. The playbooks and past runs are kept in the microapp's own state in
Lobby: at most 200 playbooks of 40 steps each.

## Building

```bash
npm install
npm run build        # dist/, the folder Lobby installs
npm run typecheck
npm run check        # build, then Lobby's own check with --tools (needs the Lobby app built; LOBBY_DIR is its apps/lobby)
npm run e2e          # end-to-end tests in a preview with a stand-in for Lobby (PW_CHROMIUM names a Chromium)
npm run preview      # the page at http://localhost:4394 (?projects to see two projects and run on them, ?fail to fail)
```
