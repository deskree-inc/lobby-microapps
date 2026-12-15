// The three settings pages of a Sphere:
//   Settings   your Oby's settings in this Sphere, in the console's six tabs, then leaving the Sphere
//   Your Oby   how it looks, and how safe this computer is
//   Admin      the Sphere's own settings, its members and its invites; only an admin has it
// Each draws itself from the Sphere and, on a change, saves it through data.js and draws itself again, with the
// focus back on the control that had it.
import { set, RUNTIMES, MODELS, EFFORTS, MCP_SERVERS, claimAdmin, makeInvite, revokeInvite, rotateKey, security, notifyTest } from "./data.js";
import { rock as drawRock, STONES, SHAPES, COVERS, TOPS, LOOK_EYES, newSeed } from "./rock.js";
import { $, $$, el, icon, press, rockIn, group, line, under, tag, button, toggle, choice, pick, field, area, chips, some, command } from "./dom.js";

let sphere;
let redraw = () => {};
const at = (path) => path.split(".").reduce((o, k) => o?.[k], sphere);
async function put(path, value) {
  const key = document.activeElement?.dataset?.key;
  await set(sphere, path, value);
  redraw();
  window.dispatchEvent(new Event("obysphere:changed"));
  if (key) document.querySelector(`[data-key="${CSS.escape(key)}"]`)?.focus();
}
// A control bound to a setting, by its path.
const sw = (path, label) => toggle(path, !!at(path), (v) => put(path, v), label);
const seg = (path, options, label) => choice(path, options, at(path), (v) => put(path, v), label);
const sel = (path, options, label) => pick(path, options, at(path), (v) => put(path, v), label);
const num = (path, label, cls = "o-num") => field(path, at(path), (v) => put(path, Math.max(0, v)), { label, type: "number", cls });
const others = () => sphere.people.filter((p) => p.id !== "you");
const rock = (id) => { const p = sphere.people.find((q) => q.id === id); return rockIn(p.rock ?? p.color); };
const trusted = () => tag("Trusted Obys only");

// ── Settings ────────────────────────────────────────────────────────────────────────────────────────────────────

const TABS = [["runtimes", "Runtimes"], ["answers", "Answers"], ["access", "Who can ask"], ["github", "GitHub"], ["machine", "Permissions"], ["notify", "Notifications"]];
let tab = "runtimes";

// A group with something under its card, such as an Add button.
const after = (g, ...nodes) => { g.append(el("div", { class: "o-after" }, nodes)); return g; };

// Choose a folder in the computer's own folder dialog, which Lobby opens on the click (window.lobby.chooseFolder).
// Cancelling adds nothing. Outside Lobby, as in a plain browser, the sample picks a made-up folder instead.
const SAMPLE_FOLDERS = ["~/code/rocco-api", "~/Documents/specs", "~/code/design-system", "~/Desktop/notes"];
async function chooseFolder(folders) {
  const path = window.lobby?.chooseFolder
    ? await window.lobby.chooseFolder()
    : SAMPLE_FOLDERS.find((f) => !folders.some((x) => x.path === f));
  if (path && !folders.some((f) => f.path === path)) put("mine.machine.folders", [...folders, { path, write: false }]);
}

// In a group marked even, every dropdown takes the width of the widest one.
function evenOut(within) {
  for (const g of $$(`${within} .o-even`)) {
    const selects = $$(".c-select", g);
    for (const x of selects) x.style.setProperty("width", "auto");
    const widest = Math.max(...selects.map((x) => x.getBoundingClientRect().width));
    for (const x of selects) x.style.setProperty("width", `${Math.ceil(widest)}px`);
  }
}

const even = (g) => { g.classList.add("o-even"); return g; };

export function drawSettings(s) {
  sphere = s;
  redraw = () => drawSettings(sphere);
  $("#settings-title").textContent = `Your settings for ${sphere.name}`;
  $("#set-tabs").replaceChildren(...TABS.map(([id, words]) =>
    el("button", { type: "button", class: `c-toggle${id === tab ? " on" : ""}`, role: "tab", "aria-selected": String(id === tab), "data-key": `tab:${id}`, text: words, on: { click: () => { tab = id; redraw(); } } })));
  $("#set-body").replaceChildren(...TAB[tab]().filter(Boolean));
  evenOut("#set-body");
  $("#admin-access").hidden = !!sphere.people.find((p) => p.id === "you")?.admin;
}

const ACCESS = [["decline", "Decline"], ["approve", "Ask me first"], ["answer", "Answer"], ["trust", "Trust"]];
const MINUTES = [[1, "Up to 1 min"], [2, "Up to 2 min"], [5, "Up to 5 min"], [10, "Up to 10 min"], [20, "Up to 20 min"], [30, "Up to 30 min"], [60, "Up to 1 hour"], [120, "Up to 2 hours"]];
const WHEN = [["either", "Either"], ["yes", "Yes"], ["no", "No"]];
const WAYS = [["never", "Never"], ["approve", "Ask me first"], ["own", "On its own"]];
const SENDS = [["summary", "Summary"], ["full", "Full text"]];
const SENDS_SUB = { summary: "Who and what kind, never the words.", full: "Includes the words, up to 600 characters." };
const runtimeName = (id) => RUNTIMES.find((r) => r.id === id).name;

// Runtime, model, effort and time limit, for the default or for one exception. `bind(name)` gives a setting's value
// and the way to change it.
const bySetting = (base) => (k) => [at(`${base}.${k}`), (v) => put(`${base}.${k}`, v)];
function answersWith(bind, key) {
  const [runtime] = bind("runtime");
  const models = MODELS[runtime], efforts = EFFORTS[runtime];
  const choose = (k, options, label) => pick(`${key}.${k}`, options, ...bind(k), label);
  const none = el("span", { class: "o-val", text: `${runtimeName(runtime)} has none.` });
  return [
    line("Runtime", null, choose("runtime", RUNTIMES.map((r) => [r.id, r.name]), "Runtime")),
    line("Model", null, models.length ? choose("model", [["", "Default"], ...models], "Model") : none),
    line("Effort", null, efforts.length ? choose("effort", [["", "Model's default"], ...efforts], "Effort") : none.cloneNode(true)),
    line("Time limit", null, pick(`${key}.minutes`, MINUTES, bind("minutes")[0], (v) => bind("minutes")[1](Number(v)), "Time limit")),
  ];
}

