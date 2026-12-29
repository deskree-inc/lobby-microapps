# Standup room

A standup with your team inside Lobby, by voice. Everyone brings what their agents did today, each person gets a turn
on a timer with their update on screen, and what gets raised goes where it is handled.

## How it works

- **Host a standup** on the page, then the link button top left, beside "Daily meeting" and the time, copies the invitation to send to the others.
  They press **Join with an invitation** and paste it into Lobby's own box.
- **The door.** Whoever joins waits at the door, on "Waiting to be let in", and gets nothing of the standup until
  the host lets them in: not the updates, what was said, or the call. (Lobby itself tells everyone in a session the
  names of the people in it.) The host sees a door button beside the link,
  with a red dot, while anyone waits; it opens a list with **Let in** and **Deny** for each, and **Let everyone in**
  when there are two or more. Denied, they leave the session but keep the invitation. Someone let in goes straight
  back in after a reload. The preview has `?door=Maya,Ravi` for knocks while you host, and `?as=guest&door=1` to wait
  yourself.
- The start screen lists past meetings under **Past**, each a name with its date. A row opens that standup to read:
  **Summary**, **Transcript** and **Tasks**, each with a copy button, and Back or Escape to return.
- **Where standups are kept.** In Lobby, the newest 30, which go when Standup room is removed. Above the list,
  **Choose folder** has Lobby ask for a folder of yours (once picked, that offer goes and a line under the list says
  where they are saved, with **Change**); from then on each meeting is also a folder there, named
  by its day and time (`2026-12-23 14.32 Daily meeting`), with `summary.md`, `transcript.md` and `tasks.md`. Those
  are your files: they stay when the app or Lobby goes, and picking the same folder again lists them under Past.
  What Lobby kept before the folder was picked is written there too. A Lobby that cannot give a page a folder shows
  no such line. The preview has `?folder=picked` and `?folder=no`.
- **The next standup.** The start screen says when the team meets next, for people who are not online at the same
  time. **Choose team folder** asks for a folder your team shares: make one just for this in your shared drive
  (Google Drive, Dropbox, iCloud Drive and the like) and have everyone pick it. **Plan a standup** then sets the
  first one and whether it repeats, every weekday or every week; anyone can move it or call it off, and everyone sees
  it once their drive has caught up, and so does the widget. Each Lobby writes one small file of its own in
  `Standup schedule` there and reads everyone's, so the drive never has two versions of one file to settle; the
  newest change is the plan. Lobby's relay is not used for any of it, and keeps nothing. A repeating standup keeps to
  the clock of the place it was planned in, and each person sees it in their own time.
  - **Remind me before it starts** notifies you once, 5 to 10 minutes before, with Standup room closed too. Lobby has
    to be running.
  - It says when to meet. Whoever hosts still sends an invitation each time.
  - Everyone who can open that folder can read and change the plan. While your agent takes notes for you as host it can
    read every folder you gave Standup room, this one too, so keep other files out of it.
  - The preview has `?team=<name>`: tabs with the same name share a made-up folder.
- **A meeting with no timed standup is kept too**, once a task was added, something said was written
  down or a summary exists: every
  half minute while it goes, and as it ends.
- **The page.** The middle shows everyone as grey squares with their colour in the face, a short last row
  centred. Click a person and their square moves to the left as a block of the grid, two squares wide and up to
  two tall, with the others in rows on its right; the squares slide to their places. The face moves to the top left
  beside the name, and their update fills the rest. Click it again, or press Escape, to close it. A dock under it holds the microphone, showing your screen, the button that asks the note taker and the standup;
  a second dock beside it holds the red hang-up. Nothing is on the right until someone opens the notes.
- **Showing a screen.** The screen button in the dock shows yours to everyone in the call; while it shows, the button turns white with a
  stop square in the screen; press it again, or macOS's own Stop sharing, to stop. A screen takes its person's place on the left, as big as it fits, with the others'
  squares beside it no taller than it. Two or more screens share the left, side by side or one above the other,
  whichever shows each bigger. Click a screen and it fills the middle alone, the squares hidden; click it again (or
  Escape) to put it back. It goes over the same direct connections as the voice, a few people at once at most.
  The first time, Lobby asks to turn on **Show your screen** for Standup room; macOS's own picker then asks which
  screen or window, every time (macOS 15 and later). The preview has `?screens=1,2` for made-up screens from Theo
  and Priya.
- **Your update** comes from Agent standup: on your turn, **Fetch updates** brings today's summary from your own Mac
  and everyone sees it (**Fetch again** to bring it anew). There is nothing to write here.
