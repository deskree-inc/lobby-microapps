# Lobby microapps

Microapps for Lobby, one folder each. Every folder holds the microapp's source, its
README, and `dist/`: the built microapp, the folder Lobby adds.

| Microapp | What it is | Subfolder to add |
| --- | --- | --- |
| [Rocket](rocket/) | A lunar-landing game, on your own or with others through Lobby. | `rocket/dist` |

## Add one to your Lobby

Settings › Microapps › Add a microapp › From git. Paste this repository's address,
`https://github.com/deskree-inc/lobby-microapps`, and the microapp's subfolder from the table above. Lobby shows what the
microapp can do before you add it; nothing is granted until you press Add. Update, in the same place, fetches it
again and shows you what changed.

## Layout

```
rocket/
  README.md      what it does, how to build and test it
  src/, static/  the source
  dist/          the built microapp: lobby.json at its top. Built and committed, as Lobby runs a folder with no build step
```

A new microapp is a new folder in the same shape, and a row in the table above. Its `dist/` is rebuilt and committed
with every change to its source.

## License

Apache-2.0, as Lobby is. A microapp that carries someone else's work (icons, fonts) keeps their license beside it in
its `static/` folder, and so in `dist/`.