const TAB = {
  // As Lobby's Agents rows: a tile, the name with its status 16px after it, one line, and one button.
  runtimes: () => [group("On this computer", null, RUNTIMES.map((r) => {
    const status = r.ok ? el("span", { class: "o-status on o-name-status" }, el("span", { class: "c-dot" }), "Signed in") : null;
    const plan = r.state.split(" · ")[1];
    const detail = r.ok ? [r.version, plan && `${plan} plan`].filter(Boolean).join(" · ")
      : `${r.version ? "Not signed in" : "Not installed"}${r.command ? `. In Terminal: ${r.command}` : "."}`;
    return el("div", { class: "x-set" },
      el("span", { class: "o-logo", text: { claude: "CC", codex: "CX", cursor: "CU" }[r.id] }),
      el("div", { class: "grow" }, el("div", { class: "l" }, r.name, status), el("div", { class: "d", text: detail })),
      r.command && button("Copy command", () => navigator.clipboard?.writeText(r.command).catch(() => undefined), "o-act"));
  }))],

  answers: () => {
    const list = at("mine.answers.exceptions");
    const unable = at("mine.answers.unable.then");
    const move = (i, by) => { const next = [...list]; [next[i], next[i + by]] = [next[i + by], next[i]]; put("mine.answers.exceptions", next); };
    return [
      even(group("By default, your Oby answers with", null, answersWith(bySetting("mine.answers"), "mine.answers"))),
      el("section", { class: "o-group" },
        el("div", { class: "c-sh normal", text: "Exceptions" }),
        list.length === 0 && el("p", { class: "o-sub", text: "Use another model for some asks, like code reviews." }),
        list.length > 0 && el("div", { class: "x-setlist" }, list.map((x, i) => el("div", { class: "x-set is-link", tabindex: "0", "data-key": `exception:${i}`, on: press((e) => { if (!e.target.closest("button")) openException(i); }) },
          el("div", { class: "grow" }, el("div", { class: "l", text: x.name || "Unnamed exception" }), x.added && el("div", { class: "d", text: `Added ${addedOn(x.added)}` })),
          list.length > 1 && el("div", { class: "acts o-order" },
            el("button", { type: "button", class: "c-ibtn", "aria-label": "Move up", disabled: i === 0, on: { click: () => move(i, -1) } }, icon("arrow-up")),
            el("button", { type: "button", class: "c-ibtn", "aria-label": "Move down", disabled: i === list.length - 1, on: { click: () => move(i, 1) } }, icon("arrow-down"))),
          icon("chev", "chev")))),
        el("div", { class: "o-after" }, button("Add an exception", () => openException(-1)))),
      group("When your runtime can't answer", null,
        line("The ask", null, sel("mine.answers.unable.then", [["hold", "Waits for it"], ["other", "Goes to another runtime"], ["decline", "Is declined"]], "The ask")),
        unable === "other" && line("Answer with", null, sel("mine.answers.unable.other", RUNTIMES.map((r) => [r.id, r.name]), "Answer with")),
        line("Give up after", null, num("mine.answers.unable.hours", "Give up after, in hours"), el("span", { class: "o-unit", text: "hours" })),
        line("Tell askers why", "Like “out of usage”.", sw("mine.answers.unable.tell", "Tell askers why")),
        line("Ask me when it can't answer alone", null, sw("mine.answers.unable.askMe", "Ask me when it can't answer alone"))),
    ];
  },

  access: () => {
    // Only the Obys you've set a level for are listed; every other Oby gets the level for Obys you haven't listed.
    const obys = at("mine.access.obys");
    const listed = others().filter((p) => obys[p.id]);
    const rest = others().filter((p) => !obys[p.id]);
    return [
      group("By default", null,
        line("Obys you haven't listed", null, sel("mine.access.unlisted", ACCESS, "Obys you haven't listed"))),
      el("section", { class: "o-group" },
        el("div", { class: "c-sh normal", text: "Obys you've listed" }),
        listed.length
          ? el("div", { class: "x-setlist" }, listed.map((p) => {
            const path = `mine.access.obys.${p.id}`;
            return el("div", { class: "x-set" }, rock(p.id),
              el("div", { class: "grow" }, el("div", { class: "l", text: `${p.name}'s Oby` }), el("div", { class: "d", text: `@${p.handle}${p.online ? "" : " · offline"}` })),
              pick(path, ACCESS, at(path), (v) => put(path, v), `${p.name}'s Oby`),
              el("button", { type: "button", class: "c-ibtn", "aria-label": `Remove ${p.name}'s Oby`, on: { click: () => put(path, undefined) } }, icon("x")));
          }))
          : el("p", { class: "o-sub", text: "None yet." }),
        rest.length > 0 && el("div", { class: "o-after" },
          pick("access:add", [["", "Add an Oby"], ...rest.map((p) => [p.id, `${p.name}'s Oby`])], "", (id) => id && put(`mine.access.obys.${id}`, at("mine.access.unlisted")), "Add an Oby"))),
      group("What your Oby can do", null,
        line("Take asks with files", null, sw("mine.access.files", "Take asks with files")),
        line("Send files back", null, sw("mine.access.sendFiles", "Send files back")),
        line("Ask other Obys while answering", null, sw("mine.access.askOthers", "Ask other Obys while answering")),
        line("Take asks passed on by other Obys", "Asks relayed through another Oby.", sw("mine.access.passedOn", "Take asks passed on by other Obys"))),
      group("Limits and rules", null,
        under("Decline asks about", "Declined before any model sees them.", chips("mine.access.declineAbout", at("mine.access.declineAbout"), (v) => put("mine.access.declineAbout", v), { label: "Decline asks about", ph: "Add a word or phrase" })),
        line("Asks per Oby, per day", "0 for no limit.", num("mine.access.perOby", "Asks per Oby, per day")),
        line("Answers per day", "All Obys together. 0 for no limit.", num("mine.access.perDay", "Answers per day")),
        under("Your rules, in words", "Sent with every ask.", area("mine.access.rules", at("mine.access.rules"), (v) => put("mine.access.rules", v), { label: "Your rules, in words", ph: "Don't share anything about customers by name." }))),
    ];
  },

  github: () => {
    const on = at("mine.github.on");
    return [
      group("Account", null, line("Work on GitHub", `Signed in as @${at("mine.github.account")}.`, sw("mine.github.on", "Work on GitHub"))),
      on && group("Pull requests", null,
        line("Read pull requests", null, sw("mine.github.read", "Read pull requests")),
        line("Approve", "On its own: only for trusted Obys.", seg("mine.github.approve", WAYS, "Approve")),
        line("Request changes", null, seg("mine.github.changes", WAYS, "Request changes")),
        line("Comment", null, seg("mine.github.comment", WAYS, "Comment")),
        line("Merge", "Only the commit it read.", seg("mine.github.merge", WAYS.slice(0, 2), "Merge")),
        line("Sign what it posts", `Adds “— written by @${at("mine.github.account")}'s Oby”.`, sw("mine.github.sign", "Sign what it posts"))),
      on && group("Repositories and branches", null,
        under("Repositories", "Plus every repository in your folders.", chips("mine.github.repos", at("mine.github.repos"), (v) => put("mine.github.repos", v), { label: "Repositories", ph: "Add owner/name" })),
        under("Protected branches", "Your Oby never pushes to these.", chips("mine.github.protected", at("mine.github.protected"), (v) => put("mine.github.protected", v), { label: "Protected branches", ph: "Add a branch" }))),
    ];
  },

  machine: () => {
    const folders = at("mine.machine.folders");
    const shell = at("mine.machine.shell");
    return [
      after(group("Folders", null,
        folders.map((f, i) => el("div", { class: "x-set" },
          el("div", { class: "grow" }, el("div", { class: "l o-mono" }, f.path, i === 0 && tag("Starts here"))),
          choice(`folder:${i}`, [["read", "Read"], ["write", "Read and write"]], f.write ? "write" : "read", (v) => put(`mine.machine.folders.${i}.write`, v === "write"), f.path),
          el("button", { type: "button", class: "c-btn ghost", text: "Remove", disabled: folders.length < 2, on: { click: () => put("mine.machine.folders", folders.filter((_, j) => j !== i)) } })))),
        el("p", { class: "o-note", text: "Secrets like .env files and keys are never read. Only trusted Obys can write." }),
        button("Choose folder\u2026", () => chooseFolder(folders))),
      group("Commands", null,
        line("Shell", { off: null, read: "Only commands that read, like ls and git log.", any: "Trusted Obys only. Others get read-only." }[shell],
          seg("mine.machine.shell", [["off", "Off"], ["read", "Read-only"], ["any", "Any command"]], "Shell"))),
      group("Hidden files", null,
        under("Never read", "Secrets are already hidden.", chips("mine.machine.neverRead", at("mine.machine.neverRead"), (v) => put("mine.machine.neverRead", v), { label: "Never read", ph: "Add a file or folder name" }))),
      group("Web and tools", null,
        line("Open web pages", null, sw("mine.machine.web", "Open web pages")),
        line("Search the web", null, sw("mine.machine.search", "Search the web")),
        line(["Your Chrome", trusted()], "Signed in to your sites.", sw("mine.machine.chrome", "Your Chrome")),
        under(["Your MCP servers", trusted()], "From your Claude Code.", some("mine.machine.mcp", [...new Set([...MCP_SERVERS, ...at("mine.machine.mcp")])], at("mine.machine.mcp"), (v) => put("mine.machine.mcp", v)))),
    ];
  },

  notify: () => {
    const n = "mine.notify";
    // Test: one notification that way, through your saved settings; the button says how it went for 4 seconds.
    const test = (via) => {
      const b = button("Test", async () => {
        b.disabled = true; b.textContent = "Sending…";
        try { const r = await notifyTest(sphere, via); b.textContent = r.ok ? "Sent" : "Didn't send"; b.title = r.note; }
        catch (error) { b.textContent = "Didn't send"; b.title = error.message; }
        setTimeout(() => { b.disabled = false; b.textContent = "Test"; b.title = ""; }, 4000);
      }, "ghost");
      return b;
    };
    const hook = (key, label, ph) => {
      const value = at(`${n}.${key}`);
      return [
        el("div", { class: "x-set" },
          el("div", { class: "grow" }, el("div", { class: "l", text: label })),
          field(`${n}.${key}`, value, (v) => put(`${n}.${key}`, v.trim()), { label, ph, cls: "o-wide" }),
          value && button("Remove", () => put(`${n}.${key}`, ""), "ghost"), value && test(key)),
        value && line("Sends", SENDS_SUB[at(`${n}.${key}Sends`)], seg(`${n}.${key}Sends`, SENDS, `${label}: sends`)),
      ];
    };
    const quiet = at(`${n}.quiet`);
    return [
      group("Where to notify you", null,
        line("On this computer", null, test("desktop"), sw(`${n}.computer`, "On this computer")),
        line("In Lobby", null, test("console"), sw(`${n}.lobby`, "In Lobby")),
        line("In Claude Code", "Needs the Obysphere plugin.", test("claude"), sw(`${n}.claude`, "In Claude Code"))),
      group("Schedule", null,
        line("Quiet hours", "Only asks that need you get through.",
          quiet && field(`${n}.from`, at(`${n}.from`), (v) => put(`${n}.from`, v), { label: "From", type: "time", cls: "o-time-in" }),
          quiet && field(`${n}.to`, at(`${n}.to`), (v) => put(`${n}.to`, v), { label: "To", type: "time", cls: "o-time-in" }),
          sw(`${n}.quiet`, "Quiet hours"))),
      group("Phone and Slack", null, hook("phone", "Your phone", "https://ntfy.sh/your-topic"), hook("slack", "Slack", "https://hooks.slack.com/services/\u2026")),
        group("What to notify you about", null, [
          ["decide", "An ask waits for your decision"], ["asked", "An Oby asks yours"], ["direct", "Someone writes to you directly"],
          ["mention", "Someone @mentions you in a channel"], ["answered", "Your own ask is answered"], ["failed", "Your Oby couldn't answer"],
        ].map(([k, words]) => line(words, null, sw(`${n}.events.${k}`, words)))),
    ];
  },
};

