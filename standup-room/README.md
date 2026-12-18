# Standup room

A standup with your team inside Lobby, by voice. Everyone brings what their agents did today, each person gets a turn
on a timer with their update on screen, and what gets raised goes where it is handled.

## How it works

- **Host a standup** on the page, then the link button top left, beside "Daily meeting" and the time, copies the invitation to send to the others.
  They press **Join with an invitation** and paste it into Lobby's own box.
- **The page.** The middle shows everyone as grey squares with their colour in the face, a short last row
  centred; click a person and they fill the middle with the update they shared, and the four-squares button top left
  brings everyone back. A dock under it holds the microphone, showing your screen, the button that asks the note taker and the standup;
  a second dock beside it holds the red hang-up. Nothing is on the right until someone opens the notes.
- **Showing a screen.** The screen button in the dock shows yours to everyone in the call; press it again, or macOS's
  own Stop sharing, to stop. A screen takes its person's place on the left, as big as it fits, with the others'
  squares beside it no taller than it. Two or more screens share the left, side by side or one above the other,
  whichever shows each bigger. It goes over the same direct connections as the voice, a few people at once at most.
  **Lobby refuses a screen to a microapp today**, so inside Lobby the button says so; it works in the preview
  (`?screens=1,2` has Theo and Priya show made-up screens) and between two browser tabs.
- **Your update.** Click yourself. **Bring from Agent standup** fills it with today's summary from Agent standup on
  your own Mac. It is yours alone until you flip **Only you see this** to **Everyone sees this**; nothing leaves your
  Mac before that. A small page mark beside a name shows who shared one.
- **You are in the call from the moment you come in**, unmuted; there is nothing to join. Each Mac sends its
  microphone straight to the others, one connection each; the session only carries the short messages that let two
  Macs find each other. The mute button turns white while you are muted, and the chevron beside it picks another
  microphone. If the microphone could not come on, the same button tries again. A small crossed microphone
  beside a name shows who is muted, and a ring around a face who is talking.
- The host presses **Start standup** in the dock; its arrow sets the time for each person and **Shuffle the order**.
  The squares become the queue, in order: **Now** with the time left, **Next**, the rest, then **Done**. The
  middle follows whoever speaks. **Finish my standup** hands over, and the host can move on with **Pass to**
  and the next person's name. The host drags a waiting square to change who is next (or Option and the arrow keys),
  and **End standup** takes Start standup's place in the dock. The ring turns red when time is up and never cuts anyone off.
- **Notes**, top right, opens three tabs for whoever opens them: **Transcript**, **Summary** and **Tasks**.
- **Tasks** are the blockers and questions people add, for one person or for everyone, at any moment.
  - **Save to Handoff notes** keeps a blocker as a note on the project you name, for your next agent session.
  - **Send to my Ask-me desk** puts a question for you on your own desk, beside your agents' questions.
  - When the standup starts, each person's Crew radio is asked whether agents are working in the same place, and a
    collision shows up as a task for everyone.
- **Summary** is the standup as it stands, and **Copy summary** gives it as text to paste. Every Lobby that was in
  it keeps a finished one (up to 30), and agents read it with the `list_standups` tool.
- The red button asks once more before anything happens: **Leave standup** or, for the host, **End for everyone**.
- Space holds the ask button, M mutes, Esc goes back to everyone.
- The widget on Home shows who is speaking and their time left.

## The note taker

- **Hold to ask agent** in the dock asks it, out loud, and the host's agent answers for everyone. It answers from the standup: who is here, what each person wrote, the tasks and what was
  said. It only reads.
- While someone holds the button, everyone sees a fade up from the bottom with "Alex is asking" and their words as
  they are written down (with the notes off, only the asker sees the words). Let go, and the answer is said aloud into the call;
  nothing opens on the page. Four bars on the button ripple while it answers, and a tap on the button (or Escape) stops
  it. Questions and answers stay in the transcript; if one can't be answered, whoever asked it and the host see why
  in a line.
- On the start screen the host can pick a **project the note taker can read**, so it also answers from that code.
  It needs "Read files with your agent" and "Read your projects with your agent" on the host's Mac.
- One answer is written at a time. Whoever asked, or the host, can **Stop** it. The agent keeps the conversation
  between questions, so the next one is sent only what was said since.
- When the standup is done, the host's **Write the notes**, under **Summary**, asks it for each person's report,
  what was decided and what comes next. Answers are kept with the standup, in **Copy summary** and in
  `list_standups`.
