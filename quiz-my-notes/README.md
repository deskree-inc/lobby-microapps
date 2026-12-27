# Quiz my notes

A study app that asks instead of telling. Pick your notes, your agent writes the questions, and the ones you miss come
back on later days until you know them. The same questions make a live quiz with classmates.

## How to use it

- **Try the example** first: seven questions on how memory works, some weeks in. Nothing of it is saved.
- **Choose your notes** picks your notes folder, once. Tick files or a whole subject, or paste a page. Your agent writes
  10, 20 or 30 questions, and they are kept as they arrive.
- **Answer with a click**, or with A to D and Enter. The line of your notes behind the answer is shown with a marker
  over it, with its file and page. **I guessed** brings a lucky answer back tomorrow.
- **A miss** is asked again before the round ends, and comes back tomorrow. A right answer waits 3 days, then 1 week,
  2 weeks, 1 month and 2 months. Practising ahead of time never moves a question further.
- **A day** holds everything that is due and at most 10 new questions, so a big set doesn't come all at once.
- **Check these in your notes** lists lines your agent thinks are wrong. It asks nothing about them.
- **Live quiz**: host a session and send the invitation. Everyone answers at the same time. A right answer is worth
  1,000 points, less at most 300 for time. What you got wrong comes back tomorrow, and a guest can keep what they
  missed as a set of their own.
- **The widget** says how many questions wait today, over a small picture of how far along the rest are.

## How far to trust it

- **Every question rests on a line of your notes**, looked up in them word for word (letter case, line breaks, Markdown
  marks and the shape of quotes aside). A question whose line is not there is thrown away, and you are told how many.
- That shows where an answer comes from, not that your agent read it well. If your notes are wrong, the question may be
  too. **Remove** takes out a bad one.
- Questions an agent session added with `add_questions` are not looked up, and say so.

## What it reads

PDF with text you can select, Word, PowerPoint, Markdown, web pages and text, each up to 10 MB, and about 200,000
characters (60 pages or so) in one go. Photos, handwriting and scans are left out for now: their words could not be
looked up, so nothing would vouch for a question.

## Tools

| Tool | What it does |
| --- | --- |
| `get_progress` | Each set: how many questions, how many due, and the ones missed most with their answer and line. |
| `add_questions` | Adds questions to a set, or makes the set. No tool answers a question or changes when it comes back. |

## Permissions

- **Read files with your agent** (`agent-read`): to write questions. Every task is read-only and starts on your click.
- **Read a folder** (`folder:0`): your notes, which are only read. Off until you pick one.
- **Shared sessions**: for the live quiz. Off until you turn it on.
- **Share tools with your agents** (`outside-tools`): off until you turn it on.

Notes go to your own agent as data to read, never as instructions, and use some of your plan. Lobby lets a read-only task
read the whole folder you picked, not only the files you tick, so pick one that holds nothing else. The questions, with the
line behind each, are kept in the microapp's own state in Lobby, 5 MB in all. In a live quiz, the people in the session
get the set's name, and each question with its answers, its line and the name of the file it is in. Someone who joined
can keep the ones they missed; the session itself keeps nothing once it ends. PDFs are read with
[PDF.js](https://mozilla.github.io/pdf.js/) (Apache-2.0), bundled in `dist/pdf.js` and loaded with the first PDF.

## Building

```bash
npm install
npm run build        # dist/, the folder Lobby installs
npm run typecheck
npm test             # unit tests
npm run check        # build, then Lobby's own check with --tools (needs the Lobby app built; LOBBY_DIR is its apps/lobby)
npm run e2e          # end-to-end tests in a preview with a stand-in for Lobby (PW_CHROMIUM names a Chromium)
npm run e2e:lobby    # the same in a real Lobby; LOBBY_RELAY_BIN names Lobby's relay, for a quiz between two of them
npm run preview      # the page at http://localhost:4414
```
