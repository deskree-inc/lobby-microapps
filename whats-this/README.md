# What's this?

Paste an id or an error code from a log, a ticket or a chat, and see what it is in your project: what it stands for,
where it is made, and how to look it up.

## How to use it

- **Read this project**, once for each project. Your agent writes a guide to the ids and codes the project makes: what
  each looks like, the words written in front of it, the file and line that makes it, and the query that finds it.
- **Paste anything** with the id in it, a whole log if you like. Every id in it is named at once, without your agent.
- **Copy the lookup**, with the value already in it, or open the project's own page for it, if it has one.
- **Ask your agent** about one that isn't in the guide. It looks through the code for that one value, and the guide learns it.
- **Read again** after the project changed. What it learned from you stays.
- **The widget** takes a paste too and names it, or opens the page when there is more to say.

## How far to trust it

- **It says when it isn't sure.** Two kinds that look the same are both shown, and a bare number is never named without a
  word in front of it that says what it is.
- **The guide is your agent's reading of the code**, so each kind names the file and line it came from. Check there before
  you act on something that matters. "Not right? Remove it" takes a kind out.
- On 60 made-up log snippets from two open source projects, none of its firm answers was wrong. It didn't know about 1 value in 5.
  The app was adjusted on those same snippets, so expect a little less on yours.
- It says what an id is, not what is in the record: it reads no database.

## What it reads and keeps

- What you paste is looked up on this computer and never kept. It goes to your agent only when you press Ask your agent,
  and then as the one value and the line around it.
- Something that looks like a key or a token is marked as a secret and never sent.
- The guide is kept by Lobby on this computer, one for each project.
- Your agent only reads. It is told to leave files with secrets, such as .env, alone.

## Permissions

- **agent-read** and **agent-projects:** to have your agent read the project you picked, on your click.

It works with every agent Lobby connects. Not tried yet with a real agent inside Lobby, or on a Mac or Windows.

## Working on it

```
npm install
npm run preview     # the page in a browser, on a made-up project: http://localhost:4420/
npm test            # the shapes and the matching
npm run e2e         # the page and the widget in a browser
npm run e2e:lobby   # the app inside a real Lobby, with a stand-in for claude (LOBBY_DIR is its apps/lobby folder)
npm run check       # Lobby's own check
```

`dev/` holds the made-up project the preview, the tests and the pictures use. None of it is in `dist/`.
