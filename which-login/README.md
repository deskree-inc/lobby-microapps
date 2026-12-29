# Which login?

Say what you want to test, such as "expired trial with two companies", and get the test account that fits.

## How to use it

- **Read this project**, once. Your agent lists the test accounts in its seeds, end-to-end tests and docs: the login, the
  role, what makes each one different, and where its password is kept.
- **Type what you want to test.** The accounts that fit come first as you type, with the facts that match marked.
- **Ask your agent to pick** when the words alone don't settle it. It chooses from the list, says why, and says what is
  missing when none fits.
- **Show how to add one** gives you the lines to add to the project's own seed file, in its own style, and where they go.
  It changes nothing itself.
- **Add one by hand** for accounts the code doesn't know, such as the ones on staging. **Add a note** or **Hide** any of them.
- **Read again** after the seeds changed. Your notes, hidden accounts and the ones you added stay.

## Passwords

It never keeps one. It says where the password is kept: a file and line, a setting's name or an entry in your vault.

- Your agent is told never to write a password out. If it does all the same, the app takes it out before anything is kept
  or shown.
- What you type under "Where its password is kept" is refused when it looks like the password itself. That check goes by
  the look of it, so a password made of plain words could get past it.

## How far to trust it

- The list is your agent's reading of the code. Each account names its file and line. Tried on two open
  source projects, it listed 14 and 5 accounts and wrote out no password.
- It can't see whether an account is in your database now, or whether someone changed it since the seed ran.

## Permissions

- **agent-read** and **agent-projects:** to have your agent read the project you picked, on your click. It only reads, and
  is told to leave files with secrets, such as .env, alone.

The list is kept by Lobby on this computer. It works with every agent Lobby connects. Not tried yet with a real agent
inside Lobby, or on a Mac or Windows.

## Working on it

```
npm install
npm run preview     # the page in a browser, on a made-up project: http://localhost:4422/
npm test            # the list, the search and what counts as a password
npm run e2e         # the page and the widget in a browser
npm run e2e:lobby   # the app inside a real Lobby, with a stand-in for claude (LOBBY_DIR is its apps/lobby folder)
npm run check       # Lobby's own check
```

`dev/` holds the made-up project the preview, the tests and the pictures use. None of it is in `dist/`.