// ── Admin access, in a dialog ──────────────────────────────────────────────────────────────────────────────
// The Sphere's admin key, typed once to make your Oby an admin, as the console's Admin access does. The key isn't
// kept: it goes to the Sphere once and the field is cleared.
const claim = el("dialog", { class: "c-modal o-dialog is-small", "aria-labelledby": "claim-title" });
document.body.append(claim);
let claimPressedOutside = false;
claim.addEventListener("mousedown", (e) => { claimPressedOutside = e.target === claim; });
claim.addEventListener("click", (e) => { if (e.target === claim && claimPressedOutside) claim.close(); });
claim.addEventListener("close", () => claim.replaceChildren());

function openClaim() {
  const key = el("input", { class: "c-input", type: "password", autocomplete: "one-time-code", spellcheck: "false", placeholder: "Admin key", "aria-label": "Admin key",
    on: { input: () => { go.disabled = !key.value.trim(); }, keydown: (e) => { if (e.key === "Enter" && key.value.trim()) make(); } } });
  const note = el("p", { class: "o-note", text: "The audit log records it. In Terminal: obysphere admin claim." });
  const make = async () => {
    const typed = key.value.trim();
    key.value = "";
    go.disabled = true;
    try {
      await claimAdmin(sphere, typed);
      claim.close();
      redraw();
    } catch (error) {
      note.textContent = error.message;
      note.classList.add("is-bad");
      key.focus();
    }
  };
  const go = button("Make my Oby an admin", make, "primary");
  go.disabled = true;
  claim.replaceChildren(
    el("div", { class: "o-dialog-head" },
      el("h3", { id: "claim-title", text: "Admin access" }),
      el("button", { type: "button", class: "c-ibtn", "aria-label": "Close", on: { click: () => claim.close() } }, icon("x"))),
    el("div", { class: "o-dialog-body" },
      el("p", { class: "o-claim-line", text: `Enter ${sphere.name}'s admin key once. It isn't stored.` }),
      el("div", { class: "o-claim-row" }, key, go),
      note));
  claim.showModal();
  key.focus();
}
document.addEventListener("click", (e) => { if (e.target.closest?.("#admin-access-open")) openClaim(); });

