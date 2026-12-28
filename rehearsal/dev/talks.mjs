// Three made-up rehearsals for the tests and for the pictures in screens/, with every line already answered. Nothing here
// is built into dist/.
const s = (label, line, shift, feeling, reply, thought, coach) => ({ label, line, shift, feeling, reply, thought, coach });

const TALKS = [
  {
    id: "raise", title: "Ask for a raise", name: "Dana", role: "your manager", goal: "Leave with a date and a number",
    situation: "I want to ask my manager Dana for a raise. I ran the Lisbon project alone and it shipped two weeks early. Dana is fair but busy, and avoids promises about money.",
    secret: "Dana has a small budget left this quarter and wants to use it on someone they can defend to finance, but nobody has given them the argument.",
    look: { skin: 3, hair: 1, cut: "bob", top: 0, beard: false, glasses: false }, mood: -0.15, feeling: "calm",
    opener: "You wanted to talk? I have about ten minutes before the budget call.", thought: "Please let this not be a resignation.",
    turns: [
      [
        s("Lead with proof", "I took on the Lisbon project alone, and it shipped two weeks early. I'd like my pay to match that.", 0.35, "warm", "You did. I noticed that, and so did my boss. What did you have in mind?", "Good. That's something I can repeat upstairs.", "A concrete result gave Dana something to repeat to others."),
        s("Share the feeling", "I feel like I'm not paid enough for what I do.", -0.2, "doubtful", "I think a lot of us feel that way this year, honestly.", "I hear this every week. What am I meant to do with it?", "“I feel” is easy to agree with and easy to set aside."),
        s("Apply pressure", "I have another offer, so I need an answer.", -0.5, "annoyed", "I see. Then I suppose you should think about which one you want.", "So you've already half left.", "A threat this early makes it about loyalty, not your work."),
      ],
      [
        s("Name a number", "Based on what similar roles pay, 12% more. I can show you where that comes from.", 0.3, "surprised", "Twelve is a lot in one step. But send me the comparison, I can work with that.", "Bold. If the numbers hold, I can argue for ten.", "A number with a source moves the talk from “if” to “how much”."),
        s("Leave it to Dana", "Whatever you think is fair.", -0.15, "calm", "Well, the standard rise is three percent. We could do that in spring.", "Easy. Three percent it is.", "With no number from you, the standard one fills the gap."),
        s("Ask a question", "What would you need to see to say yes?", 0.25, "calm", "Good question. I'd need to show finance that losing you costs more than this does.", "Finally someone asks what I'm up against.", "You now know the real obstacle, and it isn't Dana."),
      ],
      [
        s("Fix the next step", "Can we agree to decide by 15 January? I'll send you one page tomorrow.", 0.35, "warm", "Yes. Send it tomorrow and I'll put it in front of finance this week.", "One page I can forward. That I can do.", "A date and a small job for you make it hard to forget."),
        s("Close politely", "Okay, thanks for listening.", -0.1, "calm", "Of course. Let's come back to it sometime.", "That was easier than I feared.", "“Sometime” usually means never. Ask for a date."),
        s("Offer another route", "If the money is stuck, could we start with the title?", 0.2, "warm", "The title I can approve myself. Let's do that now and the money in the new budget.", "Oh, that one I don't need anyone for.", "A second option gave Dana something to say yes to today."),
      ],
    ],
    ends: ["You got a date, and Dana is on your side.", "Not a no, but nothing is fixed. Go back and push for a date.", "Dana has closed up. Go back to the first turn that went cold."],
  },
  {
    id: "discount", title: "A client wants a discount", name: "Omar", role: "your biggest client", goal: "Keep the client without cutting your price",
    situation: "Omar, my biggest client, wants 25% off to renew the contract. I can't afford to work for that, and I can't afford to lose the client.",
    secret: "Omar's whole budget was cut by a fifth and Omar has to show savings on every supplier, but would hate to start over with someone new.",
    look: { skin: 2, hair: 2, cut: "short", top: 1, beard: true, glasses: false }, mood: -0.3, feeling: "doubtful",
    opener: "I'll be direct. We like the work, but I need 25% off to renew.", thought: "I don't enjoy this. Let's get it over with.",
    turns: [
      [
        s("Ask why", "Thanks for being direct. What changed on your side?", 0.35, "worried", "Our whole budget got cut by a fifth. Every supplier is having this chat.", "You're the first one to ask.", "It was never about your work. Now you can solve the real problem."),
        s("Meet halfway", "I can do 10% off.", -0.1, "doubtful", "Good start. Can you find a bit more?", "That was quick. There must be more in there.", "You paid before learning anything, so the asking goes on."),
        s("Stand firm", "Our price is our price.", -0.35, "annoyed", "Then I may need to look around.", "I didn't want to say that, but what's left?", "Firm is fine, but it left Omar with nowhere to go."),
      ],
      [
        s("Trade the scope", "Then let's fit the budget by doing less. Which part matters least to you?", 0.4, "surprised", "Honestly? The monthly report. Nobody reads it.", "I get my saving and keep the good part.", "The price per hour stays and the bill gets smaller."),
        s("Trade for time", "If you sign for two years, I can hold today's price.", 0.2, "calm", "Two years is long, but a fixed price would help me upstairs.", "No increase for two years. I can sell that as a saving.", "You gave something, and you got something back."),
        s("Remind them", "We've always been good to you.", -0.2, "doubtful", "You have. It doesn't change my spreadsheet.", "True, and useless to me.", "The past doesn't help Omar defend the cost."),
      ],
      [
        s("Make it easy", "I'll send both versions today. You pick, and we start on the first.", 0.35, "warm", "Perfect. Send them over and I'll sign one this week.", "One less thing on my list.", "Two good choices beat a yes or no."),
        s("Buy time", "Let me think about it and come back to you.", -0.1, "calm", "Sure, but I need this settled by Friday.", "I'd better line up someone else, just in case.", "Fine if you must, though the energy drops."),
        s("Ask for something back", "Can you put in a word for us with your other teams?", 0.15, "calm", "If the smaller version works, gladly.", "Fair. It costs me nothing.", "A saving for Omar became new work for you."),
      ],
    ],
    ends: ["Omar stays, and your price held.", "Omar might stay. Go back and give a clearer choice.", "Omar is shopping around. Go back and ask what changed first."],
  },
  {
    id: "news", title: "Give a patient hard news", name: "Inês", role: "your patient", goal: "Be clear, and let Inês feel heard",
    situation: "I'm a doctor and I have to tell my patient Inês that the biopsy shows breast cancer. It was found early. Inês came alone and has two children.",
    secret: "Inês already suspects it and is less afraid of the treatment than of telling the children.",
    look: { skin: 4, hair: 0, cut: "bun", top: 2, beard: false, glasses: false }, mood: -0.05, feeling: "worried",
    opener: "So, doctor. Did the results come back?", thought: "You're not smiling. Why aren't you smiling?",
    turns: [
      [
        s("Warn, then ask", "They did, and I'm afraid it isn't the news we hoped for. Is now okay to go through it?", 0.25, "worried", "Okay. Yes. Please just tell me.", "I knew it. Breathe.", "A short warning gives someone a moment to brace."),
        s("Give the facts", "The biopsy shows a grade two ductal carcinoma.", -0.45, "surprised", "I don't know what that means. Is that cancer?", "Why won't you say the word?", "Accurate, but the words hid the meaning."),
        s("Reassure first", "Don't worry, these things are very treatable.", -0.25, "worried", "Treatable? So something is wrong?", "What are you not telling me?", "Comfort before the news sounds like something is being hidden."),
      ],
      [
        s("Say it, then pause", "It is cancer. We found it early. I'll stop there for a moment.", 0.25, "sad", "Early. Okay. I need a second.", "Early. Hold on to early.", "Plain words and then silence. The pause is the kindest part."),
        s("Go to the plan", "Let me walk you through the treatment plan.", -0.25, "worried", "Sorry, I stopped listening. Can you say that again?", "Your mouth is moving and I hear nothing.", "Few people can take in a plan just after the news."),
        s("Ask what they fear", "What are you most worried about right now?", 0.3, "sad", "My kids. I have to tell my kids.", "Someone asked. I can say it out loud.", "Now you know what matters most, and it isn't the treatment."),
      ],
      [
        s("Next step, not alone", "We'll go one step at a time. Who could be with you when we talk on Thursday?", 0.35, "warm", "My sister. Thursday is good. Thank you for not rushing.", "Thursday. One thing at a time. I can do Thursday.", "One date, one person, one step."),
        s("Hand over information", "Here is a leaflet with everything in it.", -0.2, "sad", "Right. Okay.", "So that's it. I'm on my own with a leaflet.", "Useful later. Right now it ends the conversation."),
        s("Leave a door open", "You can call this number with any question, even a small one.", 0.25, "calm", "I'll have a hundred by tonight. Thank you.", "I'm allowed to not understand yet.", "Permission for small questions keeps people from worrying alone."),
      ],
    ],
    ends: ["Inês knows what's next and doesn't feel alone.", "Inês understood some of it. Go back and leave more room.", "Inês left confused. Go back and use plainer words."],
  },
];

