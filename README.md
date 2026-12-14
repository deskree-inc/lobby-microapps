# Lobby microapps

Microapps for Lobby.

| Microapp | Description |
| --- | --- |
| [Rocket](rocket/) | Lunar-landing game. Play solo or host a game with friends. |

## Install

In Lobby, open **+ › Community apps** and choose **Add**.

To add one by address instead, use **Settings › Microapps › From git**:

- Address: `https://github.com/deskree-inc/lobby-microapps`
- Subfolder: the microapp's `dist` folder, for example `rocket/dist`

## Repository layout

```
catalog.json        Microapps listed in Lobby's Community apps
<microapp>/
  src/, static/     Source
  dist/             Built microapp (committed; this is what Lobby installs)
  README.md
```

## Adding a microapp

1. Create a folder with the layout above.
2. Build it and commit `dist/`.
3. Add `{ "path": "<microapp>/dist" }` to `catalog.json`.
4. Add a row to the table above.

## License

[Apache-2.0](LICENSE). Third-party assets keep their own licenses, included next to them.