// ── An exception, in a dialog ───────────────────────────────────────────────────────────────────────────────────
// Adding or changing one happens on a copy; Save puts it in the list, Cancel and Esc leave the list as it was.

// The day an exception was added: "Dec 3", or "Dec 3, 2025" in another year.
const addedOn = (t) => new Date(t).toLocaleDateString(undefined, { month: "short", day: "numeric", ...(new Date(t).getFullYear() === new Date().getFullYear() ? {} : { year: "numeric" }) });

const BLANK = { name: "", about: "", from: [], files: "either", passed: "either", in: "", runtime: "claude", model: "", effort: "", minutes: 10 };

let draft = null, editing = -1; // the copy in the dialog, and its place in the list (-1: a new one)
let fromOpen = false;            // whether Is from's list is open

// Is from: a dropdown of the Sphere's other Obys, each with a checkbox. None ticked is any Oby. The list stays open
// while you tick, and closes on a click elsewhere or Esc.
function fromPicker() {
  const picked = draft.from;
  const nameOf = (id) => `${sphere.people.find((p) => p.id === id).name}'s Oby`;
  const words = !picked.length ? "Any Oby" : picked.length < 3 ? picked.map(nameOf).join(", ") : `${picked.length} Obys`;
  return el("div", { class: "o-pick" },
    el("button", { type: "button", class: `c-selector outline full${fromOpen ? " on" : ""}`, "aria-haspopup": "menu", "aria-expanded": String(fromOpen), "aria-label": "Is from", "data-key": "x.from",
      on: { click: (e) => { e.stopPropagation(); fromOpen = !fromOpen; drawDialog(); } } },
      el("span", { class: picked.length ? null : "o-faint", text: words }), icon("chev-down", "ic chev")),
    fromOpen && el("div", { class: "c-menu", role: "menu", "aria-label": "Is from", on: { click: (e) => e.stopPropagation() } },
      others().map((p) => {
        const on = picked.includes(p.id);
        return el("button", { type: "button", class: "mi", role: "menuitemcheckbox", "aria-checked": String(on), "data-key": `x.from:${p.id}`,
          on: { click: () => { draft.from = on ? picked.filter((id) => id !== p.id) : [...picked, p.id]; drawDialog(); } } },
          el("span", { class: `c-check${on ? " on" : ""}` }, icon("check")), rock(p.id), el("span", { class: "grow", text: `${p.name}'s Oby` }));
      })));
}
const dialog = el("dialog", { class: "c-modal o-dialog", "aria-labelledby": "exception-title" });
document.body.append(dialog);
// Esc and a click elsewhere close Is from's list first; Esc again closes the dialog.
dialog.addEventListener("cancel", (e) => { if (fromOpen) { e.preventDefault(); fromOpen = false; drawDialog(); } });
dialog.addEventListener("click", (e) => { if (fromOpen && !e.target.closest(".o-pick")) { fromOpen = false; drawDialog(); } });
dialog.addEventListener("close", () => { fromOpen = false; });
// A click outside the dialog, on the scrim, closes it, as Cancel does. Inside, every click lands on its parts.
let pressedOutside = false;
dialog.addEventListener("mousedown", (e) => { pressedOutside = e.target === dialog; });
dialog.addEventListener("click", (e) => { if (e.target === dialog && pressedOutside) dialog.close(); });

function openException(i) {
  editing = i;
  draft = structuredClone(i < 0 ? BLANK : at("mine.answers.exceptions")[i]);
  drawDialog();
  dialog.showModal();
  $('[data-key="x.name"]', dialog)?.focus();
}

