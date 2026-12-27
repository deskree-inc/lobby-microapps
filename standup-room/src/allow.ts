// What Lobby has to allow before a call: the microphone, and connecting straight to the others. A Lobby from before
// the second was a switch of its own needs no yes for it, and refuses a request that names it at once, with no dialog;
// there the rest is asked for alone. A refusal that took longer is the person's own answer, and nothing more is asked.
export const DIRECT = 'peer-connections';
const NOBODY_ASKED_MS = 250;

export async function askForCall(request: (names: string[]) => Promise<boolean>, names: string[], clock = () => performance.now()): Promise<boolean> {
  const at = clock();
  if (await request([...names, DIRECT]).catch(() => false)) return true;
  return clock() - at < NOBODY_ASKED_MS ? request(names).catch(() => false) : false;
}
