# Verify every microapp in a real Lobby

The apps here are tested against a stand-in for `window.lobby` (each app's own `npm run e2e`). That cannot catch what
only the real Lobby does: how `commands.run` finds `gh` on the PATH a Finder launch gives, what the run dialog
accepts, how a folder grant reads, or what GitHub answers. This check opens each app in Lobby's own Electron app,
the way a person does, and reports what fails.

```sh
cd verify && npm install
node run.mjs --lobby ~/path/to/lobby/apps/lobby          # every app in catalog.json
node run.mjs --lobby ... --only pr-radar,code-city      # some of them
node run.mjs --lobby ... --shots /tmp/shots --text      # a screenshot and the first words each page shows
node run.mjs --lobby ... --root ../other-checkout       # the apps of another checkout of this repository
```

`--lobby` (or `LOBBY_DIR`) is Lobby's `apps/lobby` folder; `--build` builds it first. It uses Lobby's built `out/` and
Electron, never an installed Lobby, so it runs the Lobby you are about to ship.

## What it does

- Makes one temporary folder holding a Lobby profile and a home folder of its own, a made-up git repository whose
  `origin` is a repository GitHub has since renamed, a folder that is not a repository, and the two sessions Lobby
  shows for them. Nothing of yours is read, and the folder is removed at the end (`--keep` leaves it).
- Runs on macOS, Linux (`xvfb-run -a` where there is no screen) and Windows, with git installed. `--software-3d` draws the 3D apps on a
  computer with no graphics card, and `--always` answers Always run where Lobby
  offers it (Don't run where it doesn't) and prints which programs it then keeps.
- Starts Lobby with the environment a Finder launch gives: `HOME`, `USER`, `LANG` and a short `PATH` with a fake `gh`
  on it (`fixture.mjs`), which answers GitHub's GraphQL call from files, so there is no network and no sign-in.
- Answers Lobby's "run this command?" dialog itself with Run once, as Lobby's own end-to-end tests do
  (`LOBBY_TEST_COMMAND_ANSWER`, which a packaged Lobby ignores).
- Opens every app and checks that Lobby opens it, its page loads and shows something, and nothing is written to the
  console as an error. Lobby's own console noise is listed as a note, not a failure (`NOT_THE_APP` in `run.mjs`).
- Drives the apps that read git or gh as a person does (`scenarios.mjs`): PR radar's Watch all on a renamed
  repository, Code city's Build city, Change replay's sessions in and outside git, Pit crew's finish line, Review roulette's
  deck, Lost in the city's map, Agent standup's session list.
- Checks that the apps that once opened on an example open with nothing made up, then puts the made-up data of their own
  tests (`<app>/dev/`) into the state and drives that.

Add a scenario for an app by adding its id to `SCENARIOS`: it gets the page, `check(name, ok, detail)`, `reopen()`
(closes the app, opens it again and gives the new page) and the world.
An app without one is only checked to open and run quietly, which is the least it should do, not proof that it works.

## Trust

The check grants each app every permission its manifest asks for and answers every command it asks to run with Run
once, so that a command can be seen to work. Those commands run on your Mac as you (with the temporary home folder
and PATH above, and the fixture as the folder they are meant to read), so run it only on a checkout of this
repository you trust. `--root` checks that each app's folder is inside that checkout and that each id is a plain name.

## What it cannot say

- Whether real GitHub answers as the fake does: when an app's gh call changes, run it once with your own `gh` (the
  PR radar query is `QUERY` in `pr-radar/src/github.ts`; call it with `gh api graphql` against a repository you
  renamed).
- Anything that needs a person: the microphone, hosting or joining a shared session with someone else, a real agent
  task (these start the person's own `claude`).
- A Lobby older than the one in `--lobby`.