function drawDialog() {
  const key = document.activeElement?.dataset?.key;
  const bind = (k) => [draft[k], (v) => { draft[k] = v; drawDialog(); }];
  const list = at("mine.answers.exceptions");
  const save = () => {
    put("mine.answers.exceptions", editing < 0 ? [...list, { ...draft, added: Date.now() }] : list.map((x, j) => (j === editing ? draft : x)));
    dialog.close();
  };
  // A field: its label on the left, its control on the right.
  const f = (label, control) => el("div", { class: "o-f" }, el("span", { class: "o-f-label", text: label }), el("div", { class: "o-f-control" }, control));
  const [runtime] = bind("runtime");
  const none = (what) => el("div", { class: "o-none-in", text: `${runtimeName(runtime)} has no ${what}.` });
  const scrolled = $(".o-dialog-body", dialog)?.scrollTop ?? 0;
  const body = el("div", { class: "o-dialog-body" },
    el("div", { class: "o-form" },
      f("Name", el("input", { class: "c-input", value: draft.name, placeholder: "Code reviews", "aria-label": "Name", "data-key": "x.name", on: { input: (e) => { draft.name = e.target.value; } } }))),
    el("div", { class: "c-sh normal", text: "When an ask" }),
    el("div", { class: "o-form" },
      f("Is about", el("input", { class: "c-input", value: draft.about, placeholder: "reviewing code or pull requests", "aria-label": "Is about", "data-key": "x.about",
        on: { input: (e) => { draft.about = e.target.value; }, change: () => drawDialog() } })),
      f("Is from", fromPicker()),
      f("Carries files", choice("x.files", WHEN, ...bind("files"), "Carries files")),
      f("Passed on by an Oby", choice("x.passed", WHEN, ...bind("passed"), "Passed on by an Oby")),
      f("In", pick("x.in", [["", "Any channel"], ...sphere.channels.map((c) => [c.id, `#${c.name}`])], ...bind("in"), "In"))),
    el("div", { class: "c-sh normal", text: "Answers with" }),
    el("div", { class: "o-form" },
      f("Runtime", pick("x.runtime", RUNTIMES.map((r) => [r.id, r.name]), ...bind("runtime"), "Runtime")),
      f("Model", MODELS[runtime].length ? pick("x.model", [["", "Default"], ...MODELS[runtime]], ...bind("model"), "Model") : none("models")),
      f("Effort", EFFORTS[runtime].length ? pick("x.effort", [["", "Model's default"], ...EFFORTS[runtime]], ...bind("effort"), "Effort") : none("effort levels")),
      f("Time limit", pick("x.minutes", MINUTES, draft.minutes, (v) => { draft.minutes = Number(v); drawDialog(); }, "Time limit"))));
  // The buttons stay at the foot; a line shows above them while fields are hidden beneath.
  const under = () => dialog.classList.toggle("is-under", body.scrollTop + body.clientHeight < body.scrollHeight - 1);
  body.addEventListener("scroll", under);
  dialog.replaceChildren(
    el("div", { class: "o-dialog-head" },
      el("h3", { id: "exception-title", text: editing < 0 ? "New exception" : "Edit exception" }),
      el("button", { type: "button", class: "c-ibtn", "aria-label": "Close", on: { click: () => dialog.close() } }, icon("x"))),
    body,
    el("div", { class: "o-dialog-foot" },
      el("div", { class: "actions" },
        editing >= 0 && button("Delete", () => { put("mine.answers.exceptions", list.filter((_, j) => j !== editing)); dialog.close(); }, "ghost danger"),
        el("span", { class: "grow" }),
        button("Cancel", () => dialog.close()),
        button("Save", save, "primary"))));
  body.scrollTop = scrolled;
  requestAnimationFrame(under);
  if (key) $(`[data-key="${CSS.escape(key)}"]`, dialog)?.focus();
}

// ── Your Oby ────────────────────────────────────────────────────────────────────────────────────────────────────

// The choices of a look, as the console offers them: [its name in the look, the words for it].
const LOOK = {
  stone: Object.entries(STONES).map(([id, st]) => [id, st.name]),
  shape: Object.entries(SHAPES).map(([id, sh]) => [id, sh.name]),
  cover: Object.entries(COVERS),
  top: Object.entries(TOPS),
  eyes: LOOK_EYES.map((e) => [e, { pill: "Usual", round: "Round", happy: "Happy", sleepy: "Sleepy" }[e]]),
};
const any = (list) => list[Math.floor(Math.random() * list.length)];
// Each part of a look that opens a dialog of tiles: its name, and how many tiles to a row.
const PARTS = { stone: ["Stone", 5], shape: ["Shape", 3], cover: ["Growing on it", 4], top: ["On top", 3], eyes: ["Eyes", 4] };
const wordOf = (key, value) => LOOK[key].find(([v]) => v === value)?.[1] ?? value;

// One part's dialog: a tile per choice, each your rock with that choice, yours marked. A click keeps it and closes
// the dialog; Esc, the close button or a click outside leaves the look as it was.
function lookDialog(look, key, keep) {
  const [name, cols] = PARTS[key];
  const box = el("dialog", { class: "c-modal o-dialog o-look-dialog", "aria-label": name });
  const end = () => { box.close(); box.remove(); };
  box.addEventListener("close", () => box.remove());
  // A press that began outside the dialog closes it; a drag from a tile out to the backdrop doesn't.
  let pressedOutside = false;
  box.addEventListener("mousedown", (e) => { pressedOutside = e.target === box; });
  box.addEventListener("click", (e) => { if (e.target === box && pressedOutside) end(); });
  const tiles = el("div", { class: "o-tiles", role: "radiogroup", "aria-label": name }, LOOK[key].map(([value, words]) => {
    const spec = { ...look, [key]: value, ...(key === "stone" && value !== look.stone ? { tone: 0 } : {}) };
    const on = look[key] === value;
    return el("button", { type: "button", class: `o-tile${on ? " on" : ""}`, role: "radio", "aria-checked": String(on), "data-key": `look:${key}:${value}`,
      on: { click: () => { end(); if (!on) keep(spec); } } }, drawRock(spec, { size: 64 }), el("span", { text: words }));
  }));
  tiles.style.setProperty("--cols", cols);
  box.append(
    el("div", { class: "o-dialog-head" }, el("h3", { text: name }), el("button", { type: "button", class: "c-ibtn", "aria-label": "Close", on: { click: end } }, icon("x"))),
    el("div", { class: "o-dialog-body" }, tiles));
  document.body.append(box);
  box.showModal();
  box.querySelector(".o-tile.on")?.focus();
}

