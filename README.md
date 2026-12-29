# Lobby microapps

Microapps for Lobby.

| Microapp | Description |
| --- | --- |
| [Rocket](rocket/) | Lunar-landing game. Play solo or host a game with friends. |
| [Architecture map](architecture-map/) | How a project fits together, as maps your agent reads: what runs, its code, data, dependencies, changes and screens. |
| [Obysphere](obysphere/) | Your Obysphere Sphere inside Lobby: what waits for you, conversations, who asked whom. |
| [Agent standup](agent-standup/) | What your agents worked on today, project by project, as a standup to paste. |
| [Handoff notes](handoff-notes/) | Notes per project that one agent session leaves for the next, and for you. |
| [PR radar](pr-radar/) | Pull requests waiting for your review and failing checks, across the projects your agents work in. |
| [Planning poker](planning-poker/) | Estimate stories together: pick cards in secret, reveal them at once, settle on an estimate. |
| [Playbooks](playbooks/) | Your saved prompts and checklists: run one on a project, or hand it to any agent with get_playbook. |
| [Spend meter](spend-meter/) | Tokens and estimated cost of your Claude Code sessions, per project and per day, with a daily budget. |
| [Change replay](change-replay/) | What each agent session changed while you were away: its commits, files touched, and a plain summary. |
| [Agent control room](control-room/) | Your agent sessions as robots in a 3D room: typing while they work, a hand up when they need you. |
| [Code city](code-city/) | Each project as a 3D city: folders are districts, files are buildings, and what your agents edit lights up live. |
| [Ask-me desk](ask-me-desk/) | Agents leave you questions without stopping and keep working; you answer them all from one list, with one click. |
| [Crew radio](crew-radio/) | Agents on every Mac in your crew say which files they are about to edit, and collisions are flagged the moment they happen. |
| [Office hours](office-hours/) | Teammates ask about your code in a shared session, and your agent answers from your Mac, read-only. They never get the repository. |
| [Standup room](standup-room/) | A standup with your team, by voice: everyone brings what their agents did, each person gets a turn on a timer, and blockers and questions land in Handoff notes and Ask-me desk. |
| [Pit crew](pit-crew/) | Your agent sessions race as cars on their real commits; a session that waits on you pits, and your unblock time is the score. Bet on each run's time, files and cost. |
| [Review roulette](review-roulette/) | A quick review game: call your agents' real hunks ship it or needs work in 30 seconds, then see your agent's verdict. Disagreements become Handoff notes. |
| [City siege](city-siege/) | Your real problems as monsters on your city: failing checks, blockers, open questions and colliding agents. Each falls only when the real thing is fixed, and the oldest grows into a boss. |
| [Lost in the city](lost-in-the-city/) | A guessing game on your own code: the camera flies to an unnamed building of your project, your agent writes a clue, and you name the file. |
| [Day bingo](day-bingo/) | A bingo card for your workday that ticks itself from real work: agents answered fast, notes closed, checks green, a day under budget. Race a crew on the same card. |
| [Evidence board](evidence-board/) | Your documents as a wall of facts: exact quotes on cards you drag, red string where two disagree, and a slider that plays the story day by day. |
| [Round table](round-table/) | Put a decision to five advisers who each answer on their own. Add a fact and watch who changes their mind. |
| [What-if lab](what-if-lab/) | A decision as hundreds of possible futures: drag your doubts, move the goal, throw in a surprise, and watch the odds change. |
| [Rehearsal](rehearsal/) | Practise a hard conversation with a character your agent plays, whose face and room change with what you say. Went badly? Go back and try another line. |
| [Quiz my notes](quiz-my-notes/) | Quizzes you on your own notes, brings back what you missed on later days, and turns the same questions into a live quiz with classmates. |
| [My unpaid invoices](my-unpaid-invoices/) | Who still owes you, how much and since when, read from your invoices folder, with a reminder drafted for you to send. |
| [One desk](one-desk/) | One mouse and keyboard for your Mac, Windows and Linux computers: push the pointer off one screen and it lands on the next. |
| [What's this?](whats-this/) | Paste an id or an error code from a log and see what it is in your project, where it is made and how to look it up. |
| [Which login?](which-login/) | Say what you want to test and get the test account that fits, with where its password is kept, never the password. |
| [Review swap](review-swap/) | You and a teammate each have a pull request waiting, about as big: it asks you both to swap reviews, now. |

## Install

In Lobby, open **+ › Community apps**, choose a microapp and press **Install**.

To add one by address instead, use **Settings › Microapps › From git**:

- Address: `https://github.com/deskree-inc/lobby-microapps`
- Subfolder: the microapp's `dist` folder, for example `rocket/dist`

## Repository layout

```
catalog.json        Microapps listed in Lobby's Community tab
<microapp>/
  src/, static/     Source
  dist/             Built microapp (committed; this is what Lobby installs)
  banner.jpg        Optional banner for the Community tab
  screens/          Pictures for its page; the first is its picture on the list
  README.md
```

## Adding a microapp

1. Create a folder with the layout above. An app carries no demo data: it opens empty, says what it does and what
   to give it, and shows nothing made up. Made-up content for tests and pictures goes in `dev/` or `tests/`, never in
   `dist/`.
   It works with every agent Lobby connects (Claude Code, Codex, Grok Build, OpenCode and Antigravity), and a newer one
   doesn't break it. Where a part can't, its page and its `about` say so.
2. Build it and commit `dist/`.
3. Add it to `catalog.json`:

   ```json
   { "path": "<microapp>/dist", "group": "code", "line": "See what it does.", "search": ["other", "words"], "needs": ["git"],
     "about": "What it does, in a paragraph or two.", "screens": ["<microapp>/screens/1.jpg"] }
   ```

   - `about`: plain text for its page in Lobby; a blank line starts a new paragraph.
   - `banner`: optional. A 3:1 PNG, JPEG or WebP under 1 MB, shown when `"featured": true` by Lobby versions without
     `picks`. One microapp is featured.
   - `screens`: optional. Up to 5 pictures for its page: 16:10 PNG, JPEG or WebP, each under 1 MB. The first is its
     picture on the list, so make it the one that says most.
   - `group`: what a person would add it for. `think` (Think it through), `together` (Work together), `agents`
     (Follow my agents), `code` (Understand code) or `play` (Play). Without one it is under More apps.
   - `line`: what it lets a person do, in one sentence of at most 50 characters, starting with a verb: "See which pull
     requests wait for you."
   - `search`: a few more words people would look for it by, that its name and line don't have, in at
     most 300 characters. A word it doesn't live up to sends people to the wrong app.
   - `needs`: what must be there before it works, so Lobby can say what is missing. At most 8. Lobby looks for `agent`
     (any coding agent it works with), `git` and `gh` (GitHub's command). `project`, `people` and `computers` are chosen
     once it is open: a project on this computer, other people with Lobby, a second computer. For anything else, say it
     in at most 80 characters, such as `{ "text": "Obysphere open on this Mac" }`: Lobby can't check it, so it always
     shows as a step left.
   - `lobby`: the oldest Lobby it works with, such as `"0.1.13"`, when it uses something newer than most people have.

   At the top level, `picks` names up to 3 apps, by id, shown large at the top. Keep `catalog.json` under 64 KB: Lobby
   reads nothing bigger. Lobby versions before these fields ignore them.
4. Add a row to the table above.

## License

[Apache-2.0](LICENSE). Third-party assets keep their own licenses, included next to them.