- **Notes are off until the host turns them on**, with **Lobby takes notes** before hosting or **Turn on notes**
  under **Notes**. Screen readers announce "Lobby is taking notes", and **Turn off notes** stops it.
- **What was said.** With notes on and the host in the call, the host's Mac writes down what each person says,
  shows it under **Transcript** as it is said, and takes "Hey Lobby, …" as a question asked aloud. **Copy
  transcript** gives it as text.
- **Only the host's Mac does this.** It already hears every voice in the call, each on its own connection, so the
  host's page gives each one to Lobby's speech to text (`window.lobby.speech`) as a stream of its own, and each line
  is known to be one person's. Nobody else needs the model, and no audio goes anywhere it did not already go.
- **It answers aloud.** A question asked aloud gets the agent's own few words about it first ("The staging
  database, let me look."), said the moment the agent writes them, about a second or two after the question, then
  the answer, in a voice everyone in the call hears: the host's page has Lobby make the speech (`window.lobby.speech.say`) and plays it into the
  call with the host's microphone. Asked aloud, it answers in a sentence or two and offers the detail; "go on" gets
  it. "Thanks" and "are you there?" are answered at once, and "Lobby, stop" stops it mid-sentence. Its voice is fetched once, about 170 MB, with **Get its voice**; without it, it answers in text.
- It needs **Listen and speak** on the host's Mac, and the speech model once: about 270 MB, fetched when the
  host clicks **Get the speech model**. It runs on Apple silicon with macOS 26 or later. On a Lobby without
  `window.lobby.speech`, or a Mac that cannot run it, the call works and nothing is written down.
- The names of the people here, the project and the note taker's own name are given as words to spell right.
- **Hold to ask.** Hold the ask button or Space: everything you say while it is held is for it, with no name
  needed, so a bare "no" works. The button says **Listening**, keeping its width, with four bars beside it that move with your voice, and the fade over the
  page shows only your words as they are written down. It is taken when you
  let go, and holding stops it talking. If you are muted, you are unmuted while you hold.
- **It works with the notes off too.** The host's Mac then writes down only the voice of whoever holds the button,
  from the press until just after they let go. Those words become the question and are kept nowhere else: not in
  the transcript, and nobody but the asker is shown them. It needs the host's Mac to have speech to text ready;
  without that, or with your microphone off, holding the button says so in a line.
- With the notes on it also answers, without the button, to "Hey
  Lobby" and to "note taker", and takes the question once you have been quiet for 1.2 seconds, however many
  breaths it took. "Never mind" takes a half-asked question back.
- The host's own voice is written down from a second microphone stream with noise suppression off, which costs
  speech to text fewer words. While the note taker's voice is playing, the host's microphone is not written down,
  so it does not write down itself.
- Speech is often written down without the comma, so its name followed by a question or a request counts too:
  "Lobby who is blocked today". "Lobby is down again" does not.
- Tested with recordings and the real programs: a recorded voice asked aloud in a two-person call, and the other
  side of the call heard a first word and the answer (that first word was then a stock "On it."; the agent's own
  reaction that replaced it is tested with a stand-in agent and voice, and timed on the real agent: its first words
  came 1.1 to 1.7 seconds after it was asked). Not yet tried by people talking in a room with speakers on.

## What to know about voice

- Voice works on the full page only, with **Use the microphone** switched on. Lobby asks for it as you come in.
  Closing the page leaves the call. The start screen says, before you host or join, that the others can see your
  network address.
- For voice, the Macs in the call connect to each other directly, so the others can see your network address, and a
  public address-finding service (the one Lobby's direct connections use by default) sees it too. It never sees audio.
- There is no relay for audio. On a network that blocks direct connections, the call does not connect; the standup
  itself (turns, updates, what is raised) still works over the session.
- It was tested between two browser tabs with a made-up microphone. It has not been tested between two Macs on
  different networks yet.
- Writing down the call was tested with recordings: two tabs in a real call, the real speech program, and the lines
  in both feeds under the right names. A voice that crossed the call was written down as well as one that did not.
  It has not been tried by people talking, or inside Lobby with this page.

## Install

In Lobby, open **+ › Community apps** and add Standup room. It asks for Shared sessions (hosting and joining), the
microphone (voice), speech to text (the host's note taker), your agent (the note taker, read-only), and the tools of Agent standup, Handoff notes, Ask-me
desk and Crew radio. Each of those four is optional: without one, its button says what is missing and the rest works.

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
