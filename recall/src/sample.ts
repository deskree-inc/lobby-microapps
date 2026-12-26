// The example a new person can try before adding notes: a page of made-up class notes on memory, and questions from it.
import { addDays, type Question, type StudySet } from "./sets";

const NOTES = "How memory works, week 2";
const q = (id: string, text: string, right: string, wrong: [string, string, string], why: string, before: string, quote: string, after: string, step: number | null = null, dueIn = 0, misses = 0, seen = 0) =>
  ({ id, text, right, wrong, why, before, quote, after, step, dueIn, misses, seen });

const ALL = [
  q("s1", "You read a chapter twice and it feels familiar. Why is that a poor sign that you know it?",
    "Recognising a page is easier than recalling it alone", ["Reading twice wipes out the first reading", "Familiar things are forgotten faster", "Only things read aloud are stored"],
    "Familiarity comes from seeing the text again. An exam takes the text away.",
    "Rereading feels good because the page looks familiar.", "Recognising something is much easier than recalling it with the page closed,", "so the feeling is misleading.", 1, 0, 1, 2),
  q("s2", "What is the testing effect?",
    "Recalling something strengthens the memory of it", ["Being tested makes people study for longer", "Easy tests give better marks than hard ones", "A test shows the teacher what to repeat"],
    "The act of pulling an answer out of memory is itself what helps, even with no mark given.",
    "", "Testing effect: pulling an answer out of memory strengthens that memory,", "more than reading the same answer again.", 2, 0, 0, 2),
  q("s3", "You have four hours to study for a test in two weeks. Which plan fits the spacing effect?",
    "One hour on four different days", ["Four hours the night before", "Four hours today, then rest", "Two hours tonight and two tomorrow morning"],
    "The hours are the same. The gaps between them do the work.",
    "Spacing effect:", "the same study time works better spread over several days than packed into one.", "Cramming can pass tomorrow's test but fades quickly."),
  q("s4", "Who first plotted a forgetting curve, by learning lists of nonsense syllables himself?",
    "Hermann Ebbinghaus", ["Ivan Pavlov", "Jean Piaget", "Frederic Bartlett"],
    "Bartlett studied memory too, but with stories and other people.",
    "", "Ebbinghaus (1885) learned lists of nonsense syllables and tested himself", "after minutes, hours and days. Most forgetting came early, then the curve flattened.", 3, 9, 0, 3),
  q("s5", "Why mix two kinds of maths problem in one practice, rather than finish one kind first?",
    "You also practise choosing the right method", ["Each problem takes less time", "Fewer problems are needed overall", "It keeps the difficulty the same"],
    "In a block, the method is given away by the problem before it.",
    "Interleaving: mixing kinds of problem feels harder,", "but it makes you practise picking the method, not only using it.", "", 0, 1, 1, 1),
  q("s6", "Which is an example of elaboration?",
    "Asking yourself why a fact is true", ["Copying the notes out neatly", "Underlining each new term", "Reading the summary once more"],
    "Elaboration ties the new fact to something you already know. The others only repeat it.",
    "Elaboration = connect new things to what you know already,", "for example by asking yourself why a fact is true", "or making up your own example."),
  q("s7", "Roughly how many separate items can most adults hold in working memory at once?",
    "About four", ["About one", "About fifteen", "There is no limit"],
    "The older figure of seven, give or take two, counted items that people could group together.",
    "Working memory is small.", "Newer studies put it at about four items,", "fewer than the famous seven plus or minus two (Miller, 1956).", 4, 21, 0, 4),
];

export const isSample = (id: string) => id === "sample";
/** The example as it stands for someone who tried it for a few days, so there is something due. */
export function sampleSet(today: string): StudySet {
  const qs: Question[] = ALL.map((x) => ({ id: x.id, q: x.text, right: x.right, wrong: x.wrong, why: x.why, quote: x.quote, around: [x.before && `${x.before} `, x.after && ` ${x.after}`], from: NOTES, step: x.step, due: x.step === null ? null : addDays(today, x.dueIn), misses: x.misses, seen: x.seen }));
  return { id: "sample", name: "Example: how memory works", color: 0, made: 0, files: [], doubts: [], qs, sample: true };
}
