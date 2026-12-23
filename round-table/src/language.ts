// Which language a text is in, from its script or its smallest words. An agent may lean to the language it knows its
// person by, whatever the question is written in, so the app names the language in every request and checks the
// answer. It says nothing when it is not sure.
const WORDS: Record<string, string> = {
  English: "the of and to is are should we our it in for with that this would i my be have not can on if they what at do from but more take will",
  Spanish: "el la los las de del y que en un una por para con no es son debo deberíamos debería nuestro nuestra mi si se lo como más pero al sus hay está sin quien",
  Portuguese: "o os as do da dos das e em um uma por para com não é são devo devemos deveríamos nosso nossa meu minha se mais mas ao há está sem quem você",
  French: "le la les des du de et en un une pour avec ne pas est sont dois devrions devrait notre nos mon ma si se plus mais au aux il y sans qui nous je ce",
  German: "der die das und ist sind ein eine für mit nicht soll sollten wir unser unsere mein ich in zu den dem von auf wenn aber mehr es ohne wer sie",
  Italian: "il lo la gli le di del della e che in un una per con non è sono dovrei dovremmo nostro nostra mio mia se si più ma al ci senza chi",
  Dutch: "de het een en is zijn van voor met niet moet moeten we wij ons onze mijn ik in te op als maar meer zonder wie er dat",
};
const SETS = Object.entries(WORDS).map(([name, words]) => ({ name, words: new Set(words.split(" ")) }));

export function languageOf(text: string): string | undefined {
  if (/[\u3040-\u30ff]/.test(text)) return "Japanese";
  if (/[\uac00-\ud7af]/.test(text)) return "Korean";
  const words = text.toLowerCase().match(/\p{L}+/gu) ?? [];
  const [a, b] = SETS.map((s) => ({ name: s.name, n: words.filter((w) => s.words.has(w)).length })).sort((x, y) => y.n - x.n);
  return a.n >= 2 && a.n > b.n ? a.name : undefined;
}
/** The language a decision is asked in: its question's, or its details' when the question is too short to tell. */
export const languageFor = (question: string, details: string) => languageOf(question) ?? languageOf(details);
/** Whether an answer is clearly in some other language. */
export function strays(answer: string, wanted: string | undefined): boolean {
  const got = wanted && languageOf(answer);
  return !!got && got !== wanted;
}