- **Connecting to the others.** Lobby asks once to turn on **Connect directly to other people** for Standup room, in
  the same dialog as the microphone, because the voice and a shown screen go straight from one Mac to another. Turned
  on, Lobby loads the page again and the call starts by itself. Whoever comes in with that switch off, after an update
  for example, sees a line over the dock and **Allow**; until then nobody hears them. A Lobby from before that switch
  (0.1.13 and earlier) needs no yes for it, and is asked for the microphone alone.
- **You are in the call from the moment you come in**, unmuted; there is nothing to join. Each Mac sends its
  microphone straight to the others, one connection each; the session only carries the short messages that let two
  Macs find each other. The mute button turns white while you are muted, and the chevron beside it picks another
  microphone. If the microphone could not come on, the same button tries again. A small crossed microphone
  beside a name shows who is muted, and a ring around a face who is talking.
- The host presses **Start standup** in the dock; its arrow sets the time for each person and **Shuffle the order**.
  The squares become the queue, in order: **Now** with the time left, **Next**, the rest, then **Done**. While it
  runs, whoever speaks fills the left of the stage, small face and name over their update, and everyone sits in a
  column on the right; each new turn brings the next person to the left. A screen being shown takes the left instead. **Finish my standup** hands over, and the host can move on with **Pass to**
  and the next person's name. The host drags a waiting square to change who is next (or Option and the arrow keys),
  and **End standup** takes Start standup's place in the dock. Nobody is cut off when their time is up: **Now** counts on past it.
- **Notes**, top right, opens three tabs for whoever opens them: **Transcript**, **Summary** and **Tasks**.
- **Tasks** are what people add with **Add a task**, at any moment; "No tasks yet." until then.
  - **Save to Handoff notes** keeps one as a note for your next agent session, filed under "Standup".
  - A question for you, from before, goes to your own desk with **Send to my Ask-me desk**.
  - When the standup starts, each person's Crew radio is asked whether agents are working in the same place, and a
    collision shows up as a task for everyone.
- **Summary** is the meeting so far, written by the host's agent while it goes ("The summary fills in as the meeting
  goes." until then). Every Lobby that was in it keeps a finished one (up to 30), with what was said where it
  was transcribed, and agents read it with the `list_standups` tool (`transcript: true` adds what was said, word for
  word). Lobby keeps 5 MB for the app: when that fills, the oldest transcripts go first and the rest of those
  standups stays.
- The red button leaves at once; the host's ends the meeting for everyone. Closing the page does the same, 4 seconds
  later unless the page is back by then (a reload is). That needs a Lobby that tells a page its tab is closing; in
  Lobby 0.1.12 and earlier the session keeps running after its tab closes.
- Space holds the ask button, M mutes, Esc goes back to everyone.
- The widget on Home says whether a standup is on and how many people are in it: **Live · 4 people**, or **No
  standup**. Its picture says the same: a table, green while a standup is on, with a circle for each person (up to 16). It has no buttons; a click opens the page.

## The note taker

- **Hold to ask agent** in the dock asks it, out loud, and the host's agent answers for everyone. It answers from the standup: who is here, each person's update, the tasks and what was
  said. It only reads. Nothing else makes it speak: not its name, a thank-you or "say more" heard in the call.
- While someone holds the button, everyone sees a fade up from the bottom with "Alex is asking" and their words as
  they are written down (with the notes off, only the asker sees the words). Let go, and "Alex is asking" becomes
  a small bubble with the question, and where the words were the agent's typing dots show until its answer comes; the
  answer is said aloud into the call and shows there, cut at five lines, with **Read full** for the rest. It stays as long as it takes to
  read, longer while the pointer is on it, and once read in full until Escape. Let go having said nothing, and the fade
  goes at once. It shows with the notes open too; the question and answer also go into **Transcript**. Four bars on the button ripple while it answers, and a tap on the button (or Escape) stops
  it. Questions and answers stay in the transcript; if one can't be answered, whoever asked it and the host see why
  in a line.
- One answer is written at a time. Whoever asked, or the host, can **Stop** it. The agent keeps the conversation
  between questions, so the next one is sent only what was said since.
- **The summary keeps up with the meeting.** A second session on the host's agent writes it once about 600 characters
  were said (or an update or task came in), then again after each further 1,500 characters (about a minute and a
  half of talk), at most once a minute, and once more when the standup ends. Each time it is sent only what is new and
  writes the whole summary again: action items, decisions, open questions, then one section per topic. The last one
  stays on screen, with "Updating…", while the next is written. Questions are answered in their own session meanwhile.
