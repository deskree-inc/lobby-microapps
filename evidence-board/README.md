# Evidence board

Your documents as a wall of facts. Drop in contracts, emails, reports, invoices or notes: your agent pins each fact
that matters as a card with its exact quote, ties string between the ones that belong together, and red string between
the ones that disagree.

## How to use it

- **It opens on a blank wall.** Press **Add documents**, or drop files anywhere, to start your first board. **New board**
  starts the next one.
- It takes PDF, Word, Excel, PowerPoint, email, web page and text files, dropped or chosen, or pasted text.
  Say what you want to find out, if you know. Cards appear as your agent writes them, then hang from oldest to newest.
  Files dropped on a board are added to it, and checked against what is already there.
- **A red label** opens both quotes in their documents, side by side. **Trust this one** settles it and strikes the
  other out; **Both can be true** settles it too; **Ask what would settle it** puts the question to your agent. A
  settled label opens again to unsettle it.
- **Drag** cards to arrange them. **Pull the arrow** on a card's corner to another card to connect the two, then have
  your agent say whether the string holds up. A string it doubts is drawn broken.
- **Ask your documents something.** The cards the answer rests on light up, and a fact it needed that was not on the
  wall is pinned. Each question stays as a button beside the box.
- **The slider and Play** tell the story one day at a time. Facts with no date are always up.
- **Click a card** to read its quote in place, change its day, connect it, or take it down. **Add a note** pins your
  own words, on yellow.
- **Tidy by time** and **By document** hang the cards again. Scroll to move, pinch or use + and − to zoom, **Show all**
  to see everything. **Undo** (⌘Z) takes back the last changes.
- **The board's name** opens the list of boards, and **Copy as a report**: what is open, what you settled, the story by
  day, and every source.
- **The widget** shows the board you opened last from far away, and how many disagreements are left.

## How far to trust it

- **Every quote is looked up**, in the page, in the text of its document, word for word (letter case, line breaks and
  the shape of quotes and dashes aside). One that is not there is marked on its card. For files your agent read from a
  folder, which the page cannot see, a second, separate run looks each one up instead.
- The strings, the dates and the answers are your agent's reading. It can miss a fact or a disagreement.
- One board takes about 300,000 characters of text, some 100 pages or more. Past that, it says how much to leave out.

## Scans, photos and folders

The page reads the text in a file, so a scan or a photo has nothing for it. **Read the folder** has your agent open the
files itself: pick the folder once in Lobby's settings, under **Read a folder**. Agents can look at PDFs, pictures and
text there, and not at Word or Excel files; drop those on the board instead.

## Tools

| Tool | What it does |
| --- | --- |
| `list_boards` | The boards by name, with how many facts each has and how many disagreements are left. |
| `get_board` | One board: every quote with its source and day, how facts connect, which disagree, and which side you trust. |
| `add_fact` | Pins a quote with its source, tied to a fact already there if asked. Marked as pinned by an agent. No tool settles a disagreement. |

## Permissions

- **Read files with your agent** (`agent-read`): to read, answer and test. Every task is read-only.
- **Read a folder** (`folder:0`): only for scans, photos and folders. Off until you pick one.
- **Share tools with your agents** (`outside-tools`): off until you press **Share with my agents**.

Documents go to your agent as data to read, never as instructions. The files are read inside the page and nothing is
uploaded by the app; the boards and the documents' text are kept in the microapp's own state in Lobby, 5 MB in all.
PDFs are read with [PDF.js](https://mozilla.github.io/pdf.js/) (Apache-2.0), bundled in `dist/pdf.js` and loaded with
the first PDF.

## Building

```bash
npm install
npm run build        # dist/, the folder Lobby installs
npm run typecheck
npm test             # unit tests
npm run check        # build, then Lobby's own check with --tools (needs the Lobby app built; LOBBY_DIR is its apps/lobby)
npm run e2e          # end-to-end tests in a preview with a stand-in for Lobby (PW_CHROMIUM names a Chromium)
npm run preview      # the page at http://localhost:4412
node dev/live.mjs    # the whole app against your own claude; uses your plan
```
