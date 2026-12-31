"use strict";
const $ = (s) => document.querySelector(s),
  id = (s) => document.getElementById(s),
  q = id("q"),
  dialog = $("dialog"),
  panel = id("panel");
const paths = {
  book: "M12 6Q7 3 2 4V19Q7 18 12 21Q17 18 22 19V4Q17 3 12 6V21M5 8L9 9M15 9L19 8",
  shelf: "M4 4V20M8 5V20M12 3V20M16 5L21 20",
  clock: "M3 11a9 9 0 1 1 2 7M3 5V11H9M12 7V13L16 15",
  star: "M6 3H18V21L12 17L6 21Z",
  tune: "M3 7H9M13 7H21M3 17H13M17 17H21M9 7a2 2 0 1 0 4 0a2 2 0 1 0-4 0M13 17a2 2 0 1 0 4 0a2 2 0 1 0-4 0",
  db: "M3 6a9 3 0 1 0 18 0a9 3 0 1 0-18 0V18a9 3 0 0 0 18 0V6M3 12a9 3 0 0 0 18 0",
  search: "M18 10a8 8 0 1 1-16 0a8 8 0 1 1 16 0M16 16L22 22",
  x: "M6 6L18 18M6 18L18 6",
  left: "M20 12H4M11 5L4 12L11 19",
  right: "M4 12H20M13 5L20 12L13 19",
  help: "M22 12a10 10 0 1 1-20 0a10 10 0 1 1 20 0M9 9a3 3 0 1 1 4 3Q12 13 12 14M12 17v.2",
  copy: "M8 8H20V21H8ZM15 5V3H4V16H5",
  expand: "M3 9V3H9M15 3H21V9M21 15V21H15M9 21H3V15",
  plus: "M5 12H19M12 5V19",
  undo: "M15 5L20 10L15 15M20 10H9a5 5 0 0 0 0 10H12",
  pen: "M4 20L5 15L16 4L20 8L9 19ZM13 7L17 11M12 21H21",
  note: "M5 3H19V15L14 21H5ZM14 21V15H19M8 8H16M8 12H13",
  link: "M10 14a4 4 0 0 0 6 0l3-3a4 4 0 0 0-6-6l-1 1M14 10a4 4 0 0 0-6 0l-3 3a4 4 0 0 0 6 6l1-1",
  marks: "M4 6h5v5H4ZM4 15h5v5H4ZM13 8H20M13 17H20",
  palette:
    "M12 3a9 9 0 1 0 0 18c2 0 2-2 1-3s0-3 2-3h3a3 3 0 0 0 3-3c0-5-4-9-9-9M7.5 11v.2M10 7v.2M15 7.500v.2",
  pin: "M9 3H15L14 10L18 14H6L10 10ZM12 14V21",
  tabs: "M3 6H10V10H21V20H3ZM14 6H21",
  lines: "M4 6H20M4 12H20M4 18H13",
  redo: "M9 5L4 10L9 15M4 10H15a5 5 0 0 1 0 10H12",
};
function icon(n) {
  let i = document.createElement("i");
  i.dataset.i = n;
  i.innerHTML =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="' +
    paths[n] +
    '"/></svg>';
  return i;
}
document
  .querySelectorAll("i[data-i]")
  .forEach((i) => i.replaceWith(icon(i.dataset.i)));
for (let a = -74; a <= 74; a += 7.4)
  id("rays").insertAdjacentHTML(
    "beforeend",
    '<path d="M130 16V6" transform="rotate(' + a + ' 130 57)"/>',
  );
// The date on this computer, as 2026-12-29, for the backup of the day.
function localDay() {
  const d = new Date();
  return [d.getFullYear(), d.getMonth() + 1, d.getDate()]
    .map((n) => String(n).padStart(2, "0"))
    .join("-");
}
function node(tag, text, cls) {
  let n = document.createElement(tag);
  n.textContent = text || "";
  n.className = cls || "";
  return n;
}
function button(text, fn, symbol, title) {
  let b = node("button", text);
  b.type = "button";
  b.onclick = fn;
  if (symbol) b.prepend(icon(symbol));
  if (title) b.title = title;
  return b;
}
function click(name, fn) {
  id(name).onclick = fn;
}
let seq = 0,
  requests = new Map();
