# One desk

One mouse and keyboard for your Mac, Windows and Linux computers. Push the pointer off the edge of one screen and it
lands on the next, with your keyboard and whatever you copied.

## How to use it

1. Install One desk in Lobby on each computer, on the same network, and turn it on.
2. On the computer that has the mouse and keyboard, choose **It has the mouse and keyboard**. Lobby shows a code.
3. On the other one, choose **It joins another computer** and type the code.
4. Drag the screens to where they stand on your desk.

- **Ctrl + Alt + Esc** (Ctrl + Option + Esc on a Mac) brings the pointer home from anywhere.
- **⌘ and Ctrl** trade places between a Mac and another system, so the same keys copy and paste everywhere. The dots on a
  screen switch that off, or remove the computer.
- **What you copy comes along** covers text and pictures up to 8 MB, not files.

## What each system asks

- **Mac:** System Settings › Privacy & Security › Accessibility has to have Lobby switched on. macOS may also ask about
  devices on your network.
- **Windows:** the firewall may ask when this is the computer with the mouse. Administrator windows and permission
  prompts take no input from another computer.
- **Linux:** works both ways on X11. On Wayland it can follow another computer, after a question from the desktop, but
  can't share its own mouse.

## What it can see

Lobby itself moves the mouse and carries the keys, encrypted, straight from one computer to the other. This app only
learns the computers' names, where they sit and whether they are connected: never what you type, click or copy, and not
the pairing code. It needs a Lobby with the `desk` permission; an older one says so.

## Working on it

`npm install`, then `npm run preview` (http://localhost:4430, `?case=new`, `three`, `follow`, `access` and others),
`npm run typecheck`, `npm run e2e` and `npm run check`.
