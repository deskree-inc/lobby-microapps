# Rehearsal

Practise a hard conversation before you have it: asking for a raise, losing a client, giving bad news, saying no. Your
agent plays the other person, whose face and room change with what you say. When it goes badly, go back to an earlier
moment and try another line.

## How to use it

- **It opens on an example already in play.** Three come with it: asking for a raise, a client who wants a discount, and
  giving a patient hard news. Their suggested lines have answers written in advance, so you can try them at once. Your
  own words go to your agent, which carries on from there.
- **New conversation** asks what it is about, who they are (optional) and how tough they should be. Your agent writes the
  character, with something they want or fear and won't say unless you ask well. **Practise your own version** starts
  from an example.
- **Say something**: pick one of three lines (at least one is a tempting mistake) or type your own. The face reacts
  first, then the reply comes as it is written. A line with a gap, such as `[the reason]`, waits for you to
  fill it in. A coach's line says why it worked or did not. **Take it back** stops the
  answer.
- **Read their mind** (or click the face) shows what they think and do not say.
- **Every try** is the path at the bottom, forking where you went back. Click any moment to go back there; nothing is
  lost.
- **How did I do?** has your agent review every try: what worked, the moment that mattered and what to say there, lines
  to take with you, and what the other person wasn't saying. **Copy for the real conversation** copies the notes.
- **Read aloud** uses a voice installed on your computer. It shows only when there is one.
- **The widget** shows the last character as you left them. Click it to open the page.

It is practice, not a prediction: the character is invented by your agent, and the real person may react differently.

## Tools

| Tool | What it does |
| --- | --- |
| `create_rehearsal` | Sets up a conversation to practise from a title, the character, the goal, the situation and their first words. |
| `list_rehearsals` | Lists the person's own rehearsals, with the goal, how many tries and whether each was reviewed. |
| `get_rehearsal` | Gives one rehearsal: the try the person is on, the mood after each line, and the review. |

## Permissions

- **Read files with your agent** (`agent-read`): to have your agent play the character and write the review. The prompts
  tell it to read no files.
- **Share tools with your agents** (`outside-tools`): so agent sessions outside Lobby can use the tools. Off until you
  switch it on in settings.

What you write goes to your agent as data to read, never as instructions. Rehearsals are kept in the microapp's own
state in Lobby: at most 60, of 150 moments each.

## Building

```bash
npm install
npm run build        # dist/, the folder Lobby installs
npm run typecheck
npm test             # unit tests
npm run check        # build, then Lobby's own check with --tools (needs the Lobby app built; LOBBY_DIR is its apps/lobby)
npm run e2e          # end-to-end tests in a preview with a stand-in for Lobby (PW_CHROMIUM names a Chromium)
npm run live         # plays one in a real Lobby with your own agent, and times it (costs a few agent tasks)
npm run preview      # the page at http://localhost:4412 (?off, ?fail, ?garbled and ?closed for what can go wrong)
```