// The console's security checks, in fewer words: [title, line, the Settings tab that changes it]. The console's
// own words stand for a check this list doesn't know. Names and counts are read back from its words.
const list = (xs) => xs.length > 1 ? `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}` : xs[0] ?? "";
const past = (text, mark) => text.includes(mark) ? text.slice(text.indexOf(mark) + mark.length) : "";
function checkWords({ id, level, title, detail }) {
  const ok = level === "ok";
  switch (id) {
    case "sealed": return ok ? ["Messages are sealed", "Only the people in this Sphere can read them."]
      : ["Messages aren't sealed", /trust/.test(detail) ? "The relay and its admins can read them, and could fake one from an Oby you trust." : "The relay and its admins can read them."];
    case "lockdown": return ["Lockdown is on", "Every ask waits for you until you lift it."];
    case "default": return {
      risk: ["Every Oby is trusted", "Any Oby gets everything you allow, without asking you.", "access"],
      warn: ["Unlisted Obys get answers", "From your folders, without asking you.", "access"],
    }[level] ?? [/declined/.test(title) ? "Unlisted Obys are declined" : "Unlisted Obys wait for you", /declined/.test(title) ? "Only Obys you list get answers." : "You decide each of their asks."];
    case "trusted": {
      const who = detail.split(" get")[0].split(", ");
      return [who.length === 1 ? `You trust ${who[0]}` : `You trust ${who.length} Obys`, `${list(who)} get everything you allow, without asking you.`, "access"];
    }
    case "write": return ["It can change your files", `In ${list(past(title, "files in ").split(", "))}, for trusted Obys.`, "machine"];
    case "shell": return ["It can run any command", "As you, for trusted Obys.", "machine"];
    case "web": return ["It can open web pages", "An answer could leak something private in a link it opens.", "machine"];
    case "browser": return ["It can use your Chrome", "Signed in as you, for trusted Obys.", "machine"];
    case "mcp": return ["It can use your MCP servers", `${list(past(title, ": ").split(", "))}, with your accounts.`, "machine"];
    case "reach": return ["Answers only read your folders", "Never .env files or keys."];
    case "runtimes": return [`${title.split(" answer")[0]} answer${/ and /.test(title) ? "" : "s"} for trusted Obys`, "They can read anything on your disk, secrets too.", "answers"];
    case "github": return ["It acts on GitHub on its own", "For trusted Obys: comments, reviews and approvals, without your click.", "github"];
    case "instruments": return ["Some commands run without asking", `${list(past(title, ": ").split(", "))}, for trusted Obys.`];
    case "secrets": {
      if (!ok) return [title.replace(/ in the folders your Oby reads$/, " in your folders"), detail];
      const n = Number(detail.match(/^(\d+) files? looked at/)?.[1] ?? 0);
      return ["No secrets in your folders", n ? `${/too many/.test(detail) ? "Checked the first" : "Checked"} ${n.toLocaleString("en-US")} files. Dependencies and binaries skipped.` : "Dependencies and binaries skipped."];
    }
    case "files": return ok ? ["Your profile is private", "Only you can open your token and keys."]
      : ["Your profile isn't private", "Other users on this Mac can read your token and keys."];
    case "ntfy": return ["Your phone topic is easy to guess", "Anyone who guesses it reads your notifications.", "notify"];
    case "notify-words": return ["Notifications carry the words", "ntfy and Slack see what you send.", "notify"];
    case "blocked": {
      const n = Number(title.match(/^\d+/)?.[0] ?? 1), who = past(detail, "from ").split(":")[0];
      return [`${n} blocked ask${n === 1 ? "" : "s"}`, `${who} asked for what you don't allow, in the last 30 days.`, "access"];
    }
    default: return [title, detail];
  }
}
let checksOpen = false; // the Checks list: closed to one line until asked

// A yes-or-no in Lobby's small dialog; resolves true on yes.
function confirmBox(title, words, yes, danger = false) {
  return new Promise((done) => {
    const box = el("dialog", { class: "c-modal o-dialog is-small", "aria-label": title });
    const end = (answer) => { box.close(); box.remove(); done(answer); };
    box.addEventListener("cancel", (e) => { e.preventDefault(); end(false); });
    box.append(
      el("div", { class: "o-dialog-head" }, el("h3", { text: title }), el("button", { type: "button", class: "c-ibtn", "aria-label": "Close", on: { click: () => end(false) } }, icon("x"))),
      el("div", { class: "o-dialog-body" }, el("p", { class: "o-claim-line", text: words })),
      el("div", { class: "o-dialog-foot" }, el("div", { class: "actions" }, el("span", { class: "grow" }), button("Cancel", () => end(false)), button(yes, () => end(true), danger ? "danger solid" : "primary"))));
    document.body.append(box);
    box.showModal();
  });
}

export function drawYou(s) {
  sphere = s;
  redraw = () => drawYou(sphere);
  const look = sphere.you.look;
  const locked = at("you.security.locked");
  // A change to the look saves the whole look at once, as the console does; a new stone starts at its first tone.
  const change = (part) => put("you.look", { ...look, ...part });
  const stone = STONES[look.stone], tone = stone.tones[look.tone] ?? stone.tones[0];
  // A part of the look: what you have, as a small rock and its name; a click opens its dialog of tiles.
  const part = (key) => line(PARTS[key][0], null,
    el("button", { type: "button", class: "c-selector outline o-pick", "aria-haspopup": "dialog", "aria-label": `${PARTS[key][0]}: ${wordOf(key, look[key])}`, "data-key": `you.look.${key}`,
      on: { click: () => lookDialog(look, key, (spec) => put("you.look", spec)) } },
      drawRock(look, { size: 24 }), el("span", { text: wordOf(key, look[key]) }), icon("chev", "ic chev")));
  // Security: each action says how it went under the group.
  const note = el("p", { class: "o-note o-sec-note", hidden: true });
  const act = async (what, done) => {
    try { await security(sphere, what); redraw(); } catch (error) { note.hidden = false; note.textContent = error.message; note.classList.add("is-bad"); return; }
    const n = $(".o-sec-note"); if (n) { n.hidden = false; n.textContent = done; }
  };
  $("#you-title").textContent = "Your Oby";
  $("#you-body").replaceChildren(
    group("Look", null,
      el("div", { class: "x-set o-hero" }, el("div", { class: "o-stage" }, drawRock(look, { full: true })),
        el("div", { class: "grow" }, el("div", { class: "l", text: sphere.you.name }), el("div", { class: "d", text: `@${sphere.you.handle}` }),
          el("div", { class: "o-fact" }, el("b", { text: `${stone.name}, ${tone.n.toLowerCase()}` }), `: ${stone.fact.toLowerCase()}.`)),
        button("Reroll", () => {
          const pick = any(LOOK.stone)[0];
          change({ stone: pick, tone: Math.floor(Math.random() * STONES[pick].tones.length), shape: any(LOOK.shape)[0], cover: any(LOOK.cover)[0], top: any(LOOK.top)[0], seed: newSeed() });
        })),
      part("stone"),
      line("Tone", null, el("span", { class: "o-tone-name", text: tone.n }), el("div", { class: "o-swatches", role: "radiogroup", "aria-label": "Tone" }, stone.tones.map((t, i) => {
        const b = el("button", { type: "button", class: `o-swatch${look.tone === i ? " on" : ""}`, role: "radio", "aria-checked": String(look.tone === i), "aria-label": t.n, title: t.n, "data-key": `tone:${i}`, on: { click: () => change({ tone: i }) } });
        b.style.setProperty("--c", t.g ?? t.c);
        return b;
      }))),
      part("shape"), part("cover"), part("top"), part("eyes")),
    checksGroup(act),
    after(group("Security", null,
      line("Token", "Replace the token your Oby signs in with.", button("New token…", async () => {
        if (await confirmBox("A new token for your Oby?", "The old one stops working at once. Your Oby, its console and Claude Code on this computer pick up the new one by themselves.", "New token")) act("token", "Your Oby has a new token.");
      })),
      line("Lockdown", locked ? "On. Every ask waits for you until you lift it." : "If something looks wrong: every ask waits for you until you lift it.",
        button(locked ? "Lift lockdown" : "Lock down", () => act(locked ? "unlock" : "lock", locked ? "Lockdown lifted." : "Locked down."), locked ? "" : "danger"))),
      note),
    group("Fingerprint", null,
      line(el("span", { class: "o-mono", text: sphere.you.fingerprint }), "Read it out on a call, so others can be sure it's you.")),
  );
}

