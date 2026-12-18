# Standup room

A standup with your team inside Lobby, by voice. Everyone brings what their agents did today, each person gets a turn
on a timer with their update on screen, and what gets raised goes where it is handled.

## How it works

- **Host a standup** on the page, then **Copy invitation** and send it to the others. They press **Join a standup**
  and paste it.
- **Bring from Agent standup** fills your update with today's summary from Agent standup on your own Mac. Edit it,
  then **Share**: nothing leaves your Mac until you do.
- **Join voice** puts you in the call. Each Mac sends its microphone straight to the others in the call, one
  connection each; the session only carries the short messages that let two Macs find each other. A dot beside each
  name shows who is in the call, who is muted and who is talking.
- The host picks the time for each person and presses **Start standup**. The speaker's update is on everyone's screen
  with the time left; **I'm done** hands over, and the host can move on with **Next person**. The timer turns red when
  time is up and never cuts anyone off.
- Anyone can raise a **blocker** or a **question** for one person or for everyone, at any moment.
  - **Save to Handoff notes** keeps a blocker as a note on the project you name, for your next agent session.
  - **Send to my Ask-me desk** puts a question for you on your own desk, beside your agents' questions.
  - When the standup starts, each person's Crew radio is asked whether agents are working in the same place, and a
    collision shows up as a heads-up for everyone.
- When the last person is done, **Copy summary** gives the standup as text to paste. Every Lobby that was in it keeps
  it (up to 30), and agents read it with the `list_standups` tool.
- The widget on Home shows who is speaking and their time left.

## What to know about voice

- Voice works on the full page only, with **Use the microphone** switched on. Closing the page leaves the call.
- For voice, the Macs in the call connect to each other directly, so the others can see your network address, and a
  public address-finding service (the one Lobby's direct connections use by default) sees it too. It never sees audio.
- There is no relay for audio. On a network that blocks direct connections, the call does not connect; the standup
  itself (turns, updates, what is raised) still works over the session.
- It was tested between two browser tabs with a made-up microphone. It has not been tested between two Macs on
  different networks yet.

## Install

In Lobby, open **+ › Community apps** and add Standup room. It asks for Shared sessions (hosting and joining), the
microphone (voice), and the tools of Agent standup, Handoff notes, Ask-me desk and Crew radio. Each of those four is
optional: without one, its button says what is missing and the rest works.

**Share tools with your agents** (`outside-tools`): lets Claude Code sessions on this computer use its `list_standups` tool, once Lobby's own switch (Settings › Agents) is on too. Off until you switch it on in Settings › Microapps.

## Development

```bash
npm install
npm run build       # builds dist/
npm run typecheck
npm test            # build, then play standups through dist/host.js with a stand-in for Lobby
npm run check       # build, then validate dist/ with Lobby's CLI (--tools)
npm run e2e         # build, then the browser tests, with a real voice call between two tabs
node dev/preview.mjs   # the page in a browser at http://localhost:4397/page.html, with made-up people
```
