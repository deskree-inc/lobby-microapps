// A made-up decision for the tests and for the pictures in screens/: a school thinking about a four-day week, with every
// answer already given. Nothing here is built into dist/.
const FACES = ["dana", "omar", "ines", "kai", "ivo"];

const PEOPLE = [
  ["Money", "The school's budget, now and in three years.", -15, "I see small savings and one big unknown. I can't back this on hope.", "Heating and buses cost less with four days, but salaries stay the same. Until someone puts a number on it, the savings are a guess."],
  ["Law", "The hours and rules the school must keep.", -50, "Pupils must get a set number of hours a year. Five days into four doesn't fit yet.", "Drop a day and the hours have to go somewhere. Without a plan for them, the inspectors will stop this in the first term."],
  ["Teachers", "The people in front of the class.", 45, "A free day to plan lessons would keep good people here.", "Most of us plan at night and on Sundays. A quiet day would do more for us than a small raise."],
  ["Parents", "Families who work five days a week.", -75, "I work Fridays. Who looks after my kids?", "A day off for the school is a day of paid childcare for me. Not every family can carry that, and nobody has asked us yet."],
  ["Skeptic", "What everyone else is too hopeful about.", -60, "Everyone loves an idea until year two. Show me a school that kept it.", "Trials look good because everyone tries hard. I want to see what is left once the excitement has worn off."],
];
const FACTS = [
  ["Friday childcare is free", 3, {
    0: [-45, "Free childcare is lovely, and I have to pay for it. That eats the savings."],
    3: [105, "If Fridays are covered, I'm happy to try it."],
    4: [10, "That removes one complaint. Not the main one."],
  }],
  ["Test scores held steady at nearby schools", 4, {
    2: [15, "It matches what we expected. Rested classes learn better."],
    3: [30, "Good to know their results won't suffer."],
    4: [95, "Real results from schools like ours. I didn't expect to change my mind."],
  }],
  ["School days get 70 minutes longer", 1, {
    1: [85, "Longer days solve the hours problem. That was my main objection."],
    2: [-65, "Seventy more minutes a day? The youngest are done by two o'clock."],
    3: [-10, "Longer days help with pick-up, but my youngest will be tired."],
  }],
  ["Buses cost 18% less", 0, { 0: [70, "Now there is a real saving to point at. I'm in favor."] }],
  ["Two teachers leave if nothing changes", 2, {
    0: [35, "Replacing two teachers costs more than people think."],
    2: [30, "This is the part nobody wants to say out loud. People will go."],
    4: [15, "Fair. Doing nothing has a cost too."],
  }],
];

/** The table as Lobby keeps it, with none of its facts on it. */
export function school() {
  const seats = PEOPLE.map(([name, cares, base, say, why], i) => ({ id: `s${i}`, face: FACES[i], name, cares, in: true, base, say, why, talk: [] }));
  return {
    id: "school", created: 1, updated: 1, seats,
    question: "Should our school move to a four-day week?",
    details: "A primary school with 240 pupils and 14 teachers. The idea is to close on Fridays, starting next September.",
    facts: FACTS.map(([text, by, moves], k) => ({
      id: `e${k}`, text, by: `s${by}`, on: 0,
      moves: Object.fromEntries(seats.map((s, i) => [s.id, { shift: moves[i]?.[0] ?? 0, say: moves[i]?.[1] ?? "" }])),
    })),
  };
}

/** The state of a Round table that holds only this one. */
export const state = () => ({ current: "school", "t.school": school() });