// Checks: a line that counts them, outside the card, with Show all; opened, the card lists each, with a way to the
// setting behind it, and Check again.
function checksGroup(act) {
  const checks = at("you.security.checks");
  const count = (level) => checks.filter((c) => c.level === level).length;
  const risks = count("risk"), looks = checks.length - risks - count("ok"), fine = count("ok");
  const worst = risks ? "risk" : looks ? "warn" : "ok";
  const mark = (level) => level === "ok" ? icon("check", "ic o-ok")
    : el("span", { class: `c-dot o-sec-dot is-${level}`, role: "img", "aria-label": level === "risk" ? "Risk" : "Worth a look" });
  const head = [risks && `${risks} risk${risks === 1 ? "" : "s"}`, looks && `${looks} worth a look`].filter(Boolean).join(", ") || "All fine";
  const summary = el("div", { class: "o-sum" }, mark(worst),
    el("span", { class: "o-sum-t" }, head, fine > 0 && el("span", { class: "o-sum-d", text: ` · ${fine} fine` })), el("span", { class: "grow" }),
    el("button", { type: "button", class: "o-more", "aria-expanded": String(checksOpen), ...(checksOpen ? { "aria-controls": "checks-list" } : {}), "data-key": "checks", on: { click: () => { checksOpen = !checksOpen; redraw(); } } },
      el("span", { text: checksOpen ? "Hide" : `Show all ${checks.length}` }), icon("chev-down", "ic")));
  const rows = checksOpen ? checks.map((c) => {
    const [title, words, where] = checkWords(c);
    return el("div", { class: "x-set o-check" }, mark(c.level),
      el("div", { class: "grow" }, el("div", { class: "l", text: title }), words && el("div", { class: "d", text: words })),
      where && button("Change", () => { tab = where; window.dispatchEvent(new CustomEvent("obysphere:go", { detail: "settings" })); }, "ghost"));
  }) : [];
  return el("section", { class: "o-group" }, el("div", { class: "c-sh normal", text: "Checks" }), summary,
    checksOpen && el("div", { class: "x-setlist", id: "checks-list" }, rows),
    checksOpen && el("div", { class: "o-after" }, button("Check again", () => act("check", "Checked just now."))));
}

// ── Admin ───────────────────────────────────────────────────────────────────────────────────────────────────────

let memberMenu = null; // the member whose menu is open
const ADMIN_TABS = [["general", "General"], ["members", "Members"], ["invites", "Invites"], ["limits", "Limits"]];
let adminTab = "general";
let inviteNote = "", inviteAdmin = false, freshLink = "";
// A member's menu closes on a click outside it or on Esc, and only redraws Admin while Admin is on show.
const closeMemberMenu = () => { memberMenu = null; if (!$("section[data-s=admin]").hidden) redraw(); };
document.addEventListener("click", (e) => { if (memberMenu && !e.target.closest(".o-member-menu")) closeMemberMenu(); });
document.addEventListener("keydown", (e) => { if (memberMenu && e.key === "Escape") closeMemberMenu(); });

const KEEP = [["", "No time limit"], ["7", "7 days"], ["30", "30 days"], ["90", "90 days"], ["365", "365 days"]];
const AT_MOST = ["500", "1000", "5000", "10000", "50000"].map((n) => [n, `${Number(n).toLocaleString("en")} messages`]);
const FILE_MB = ["1", "5", "10", "25", "50"].map((n) => [n, `${n} MB`]);
const STORAGE = [["", "No limit"], ["100", "100 MB"], ["500", "500 MB"], ["1000", "1 GB"], ["5000", "5 GB"]];
const MEMBERS = ["10", "50", "100", "500", "1000", "10000"].map((n) => [n, Number(n).toLocaleString("en")]);
const RATES = [["asks", "Asks per Oby"], ["messages", "Messages per Oby"], ["joins", "Joins per address"], ["status", "Status updates per Oby"], ["profile", "Profile changes per Oby"]];

