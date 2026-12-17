// What changed between two reads that the person would want to hear about when they are not looking: a review newly
// asked of them, and checks that newly fail on a pull request of theirs. Pure, so the tests read it directly.
import type { Pr } from "./github";

type Read = { repos: Record<string, { at: number; prs: Pr[] }> };
export type News = { reviews: Pr[]; failing: Pr[] };

const key = (p: Pr) => `${p.repo}#${p.number}`;

// A repository read for the first time tells nothing: everything in it would look new.
export function whatsNew(before: Read, after: Read, repos: string[]): News {
  const reviews: Pr[] = [], failing: Pr[] = [];
  for (const repo of repos) {
    const was = before.repos[repo], now = after.repos[repo];
    if (!was || !was.at || !now || now.at <= was.at) continue;
    const old = new Map(was.prs.map((p) => [key(p), p]));
    for (const p of now.prs) {
      const o = old.get(key(p));
      if (p.asked && !p.mine && !p.draft && !o?.asked) reviews.push(p);
      if (p.mine && p.checks === "failing" && o?.checks !== "failing") failing.push(p);
    }
  }
  return { reviews, failing };
}

const cut = (s: string, n: number) => (s.length <= n ? s : s.slice(0, n - 1) + "…");
const many = (n: number, one: string, more: string) => `${n} ${n === 1 ? one : more}`;
const name = (p: Pr) => `${p.repo.split("/")[1]} #${p.number} ${p.title}`;

// One notification for all of it, in Lobby's limits: a title of at most 80 characters, a body of at most 240.
export function message(n: News): { title: string; body: string } | null {
  if (n.reviews.length === 0 && n.failing.length === 0) return null;
  const parts = [
    n.reviews.length ? `${many(n.reviews.length, "review", "reviews")} asked of you` : "",
    n.failing.length ? `checks failing on ${many(n.failing.length, "PR", "PRs")} of yours` : "",
  ].filter(Boolean).join(", ");
  const title = cut(parts[0].toUpperCase() + parts.slice(1), 80);
  const body = cut([...n.failing.map((p) => `Failing: ${name(p)}`), ...n.reviews.map((p) => `Review: ${name(p)}`)].join(" · "), 240);
  return { title, body };
}
