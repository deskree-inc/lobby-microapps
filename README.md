# Lobby microapps

Microapps for Lobby.

| Microapp | Description |
| --- | --- |
| [Rocket](rocket/) | Lunar-landing game. Play solo or host a game with friends. |
| [Architecture map](architecture-map/) | A map of how a project works, read by your agent: what runs, what keeps state, its flows, decisions, weak spots and rules. |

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
  README.md
```

## Adding a microapp

1. Create a folder with the layout above.
2. Build it and commit `dist/`.
3. Add it to `catalog.json`:

   ```json
   { "path": "<microapp>/dist", "about": "What it does, in a paragraph or two.", "banner": "<microapp>/banner.jpg" }
   ```

   - `about`: plain text for its page in Lobby; a blank line starts a new paragraph.
   - `banner`: optional. A 3:1 PNG, JPEG or WebP under 1 MB, shown when `"featured": true`. One microapp is featured.
4. Add a row to the table above.

## License

[Apache-2.0](LICENSE). Third-party assets keep their own licenses, included next to them.