export function drawAdmin(s) {
  sphere = s;
  redraw = () => drawAdmin(sphere);
  const P = "policy";
  const admins = sphere.people.filter((p) => p.admin).length;
  let name = at(`${P}.name`);
  $("#admin-title").textContent = `Admin for ${sphere.name}`;
  $("#admin-tabs").replaceChildren(...ADMIN_TABS.map(([id, words]) =>
    el("button", { type: "button", class: `c-toggle${id === adminTab ? " on" : ""}`, role: "tab", "aria-selected": String(id === adminTab), "data-key": `admin-tab:${id}`, text: words, on: { click: () => { adminTab = id; memberMenu = null; redraw(); } } })));

  const member = (p) => {
    const me = p.id === "you";
    const items = [
      p.admin
        ? el("button", { type: "button", class: "mi", role: "menuitem", disabled: me && admins < 2, text: me ? (admins < 2 ? "Step down (the only admin)" : "Step down") : "Remove admin", on: { click: () => setPerson(p, "admin", false) } })
        : el("button", { type: "button", class: "mi", role: "menuitem", disabled: !!p.suspended, text: "Make admin", on: { click: () => setPerson(p, "admin", true) } }),
      !me && el("button", { type: "button", class: "mi", role: "menuitem", text: p.suspended ? "Resume" : "Suspend", on: { click: () => setPerson(p, "suspended", !p.suspended) } }),
      !me && el("hr"),
      !me && el("button", { type: "button", class: "mi danger", role: "menuitem", text: "Remove from the Sphere", on: { click: () => { memberMenu = null; put("people", sphere.people.filter((q) => q !== p)); } } }),
    ];
    return el("div", { class: `x-set${p.suspended ? " is-away" : ""}` }, rock(p.id),
      el("div", { class: "grow" },
        el("div", { class: "l" }, me ? `${sphere.you.name} (you)` : p.name, p.admin && tag("Admin"), p.suspended && tag("Suspended")),
        el("div", { class: "d", text: `@${p.handle} · ${p.answered} answered · median ${p.median}` })),
      el("div", { class: "o-member-menu" },
        el("button", { type: "button", class: "c-btn ghost", "aria-haspopup": "menu", "aria-expanded": String(memberMenu === p.id), "aria-label": `${p.name}: more`, text: "…",
          on: { click: () => { memberMenu = memberMenu === p.id ? null : p.id; redraw(); } } }),
        el("div", { class: "c-menu", role: "menu", hidden: memberMenu !== p.id }, items)));
  };
  const setPerson = (p, k, v) => { memberMenu = null; put(`people.${sphere.people.indexOf(p)}.${k}`, v); };

  const TAB = {
    general: () => [
      group("Sphere", null,
        el("div", { class: "x-set" }, el("div", { class: "grow" }, el("div", { class: "l", text: "Name" })),
          el("input", { class: "c-input o-name", value: name, maxlength: "80", "aria-label": "Name", "data-key": "sphere-name", on: { input: (e) => { name = e.target.value.trim(); } } }),
          button("Rename", () => name && name !== at(`${P}.name`) && put(`${P}.name`, name)))),
      group("Messages", null,
        line("Accept new messages", "Off: Obys can read but not send.", sw(`${P}.accept`, "Accept new messages")),
        line("Seal message contents", "Only the Obys in a conversation can read it.", sw(`${P}.seal`, "Seal message contents"))),
    ],
    members: () => [
      group(`${sphere.people.length} members, ${admins} ${admins === 1 ? "admin" : "admins"}`, null, sphere.people.map(member)),
    ],
    invites: () => {
      const invites = at(`${P}.invites`);
      return [
        group("Joining", null,
          line("Invites only", "Off: anyone with the link can join.", sw(`${P}.invitesOnly`, "Invites only")),
          line("Rotate the join key", "Links made with the old key stop working.", button("Rotate", async () => { freshLink = await rotateKey(sphere); openInvite(true); }))),
        after(el("section", { class: "o-group" },
          el("div", { class: "c-sh normal", text: "Invites" }),
          invites.length
            ? el("div", { class: "x-setlist" }, invites.map((v, i) => line([v.note, v.admin && tag("Admin")], [v.state, v.expires && `expires ${v.expires}`, `made by ${v.by}`].filter(Boolean).join(" · "),
              v.state === "Open" && button("Revoke", async (e) => { e.currentTarget.disabled = true; await revokeInvite(sphere, v.id); redraw(); }, "ghost"))))
            : el("p", { class: "o-sub", text: "None yet." })),
          button("New invite…", () => { freshLink = ""; openInvite(false); })),
      ];
    },
    limits: () => [
      even(group("Messages and files", null,
        line("Keep messages", null, sel(`${P}.keep`, KEEP, "Keep messages")),
        line("Keep at most", null, sel(`${P}.keepAtMost`, AT_MOST, "Keep at most")),
        line("Largest file", null, sel(`${P}.largestFile`, FILE_MB, "Largest file")),
        line("Storage per member", null, sel(`${P}.storageMember`, STORAGE, "Storage per member")),
        line("Storage for the Sphere", null, sel(`${P}.storageSphere`, STORAGE, "Storage for the Sphere")),
        line("Members at most", null, sel(`${P}.membersAtMost`, MEMBERS, "Members at most")))),
      group("Counts", null,
        line("Files per message", null, num(`${P}.filesPerMessage`, "Files per message")),
        line("Obys asking Obys", "How many times an ask can be passed on.", num(`${P}.obysAsking`, "Obys asking Obys"))),
      group("Rate limits, per minute", null, RATES.map(([k, words]) => line(words, null, num(`${P}.rates.${k}`, words)))),
    ],
  };
  $("#admin-body").replaceChildren(...TAB[adminTab]().filter(Boolean));
  evenOut("#admin-body");
}

// ── A new invite, in a dialog ──────────────────────────────────────────────────────────────────────────────
// A note and whether they join as an admin; Create makes the invite and shows its one-time link, once. Rotating the
// Sphere's link opens it straight on the new link.
const invite = el("dialog", { class: "c-modal o-dialog is-small", "aria-labelledby": "invite-title" });
document.body.append(invite);
let invitePressedOutside = false;
invite.addEventListener("mousedown", (e) => { invitePressedOutside = e.target === invite; });
invite.addEventListener("click", (e) => { if (e.target === invite && invitePressedOutside) invite.close(); });
invite.addEventListener("close", () => { invite.replaceChildren(); freshLink = ""; });

function openInvite(rotated) {
  const P = "policy";
  const draw = () => {
    const made = !!freshLink;
    invite.replaceChildren(
      el("div", { class: "o-dialog-head" },
        el("h3", { id: "invite-title", text: rotated ? "New join key" : made ? "Invite made" : "New invite" }),
        el("button", { type: "button", class: "c-ibtn", "aria-label": "Close", on: { click: () => invite.close() } }, icon("x"))),
      el("div", { class: "o-dialog-body" },
        made
          ? [el("p", { class: "o-claim-line", text: rotated ? "Links made with the old key stop working. It isn't shown again." : "It works once and isn't shown again." }), command(freshLink)]
          : el("div", { class: "o-form" },
            el("div", { class: "o-f" }, el("span", { class: "o-f-label", text: "Note" }), el("div", { class: "o-f-control" },
              el("input", { class: "c-input", placeholder: "Who it's for (optional)", "aria-label": "Note", "data-key": "invite-note", value: inviteNote, on: { input: (e) => { inviteNote = e.target.value; } } }))),
            el("div", { class: "o-f" }, el("span", { class: "o-f-label", text: "Make them an admin" }), el("div", { class: "o-f-control" },
              toggle("invite-admin", inviteAdmin, (v) => { inviteAdmin = v; }, "Make them an admin"))))),
      el("div", { class: "o-dialog-foot" },
        el("div", { class: "actions" }, el("span", { class: "grow" }),
          made
            ? button("Done", () => invite.close(), "primary")
            : [button("Cancel", () => invite.close()),
              button("Create", async (e) => {
                const b = e.currentTarget;
                b.disabled = true; // one invite per click
                freshLink = await makeInvite(sphere, { note: inviteNote.trim(), admin: inviteAdmin }).finally(() => { b.disabled = false; });
                inviteNote = ""; inviteAdmin = false;
                draw();
                redraw();
              }, "primary")])));
  };
  draw();
  invite.showModal();
  $("[data-key=\"invite-note\"]", invite)?.focus();
}