- **Transcription is off until the host turns it on** with the CC button in the dock. Screen readers announce "Lobby is taking notes", and the same button turns it off.
- **What was said.** With notes on and the host in the call, the host's Mac writes down what each person says,
  shows it under **Transcript** as it is said, each line with the person's face and name. A question shows as "You asked" (or the name) and the question, then "Agent" and its
  answer, typing dots until it writes. **Ask agent** at the foot of the transcript asks by typing. **Copy
  transcript** gives it as text.
- **Only the host's Mac does this.** It already hears every voice in the call, each on its own connection, so the
  host's page gives each one to Lobby's speech to text (`window.lobby.speech`) as a stream of its own, and each line
  is known to be one person's. Nobody else needs the model, and no audio goes anywhere it did not already go.
- **It answers aloud.** A question asked aloud gets the agent's own few words about it first ("The staging
  database, let me look."), said the moment the agent writes them, about a second or two after the question, then
  the answer, in a voice everyone in the call hears: the host's page has Lobby make the speech (`window.lobby.speech.say`) and plays it into the
  call with the host's microphone. Asked aloud, it answers in a sentence or two and offers the detail; hold and say "go on"
  to get it. Held, "thanks" and "are you there?" are answered at once, and "stop" stops it. Its voice is **Agent voice**, a one-time download the host agrees to in Lobby's own sheet after clicking **Download Agent voice**; without it, it answers in text.
- It needs **Transcribe and speak** on the host's Mac, and **Speech to text**: a one-time download Lobby asks about in its
  own sheet when the host clicks **Download Speech to text**, with its size and memory. Lobby keeps both downloads in
  Settings › Components, where they can be deleted; a deleted one is asked for again. It runs on Apple silicon with macOS 15 or later. On a Lobby without
  `window.lobby.speech`, or a Mac that cannot run it, the call works and nothing is written down.
- The names of the people here and the note taker's own name are given as words to spell right.
- **Hold to ask.** Hold the ask button or Space: everything you say while it is held is for it, with no name
  needed, so a bare "no" works. The button says **Listening**, keeping its width, with four bars beside it that move with your voice, and the fade over the
  page shows only your words as they are written down. It is taken when you
  let go, and holding stops it talking. If you are muted, you stay muted: while you hold, only the host's Mac hears you, to write the question down, and it does not play you.
- **It works with the notes off too.** The host's Mac then writes down only the voice of whoever holds the button,
  from the press until just after they let go. Those words become the question and are kept nowhere else: not in
  the transcript, and nobody but the asker is shown them. It needs the host's Mac to have speech to text ready;
  without that, or with your microphone off, holding the button says so in a line.
- The host's own voice is written down from a second microphone stream with noise suppression off, which costs
  speech to text fewer words. While the note taker's voice is playing, the host's microphone is not written down,
  so it does not write down itself.
- Tested with recordings and the real programs: a recorded voice asked aloud in a two-person call, and the other
  side of the call heard a first word and the answer. The first words are chosen on the host's Mac from the kind of
  question (blockers, a recap, someone's update, a decision, timing, a why), and said about 0.3 seconds after the
  button is let go: the real agent takes 2 to 3 seconds to write its first word (2.8 seconds measured in Lobby, 1.5 to
  2.1 for Claude Code on its own, sonnet and haiku alike). Not yet tried by people talking in a room with speakers on.

## What to know about voice

- Voice works on the full page only, with **Use the microphone** switched on. Lobby asks for it as you come in.
  Closing the page leaves the call.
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
microphone (voice), your screen (showing it in the call), speech to text (the host's note taker), your agent (the note taker, read-only), a folder of yours (saving your
standups as files; optional, and you pick which), the folder your team shares (planning the next one; optional too),
notifications and running in the background (reminding you of it), and the tools of Agent standup, Handoff notes, Ask-me
desk and Crew radio. Each of those four is optional: without one, its button says what is missing and the rest works.

Transcription, the agent's voice, showing a screen, saving to a folder and planning the next standup need a Lobby newer
than 0.1.12. On 0.1.12 the standup, the call and the tasks work, and those five do nothing.

**Share tools with your agents** (`outside-tools`): lets your agent sessions on this computer (Claude Code, Codex, Grok Build, OpenCode or Antigravity) use its `list_standups` tool, once Lobby's own switch for that agent (Settings › Agents) is on too. Off until you switch it on in Settings › Microapps.

## Development

```bash
npm install
npm run build       # builds dist/
npm run typecheck
npm test            # build, then play standups through dist/host.js, and plan the next one, with a stand-in for Lobby
npm run check       # build, then validate dist/ with Lobby's CLI (--tools)
npm run e2e         # build, then the browser tests, with a real voice call between two tabs
node dev/preview.mjs   # the page in a browser at http://localhost:4397/page.html, with made-up people
node dev/shots.mjs     # retakes the Community pictures in screens/ from that preview
```