const options = (p, turn) => (p.turns[turn] ?? []).map(({ label, line }) => ({ label, line }));
/** A rehearsal as Lobby keeps it. tries: which line was said at each turn, one list for each try; the last is the one on show. */
function scene(p, tries) {
  const { opener, thought, turns, ends, mood, feeling, ...rest } = p;
  const s = { ...rest, toughness: "realistic", lang: "en", review: null, changed: 1, at: 0,
    moments: [{ id: 0, parent: -1, label: "", line: "", reply: opener, thought, coach: "Pick a line, or say it your way.", mood, feeling, options: options(p, 0), over: false }] };
  for (const path of tries) {
    s.at = 0;
    path.forEach((pick, turn) => {
      const { shift, ...l } = turns[turn][pick], from = s.moments.find((m) => m.id === s.at), been = s.moments.find((m) => m.parent === s.at && m.line === l.line);
      if (!been) {
        const at = Math.max(-1, Math.min(1, from.mood + shift)), last = turn === turns.length - 1;
        s.moments.push({ id: s.moments.length, parent: s.at, ...l, coach: last ? `${l.coach} ${ends[at > 0.45 ? 0 : at > -0.1 ? 1 : 2]}` : l.coach, mood: at, options: options(p, turn + 1), over: false });
      }
      s.at = (been ?? s.moments.at(-1)).id;
    });
  }
  return s;
}
const START = [[1, 1], [0]];
export const raise = (tries = START) => scene(TALKS[0], tries);
export const discount = (tries = START) => scene(TALKS[1], tries);
export const news = (tries = START) => scene(TALKS[2], tries);
/** The state of a Rehearsal that holds these, the first of them on show. */
export const state = (...scenes) => ({ last: scenes[0]?.id, ...Object.fromEntries(scenes.map((s, i) => [`scene.${s.id}`, { ...s, changed: 9 - i }])) });