function call(op, params = {}) {
  return new Promise((resolve) => {
    requests.set(++seq, resolve);
    window.ipc.postMessage(JSON.stringify({ op, seq, ...params }));
  });
}
window.receive = (v) => {
  const callback = requests.get(v.seq);
  requests.delete(v.seq);
  if (callback) callback(v);
};
let prefs = {
  theme: "light",
  markers: "native",
  layouts: {},
  notes: {},
  font: "David",
  size: 21,
  space: 1.52,
  relative: 93,
  density: "compact",
  marks: "source",
  align: "start",
  flow: false,
  numbers: false,
  sync: true,
  autoFollow: true,
  seif: true,
  keep: true,
  ownSearch: true,
  pdfText: true,
  dailyBackups: true,
  columns: false,
  // null: together with the two columns, until the reader sets it.
  openingBold: null,
  openingMarks: null,
  quietGlosses: true,
  headCopy: true,
  followWords: false,
  railNames: false,
  tabsAt: "auto",
  searchPlace: "side",
  searchIn: [],
  smallRails: false,
  oneScroll: false,
  multiComments: false,
  barNames: false,
  noteRoom: true,
  noteWindow: true,
  notePaper: true,
  linkMarks: false,
  rightMenu: true,
  emptyComments: "end",
  noteDrafts: {},
  barOrder: null,
  railSides: null,
  history: [],
  saved: [],
  sets: [],
  before: null,
  last: null,
  resume: false,
  words: true,
  night: "dark",
  auto: "off",
  nightFrom: "19:00",
  nightTo: "06:30",
  own: null,
  texture: true,
  frame: "line",
  motion: true,
  width: "auto",
  glossFont: "",
  status: false,
  daily: true,
  examples: true,
  art: true,
  acts: true,
  noteInk: true,
  arrows: true,
  clickComments: true,
  wheelNext: true,
  copyPlain: true,
  place: true,
  ready: true,
  tools: [],
  seen: "",
  shell: "iyun",
  shells: {},
  hueIcons: false,
  workStart: false,
  denseLists: false,
  plainControls: false,
  deskGround: false,
  dressed: false,
  unpointed: "",
  page: {},
  paint: [],
  colour: 0,
  rails: true,
  right: "books",
  left: null,
  treeWidth: 290,
  leftWidth: 290,
  hidden: [],
  peek: true,
  names: false,
  cites: true,
  find: { how: "phrase", gap: 5, ordered: false, prefix: true, spelling: false },
  searches: [],
  looked: [],
  walk: true,
  preview: true,
  trail: true,
  trailHover: true,
  week: true,
  abroad: "no",
  mikra: null,
  twice: false,
};
// What was saved may come from an older version, or from a file that was
// changed by hand. A value of the wrong kind goes back to that of a fresh
// profile, so that one bad value does not stop the program from opening.
const prefsAtFirst = JSON.parse(JSON.stringify(prefs));
function tidyPrefs() {
  const plain = (x) => !!x && typeof x === "object" && !Array.isArray(x);
  for (const [k, first] of Object.entries(prefsAtFirst)) {
    const v = prefs[k];
    if (Array.isArray(first) ? !Array.isArray(v) : plain(first) && !plain(v))
      prefs[k] = JSON.parse(JSON.stringify(first));
  }
  for (const k of ["history", "saved", "sets", "paint"])
    prefs[k] = prefs[k].filter(plain);
  prefs.history = prefs.history.filter((x) => typeof x.label === "string");
  if (prefs.last && !(plain(prefs.last) && Array.isArray(prefs.last.tabs))) prefs.last = null;
  if (prefs.last)
    prefs.last.tabs = prefs.last.tabs.filter(
      (t) => plain(t) && typeof t.q === "string" && typeof t.label === "string",
    );
  for (const name of ["right", "left"])
    if (prefs[name] != null && ![...sides.right.list, ...sides.left.list].includes(prefs[name]))
      prefs[name] = null;
}
let connection = {},
  tabs = [],
  active = -1,
  generation = 0,
  hintId = 0,
  timer,
  toastTimer;
const current = () => tabs[active]?.data;
function notice(s) {
  clearTimeout(toastTimer);
  id("toast").hidden = false;
  id("toast").textContent = s;
  toastTimer = setTimeout(() => (id("toast").hidden = true), 2300);
}
function info(s = "", bad = false) {
  id("info").textContent = s;
  id("info").className = bad ? "bad" : "";
}
// Serialize full snapshots. A queued autosave must include the previous
// note commit and any notes merged by the storage layer.
let writes = Promise.resolve(),
  storageError = "";
function enqueue(work) {
  const next = writes.then(work);
  writes = next.catch(() => {});
  return next;
}
function persist(update = () => ({})) {
  return enqueue(async () => {
    if (storageError) return { error: storageError };
    const patch = update();
    if (!patch)
      return {
        error:
          "הנתונים השתנו בחלון אחר. יש להעתיק את הטיוטה ולטעון מחדש לפני השמירה.",
      };
    const snapshot = { ...prefs, ...patch };
    const r = await call("save", { prefs: snapshot, today: localDay() });
    if (!r.error) {
      Object.assign(prefs, patch);
      if (r.merged) {
        for (const k of ["notes", "noteDrafts", "paint", "sets", "saved"])
          if (
            JSON.stringify(r.merged[k]) !== JSON.stringify(snapshot[k]) &&
            r.merged[k] != null
          )
            prefs[k] = r.merged[k];
        paintNote();
        markStar();
        paintSoon();
      }
    }
    return r;
  });
}
let toldProtected = false;
async function save() {
  const r = await persist();
  if (!r.error) return;
  // While the personal file is protected nothing is saved. This was said when
  // the program opened, and is said once more, not at every change.
  if (r.error === storageError) {
    if (toldProtected) return;
    toldProtected = true;
  }
  notice(r.error);
}
const markLabels = {
  source: "כמו במאגר",
  vowels: "ניקוד בלי טעמים",
  plain: "ללא ניקוד וטעמים",
};
