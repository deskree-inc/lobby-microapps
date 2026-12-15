# Obysphere

Your [Obysphere](https://github.com/obi-ai-bot/oby-sphere) Sphere, from inside Lobby:

- **The page** has what waits for you, every conversation, who asked whom, files, the audit log, and your Oby's settings.
- **The widget on Home** shows how many conversations are active and how many need you.

It reads the Obysphere console already running on this Mac. It adds no service of its own.

## What it asks for

- **Run commands** (`commands`): runs `obysphere profiles --json` to list your Spheres and `obysphere open --print` to sign in to a console. Lobby asks before each command, unless you chose to always run it.
- **Talk to programs on this Mac** (`local`): sends requests to the console on ports 4849 and 4851–4854. It reaches nothing else.

It needs a Lobby with the `local` permission.

## Layout

```
dist/       The microapp, plain JavaScript with no build step: what Lobby installs
screens/    The carousel on its Community page, from the page on made-up data
```

The page and the widget share `data.js`, the one file that talks to the console.

## License

Apache-2.0. Parts are ported from Obysphere's console. See [dist/NOTICE](dist/NOTICE).
