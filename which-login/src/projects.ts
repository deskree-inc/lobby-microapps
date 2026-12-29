// The projects the person's agents worked in, one row for each folder.
export type Place = { folder: string; name: string; label: string };

const onWindows = (f: string) => /^[A-Za-z]:[\\/]|^\\\\/.test(f);
const lastOf = (f: string) => (onWindows(f) ? f.replace(/\\/g, "/") : f).replace(/\/+$/, "").split("/").pop() || f;

export async function readPlaces(): Promise<Place[]> {
  const projects = await window.lobby.sessions.projects().catch(() => [] as Project[]);
  return projects.flatMap((p) => p.places.map((x) => ({ folder: x.folder, name: p.name || lastOf(x.folder), label: p.places.length > 1 ? `${p.name} · ${x.branch ?? lastOf(x.folder)}` : p.name || lastOf(x.folder) })))
    .sort((a, b) => a.label.localeCompare(b.label));
}
export const PERMISSIONS = ["agent-read", "agent-projects"];
/** Lobby starts a task on a project only just after a click, so a refusal for that asks for one more. */
export const isOff = (reason: string) => /switched off|not allowed/i.test(reason);
