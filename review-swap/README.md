# Review swap

You and a teammate each have a pull request waiting for a review, about as big. Review swap asks you both to swap: you
review theirs, they review yours, now.

## How to use it

- **Add PR radar** from Community apps first, watch your projects there and refresh it. Review swap takes your open pull
  requests and their sizes from it (PR radar 1.3.0 or later gives the sizes).
- **Open a room** and send your team the invitation, or **join** theirs. Everyone needs Lobby and this app.
- **Switch on the pull requests you want reviewed.** Only those are shown to the room, up to 5. Drafts and approved ones
  aren't offered.
- **Say when to ask you:** ready now, only while one of your agents is working, or not now.
- **Swap?** Two people are asked when each can review the other's repository and neither change is much more than four times the
  other. Both have to say yes. A no isn't asked again in that room, and a question nobody answers ends after ten minutes.
- **Review, then press "I've reviewed it".** You review on GitHub as always. The app posts nothing there.
- **Ask to swap** beside someone's pull request asks for that one, whatever the sizes.
- **The widget** says when a swap waits for your answer, and Lobby notifies you.

## Who sees what

- Everyone in the room sees each person's name in Lobby, whether they are ready, and the pull requests they switched on:
  repository, number, title and size. Nobody sees code, other pull requests or which agent you run.
- Your copy tells the room which of the repositories already shown there you can review, which means your PR radar watches them.
- The room lives on the computer of whoever opened it and ends with it. Lobby's relay passes the messages on, encrypted,
  and keeps nothing.

## What it can't tell

- Whether you really reviewed. It takes your word for it.
- Whether a change is hard to review. It goes by lines added and removed, so a big change to a generated file looks big.
- What changed on GitHub since PR radar last refreshed.

## Permissions

- **sessions:** for "While my agent works", to see whether one of your agents is working. That never leaves your computer; the
  room only hears that you are ready.
- **notifications:** to tell you about a swap while you are elsewhere.
- **PR radar's list_prs:** your open pull requests and the repositories you watch.
- Shared sessions, when you open a room.

Not tried yet between two computers, or on a Mac or Windows. It was tested with two copies of Lobby on one Linux computer.

## Working on it

```
npm install
npm run preview     # the page in a browser, with made-up teammates: http://localhost:4424/?as=host
npm test            # the matching and host.js
npm run e2e         # the page and the widget in a browser
npm run e2e:lobby   # two real Lobbys and Lobby's relay (LOBBY_DIR is its apps/lobby folder, LOBBY_RELAY_BIN the built relay)
npm run check       # Lobby's own check
```

`dev/` holds the made-up teammates and pull requests of the preview and the pictures. None of it is in `dist/`.
