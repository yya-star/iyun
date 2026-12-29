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
  status: true,
  daily: true,
  examples: true,
  art: true,
  acts: true,
  noteInk: true,
  arrows: true,
  place: true,
  ready: true,
  tools: [],
  seen: "",
  shell: "iyun",
  shells: {},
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
  week: true,
  abroad: "no",
  mikra: null,
  twice: false,
};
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
    const r = await call("save", { prefs: snapshot });
    if (!r.error) {
      Object.assign(prefs, patch);
      if (r.merged) {
        for (const k of ["notes", "paint", "sets", "saved"])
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
async function save() {
  const r = await persist();
  if (r.error) notice(r.error);
}
const markLabels = {
  source: "כמו במאגר",
  vowels: "ניקוד בלי טעמים",
  plain: "ללא ניקוד וטעמים",
};
// Only remove combining marks. Maqaf, paseq, sof pasuq and letters are text.
function visibleText(s) {
  if (prefs.marks === "source") return s;
  if (prefs.marks === "vowels") return s.replace(/[\u0591-\u05af\u05bd]/gu, "");
  return s.replace(/[\u0591-\u05bd\u05bf\u05c1\u05c2\u05c4\u05c5\u05c7]/gu, "");
}
function dock() {
  let slot = id("searchDock"),
    bar = id("search");
  let move = !!current();
  if (move && bar.parentNode !== slot) slot.append(bar);
  if (!move && bar.parentNode === slot) id("info").before(bar);
}
window.addEventListener("resize", dock);
function apply() {
  document.body.dataset.density = prefs.density;
  document.body.classList.toggle("numbered", prefs.numbers);
  document.body.classList.toggle("flow", prefs.flow);
  id("markers").textContent = markerLabels[prefs.markers] + " ▾";
  id("points").textContent =
    { source: "ניקוד", vowels: "בלי טעמים", plain: "בלי ניקוד" }[prefs.marks] +
    " ▾";
  id("points").title = markLabels[prefs.marks] + " · F6 להחלפה";
  document.body.style.setProperty("--relative", prefs.relative / 100);
  document.body.style.setProperty("--alignment", prefs.align);
  dock();
  applyTheme();
  let s = document.body.style;
  s.setProperty("--size", prefs.size + "px");
  s.setProperty("--space", prefs.space);
  s.setProperty("--font", prefs.font);
}
function modal(title, wide = false) {
  id("title").textContent = title;
  dialog.classList.toggle("wide", wide);
  panel.replaceChildren();
  if (!dialog.open) dialog.showModal();
  dialog.scrollTop = 0;
}
click("close", () => dialog.close());
dialog.onclick = (e) => {
  let r = dialog.getBoundingClientRect();
  if (
    e.target === dialog &&
    (e.clientX < r.left ||
      e.clientX > r.right ||
      e.clientY < r.top ||
      e.clientY > r.bottom)
  )
    dialog.close();
};
click("settings", () => settings());
click("type", () => openLook());
function connect(v) {
  hidePeek();
  peeked.clear();
  libraryGeneration++;
  connection = v;
  id("setup").hidden = !!v.path;
  $("#connect span").textContent = v.path ? "מאגר מחובר" : "חיבור מאגר";
  id("connect").classList.toggle("on", !!v.path);
  id("connect").setAttribute(
    "aria-label",
    v.path ? "מאגר מחובר" : "חיבור מאגר",
  );
  id("connect").title = v.path || "בחירת מאגר אוצריא";
  if (v.warning) info(v.warning, true);
}
async function pick() {
  dialog.close();
  let v = await call("pick");
  if (v.cancel) return;
  if (v.error) {
    info("לא ניתן לפתוח את המסד. " + v.error, true);
    return;
  }
  connect(v);
  lastSearch = {};
  if (viewing("search")) openSearch();
  if (viewing("books")) openTree();
  let query = q.value;
  tabs = [];
  shut = [];
  show(-1);
  if (query.trim()) openRef(query);
  else notice("המאגר חובר");
}
click("pick", pick);
click("connect", () => {
  modal("מאגר אוצריא");
  panel.append(
    node("h3", connection.status),
    node(
      "p",
      connection.path || "בחר בקובץ seforim.db בתיקיית הספרים של אוצריא.",
    ),
    node("small", "עיון קוראת את הספרים ישירות מהקובץ, ללא שינוי התוכן."),
    ...(connection.warning ? [node("p", connection.warning, "bad")] : []),
    ...(connection.path
      ? [
          button("בדיקת זיהוי הטור", async () => {
            let r = await call("turReport", {});
            if (!dialog.open) return;
            let report = r.report || r.error;
            modal("זיהוי הטור במאגר הנבחר");
            panel.append(
              ...report.split("\n").map((t) => node("p", t)),
              button("העתקת הבדיקה", () => copyText(report), "copy"),
            );
          }),
        ]
      : []),
    button(connection.path ? "החלפת מאגר" : "בחירת מאגר", pick, "db"),
  );
});
function fill(t) {
  dialog.close();
  q.value = t;
  q.focus({ preventScroll: true });
  q.setSelectionRange(t.length, t.length);
  input();
}
const kinds = {
  S: "שולחן ערוך",
  U: "טור",
  B: "גמרא · תלמוד בבלי",
  T: "תנ״ך",
  R: "רמב״ם · משנה תורה",
};
click("library", () => toggleTree());
click("sampleDirect", () => fill("שך יוד קי כג"));
click("samplePair", () => fill("טור ושוע יוד קי"));
click("sampleBY", () => fill("בית יוסף יוד קי"));
click("sampleBach", () => fill("בח יוד קי"));
click("sampleTur", () => fill("טור יוד קי"));
click("guide", () => {
  modal("מדריך וקיצורים");
  for (let [a, b] of [
    ["סמלים בצדי החלון", "פתיחת חלונית וסגירתה. אפשר לבטל בתפריט ״תצוגה״"],
    ["F4", "עץ הספרים מימין. לחיצה נוספת סוגרת"],
    ["Ctrl + Shift + F", "חיפוש מילים בכל הספרייה"],
    ["Ctrl + K", "כל הפעולות, ההגדרות והצבעים ברשימה אחת"],
    ["Alt + אות, או F10", "פתיחת תפריט בסגנון הקלאסי. האות מסומנת בקו"],
    [
      "תצוגה ← סגנון הממשק",
      "עיון, קלאסי עם תפריטים וסרגל כלים, או כרטיסים עם כפתורים בשמות",
    ],
    ["Ctrl + P", "הדפסה, קובץ Word, קובץ PDF ודף מעוצב לרושם"],
    ["Ctrl + E", "עין משפט, מסורת הש״ס והפניות"],
    ["רש״י ב״ק כג: · תוס׳ שבת כד", "פירוש לצד הגמרא, התנ״ך או הרמב״ם"],
    ["חיי אדם א", "פתיחת ספר כלשהו מהמאגר"],
    ["משנה ברורה א ג", "ס״ק בלי לציין את החלק"],
    ["F6", "הסתרת ניקוד והחזרתו"],
    ["↓ / ↑", "מעבר לקטע הבא או הקודם, אחרי לחיצה על קטע"],
    ["Esc", "ביטול הבחירה בקטע"],
    [
      "סימון מילים בעכבר",
      "בחירת מילים שלמות, הדגשה בצבע, העתקה עם מקור, חיפוש ופתיחה",
    ],
    ["Ctrl + H", "הדגשת המילים המסומנות או ביטול ההדגשה"],
    ["Ctrl + Shift + C", "העתקת המילים המסומנות עם מראה המקום"],
    ["Alt + ← / →", "חזרה למקור שהיה פתוח בלשונית, ושוב קדימה"],
    ["F3", "התוצאה הבאה של החיפוש, ועם Shift הקודמת"],
    ["ריחוף על תוצאת חיפוש", "תצוגה מקדימה של השורות שסביבה"],
    ["הנתיב שמעל המקור", "לחיצה על מדף, ספר או סימן פותחת את השכנים שלו"],
    ["לחיצה ימנית על לשונית", "הצמדה, חלון נפרד וסגירה"],
    ["Ctrl + Shift + T", "פתיחה מחדש של לשונית שנסגרה"],
    ["Ctrl + W · Ctrl + Tab", "סגירת הלשונית · מעבר ללשונית הבאה"],
    ["F9", "הצגת ציוני המפרשים והסתרתם"],
    ["תפריט ״ציונים״", "מקרא: הצורה והצבע של כל מפרש"],
    ["לחיצה על מראה מקום בטקסט", "הצגת המקור. עם Ctrl נפתח בלשונית"],
    ["Alt + PageUp / PageDown", "מקור קודם או הבא"],
    ["Ctrl + / −", "הגדלה והקטנה של האותיות"],
    ["שך יוד קי כג", "פתיחת ס״ק לצד הסימן"],
    ["טור יוד קי", "פתיחת הטור"],
    ["טור ושוע יוד קי", "שני ספרים ומפרשים לכל צד"],
    ["בית יוסף יוד קי", "בית יוסף לצד הטור"],
    ["בח יוד קי", "בית חדש לצד הטור"],
    ["יודקי או יו״ד 110", "סימן שלם"],
    ["יוד קי ג-ה", "טווח סעיפים"],
    ["ב״ק כג. / ב״ק כג:", "עמוד א׳ / עמוד ב׳"],
    ["בראשית 1:3", "פרק ופסוק"],
    ["רמבם שבת ג ד", "פרק והלכה"],
    ["Ctrl + L", "חיפוש מקור"],
    ["Ctrl + Enter", "פתיחה בלשונית חדשה"],
    ["Ctrl + F", "חיפוש בקטע"],
    ["Ctrl + D", "שמירת מקור"],
    ["F7", "הצגת מפרשים והסתרתם"],
    ["Ctrl + M", "הערה אישית על המילים המסומנות, על השורה או על המקור"],
    ["הערות ← ייצוא", "קובץ Word לפי ספר, סימן וסעיף"],
    ["Ctrl + Shift + ← / →", "הזזת לשונית פתוחה"],
    ["F8 / Esc", "מצב קריאה וחזרה"],
  ]) {
    let row = node("div", "", "row");
    row.append(node("strong", a), node("span", "", "grow"), node("span", b));
    panel.append(row);
  }
  panel.append(
    node("small", "בחירת דוגמה מעתיקה אותה לתיבת החיפוש. לחץ Enter לפתיחה."),
  );
});
for (let [kind, t] of [
  ["S", "יו״ד קי ג"],
  ["B", "ב״ק כג:"],
  ["T", "בראשית א ג"],
  ["R", "רמב״ם שבת ג ד"],
]) {
  let b = button("", () => fill(t));
  b.append(node("small", kinds[kind]), node("strong", t), icon("left"));
  id("examples").append(b);
}
function listEntries(dest, items, remove) {
  for (let item of items) {
    let row = node("div", "", "row"),
      b = button(item.label, (e) => openPlace(item.q, e), "book");
    b.className = "entry";
    row.append(b);
    if (remove) row.append(button("", () => remove(item), "x", "הסרה"));
    dest.append(row);
  }
}
function latest() {
  let box = id("last");
  box.replaceChildren();
  if (prefs.history.length) {
    box.append(node("h3", "נפתחו לאחרונה"));
    listEntries(box, prefs.history.slice(0, 3));
  }
}
function records(key) {
  let saved = key == "saved";
  const panel = host("saved", saved ? "מקורות שמורים" : "היסטוריית קריאה");
  if (panel.dataset.view) {
    const tabs = node("div", "", "row viewTabs");
    for (const [k, label] of [
      ["saved", "שמורים"],
      ["history", "היסטוריה"],
    ]) {
      const b = button(label, () => records(k));
      b.classList.toggle("chosen", k === key);
      tabs.append(b);
    }
    panel.append(tabs);
    panel.dataset.list = key;
  }
  if (saved && prefs.saved.length) return savedList(panel);
  if (!prefs[key].length)
    panel.append(
      node(
        "p",
        saved
          ? "לחץ על סימנית בסרגל הקריאה כדי לשמור מקור."
          : "אין מקורות בהיסטוריה.",
      ),
    );
  listEntries(panel, prefs[key], (item) => {
    prefs[key] = prefs[key].filter((v) => v !== item);
    save();
    records(key);
    latest();
    markStar();
  });
  if (!saved && prefs.history.length)
    panel.append(
      button("ניקוי ההיסטוריה", () => {
        if (confirm("למחוק את כל היסטוריית הקריאה?")) {
          prefs.history = [];
          prefs.looked = [];
          prefs.last = session = null;
          save();
          records(key);
          latest();
        }
      }),
    );
}
click("recent", () => records("history"));
click("stars", () => records("saved"));
function markStar() {
  id("bookmark").classList.toggle(
    "active",
    prefs.saved.some((v) => v.label === current()?.label),
  );
}
click("bookmark", () => {
  let { label, q } = current();
  let has = prefs.saved.some((v) => v.label === label);
  if (has) prefs.saved = prefs.saved.filter((v) => v.label !== label);
  else prefs.saved.unshift({ q, label });
  markStar();
  save();
  if (viewing("saved") && sides.right.body.dataset.list === "saved")
    records("saved");
  notice(has ? "הוסר מהשמורים" : "המקור נשמר");
});
let selection = -1;
function dismiss() {
  clearTimeout(timer);
  hintId++;
  selection = -1;
  id("options").hidden = true;
  id("options").replaceChildren();
}
function input() {
  dismiss();
  generation++;
  info();
  id("clear").hidden = !q.value;
  let request = hintId;
  if (!q.value.trim()) return;
  timer = setTimeout(async () => {
    let v = await call("hint", { q: q.value, context: lookupContext() });
    if (request !== hintId) return;
    info(v.hint || "");
    for (let t of v.options || [])
      id("options").append(button(t, () => fill(t), "book"));
    id("options").hidden = !v.options?.length;
  }, 70);
}
q.oninput = input;
click("clear", () => fill(""));
document.addEventListener("pointerdown", (e) => {
  if (!id("search").contains(e.target)) dismiss();
});
q.onkeydown = (e) => {
  let items = [...id("options").children];
  if (items.length && ["ArrowUp", "ArrowDown"].includes(e.key)) {
    e.preventDefault();
    selection =
      (selection +
        (e.key == "ArrowUp" ? (selection < 0 ? 0 : -1) : 1) +
        items.length) %
      items.length;
    items.forEach((b, i) => b.classList.toggle("selected", i == selection));
    items[selection].scrollIntoView({ block: "nearest" });
  }
  if (e.key == "Enter") {
    e.preventDefault();
    if (selection >= 0) items[selection].click();
    else openRef(q.value, e.ctrlKey);
  }
};
$("form").onsubmit = (e) => {
  e.preventDefault();
  openRef(q.value);
};
async function openRef(t, newTab = false) {
  if (!t?.trim()) {
    q.focus();
    return;
  }
  dismiss();
  let token = ++generation;
  // Read before a message above the text moves the page.
  const top = window.scrollY;
  q.value = t;
  id("clear").hidden = false;
  if (starting && !connection.path) {
    waiting = [t, newTab];
    info("המאגר נטען. המקור ייפתח מיד");
    return;
  }
  if (!connection.path) {
    info("יש לבחור את קובץ המאגר כדי לפתוח מקור", true);
    return;
  }
  info("מחפש במאגר…");
  let v = await call("open", {
    q: t === current()?.show ? current().q : t,
    context: lookupContext(),
  });
  if (token !== generation) return;
  if (v.error) {
    info(v.error, true);
    q.focus();
    q.select();
    if (v.choices?.length) {
      id("options").replaceChildren(
        ...v.choices
          .slice(0, 40)
          .map((t) => button(t, () => openRef(t, newTab), "book")),
      );
      id("options").hidden = false;
    }
    if (v.outside) {
      id("options").replaceChildren(
        button("פתיחת הקובץ בתוכנה אחרת", () => openOutside(v.outside), "book"),
      );
      id("options").hidden = false;
    }
    return;
  }
  if (v.compare) v.pairMode = "cross";
  reading.snapshot();
  const old = current();
  if (
    !newTab &&
    old?.pairMode === "cross" &&
    old.kind === v.kind &&
    v.part === old.part &&
    (t === old.next || t === old.prev || t === old.parent)
  )
    v.pairMode = "cross";
  let target = tabs.findIndex((x) => x.data.label === v.label);
  if (target >= 0) {
    const previous = tabs[target].data;
    if (previous.q === v.q && previous.bid === v.bid)
      reading.unpack(v, reading.pack(previous));
    if (tabs[target].stub) {
      reading.unpack(v, tabs[target].stub.reading);
      delete tabs[target].stub;
    }
    tabs[target].data = v;
  }
  if (target < 0) {
    // A pinned tab keeps its source, and moves only to the next or the last one.
    const kept =
      tabs[active]?.pinned && ![old?.next, old?.prev, old?.parent].includes(t);
    target = newTab || active < 0 || kept ? tabs.length : active;
    if (target >= 12) {
      info("אפשר לפתוח עד 12 לשוניות. יש לסגור לשונית אחת.", true);
      return;
    }
    const from = target === active ? tabs[active] : null;
    tabs[target] = {
      data: v,
      y: 0,
      back: from ? [...from.back, { data: from.data, y: top }].slice(-20) : [],
      on: [],
      aside: !!from?.aside,
    };
    if (target === active) active = -1;
  }
  if (prefs.keep) {
    prefs.history = [
      { label: v.label, q: v.q },
      ...prefs.history.filter((x) => x.label !== v.label),
    ].slice(0, 80);
    save();
    latest();
  }
  show(target);
  if (v.targetSeif && !restoringSet) {
    const found = gotoSeif($("section"), v.targetSeif);
    notice(
      found
        ? "הטור נפתח במקום המקביל לסעיף " + hebrew(v.targetSeif)
        : "הסעיף אינו מסומן בטור. מוצג הסימן המלא",
    );
  }
  if (!restoringSet && v.focus != null)
    flashLine($("section").children[v.focus]);
}
function show(i) {
  if (tabs[i]?.stub) return wake(i);
  reading.snapshot();
  reading.unbind();
  hideMenu();
  generation++;
  dismiss();
  info();
  closeFind();
  if (i < 0) document.body.classList.remove("focus");
  if (active >= 0 && tabs[active]) tabs[active].y = window.scrollY;
  active = i;
  dock();
  let v = current();
  if (!walking) drawWalk();
  document.body.classList.toggle("reading", !!v);
  id("reader").hidden = !v;
  id("landing").hidden = id("hero").hidden = !!v;
  let bar = id("tabs");
  bar.hidden = !tabs.length;
  bar.replaceChildren();
  tabs.forEach((tab, j) => {
    let box = node("div", "", "tab" + (j === i ? " active" : ""));
    box.append(button(tab.data.label, () => show(j), null, tab.data.label));
    if (tab.pinned)
      box.append(button("", () => pinTab(j), "pin", "ביטול ההצמדה"));
    else box.append(button("", () => closeTab(j), "x", "סגירת לשונית"));
    dressTab(box, tab, j);
    box.draggable = true;
    box.ondragstart = (e) => {
      e.dataTransfer.setData("application/x-iyun-tab", String(j));
      e.dataTransfer.effectAllowed = "move";
    };
    box.ondragover = (e) => {
      if (e.dataTransfer.types.includes("application/x-iyun-tab")) {
        e.preventDefault();
        box.classList.add("drop");
      }
    };
    box.ondragleave = () => box.classList.remove("drop");
    box.ondrop = (e) => {
      e.preventDefault();
      const from = e.dataTransfer.getData("application/x-iyun-tab");
      box.classList.remove("drop");
      if (from !== "") moveTab(Number(from), j);
    };
    bar.append(box);
  });
  bar.append(button("", () => show(-1), "plus", "חיפוש חדש"));
  q.value = v?.show || v?.q || "";
  id("clear").hidden = !v;
  resetPane();
  remember();
  followBook();
  followSides();
  drawTrail();
  if (!v) {
    drawToday();
    drawStatus();
    drawSession();
    scrollTo(0, 0);
    q.focus();
    return;
  }
  q.blur();
  $("article h2").textContent = v.sourceLabel || v.label;
  id("goBack").hidden = !tabs[i].back.length;
  id("goOn").hidden = !tabs[i].on.length;
  renderText();
  markStar();
  initPane(v);
  drawStatus();
  for (let n of ["prev", "next", "parent"]) {
    id(n).disabled = !v[n];
    click(n, () => openRef(v[n]));
  }
  drawShell();
  id("parent").hidden = !v.parent;
  id("parent").textContent =
    v.kind == "S" ? "לסימן המלא" : v.kind == "G" ? "להקשר המלא" : "לפרק המלא";
  id("credit").textContent = v.credit || "";
  id("credit").hidden = !v.credit;
  $("section").classList.toggle("locked", !!v.locked);
  $(".tab.active")?.scrollIntoView({ block: "nearest", inline: "nearest" });
  resizeReader();
  placeSides();
  scrollTo(0, tabs[i].y);
  reading.bases(v);
  if (v.direct && !v.positioned && !restoringSet && v.pairMode === "direct") {
    v.positioned = true;
    requestAnimationFrame(() => {
      if (current() === v && v.pairMode === "direct") scrollLinked(v);
    });
  }
}
click("home", () => show(-1));
let matches = [],
  at = -1;
function renderText(term = "") {
  let root = $("section");
  root.replaceChildren();
  matches = [];
  at = -1;
  let clean = term
    .trim()
    .replace(/[\u0591-\u05bd\u05bf\u05c1\u05c2\u05c4\u05c5\u05c7]/g, "");
  let re = clean
    ? new RegExp(
        [...clean]
          .map(
            (c) =>
              c.replace(/[.*+?^$\x7b\x7d()|[\]\\]/g, "\\$&") +
              "[\\u0591-\\u05bd\\u05bf\\u05c1\\u05c2\\u05c4\\u05c5\\u05c7]*",
          )
          .join(""),
        "giu",
      )
    : null;
  for (let original of current()?.lines || []) {
    const line = visibleText(original);
    let p = node("p"),
      pos = 0;
    if (re)
      for (let m of line.matchAll(re)) {
        if (matches.length >= 2000) break;
        let mark = node("mark", m[0]);
        matches.push(mark);
        p.append(line.slice(pos, m.index), mark);
        pos = m.index + m[0].length;
      }
    p.append(line.slice(pos));
    const i = root.children.length,
      v = current();
    addAnchors(p, original, v.markers?.[i], v.bid, v.ids[i]);
    addNoteCue(p, original, v, v.ids[i]);
    p.dataset.idx = i;
    p.dataset.place = v.ids[i];
    p.dataset.number = String(root.children.length + 1);
    p.onpointerenter = () => highlight("gloss", Number(p.dataset.idx));
    p.onpointerleave = clearHighlight;
    p.onclick = (e) => {
      const v = current(),
        cross = v.pairMode === "cross" && window.getSelection().isCollapsed;
      if (v.pairMode === "direct" && v.direct?.beside) {
        if (window.getSelection().isCollapsed)
          followComments(v, Number(p.dataset.idx));
        return;
      }
      const seif = cross ? seifAt(v, root, p, e) : null;
      selectLine(Number(p.dataset.idx));
      if (cross) followSeif(v.cross, id("pairBody"), seif);
    };
    if (root.childElementCount) root.append(" ");
    root.append(p);
  }
  paintSource();
  if (prefs.markers === "linked") appendLineLinks(current(), root);
  jump(1);
}
function jump(d) {
  if (!matches.length) {
    id("count").textContent = id("needle").value ? "אין תוצאות" : "";
    return;
  }
  matches[at]?.classList.remove("current");
  at = (at + d + matches.length) % matches.length;
  matches[at].className = "current";
  matches[at].scrollIntoView({ block: "center" });
  id("count").textContent = at + 1 + " / " + matches.length;
}
click("back", () => jump(-1));
click("forward", () => jump(1));
id("needle").maxLength = 70;
id("needle").oninput = () => renderText(id("needle").value);
id("needle").onkeydown = (e) => {
  if (e.key == "Enter") jump(e.shiftKey ? -1 : 1);
};
function closeFind() {
  id("finder").hidden = true;
  id("needle").value = "";
  if (current() && matches.length) renderText();
}
click("closeFind", closeFind);
click("find", () => {
  id("finder").hidden = false;
  id("needle").focus();
  id("needle").select();
});
click("full", () => document.body.classList.toggle("focus"));
click("copy", async () => {
  let v = current(),
    text = (v.sourceLabel || v.label) + "\n\n" + v.lines.join("\n\n");
  copyText(text, v.locked);
});
async function copyText(text, locked) {
  if (locked) {
    notice("בעלי הזכויות הגבילו את ההעתקה מהספר הזה");
    return;
  }
  text = visibleText(text);
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    let field = node("textarea");
    field.style.position = "fixed";
    field.value = text;
    document.body.append(field);
    field.select();
    let ok = document.execCommand("copy");
    field.remove();
    if (!ok) {
      notice("ניתן לסמן טקסט ולהעתיק באמצעות Ctrl+C");
      return;
    }
  }
  notice("הטקסט ומראה המקום הועתקו");
}
document.onkeydown = (e) => {
  if (dialog.open || menuKeys(e)) return;
  if (e.key === "F4" && !e.altKey) {
    e.preventDefault();
    // First to the tree, and once more to close it.
    if (viewing("books") && !dockEl.contains(document.activeElement)) {
      id("dockFilter").focus();
      id("dockFilter").select();
    } else toggleTree();
    return;
  }
  if (e.key == "Escape") {
    if (document.activeElement === id("filterComments")) {
      id("findComment").click();
      return;
    }
    if (!id("finder").hidden) {
      closeFind();
      return;
    }
    if (!document.body.classList.contains("focus") && unpick()) return;
    document.body.classList.remove("focus");
    dismiss();
    q.focus();
    q.select();
    return;
  }
  if (e.ctrlKey && e.code == "KeyL") {
    e.preventDefault();
    q.focus({ preventScroll: true });
    q.select();
  }
  if (e.ctrlKey && !e.shiftKey && !e.altKey && e.code == "KeyK") {
    e.preventDefault();
    openActions();
    return;
  }
  if (e.ctrlKey && e.shiftKey && e.code == "KeyF") {
    e.preventDefault();
    openSearch();
    return;
  }
  if (tabKeys(e)) return;
  if (!current()) return;
  if (e.ctrlKey && e.code == "KeyE") {
    e.preventDefault();
    openRelated();
    return;
  }
  if (
    e.ctrlKey &&
    ["Equal", "Minus", "NumpadAdd", "NumpadSubtract"].includes(e.code)
  ) {
    e.preventDefault();
    prefs.size = Math.max(
      15,
      Math.min(
        48,
        Number(prefs.size) + (["Equal", "NumpadAdd"].includes(e.code) ? 1 : -1),
      ),
    );
    apply();
    save();
    return;
  }
  if (
    prefs.arrows &&
    ["ArrowDown", "ArrowUp"].includes(e.key) &&
    !e.ctrlKey &&
    !e.altKey &&
    !e.shiftKey &&
    !e.metaKey &&
    !e.target.closest("input,textarea,select,[contenteditable]") &&
    step(e.key === "ArrowDown" ? 1 : -1, e.repeat)
  ) {
    e.preventDefault();
    return;
  }
  if (e.key === "F3" && !walkBar.hidden && id("finder").hidden) {
    e.preventDefault();
    const to = walk.i + (e.shiftKey ? -1 : 1);
    if (to >= 0 && to < walk.found.total) openFound(walk.found, to);
    return;
  }
  if (e.key === "F9") {
    e.preventDefault();
    setMarkers(prefs.markers === "off" ? "native" : "off");
    return;
  }
  if (
    e.altKey &&
    !e.ctrlKey &&
    !e.shiftKey &&
    ["ArrowLeft", "ArrowRight"].includes(e.key)
  ) {
    e.preventDefault();
    travel(e.key === "ArrowLeft" ? -1 : 1);
    return;
  }
  if (e.ctrlKey && !e.shiftKey && e.code == "KeyH") {
    e.preventDefault();
    brush();
    return;
  }
  if (e.ctrlKey && e.shiftKey && e.code == "KeyC") {
    e.preventDefault();
    copyChosen(true);
    return;
  }
  if (e.altKey && ["PageDown", "PageUp"].includes(e.key)) {
    e.preventDefault();
    id(e.key === "PageDown" ? "next" : "prev").click();
    return;
  }
  if (e.key === "F6") {
    e.preventDefault();
    togglePoints();
    return;
  }
  if (e.ctrlKey && e.shiftKey && ["ArrowLeft", "ArrowRight"].includes(e.key)) {
    e.preventDefault();
    moveTab(active, active + (e.key === "ArrowLeft" ? 1 : -1));
    return;
  }
  if (e.ctrlKey && e.code == "KeyP") {
    e.preventDefault();
    pageSetup();
    return;
  }
  if (e.ctrlKey && e.code == "KeyM") {
    e.preventDefault();
    editNote();
    return;
  }
  if (e.key == "F7") {
    e.preventDefault();
    togglePane();
    return;
  }
  if (e.key == "F8") {
    e.preventDefault();
    id("full").click();
  }
  if (e.ctrlKey && e.code == "KeyF") {
    e.preventDefault();
    id("find").click();
  }
  if (
    !e.ctrlKey &&
    !e.altKey &&
    !e.metaKey &&
    !e.isComposing &&
    !e.target.closest("input,textarea,select,[contenteditable]") &&
    window.getSelection().isCollapsed &&
    /^[א-תa-zA-Z0-9]$/.test(e.key)
  ) {
    e.preventDefault();
    fill(e.key);
    return;
  }
  if (e.ctrlKey && e.code == "KeyD") {
    e.preventDefault();
    id("bookmark").click();
  }
};
// The keyboard is in the search field from the first moment. What is entered
// before the library is ready opens as soon as it is.
let starting = true,
  waiting = null;
q.focus({ preventScroll: true });
(async () => {
  let p = await call("preferences");
  if (p.error) storageError = p.error;
  Object.assign(prefs, p.prefs);
  firstDress();
  if (prefs.right === "notes") prefs.right = null;
  for (let [name, short, colour, shape] of p.commentators || [])
    looks.set(name, { short, colour, shape });
  apply();
  latest();
  if (!prefs.ready && !waiting && !q.value) q.blur();
  session = prefs.keep && prefs.last?.tabs?.length ? prefs.last : null;
  if (p.open) {
    guest = true;
    session = null;
    waiting = [p.open, false];
  }
  connect(await call("start"));
  if (storageError) {
    modal("הגנה על הנתונים האישיים");
    panel.append(
      node("p", storageError),
      node(
        "small",
        "הנתונים נמצאים בתיקייה %APPDATA%\\Iyun. אפשר לקרוא ספרים בלי לשמור שינויים.",
      ),
      button("שחזור מהגיבוי האחרון", async () => {
        const r = await call("recover");
        if (r.error) return notice(r.error);
        storageError = "";
        Object.assign(prefs, r.prefs);
        apply();
        restoreSides();
        dialog.close();
        notice("הגיבוי שוחזר. הקובץ הפגום נשמר לידו בשם preferences.damaged");
      }),
    );
  }
  drawSession();
  drawFresh();
  restoreSides();
  starting = false;
  drawToday();
  const held = (session?.tabs || []).filter((t) => t.pinned);
  if (session && prefs.resume && connection.path) await openSet(session);
  else if (held.length && connection.path && !tabs.length) bringPinned(held);
  if (waiting) await openRef(...waiting);
  else if (!dialog.open && prefs.ready) {
    q.focus({ preventScroll: true });
    if (current()) q.select();
  }
})();

// Menus share keyboard navigation and keep their anchor inside small windows.
const menu = id("menu");
let anchor;
function hideMenu() {
  anchor?.setAttribute("aria-expanded", "false");
  anchor = null;
  menu.hidden = true;
}
function dropdown(key, items) {
  let trigger = id(key);
  trigger.setAttribute("aria-haspopup", "menu");
  trigger.setAttribute("aria-expanded", "false");
  trigger.onclick = () => {
    if (anchor === trigger) {
      hideMenu();
      return;
    }
    hideMenu();
    anchor = trigger;
    trigger.setAttribute("aria-expanded", "true");
    menu.replaceChildren();
    for (let [title, fn, meta] of items()) {
      if (title === "-") {
        if (menu.lastChild && menu.lastChild.tagName !== "HR")
          menu.append(node("hr"));
        continue;
      }
      let b = button(title, () => {
        hideMenu();
        fn();
      });
      b.setAttribute("role", "menuitem");
      if (meta) b.append(node("small", meta));
      menu.append(b);
    }
    menu.hidden = false;
    let r = trigger.getBoundingClientRect();
    menu.style.left =
      Math.max(
        6,
        Math.min(innerWidth - menu.offsetWidth - 6, r.right - menu.offsetWidth),
      ) + "px";
    menu.style.top =
      Math.max(5, Math.min(innerHeight - menu.offsetHeight - 6, r.bottom + 5)) +
      "px";
    menu.firstChild?.focus({ preventScroll: true });
  };
}
function menuKeys(e) {
  if (menu.hidden) return false;
  let items = [...menu.querySelectorAll("button")],
    n = items.indexOf(document.activeElement);
  if (e.key === "Escape") {
    anchor.focus();
    hideMenu();
  } else if (e.key === "Tab") {
    hideMenu();
  } else if (["ArrowDown", "ArrowUp", "Home", "End"].includes(e.key)) {
    e.preventDefault();
    items[
      e.key === "Home"
        ? 0
        : e.key === "End"
          ? items.length - 1
          : (n + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length
    ]?.focus();
  }
  return true;
}
document.addEventListener("pointerdown", (e) => {
  if (!menu.contains(e.target) && !anchor?.contains(e.target)) hideMenu();
});
window.addEventListener("resize", hideMenu);
window.addEventListener("scroll", hideMenu);
dropdown("shelfMenu", () => [
  [(viewing("books") ? "✓ " : "") + "עץ ספרים מימין", () => toggleTree(), "F4"],
  ["חיפוש מילים או דיבור המתחיל", openSearch, "Ctrl+Shift+F"],
  ["נפתחו לאחרונה", () => records("history")],
  ["מקורות שמורים", () => records("saved")],
  ["הדגשות", allPaint, "Ctrl+H"],
  ["הערות אישיות", allNotes],
  ["חיבור למאגר", () => id("connect").click()],
  ["מדריך וקיצורים", () => id("guide").click()],
]);
function moveTab(from, to) {
  if (from === to || !tabs[from] || !tabs[to]) return;
  reading.snapshot();
  let selected = tabs[active];
  if (selected) selected.y = window.scrollY;
  tabs.splice(to, 0, tabs.splice(from, 1)[0]);
  tidyTabs();
  active = -1;
  show(tabs.indexOf(selected));
}
const tabItems = () => [
  ["חיפוש חדש", () => show(-1), "Ctrl+Enter לפתיחה"],
  ["סדרי לימוד", studySets],
  ...(session ? [["הלשוניות מהפעם הקודמת", () => openSet(session)]] : []),
  ...tabs.map((t, i) => [
    (i === active ? "✓ " : "") + t.data.label,
    () => show(i),
  ]),
  ...(active > 0 ? [["הזזה ימינה", () => moveTab(active, active - 1)]] : []),
  ...(current() && active < tabs.length - 1
    ? [["הזזה שמאלה", () => moveTab(active, active + 1)]]
    : []),
  ...(current()
    ? tabTools(active).filter((x) => x && x[1] !== reopenTab)
    : []),
  ...(shut.length
    ? [["פתיחה מחדש של לשונית שנסגרה", reopenTab, "Ctrl+Shift+T"]]
    : []),
];
dropdown("tabMenu", tabItems);
const viewItems = () => [
  ["כל ההגדרות", () => settings()],
  ["כל הפעולות", openActions, "Ctrl+K"],
  ...(current() ? [["ציוני המפרשים", legend, "F9 להסתרה"]] : []),
  [
    (prefs.rails ? "✓ " : "") + "סרגלי צד",
    () => {
      prefs.rails = !prefs.rails;
      restoreSides();
      save();
    },
  ],
  [
    (prefs.flow ? "✓ " : "") + "טקסט רציף",
    () => {
      prefs.flow = !prefs.flow;
      apply();
      save();
    },
  ],
  ...Object.entries({
    compact: "קומפקטית",
    dense: "צפופה",
    roomy: "מרווחת",
  }).map(([k, label]) => [
    (prefs.density === k ? "✓ " : "") + "תצוגה " + label,
    () => {
      prefs.density = k;
      apply();
      save();
    },
  ]),
  ["סגנון הממשק", () => settings("look")],
  ["ערכות צבע ומראה", openLook],
  ...(current()
    ? [
        ["מצב קריאה", () => id("full").click(), "F8"],
        ["מפרשים", togglePane, "F7"],
        ["הערה אישית", editNote, "Ctrl+M"],
        ["הדפסה, Word ו־PDF", pageSetup, "Ctrl+P"],
        ["דף מעוצב לרושם", pageForm],
      ]
    : []),
];
dropdown("viewMenu", viewItems);
// A note belongs to a whole source, to one line, or to chosen words.
// What is being written is kept here while other panes are opened.
let draft = null,
  notesOpen = false;
function noteBook(n) {
  return n.book || n.label.split(" · ")[0];
}
function noteHere(v, key, n) {
  return key === v.label || n.on === v.label || (n.snip && noteLine(v, n) >= 0);
}
function allNotes() {
  const panel = host("notes", "הערות אישיות"),
    v = current(),
    list = Object.entries(prefs.notes),
    here = v ? list.filter(([key, n]) => noteHere(v, key, n)) : [];
  if (draft && panel.dataset.view) panel.append(noteForm());
  const tools = node("div", "", "row");
  if (list.length) tools.append(button("ייצוא", exportForm, "copy"));
  tools.append(
    button("גיבוי לקובץ", exportNotes),
    button("שחזור מגיבוי", importNotes),
  );
  panel.append(tools);
  if (!list.length) {
    panel.append(
      node(
        "p",
        "כדי להוסיף הערה סמן מילים במקור ולחץ על ״הערה״, או לחץ על העיפרון.",
      ),
    );
    return;
  }
  if (v) {
    const tabs = node("div", "", "row viewTabs");
    for (const [open, label] of [
      [false, "הכול · " + list.length],
      [true, "המקור הפתוח · " + here.length],
    ]) {
      const b = button(label, () => {
        notesOpen = open;
        allNotes();
      });
      b.classList.toggle("chosen", notesOpen === open);
      tabs.append(b);
    }
    panel.append(tabs);
  }
  const shown = v && notesOpen ? here : list;
  if (!shown.length) panel.append(node("p", "אין הערות במקור הפתוח."));
  if (shown.length > 5) panel.append(filterBox(panel, "חיפוש בהערות"));
  const books = new Map();
  for (const x of shown) {
    const book = noteBook(x[1]);
    books.set(book, [...(books.get(book) || []), x]);
  }
  for (const [book, rows] of books) {
    panel.append(node("h4", book));
    for (const [key, n] of rows) {
      const row = node("div", "", "row"),
        b = button(
          n.label.startsWith(book)
            ? n.label.slice(book.length).replace(/^[ ,·]+/, "") || n.label
            : n.label,
          (e) => openNote(n, e),
          "book",
          n.label,
        );
      b.className = "entry";
      row.append(
        b,
        button("", () => editKey(key), "note", "עריכת ההערה"),
      );
      const item = node("div", "", "sift");
      item.append(row);
      if (n.words) item.append(node("p", n.words, "noteWords"));
      item.append(node("p", n.text, "noteBody"));
      panel.append(item);
    }
  }
}
async function openNote(n, e) {
  await openPlace(n.q, e);
  if (!n.snip) return;
  for (const p of document.querySelectorAll("[data-lid]")) {
    if (
      p.closest("dialog") ||
      Number(p.dataset.lid) !== n.lid ||
      (n.book && bookOf(Number(p.dataset.bid)) !== n.book) ||
      snippet(bodyText(p)) !== n.snip
    )
      continue;
    if (p.closest("section")) flashLine(p);
    else flashIn(p.parentElement, p);
    return;
  }
}
function editKey(key) {
  const n = prefs.notes[key];
  if (n) write({ key, base: { ...n }, text: n.text });
}
async function editNote(lid = null, pick = null) {
  if (typeof lid !== "number") lid = null;
  const v = current();
  if (!v) return;
  if (lid == null) pick ??= chosen();
  if (pick?.length) {
    const first = pick[0],
      text = bodyText(first.p),
      old = Object.entries(prefs.notes).find(([, n]) => {
        if (
          !n.words ||
          n.lid !== first.lid ||
          (n.book && n.book !== bookOf(first.bid)) ||
          n.snip !== first.snip ||
          (n.bid ?? first.bid) !== first.bid
        )
          return false;
        const from = settle({ from: n.from, to: n.to, text: n.first }, text);
        return (
          from >= 0 && from < first.to && first.from < from + n.first.length
        );
      });
    if (old) return editKey(old[0]);
    const line = first.p.closest("section") ? v.ids.indexOf(first.lid) : -1,
      base = {
        lid: first.lid,
        bid: first.bid,
        snip: first.snip,
        from: first.from,
        to: first.to,
        first: first.text,
        words: pick
          .map((x) => x.text)
          .join(" ")
          .replace(/\s+/g, " ")
          .slice(0, 1500),
      };
    if (line >= 0)
      Object.assign(base, {
        q: v.q,
        book: v.book,
        label: v.label + " · שורה " + (line + 1),
      });
    else {
      // The words are in a comment. The note belongs to that book.
      base.book = bookOf(first.bid);
      const r = await call("where", { bid: first.bid, lid: first.lid });
      if (r.error) {
        notice(r.error);
        return;
      }
      Object.assign(base, { q: r.q, label: r.label, on: v.label });
    }
    return write({
      key: JSON.stringify(["words", base.book, base.lid, base.snip, base.from]),
      base,
      text: "",
    });
  }
  // A selected line gets its own note. It is found again by its opening
  // words if line numbers change in a later release of the library.
  const line =
      lid != null
        ? v.ids.indexOf(lid)
        : v.pairMode === "cross"
          ? v.study?.line
          : v.line,
    has = line != null && line >= 0,
    old = has ? findNote(v, line)?.[0] : v.label;
  if (old && prefs.notes[old]) return editKey(old);
  write({
    key: has
      ? JSON.stringify(["line", v.book, v.ids[line], lineSnip(v, line)])
      : v.label,
    base: {
      q: v.q,
      book: v.book,
      label: has ? v.label + " · שורה " + (line + 1) : v.label,
      ...(has ? { bid: v.bid, lid: v.ids[line], snip: lineSnip(v, line) } : {}),
    },
    text: "",
  });
}
function dirty() {
  return !!draft && draft.text.trim() !== (prefs.notes[draft.key]?.text || "");
}
async function write(next) {
  // Another note that was begun is not lost.
  if (draft && draft.key !== next.key && dirty() && draft.text.trim())
    if (!(await saveDraft())) return;
  if (draft?.key !== next.key || !dirty()) {
    next.original = prefs.notes[next.key]?.text;
    draft = next;
  }
  if (railsOn()) allNotes();
  else {
    modal("הערה אישית");
    panel.append(noteForm());
  }
  (railsOn() ? sides.left.body : panel).querySelector("textarea")?.focus();
}
function noteForm() {
  const form = node("div", "", "noteForm"),
    area = node("textarea"),
    old = !!prefs.notes[draft.key],
    row = node("div", "", "row"),
    warning = node(
      "small",
      draft.base.words
        ? "Ctrl+Enter שומר. ההערה נשמרת במחשב זה."
        : "ההערה נשמרת במחשב זה. סימון מילים לפני פתיחת ההערה משייך אותה אליהן, ולחיצה על שורה משייכת אותה לשורה.",
    );
  area.maxLength = 4000;
  area.value = draft.text;
  area.placeholder = "שאלה לחזרה או הערה על הקטע…";
  area.setAttribute("aria-label", "תוכן ההערה");
  area.oninput = () => (draft.text = area.value);
  const done = async () => {
    const had = draft.text.trim(),
      error = await saveDraft(true);
    if (error) {
      warning.textContent = "השמירה נכשלה. " + error;
      return;
    }
    if (dialog.open) dialog.close();
    if (viewing("notes")) allNotes();
    notice(had ? "ההערה נשמרה" : old ? "ההערה נמחקה" : "אין הערה למקור זה");
  };
  area.onkeydown = (e) => {
    if (e.ctrlKey && e.key === "Enter") {
      e.preventDefault();
      e.stopPropagation();
      done();
    }
  };
  const commit = button("שמירה", done);
  commit.className = "primary";
  row.append(
    commit,
    button("ביטול", () => {
      draft = null;
      if (dialog.open) dialog.close();
      if (viewing("notes")) allNotes();
    }),
  );
  if (old)
    row.append(
      node("span", "", "grow"),
      button("מחיקה", () => {
        if (!confirm("למחוק את ההערה הזאת?")) return;
        draft.text = "";
        done();
      }),
    );
  form.append(node("strong", draft.base.label));
  if (draft.base.words) form.append(node("p", draft.base.words, "noteWords"));
  form.append(area, warning, row);
  return form;
}
// Returns true, or with `explain` the reason that it was not saved.
async function saveDraft(explain = false) {
  const editing = draft,
    { key, base } = editing,
    text = editing.text.trim();
  const r = await persist(() => {
    if (prefs.notes[key]?.text !== editing.original) return null;
    const notes = { ...prefs.notes };
    if (text)
      notes[key] = {
        ...base,
        text,
        day: base.day || new Date().toISOString().slice(0, 10),
      };
    else delete notes[key];
    return { notes };
  });
  if (r.error) {
    if (!explain) notice("ההערה לא נשמרה. " + r.error);
    return explain ? r.error : false;
  }
  editing.original = prefs.notes[key]?.text;
  if (draft !== editing || editing.text.trim() !== text)
    return explain ? "הטקסט השתנה תוך כדי שמירה, יש לשמור שוב" : false;
  draft = null;
  paintNote();
  repaint();
  paintSoon();
  return explain ? "" : true;
}
function paintNote() {
  let n = prefs.notes[current()?.label];
  id("note").classList.toggle("marked", !!n);
  id("note").title = n ? "עריכת ההערה האישית" : "הערה אישית (Ctrl+M)";
}
click("note", () => editNote());
function layout(v) {
  return (prefs.layouts[v.book] ??= { mode: "side", open: false, order: [] });
}
function resetPane() {
  document.body.classList.remove("comparing");
  document.querySelectorAll(".study").forEach((x) => x.remove());
  id("pairBody").onclick = null;
  $("section").scrollTop = 0;
  id("parallel").hidden = true;
  id("commentPane").hidden = true;
  document.body.classList.remove("side", "withPane");
  id("glosses").replaceChildren();
  id("commentTabs").replaceChildren();
  id("scope").hidden = true;
  id("filterComments").value = "";
  id("filterComments").hidden = true;
}
function initPane(v) {
  paintNote();
  id("parallelBtn").title = "השוואת טור ושולחן ערוך עם מפרשים לכל צד";
  id("parallelBtn").hidden = !["S", "U"].includes(v.kind);
  id("parallelBtn").textContent = v.kind === "U" ? "שו״ע" : "טור";
  id("directBtn").hidden = !v.direct;
  if (v.direct)
    id("directBtn").textContent =
      v.direct.name || v.direct.label.split(" ·")[0];
  if (v.pendingPair) v.pairMode = v.pendingPair;
  if (v.pairMode === undefined && v.direct) v.pairMode = "direct";
  if (v.pairMode) {
    showPair(v, v.pairMode);
    return;
  }
  if (v.expanded ?? layout(v).open) openPane(v);
}
function splitWidth(v, n) {
  const width = Math.min(60, Math.max(36, Math.round(n)));
  layout(v).width = width;
  id("spread").style.setProperty("--pane", width + "%");
  id("divider").setAttribute("aria-valuenow", width);
}
const divider = id("divider");
divider.onpointerdown = (e) => {
  divider.setPointerCapture(e.pointerId);
  document.body.classList.add("dragging");
};
divider.onpointermove = (e) => {
  if (divider.hasPointerCapture(e.pointerId) && current()) {
    let r = id("spread").getBoundingClientRect();
    splitWidth(current(), (100 * (e.clientX - r.left)) / r.width);
  }
};
divider.onlostpointercapture = () => {
  document.body.classList.remove("dragging");
  save();
};
divider.onkeydown = (e) => {
  if (["ArrowLeft", "ArrowRight"].includes(e.key)) {
    e.preventDefault();
    splitWidth(
      current(),
      layout(current()).width + (e.key === "ArrowLeft" ? -2 : 2),
    );
    save();
  }
};
divider.ondblclick = () => {
  splitWidth(current(), 46);
  save();
};
function positionPane(v) {
  splitWidth(v, layout(v).width || 46);
  document.body.classList.add("withPane");
  document.body.classList.toggle("side", layout(v).mode === "side");
  id("mode").textContent = layout(v).mode === "side" ? "⇩" : "⇄";
  id("mode").title =
    layout(v).mode === "side" ? "הצגה מתחת למקור" : "הצגה לצד המקור";
}
function closePane() {
  reading.snapshot();
  remember();
  let v = current();
  v.expanded = false;
  layout(v).open = false;
  v.line = null;
  save();
  resetPane();
  paintSource();
}
function togglePane() {
  if (current()?.pairMode === "cross") {
    toggleStudy(current());
    return;
  }
  if (!id("commentPane").hidden) {
    closePane();
    return;
  }
  let v = current();
  openPane(v);
  if (innerWidth < 850 || layout(v).mode === "below")
    id("commentPane").scrollIntoView({ block: "start" });
}
function arrange(mode) {
  let v = current();
  layout(v).mode = mode;
  save();
  openPane(v);
  if (mode === "below") id("commentPane").scrollIntoView({ block: "nearest" });
}
click("hidePane", closePane);
click("mode", () =>
  arrange(layout(current()).mode === "side" ? "below" : "side"),
);
const commentItems = () =>
  current()?.pairMode === "cross"
    ? [
        [
          "מפרשי הטור",
          () =>
            toggleStudy(current().kind === "U" ? current() : current().cross),
        ],
        [
          "מפרשי השולחן ערוך",
          () =>
            toggleStudy(current().kind === "S" ? current() : current().cross),
        ],
        ["יציאה מההשוואה ופתיחת מפרשים", () => openPane(current())],
      ]
    : [
        [
          id("commentPane").hidden ? "פתיחת מפרשים" : "הסתרת מפרשים",
          togglePane,
          "F7",
        ],
        ["בחירת מפרשים וסדר", choose],
        ["עין משפט, מסורת הש״ס והפניות", openRelated, "Ctrl+E"],
        ...(innerWidth >= 850 ? [["לצד המקור", () => arrange("side")]] : []),
        ["מתחת למקור", () => arrange("below")],
        [
          "כל הפירושים שנבחרו",
          async () => {
            let v = current();
            v.which = "all";
            await openPane(v);
          },
        ],
        [
          "איפוס תצוגה לספר זה",
          () => {
            let v = current();
            delete prefs.layouts[v.book];
            v.which = null;
            v.line = null;
            save();
            openPane(v);
          },
        ],
      ];
const syncItems = () => [
  [
    prefs.autoFollow ? "השהיית סנכרון הגלילה" : "הפעלת סנכרון הגלילה",
    () => {
      prefs.autoFollow = !prefs.autoFollow;
      reading.update();
      save();
    },
  ],
  ...(prefs.autoFollow ? [["סנכרון עכשיו למקור", reading.update]] : []),
];
dropdown("comments", () => [...commentItems(), ...syncItems()]);
async function groups(v) {
  if (!v.links)
    v.links = call("links", {
      ids: v.ids,
      bid: v.bid,
      tur: v.kind === "U" ? v.book : null,
      siman: v.siman,
    });
  let res = await v.links;
  if (res.error) {
    v.links = null;
    throw Error(res.error);
  }
  if (res.warning && !v.warnedLinks) {
    v.warnedLinks = true;
    notice(res.warning);
  }
  v.groups = res.groups;
  return v.groups;
}
function sorted(v) {
  let order = layout(v).order;
  let rank = (g) => {
    let n = order.indexOf(g.title);
    return n < 0 ? Infinity : n;
  };
  return [...v.groups].sort((a, b) => rank(a) - rank(b));
}
function selected(v) {
  let list = sorted(v),
    order = layout(v).order,
    chosen = list.filter((g) => order.includes(g.title));
  if (!order.length) return list;
  return chosen;
}
async function choose() {
  let v = current();
  modal("בחירת מפרשים");
  panel.textContent = "איתור קישורים…";
  try {
    await groups(v);
  } catch (e) {
    panel.textContent = e.message;
    return;
  }
  if (
    v !== current() ||
    !dialog.open ||
    id("title").textContent !== "בחירת מפרשים"
  )
    return;
  if (!v.groups.length) {
    panel.textContent = "לא נמצאו פירושים מקושרים בקטע זה.";
    return;
  }
  let list = sorted(v),
    order = layout(v).order;
  let chosen = new Set(order.length ? order : list.map((g) => g.title));
  let filter = node("input");
  filter.placeholder = "סינון לפי שם מפרש";
  let rows = node("div"),
    tools = node("div", "", "row");
  function draw() {
    rows.replaceChildren();
    list.forEach((g, i) => {
      if (!fold(g.title).includes(fold(filter.value))) return;
      let r = node("div", "", "row"),
        label = node("label"),
        c = node("input");
      c.type = "checkbox";
      c.checked = chosen.has(g.title);
      c.onchange = () =>
        c.checked ? chosen.add(g.title) : chosen.delete(g.title);
      label.append(c, g.title + " (" + g.entries.length + ")");
      label.className = "grow";
      function move(d) {
        [list[i], list[i + d]] = [list[i + d], list[i]];
        draw();
      }
      let up = button("↑", () => move(-1), null, "הזזה למעלה"),
        down = button("↓", () => move(1), null, "הזזה למטה");
      up.disabled = i === 0;
      down.disabled = i === list.length - 1;
      r.append(label, up, down);
      rows.append(r);
    });
  }
  filter.oninput = draw;
  let commit = button("הצגה", () => {
    let names = list.map((g) => g.title).filter((t) => chosen.has(t));
    if (!names.length) {
      help.textContent = "בחר לפחות מפרש אחד או לחץ על כל המפרשים.";
      return;
    }
    let l = layout(v);
    l.order = names.concat(
      order.filter((t) => !list.some((g) => g.title === t)),
    );
    l.which = names[0];
    v.which = null;
    v.line = null;
    save();
    dialog.close();
    openPane(v);
  });
  let help = node(
    "small",
    "הסדר והבחירה יישמרו לספר זה. בעזרת החצים אפשר לשנות את הסדר.",
  );
  commit.className = "primary";
  tools.append(
    button("כל המפרשים", () => {
      layout(v).order = [];
      layout(v).which = null;
      v.which = null;
      save();
      dialog.close();
      openPane(v);
    }),
    button("ניקוי בחירה", () => {
      chosen.clear();
      draw();
    }),
    node("span", "", "grow"),
    commit,
  );
  panel.replaceChildren(help, filter, tools, rows);
  draw();
}
click("choose", choose);
let renderToken = 0;
async function openPane(v) {
  if (!v || v !== current()) return;
  reading.snapshot();
  v.pendingPair = null;
  v.pairToken = null;
  if (v.pairMode === "cross") resetPane();
  id("parallel").hidden = true;
  v.pairMode = null;
  let l = layout(v);
  if (!l.open) {
    l.open = true;
    save();
  }
  v.expanded = true;
  id("commentPane").hidden = false;
  positionPane(v);
  if (
    !$("section").dataset.reading ||
    $("section").dataset.reading === "base-cross"
  )
    reading.bases(v);
  id("glosses").textContent = "איתור מפרשים מקושרים…";
  try {
    await groups(v);
  } catch (e) {
    if (v === current()) id("glosses").textContent = e.message;
    return;
  }
  if (v === current() && v.expanded) drawPane(v);
}
function paintSource() {
  let v = current();
  if (!v) return;
  followSides();
  let linked = new Set(
    v.groups ? selected(v).flatMap((g) => g.entries.flatMap((e) => e.src)) : [],
  );
  Array.from($("section").children).forEach((p, i) => {
    p.classList.toggle("linked", !!v.expanded && linked.has(v.ids[i]));
    p.classList.toggle("lineFocus", v.line === i);
    p.classList.toggle("targetLine", !!v.direct?.linked.includes(v.ids[i]));
    p.title = v.expanded
      ? "לחיצה לסינון לפי שורה זו"
      : "לחיצה לפתיחת מפרשים לשורה זו";
  });
}
function selectLine(i) {
  if (!window.getSelection().isCollapsed) return;
  let v = current();
  if (v.pairMode === "cross") {
    studyFilter(v, i);
    return;
  }
  v.line = v.line === i ? null : i;
  v.which = "all";
  id("filterComments").value = "";
  openPane(v);
  if (layout(v).mode === "below" || innerWidth < 850)
    id("commentPane").scrollIntoView({ block: "start" });
}
function fold(s) {
  return s
    .replace(/[\u0591-\u05bd\u05bf-\u05c7״׳'"]/g, "")
    .toLowerCase()
    .trim();
}
function shortName(g, v) {
  let name = g.title.split(" על ")[0];
  return v.groups.filter((x) => x.title.split(" על ")[0] === name).length === 1
    ? name
    : g.title;
}
function chooseTab(v, g) {
  v.which = g?.id ?? "all";
  layout(v).which = g?.title ?? "*";
  save();
  drawPane(v);
}
function drawPane(v) {
  let list = selected(v),
    l = layout(v),
    bar = id("commentTabs"),
    scope = id("scope");
  bar.replaceChildren();
  scope.replaceChildren();
  scope.hidden = v.line == null;
  if (!scope.hidden)
    scope.append(
      node(
        "small",
        "לפי שורה " +
          (v.line + 1) +
          " · " +
          visibleText(v.lines[v.line]).slice(0, 44),
      ),
      button(
        "כל הקטע",
        () => {
          v.line = null;
          drawPane(v);
        },
        "x",
      ),
    );
  if (v.which == null)
    v.which =
      l.which === "*"
        ? "all"
        : (list.find((g) => g.title === l.which) || list[0])?.id;
  if (v.which !== "all" && !list.some((g) => g.id === v.which))
    v.which = list[0]?.id;
  if (list.length) {
    let all = button("הכול", () => chooseTab(v, null));
    if (v.which === "all") all.className = "chosen";
    bar.append(all);
    for (let g of list) {
      let count = g.entries.filter(
        (e) => v.line == null || e.src.includes(v.ids[v.line]),
      ).length;
      let b = button(
        shortName(g, v) + " · " + count,
        () => chooseTab(v, g),
        null,
        g.title,
      );
      if (g.id === v.which) b.className = "chosen";
      bar.append(b);
    }
    let target = bar.querySelector(".chosen");
    if (target) {
      let box = target.getBoundingClientRect(),
        r = bar.getBoundingClientRect();
      if (box.left < r.left || box.right > r.right)
        bar.scrollLeft += box.left - r.left;
    }
  }
  paintSource();
  drawGlosses(v);
}
async function drawGlosses(v) {
  reading.snapshot(id("glosses"));
  remember();
  let token = ++renderToken,
    box = id("glosses"),
    filter = fold(id("filterComments").value);
  let valid = () => v === current() && v.expanded && token === renderToken;
  let list = selected(v).filter((g) => v.which === "all" || g.id === v.which);
  if (!list.length) {
    box.textContent = v.groups.length
      ? "המפרשים שבחרת אינם מקושרים לקטע הזה. אפשר לשנות את הבחירה."
      : "לא נמצאו פירושים מקושרים לקטע הזה במאגר.";
    return;
  }
  box.textContent = "טוען פירושים…";
  let shown = 0,
    missing = 0;
  let frag = document.createDocumentFragment();
  for (let g of list) {
    let entries = g.entries.filter(
      (e) => v.line == null || e.src.includes(v.ids[v.line]),
    );
    if (!entries.length) continue;
    g.texts ??= new Map();
    let ids = entries.filter((e) => !g.texts.has(e.id)).map((e) => e.id);
    if (ids.length) {
      let r = await call("texts", { bid: g.id, ids });
      if (!valid()) return;
      if (r.error) {
        box.textContent = r.error;
        return;
      }
      for (let item of r.items) g.texts.set(item.id, item);
      g.credit = r.credit;
      g.locked = r.locked;
    }
    let title = true,
      pane;
    for (let e of entries) {
      let item = g.texts.get(e.id);
      if (!item) {
        missing++;
        continue;
      }
      if (
        filter &&
        !fold(item.text + " " + (item.label || "") + " " + g.title).includes(
          filter,
        )
      )
        continue;
      if (title) {
        pane = reading.group(
          frag,
          g,
          $("section"),
          node("h4", visibleText(g.title)),
          filter ? false : (v.ids[v.line] ?? null),
        );
        if (g.credit) pane.append(node("small", g.credit, "credit"));
        title = false;
      }
      let card = node("div", "", "gloss"),
        line = node("div", "", "row");
      let refs = e.src
        .map((s) => v.ids.indexOf(s))
        .filter((i) => i >= 0)
        .sort((a, b) => a - b);
      let heading = visibleText(item.label || g.title);
      let brief = heading.startsWith(visibleText(g.title))
        ? heading.slice(visibleText(g.title).length).replace(/^[ ,·]+/, "")
        : heading;
      line.title = heading;
      card.dataset.refs = refs.join(" ");
      card.onpointerenter = () => highlight("source", refs);
      card.onpointerleave = clearHighlight;
      line.append(
        node("small", brief, "grow"),
        button(
          "",
          () => copyText(heading + "\n" + item.text, g.locked),
          "copy",
          "העתקת הפירוש",
        ),
      );
      let links = node("div", "", "refs");
      for (let i of refs)
        links.append(
          button(
            "↗ שורה " + (i + 1),
            () => {
              let p = $("section").children[i];
              p.scrollIntoView({ block: "center" });
              p.classList.add("flash");
              setTimeout(() => p.classList.remove("flash"), 2400);
            },
            null,
            visibleText(v.lines[i]).slice(0, 120),
          ),
        );
      const para = node("p", visibleText(item.text));
      para.classList.toggle("locked", !!g.locked);
      addAnchors(para, item.text, item.markers, g.id, item.id);
      card.append(line, para, links);
      card.dataset.place = e.id;
      card.readRefs = e.src;
      pane.append(card);
      shown++;
    }
  }
  if (!valid()) return;
  if (missing) frag.append(node("small", "שורות חסרות במאגר: " + missing));
  if (!shown && !missing)
    frag.append(
      node(
        "small",
        filter
          ? "לא נמצאו תוצאות בפירושים שנבחרו."
          : "אין פירוש מקושר לשורה זו בבחירה הנוכחית.",
      ),
    );
  box.replaceChildren(frag);
  reading.finish(box, $("section"), filter || v.line != null);
}
id("filterComments").oninput = () => {
  let v = current();
  if (v?.groups) drawGlosses(v);
};

// The tree is lazy: only an expanded book requests its table of contents.
let catalog = null;
async function openTree() {
  const filter = id("dockFilter"),
    open = node("div", "", "tree"),
    tree = node("div", "", "tree shelves"),
    whole = node("div", "", "tree shelves");
  open.id = "openBook";
  id("dockBody").replaceChildren(open, tree, whole);
  catalog = (await call("catalog")).books;
  if (!tree.isConnected) return;
  function render() {
    tree.replaceChildren();
    let needle = fold(filter.value)
      .replace(/[ךםןףץ]/g, (c) => "כמנפצ"["ךםןףץ".indexOf(c)])
      .replaceAll(",", "");
    for (let [kind, title] of Object.entries(kinds)) {
      let list = catalog.filter(
        ([type, t, names]) =>
          type === kind &&
          (!needle ||
            fold(t).includes(needle) ||
            names.some((n) => n.includes(needle)) ||
            fold(title).includes(needle)),
      );
      if (!list.length) continue;
      let group = node("details"),
        summary = node("summary", title);
      summary.append(node("small", String(list.length)));
      group.append(summary);
      group.open = !!needle;
      for (let [k, t] of list) {
        let book = node("details"),
          name = node(
            "summary",
            t.replace(/^(שולחן ערוך|טור|משנה תורה)[, ]+/, ""),
          );
        book.append(name);
        book.className = "isBook";
        group.append(book);
        book.ontoggle = async () => {
          if (!book.open || book.dataset.loaded) return;
          book.dataset.loaded = "1";
          let f = node("form"),
            input = node("input"),
            go = node("button", "פתיחה");
          input.placeholder =
            k === "B"
              ? "דף ועמוד, למשל כג:"
              : k === "S"
                ? "סימן וסעיף, למשל קי ג"
                : k === "U"
                  ? "סימן"
                  : "פרק ומספר";
          input.maxLength = 40;
          go.type = "submit";
          go.className = "primary";
          f.append(input, go);
          book.append(f);
          function launch(query, e) {
            if (connection.path) openPlace(query, e);
            else fill(query);
          }
          f.onsubmit = (e) => {
            e.preventDefault();
            if (input.value.trim()) launch(t + " " + input.value.trim(), e);
            else fill(t + " ");
          };
          let data = await call("toc", { q: t });
          let rows = node("div", "", "treeRows");
          book.append(rows);
          if (!data.sections?.length) {
            rows.append(
              node("small", "אין כותרות זמינות. אפשר להקליד מספר למעלה."),
            );
            return;
          }
          for (let [label, query] of data.sections)
            rows.append(button(label, (e) => launch(query, e)));
        };
      }
      tree.append(group);
    }
  }
  filter.oninput = () => {
    dockSide();
    render();
    drawLibrary(whole, filter.value);
  };
  filter.oninput();
  followBook();
}
function scrollLinked(v) {
  let p = $("section .targetLine");
  if (p && v.direct) {
    p.scrollIntoView({ block: "center" });
    p.classList.add("flash");
    setTimeout(() => p.classList.remove("flash"), 1700);
  }
  if (v.direct?.focus != null)
    flashIn(id("pairBody"), id("pairBody").children[v.direct.focus]);
}
function hidePair() {
  reading.snapshot();
  let v = current();
  if (!v) return;
  v.pairToken = null;
  v.pendingPair = null;
  v.pairMode = null;
  v.expanded = false;
  resetPane();
  paintSource();
  reading.bases(v);
}
click("pairClose", hidePair);
click("parallelBtn", () => showPair(current(), "cross", true));
click("directBtn", () => showPair(current(), "direct", true));
async function showPair(v, mode, manual = false) {
  reading.snapshot();
  let peer = v.kind === "U" ? "שולחן ערוך" : "טור",
    query = peer + " " + v.part + " " + v.siman;
  const pair = id("parallel"),
    body = id("pairBody"),
    meta = id("pairInfo"),
    tools = id("pairTools");
  const token = Symbol();
  v.pairToken = token;
  let cross = mode === "cross";
  if (cross && !v.cross) {
    v.pendingPair = mode;
    v.pairMode = null;
    info("מחפש את הסימן המקביל…");
    let result = await call("open", { q: query });
    if (current() !== v || token !== v.pairToken) return;
    v.pendingPair = null;
    if (result.error) {
      if (!v.cross && v.pairMode === "cross") v.pairMode = null;
      info(result.error, true);
      return;
    }
    info();
    v.cross = result;
    v.cross.study = v.peerStudy;
  }
  if (cross && v.direct && !v.study) {
    v.study = { title: v.direct.title };
  }
  v.pendingPair = null;
  v.pairMode = mode;
  v.expanded = false;
  v.line = null;
  resetPane();
  paintSource();
  pair.hidden = false;
  document.body.classList.add("side", "withPane");
  splitWidth(v, layout(v).width || 46);
  let data = cross ? v.cross : v.direct;
  id("pairHeading").textContent = data.label;
  meta.replaceChildren();
  body.replaceChildren();
  tools.replaceChildren();
  let lines = cross ? data.lines : data.items.map((x) => x.text);
  paintPair(v);
  body.scrollTop = 0;
  click("pairCopy", () =>
    copyText(data.label + "\n\n" + lines.join("\n\n"), data.locked),
  );
  body.classList.toggle("locked", !!data.locked);
  if (cross) {
    document.body.classList.add("comparing");
    mountStudy(v, $("article"), $("section"));
    mountStudy(data, pair, body);
    body.onclick = (e) => {
      let p = e.target.closest("p");
      if (p && window.getSelection().isCollapsed) {
        const seif = seifAt(data, body, p, e);
        studyFilter(data, [...body.children].indexOf(p));
        followSeif(v, $("section"), seif);
      }
    };
    meta.append(
      node(
        "small",
        prefs.seif ? "לחיצה על סעיף מציגה את מקבילו בצד השני" : "לפי חלק וסימן",
      ),
    );
    tools.append(button("פתיחה בלשונית", () => openRef(query, true), "plus"));
    if (v.direct)
      tools.append(button("חזרה לפירוש", () => showPair(v, "direct")));
  } else {
    meta.append(
      node("small", visibleText(data.title)),
      node(
        "small",
        data.tur || data.beside
          ? data.method
          : (data.inferred
              ? "מספור משוער לפי הסדר בסימן"
              : {
                  heading: "מספר לפי כותרות הספר",
                  marker: "מספר לפי האות שבשולחן ערוך",
                }[data.numbering] || "מספר לפי מראה המקום במאגר") +
              " · " +
              data.method,
        data.inferred ? "inferred" : "",
      ),
      ...(data.credit ? [node("small", data.credit, "credit")] : []),
    );
    if (data.linked.length)
      tools.append(button("לשורה המקושרת", () => scrollLinked(v), "book"));
    if (data.beside)
      tools.append(
        button("פתיחה כספר", () => openRef(data.alone, true), "plus"),
      );
    tools.append(button("לכל המפרשים", () => openPane(v)));
  }
  reading.bases(v);
  if (manual && innerWidth < 850) pair.scrollIntoView({ block: "start" });
}

function clearHighlight() {
  document
    .querySelectorAll(".related")
    .forEach((n) => n.classList.remove("related"));
}
function highlight(side, index) {
  clearHighlight();
  if (!prefs.sync || !current()?.expanded) return;
  if (side === "source") {
    for (let i of index) $("section").children[i]?.classList.add("related");
  } else
    document
      .querySelectorAll('.gloss[data-refs~="' + index + '"]')
      .forEach((n) => n.classList.add("related"));
}
// One press takes the points away, and the next brings back what was shown.
function togglePoints() {
  if (prefs.marks !== "plain") {
    prefs.unpointed = prefs.marks;
    setMarks("plain");
  } else setMarks(markLabels[prefs.unpointed] ? prefs.unpointed : "source");
}
function setMarks(mode) {
  prefs.marks = mode;
  apply();
  repaint();
  save();
}
const pointItems = () =>
  Object.entries(markLabels).map(([key, label]) => [
    (prefs.marks === key ? "✓ " : "") + label,
    () => setMarks(key),
  ]);
dropdown("points", pointItems);
click("findComment", () => {
  let field = id("filterComments");
  field.hidden = !field.hidden;
  if (!field.hidden) {
    field.focus();
    field.select();
  } else {
    field.value = "";
    if (current()?.groups) drawGlosses(current());
  }
});
// Re-render from the untouched strings, keeping the first visible paragraph
// at the same position even when diacritics change line breaks.
async function repaint() {
  reading.snapshot();
  let v = current();
  if (!v) return;
  const top = $("nav").getBoundingClientRect().bottom;
  let first = Array.from($("section").children).find(
    (p) => p.getBoundingClientRect().bottom > top,
  );
  const anchor = first?.getBoundingClientRect().top,
    idx = first?.dataset.idx,
    pairY = id("pairBody").scrollTop;
  const oldMatch = at;
  renderText(id("needle").value);
  if (matches.length && oldMatch > 0) jump(oldMatch);
  if (v.expanded && v.groups) {
    const scopeLabel = id("scope").querySelector("small");
    if (scopeLabel && v.line != null)
      scopeLabel.textContent =
        "לפי שורה " +
        (v.line + 1) +
        " · " +
        visibleText(v.lines[v.line]).slice(0, 44);
    await drawGlosses(v);
    if (current() !== v) return;
    // Each visible commentary restores its own place.
  }
  if (v.pairMode) {
    paintPair(v);
    if (v.pairMode === "cross") {
      drawStudy(v);
      drawStudy(v.cross);
    }
    id("pairBody").scrollTop = pairY;
    reading.bases(v);
  }
  if (idx !== undefined && !matches.length && $("section").children[idx])
    window.scrollBy(
      0,
      $("section").children[idx].getBoundingClientRect().top - anchor,
    );
}

// The lookup field lives in the persistent header while reading.
const markerLabels = {
  native: "ציונים",
  linked: "ציונים וקישורים",
  off: "ללא ציונים",
};
function resizeReader() {
  let root = document.body.style;
  root.setProperty("--headH", $("header").offsetHeight + "px");
  root.setProperty("--navH", $("nav").offsetHeight + "px");
  root.setProperty("--findH", id("finder").offsetHeight + "px");
}
let resizeFrame = 0;
function scheduleReader() {
  if (resizeFrame) return;
  resizeFrame = requestAnimationFrame(() => {
    resizeFrame = 0;
    resizeReader();
    placeSides();
  });
}
const readerObserver = new ResizeObserver(scheduleReader);
for (let n of [$("header"), $("nav"), id("finder")]) readerObserver.observe(n);
function lookupContext() {
  let v = current();
  if (!v) return {};
  return {
    kind: v.kind,
    book: v.book,
    siman: v.siman,
    part: v.part,
    directName: v.direct?.name || v.direct?.label.split(" ·")[0],
  };
}
q.addEventListener("focus", () => {
  if (q.value === current()?.q) q.select();
});
function setMarkers(mode) {
  prefs.markers = mode;
  apply();
  repaint();
  save();
  if (
    mode === "native" &&
    current() &&
    !current().markers?.some((a) => a.length) &&
    !current().pairMode
  )
    notice("אין ציונים בתוך המקור הזה. אפשר לבחור ציונים וקישורים");
}
const markerItems = () => [
  ["מקרא הציונים: מה שייך למי", legend],
  ...Object.entries({
    native: "ציונים בתוך הטקסט",
    linked: "גם קישורים בסוף השורה",
    off: "הסתרת הציונים",
  }).map(([key, label]) => [
    (prefs.markers === key ? "✓ " : "") + label,
    () => setMarkers(key),
  ]),
  ...[
    ["names", "שם המפרש ליד הציון"],
    ["cites", "מראי מקומות לחיצים"],
  ].map(([key, label]) => [
    (prefs[key] ? "✓ " : "") + label,
    () => {
      prefs[key] = !prefs[key];
      repaint();
      save();
    },
  ]),
];
dropdown("markers", markerItems);
function paintPair(v) {
  const body = id("pairBody"),
    cross = v.pairMode === "cross";
  body.replaceChildren();
  const items = cross
    ? v.cross.lines.map((text, i) => ({
        text,
        id: v.cross.ids[i],
        markers: v.cross.markers?.[i],
      }))
    : v.direct.items;
  for (let item of items) {
    let p = node("p", visibleText(item.text));
    addAnchors(
      p,
      item.text,
      item.markers,
      cross ? v.cross.bid : v.direct.bid,
      item.id,
    );
    if (!cross && v.direct.beside) besideItem(v, item, p);
    body.append(p);
  }
  if (prefs.markers === "linked")
    appendLineLinks(
      cross ? v.cross : { bid: v.direct.bid, ids: items.map((i) => i.id) },
      body,
      v,
    );
}
function canonical(s) {
  return fold(s || "").replace(/[^א-תa-z0-9]/g, "");
}
// Every commentator has a colour and a shape of its own. Those that are not
// in the table get a free pair, and keep it as long as the program is open.
const looks = new Map(),
  shapes = "plain square round curly box line pill angle dots double".split(
    " ",
  );
function nameOf(m) {
  return m.name || m.who || "";
}
function look(name) {
  if (!looks.has(name)) {
    let n = 0;
    for (let c of name) n = (n * 31 + c.charCodeAt(0)) % 90;
    const taken = new Set(
      [...looks.values()].filter((l) => l.auto).map((l) => l.auto - 1),
    );
    for (let i = 0; i < 90 && taken.has(n); i++) n = (n + 7) % 90;
    looks.set(name, {
      short: name.split(" ").slice(0, 2).join(" "),
      colour: n % 9,
      shape: shapes[Math.floor(n / 9)],
      auto: n + 1,
    });
  }
  return looks.get(name);
}
function dress(b, name, label) {
  const { short, colour, shape } = look(name);
  b.className = "cue c" + colour + " s-" + shape;
  // A single letter needs no geresh to be read as a number here.
  b.dataset.label =
    (prefs.names ? short + " " : "") + label.replace(/^([א-ת])[׳']$/, "$1");
}
function hides(m) {
  if (m.seif) return false;
  if (m.cite) return !prefs.cites;
  if (prefs.markers === "off") return true;
  return !m.note && prefs.hidden.includes(nameOf(m));
}
// Which commentators are marked in what is now on the screen.
function present() {
  const v = current(),
    count = new Map();
  if (!v) return count;
  const lists = [
    ...(v.markers || []),
    ...(v.pairMode === "cross" ? v.cross?.markers || [] : []),
    ...(v.pairMode === "direct" ? v.direct.items.map((i) => i.markers) : []),
    // The commentaries count once they have been read again.
    ...(v.expanded && v.groups ? selected(v) : [])
      .filter((g) => v.which === "all" || g.id === v.which)
      .flatMap((g) => [...(g.texts?.values() || [])].map((i) => i.markers)),
  ];
  for (let m of lists.flat())
    if (m && !m.seif && !m.cite && !m.note)
      count.set(nameOf(m), (count.get(nameOf(m)) || 0) + 1);
  return count;
}
function legend() {
  const panel = host("legend", "מקרא הציונים");
  const count = [...present()].sort((a, b) => b[1] - a[1]);
  if (!count.length) {
    panel.append(node("p", "אין ציוני מפרשים בקטע שמוצג כעת."));
    return;
  }
  const change = (names, on) => {
    prefs.hidden = prefs.hidden.filter((n) => !names.includes(n));
    if (!on) prefs.hidden.push(...names);
    if (on && prefs.markers === "off") {
      prefs.markers = "native";
      apply();
    }
    repaint();
    save();
  };
  const rows = node("div", "", "legend"),
    tools = node("div", "", "row");
  const draw = () => {
    rows.replaceChildren();
    for (let [name, n] of count) {
      let row = node("label"),
        box = node("input"),
        mark = node("span");
      box.type = "checkbox";
      box.checked = prefs.markers !== "off" && !prefs.hidden.includes(name);
      box.onchange = () => {
        // Turning one on from a clean page brings back only that one.
        if (prefs.markers === "off")
          prefs.hidden = [
            ...new Set([...prefs.hidden, ...count.map((c) => c[0])]),
          ];
        change([name], box.checked);
        draw();
      };
      dress(mark, name, "א");
      row.append(
        box,
        mark,
        node("span", name, "grow"),
        node("small", String(n)),
      );
      rows.append(row);
    }
  };
  const all = count.map((c) => c[0]);
  tools.append(
    button("הצגת כולם", () => {
      change(all, true);
      draw();
    }),
    button("הסתרת כולם", () => {
      change(all, false);
      draw();
    }),
    button("שם ליד הציון", () => {
      prefs.names = !prefs.names;
      repaint();
      save();
      draw();
    }),
  );
  panel.append(
    node("small", "אפשר להסתיר מפרש אחד או יותר. הבחירה נשמרת לכל הספרים."),
    tools,
    rows,
  );
  draw();
}
function sameBook(g, m) {
  let names = [g.title, g.collective, shortTitle(g.title)]
    .map(canonical)
    .filter(Boolean);
  return [m.who, m.name].some((n) => n && names.includes(canonical(n)));
}
// A source quoted in the text opens beside what is being read.
// Resting on a mark shows how the comment opens, without leaving the line.
const tip = id("tip"),
  peeked = new Map();
let libraryGeneration = 0,
  peekTimer,
  peekToken = 0;
function hidePeek() {
  clearTimeout(peekTimer);
  peekToken++;
  tip.hidden = true;
}
function peekable(b, bid, lid, m) {
  const title = b.title;
  b.onpointerenter = () => {
    hidePeek();
    const on = prefs.peek && !dialog.open;
    b.title = on ? "" : title;
    if (on) peekTimer = setTimeout(() => peek(b, bid, lid, m, title), 320);
  };
  b.onpointerleave = hidePeek;
}
async function peek(b, bid, lid, m, title) {
  const generation = libraryGeneration,
    token = ++peekToken,
    key = [bid, lid, m.book, m.raw, m.label].join();
  if (!peeked.has(key)) {
    const hit = await call("cue", {
      bid,
      lid,
      at: m.raw,
      number: m.number ?? null,
      book: m.book,
    });
    if (generation !== libraryGeneration || token !== peekToken) return;
    const g = hit.groups?.find((g) => g.id === m.book),
      r = g && (await call("texts", { bid: g.id, ids: g.ids.slice(0, 4) }));
    if (
      !r ||
      r.error ||
      generation !== libraryGeneration ||
      token !== peekToken
    )
      return;
    if (peeked.size > 300) peeked.clear();
    peeked.set(key, r.items.map((i) => i.text).join(" "));
  }
  if (token !== peekToken || !b.isConnected || dialog.open) return;
  const text = visibleText(peeked.get(key));
  if (!text) return;
  const end =
    text.length > 420
      ? text.lastIndexOf(" ", 420) > 0
        ? text.lastIndexOf(" ", 420)
        : 420
      : text.length;
  tip.replaceChildren(
    node("strong", title),
    node("p", text.slice(0, end) + (end < text.length ? " …" : "")),
  );
  tip.hidden = false;
  const r = b.getBoundingClientRect(),
    below = r.bottom + 8 + tip.offsetHeight < innerHeight;
  tip.style.left =
    Math.max(
      8,
      Math.min(innerWidth - tip.offsetWidth - 8, r.right - tip.offsetWidth),
    ) + "px";
  tip.style.top =
    Math.max(8, below ? r.bottom + 8 : r.top - tip.offsetHeight - 8) + "px";
}
window.addEventListener("scroll", hidePeek, true);
document.addEventListener("pointerdown", hidePeek, true);
document.addEventListener("keydown", hidePeek, true);
let citeToken = 0;
async function citePopup(m, words) {
  const token = ++citeToken;
  modal(words);
  panel.textContent = "פותח את המקור…";
  const alive = () => dialog.open && token === citeToken;
  const r = await call("open", { q: m.cite, context: {} });
  if (!alive()) return;
  if (r.error) {
    panel.textContent = r.error;
    return;
  }
  id("title").textContent = r.label;
  const tools = node("div", "", "row"),
    text = node("div", "", "quoted"),
    at = r.focus ?? 0,
    from = r.lines.length > 60 ? Math.max(0, at - 15) : 0;
  tools.append(
    button(
      "פתיחה בלשונית",
      () => {
        dialog.close();
        openRef(m.cite, true);
      },
      "plus",
    ),
    button(
      "",
      () => copyText(r.label + "\n\n" + r.lines.join("\n\n"), r.locked),
      "copy",
      "העתקה עם מראה מקום",
    ),
  );
  r.lines.slice(from, from + 60).forEach((line, i) => {
    let p = node("p", visibleText(line));
    p.classList.toggle("here", from + i === at && r.lines.length > 1 && at > 0);
    text.append(p);
  });
  text.classList.toggle("locked", !!r.locked);
  panel.replaceChildren(tools, text);
  if (r.credit) panel.append(node("small", r.credit, "credit"));
  if (r.lines.length > 60)
    panel.append(node("small", "מוצג חלק מהקטע. לשאר יש לפתוח בלשונית."));
  text.querySelector(".here")?.scrollIntoView({ block: "center" });
}
dialog.addEventListener("close", () => citeToken++);
function shortTitle(t) {
  return t.split(/ על |, /)[0];
}
function textNodes(p) {
  let walker = document.createTreeWalker(p, NodeFilter.SHOW_TEXT),
    nodes = [],
    n,
    total = 0;
  while ((n = walker.nextNode())) {
    nodes.push({ n, start: total });
    total += n.length;
  }
  return nodes;
}
function addAnchors(p, text, markers, bid, lid) {
  p.dataset.bid = bid;
  p.dataset.lid = lid;
  paintSoon();
  // Seif positions stay in place even when the visible markers are hidden.
  markers = markers?.filter((m) => !hides(m));
  if (!markers?.length) return;
  // Offsets count the stored text. Without its vowels the line is shorter.
  const shown = new Map();
  let lastPos = 0,
    at = 0;
  for (let n of [
    ...new Set(markers.flatMap((m) => [m.at, m.end ?? m.at])),
  ].sort((a, b) => a - b)) {
    at += visibleText(text.slice(lastPos, n)).length;
    lastPos = n;
    shown.set(n, at);
  }
  for (let m of markers.filter((m) => m.cite)) {
    const from = shown.get(m.at),
      to = shown.get(m.end);
    // A search result may stand inside the quoted words.
    for (let { n, start } of textNodes(p)) {
      const a = Math.max(from, start) - start,
        b = Math.min(to, start + n.length) - start;
      if (a >= b) continue;
      let part = n.splitText(a);
      part.splitText(b - a);
      let link = node("span", "", "cite");
      link.setAttribute("role", "link");
      link.title = "הצגת המקור";
      link.onclick = (e) => {
        if (!window.getSelection().isCollapsed) return;
        e.stopPropagation();
        if (e.ctrlKey) openRef(m.cite, true);
        else citePopup(m, visibleText(text.slice(m.at, m.end)));
      };
      part.replaceWith(link);
      link.append(part);
    }
  }
  // Insert from right to left in logical string order, preserving the search
  // highlights. Keep marker labels out of textContent and copied body text.
  const nodes = textNodes(p);
  const points = markers
    .filter((m) => !m.cite)
    .map((m) => ({ ...m, at: shown.get(m.at), raw: m.src ?? m.at }));
  for (let m of points.reverse()) {
    let b;
    if (m.seif) {
      b = node("span", "", "seifPoint");
      b.dataset.seif = m.seif;
    } else if (m.note) {
      b = button(
        "",
        (e) => {
          e.preventDefault();
          e.stopPropagation();
          modal("הערת שוליים");
          panel.append(node("p", visibleText(m.note), "noteBody"));
        },
        null,
        visibleText(m.note).slice(0, 300),
      );
      b.className = "cue footnote";
      b.dataset.label = "*";
      b.setAttribute("aria-label", "הערת שוליים");
    } else b = cueButton(bid, lid, m);
    let target = nodes.findLast((t) => t.start <= m.at);
    if (!target) {
      p.prepend(b);
      continue;
    }
    let tail = target.n.splitText(
      Math.min(target.n.length, m.at - target.start),
    );
    tail.before(b);
  }
}
function cueButton(bid, lid, m) {
  let b = button(
    "",
    (e) => {
      e.preventDefault();
      e.stopPropagation();
      linkedPopup(bid, lid, m);
    },
    null,
    nameOf(m) + " · " + m.label,
  );
  dress(b, nameOf(m), m.label);
  b.setAttribute("aria-label", b.title);
  if (m.book) peekable(b, bid, lid, m);
  return b;
}
async function appendLineLinks(v, root, owner = v) {
  if (!v) return;
  let elements = [...root.children];
  try {
    let list = await groups(v);
    if (owner !== current() || prefs.markers !== "linked") return;
    let targets = new Map();
    for (let g of list)
      for (let entry of g.entries)
        for (let lid of entry.src) {
          if (!targets.has(lid)) targets.set(lid, new Set());
          targets.get(lid).add(g.id);
        }
    elements.forEach((p, i) => {
      const count = targets.get(v.ids[i])?.size;
      if (!count || !p.isConnected) return;
      let b = button(
        "",
        (e) => {
          e.stopPropagation();
          linkedPopup(v.bid, v.ids[i], null);
        },
        null,
        "מפרשים מקושרים לשורה זו",
      );
      b.className = "cue endCue";
      b.dataset.label = "↗ " + count;
      b.setAttribute("aria-label", b.title);
      p.append(b);
    });
  } catch (e) {
    if (current() === v) info(e.message, true);
  }
}
let popupGeneration = 0;
async function linkedPopup(bid, lid, m) {
  const seq = ++popupGeneration;
  modal(m ? nameOf(m) + " · " + m.label : "מפרשים לשורה זו");
  let alive = () => dialog.open && popupGeneration === seq;
  panel.textContent = "בודק קישורים לשורה…";
  if (m?.number || m?.book) {
    // The library records which comment each letter stands for.
    let hit = await call("cue", {
      bid,
      lid,
      at: m.raw,
      number: m.number ?? null,
      book: m.book ?? null,
    });
    if (!alive()) return;
    let exact = (hit.groups || []).filter((g) =>
      m.book != null ? m.book === g.id : sameBook(g, m),
    );
    if (exact.length) {
      panel.replaceChildren();
      for (let g of exact) {
        let r = await call("texts", { bid: g.id, ids: g.ids });
        if (!alive()) return;
        if (r.error || !r.items.length) continue;
        let head = node("div", "", "row"),
          card = node("div", "", "linkedItem exact");
        head.append(
          node("strong", r.items[0].label || g.title, "grow"),
          button(
            "",
            () =>
              copyText(
                (r.items[0].label || g.title) +
                  "\n" +
                  r.items.map((x) => x.text).join("\n"),
                r.locked,
              ),
            "copy",
            "העתקה",
          ),
        );
        card.append(head);
        for (let item of r.items) {
          let p = node("p", visibleText(item.text));
          p.classList.toggle("locked", !!r.locked);
          addAnchors(p, item.text, item.markers, g.id, item.id);
          card.append(p);
        }
        if (r.credit) card.append(node("small", r.credit, "credit"));
        panel.append(card);
      }
      if (panel.children.length) {
        panel.append(
          button("כל הקישורים לשורה", () => linkedPopup(bid, lid, null)),
        );
        return;
      }
    }
  }
  let res = await call("links", { bid, ids: [lid] });
  if (!alive()) return;
  if (res.error) {
    panel.textContent = res.error;
    return;
  }
  let all = (res.groups || [])
      .map((g) => ({ ...g, entries: g.entries.filter((e) => e.src.length) }))
      .filter((g) => g.entries.length),
    matched = m
      ? all.filter((g) => (m.book != null ? m.book === g.id : sameBook(g, m)))
      : all;
  panel.replaceChildren();
  if (!matched.length) {
    panel.append(
      node(
        "p",
        m
          ? "הסימן קיים בטקסט, אך לא נמצא קישור מתאים למפרש בשורה זו."
          : "לא נמצאו פירושים מקושרים לשורה.",
      ),
    );
    if (all.length)
      panel.append(
        button("כל הקישורים לשורה", () => linkedPopup(bid, lid, null)),
      );
    return;
  }
  if (m && matched.length > 1)
    panel.append(
      node("small", "נמצאו כמה ספרים מתאימים. בחר את המהדורה הרצויה."),
    );
  for (let g of matched) {
    let block = node("details", "", "linkedBook"),
      summary = node("summary", g.title + " · " + g.entries.length);
    block.append(summary);
    panel.append(block);
    block.ontoggle = async () => {
      if (!block.open || block.dataset.loaded) return;
      block.dataset.loaded = "1";
      let status = node("small", "טוען את הקטעים המקושרים…");
      block.append(status);
      let r = await call("texts", {
        bid: g.id,
        ids: g.entries.map((e) => e.id),
      });
      if (!alive()) return;
      if (r.error || !r.items.length) {
        status.textContent = r.error || "חסר טקסט לפירוש במאגר";
        return;
      }
      let items = r.items,
        exact = [];
      if (m && m.number && (!m.order || m.number === m.order)) {
        exact = items.filter((item) => {
          let a = commentNumber(item, g);
          return a === m.number;
        });
      }
      let unique = exact.length === 1;
      status.textContent = !m
        ? "קישורים לשורת המקור"
        : unique
          ? "התאמה לפי השורה והמספר"
          : items.length === 1
            ? "קישור יחיד לשורה · המספר לא אומת"
            : "מספר הסימן אינו חד־משמעי. מוצגים כל הקטעים המקושרים לשורה.";
      if (unique) items = [exact[0], ...items.filter((x) => x !== exact[0])];
      for (let item of items) {
        let card = node(
          "div",
          "",
          unique && item === exact[0] ? "linkedItem exact" : "linkedItem",
        );
        let head = node("div", "", "row");
        head.append(
          node("small", item.label || g.title, "grow"),
          button(
            "",
            () =>
              copyText((item.label || g.title) + "\n" + item.text, r.locked),
            "copy",
            "העתקה",
          ),
        );
        let body = node("p", visibleText(item.text));
        body.classList.toggle("locked", !!r.locked);
        card.append(head, body);
        block.append(card);
      }
    };
    block.open = matched.length === 1;
  }
}
dialog.addEventListener("close", () => popupGeneration++);
function commentNumber(item, g) {
  let s = item.label || "";
  if (!s.startsWith(g.title)) return null;
  const rest = fold(s.slice(g.title.length))
    .replace(/[,.:]/g, " ")
    .trim()
    .split(/\s+/)
    .filter((x) => !["סימן", "סעיף", "קטן", "סק", "אות"].includes(x));
  if (rest.length !== 2) return null;
  if (
    !["S", "U"].includes(current()?.kind) ||
    refNumber(rest[0]) !== current().siman
  )
    return null;
  return refNumber(rest[1]);
}
function refNumber(n) {
  if (/^\d+$/.test(n)) return Number(n);
  if (!/^[אבגדהוזחטיכלמנסעפצקרשת]+$/.test(n)) return null;
  let i = 0;
  for (let c of n)
    i += [
      1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100, 200,
      300, 400,
    ]["אבגדהוזחטיכלמנסעפצקרשת".indexOf(c)];
  return i;
}
// Each side owns its filter, selected book and async render lifetime.
function mountStudy(v, parent, source) {
  const st = (v.study ??= {});
  st.title ??= layout(v).studyTitle;
  const root = node("div", "", "study"),
    bar = node("div", "", "studyBar"),
    list = node("div", "", "studyList");
  root.dataset.kind = v.kind;
  const title = v.kind === "U" ? "מפרשי הטור" : "מפרשי השו״ע";
  const toggle = button(title, () => toggleStudy(v), null, "הצגה או הסתרה");
  const pick = node("select");
  pick.setAttribute("aria-label", title);
  const scope = button("", () => studyFilter(v, null), null, "חזרה לכל השורות");
  const copy = button(
    "",
    () =>
      copyText(
        [...list.querySelectorAll("small:not(.credit), p")]
          .map((n) => {
            const c = n.cloneNode(true);
            c.querySelectorAll("button").forEach((b) => b.remove());
            return c.textContent.trim();
          })
          .join("\n"),
        v.groups?.some(
          (g) => g.locked && (st.title === "*" || g.title === st.title),
        ),
      ),
    "copy",
    "העתקת הפירושים המוצגים",
  );
  bar.append(toggle, pick, scope, copy);
  root.append(bar, list);
  parent.append(root);
  st.view = { root, source, pick, scope, list, toggle, title, copy };
  pick.onchange = () => {
    st.title = pick.value;
    layout(v).studyTitle = pick.value;
    save();
    drawStudy(v);
  };
  list.textContent = "מחפש מפרשים…";
  groups(v)
    .then(() => {
      if (!root.isConnected) return;
      let books = sorted(v);
      if (!books.some((g) => g.title === st.title) && st.title !== "*") {
        let preferred =
          books.find((g) =>
            v.kind === "U"
              ? g.turName === "בית יוסף"
              : g.title.includes("שפתי כהן"),
          ) ||
          books.find((g) => g.preferred) ||
          books[0];
        st.title = preferred?.title;
      }
      for (let g of books)
        pick.add(new Option(g.turName || shortName(g, v), g.title));
      if (books.length) pick.add(new Option("כל המפרשים", "*"));
      pick.value = st.title;
      drawStudy(v);
    })
    .catch((e) => {
      if (root.isConnected) list.textContent = e.message;
    });
}
function toggleStudy(v) {
  const st = v.study;
  st.closed = !st.closed;
  drawStudy(v);
}
function studyFilter(v, i) {
  const st = v.study;
  if (!st) return;
  current().stepSide = v;
  st.line = st.line === i ? null : i;
  st.closed = false;
  drawStudy(v);
  followSides();
}
async function drawStudy(v) {
  const st = v.study,
    view = st?.view;
  if (!view?.root.isConnected || !v.groups) return;
  const { root, source, pick, scope, list, toggle, title, copy } = view;
  const token = (st.token = Symbol());
  const live = () => root.isConnected && token === st.token;
  reading.snapshot(list);
  remember();
  root.classList.toggle("collapsed", !!st.closed);
  toggle.textContent = title + (st.closed ? " ＋" : " −");
  toggle.setAttribute("aria-expanded", String(!st.closed));
  scope.hidden = st.line == null || st.closed;
  scope.textContent = "שורה " + (st.line + 1) + " ×";
  pick.hidden = copy.hidden = !!st.closed || !v.groups.length;
  list.hidden = !!st.closed;
  [...source.children].forEach((p, i) => {
    p.classList.toggle("lineFocus", !st.closed && st.line === i);
    p.title = "לחיצה לסינון מפרשים לפי השורה";
  });
  if (st.closed) return;
  list.replaceChildren();
  const books = sorted(v).filter(
    (g) => st.title === "*" || g.title === st.title,
  );
  for (const g of books) {
    const entries = g.entries.filter(
      (e) => st.line == null || e.src.includes(v.ids[st.line]),
    );
    if (!entries.length) continue;

    const head = node(
      "small",
      g.title + (g.chapter ? " · לפי סימן" : " · לפי קישורים"),
    );
    const card = reading.group(list, g, source, head, v.ids[st.line] ?? null);
    card.classList.add("studyBook");
    g.texts ??= new Map();
    const keys = entries.filter((e) => !g.texts.has(e.id)).map((e) => e.id);
    if (keys.length) {
      const status = node("small", "טוען…");
      card.append(status);
      const r = await call("texts", { bid: g.id, ids: keys });
      if (!live()) return;
      if (r.error) {
        status.textContent = r.error;
        continue;
      }
      status.remove();
      for (const item of r.items) g.texts.set(item.id, item);
      g.credit = r.credit;
      g.locked = r.locked;
    }
    if (g.credit) card.append(node("small", g.credit, "credit"));
    for (const entry of entries) {
      const item = g.texts.get(entry.id);
      if (!item) continue;
      const line = node("p", visibleText(item.text));
      line.classList.toggle("locked", !!g.locked);
      addAnchors(line, item.text, item.markers, g.id, item.id);
      line.dataset.place = entry.id;
      line.readRefs = entry.src;
      line.title = item.label || g.title;
      for (const lid of entry.src) {
        const i = v.ids.indexOf(lid);
        if (i < 0) continue;
        const jump = button(
          "↗ " + (i + 1),
          () => {
            const p = source.children[i];
            p.scrollIntoView({ block: "nearest" });
            p.classList.add("flash");
            setTimeout(() => p.classList.remove("flash"), 1200);
          },
          null,
          "מעבר לשורת המקור",
        );
        line.append(jump);
      }
      card.append(line);
    }
    if (!card.querySelector("p")) card.append(node("small", "אין טקסט זמין"));
  }
  if (!list.children.length)
    list.textContent =
      st.line != null
        ? "אין קישור לשורה זו בפירוש הנבחר. לחצו על × כדי לחזור לכל השורות."
        : "לא נמצאו מפרשים למקום הזה במאגר.";
  reading.finish(list, source, st.line != null);
}

// Parallel seifim. The Tur carries a mark where each seif of the Shulchan
// Arukh stands, and every line of the Shulchan Arukh knows its own number.
function hebrew(n) {
  let s = "";
  for (let [c, v] of [..."תשרקצפעסנמלכיטחזוהדגבא"].map((c, i) => [
    c,
    [
      400, 300, 200, 100, 90, 80, 70, 60, 50, 40, 30, 20, 10, 9, 8, 7, 6, 5, 4,
      3, 2, 1,
    ][i],
  ])) {
    if (n === 15 || n === 16) return s + (n === 15 ? "ט״ו" : "ט״ז");
    while (n >= v) {
      s += c;
      n -= v;
    }
  }
  return s.length > 1 ? s.slice(0, -1) + "״" + s.slice(-1) : s + "׳";
}
function flashLine(p) {
  if (!p) return;
  p.scrollIntoView({ block: "center" });
  p.classList.add("flash");
  setTimeout(() => p.classList.remove("flash"), 1900);
}
function seifAt(v, root, p, e) {
  if (v.kind === "S") return v.seifs?.[[...root.children].indexOf(p)] ?? null;
  // In the Tur a whole siman may be one paragraph, so use the exact spot.
  const spot = document.caretRangeFromPoint(e.clientX, e.clientY);
  let last = null;
  for (let mark of root.querySelectorAll(".seifPoint")) {
    let r = document.createRange();
    r.selectNode(mark);
    if (spot && r.compareBoundaryPoints(Range.START_TO_START, spot) <= 0)
      last = Number(mark.dataset.seif);
  }
  return last;
}
function followSeif(v, root, seif) {
  if (!prefs.seif || !seif || !v) return;
  if (gotoSeif(root, seif, v)) return;
  notice("לסעיף " + hebrew(seif) + " אין מקבילה מסומנת בצד השני");
}
let seifTimer;
function gotoSeif(root, seif, v = current()) {
  if (v.kind === "S") {
    const i = v.seifs?.indexOf(seif) ?? -1;
    if (i < 0) return false;
    flashLine(root.children[i]);
    return true;
  }
  const marks = [...root.querySelectorAll(".seifPoint")],
    i = marks.findIndex((m) => Number(m.dataset.seif) === seif);
  if (i < 0) return false;
  const range = document.createRange();
  range.setStartAfter(marks[i]);
  // Several seifim can share one mark. Stop at the next different place.
  const next = marks.slice(i + 1).find((m) => {
    let between = document.createRange();
    between.setStartAfter(marks[i]);
    between.setEndBefore(m);
    return between.toString().trim();
  });
  if (next) range.setEndBefore(next);
  else range.setEndAfter(root.lastElementChild);
  const box = range.getBoundingClientRect(),
    inner =
      root.scrollHeight > root.clientHeight + 4 &&
      getComputedStyle(root).overflowY !== "visible";
  const top = range.getClientRects()[0]?.top ?? box.top;
  if (inner) root.scrollBy(0, top - root.getBoundingClientRect().top - 30);
  else window.scrollBy(0, top - $("nav").getBoundingClientRect().bottom - 40);
  if (window.Highlight && CSS.highlights) {
    CSS.highlights.set("seif", new Highlight(range));
    clearTimeout(seifTimer);
    seifTimer = setTimeout(() => CSS.highlights.delete("seif"), 6000);
  }
  return true;
}

// Notes tied to one line.
function snippet(text) {
  return fold(text).replace(/\s+/g, " ").slice(0, 60);
}
// A range of seifim opens each one with its number, which is not in the book.
function lineSnip(v, i) {
  return snippet(v.lines[i].slice(v.lead?.[v.ids[i]] || 0));
}
function noteLine(v, n) {
  if (!v || n.lid == null || !n.snip) return -1;
  if (n.book && n.book !== v.book) return -1;
  if (!n.book && n.bid != null && n.bid !== v.bid) return -1;
  if (!n.book && n.bid == null && n.q !== v.q && noteBook(n) !== v.book)
    return -1;
  const i = v.ids.indexOf(n.lid);
  if (i >= 0 && lineSnip(v, i) === n.snip) return i;
  // Re-anchor only inside the original passage and only if unambiguous.
  if (!n.q || n.q !== v.q) return -1;
  let found = -1;
  for (let k = 0; k < v.lines.length; k++)
    if (lineSnip(v, k) === n.snip) {
      if (found !== -1) return -1;
      found = k;
    }
  return found;
}
function findNote(v, i) {
  return Object.entries(prefs.notes).find(
    ([, n]) =>
      !n.words && n.snip && n.snip === lineSnip(v, i) && noteLine(v, n) === i,
  );
}
function addNoteCue(p, original, v, lid) {
  if (!prefs.noteInk) return;
  const snip = snippet(original.slice(v.lead?.[lid] || 0));
  // The same words can open lines in other books, so also check the place.
  for (const [key, n] of Object.entries(prefs.notes))
    if (
      n.snip &&
      n.snip === snip &&
      !n.on &&
      (n.lid === lid || n.label.startsWith(v.label + " · "))
    )
      p.append(noteCue(key, n));
}
function noteCue(key, n) {
  const b = button(
    "",
    (e) => {
      e.stopPropagation();
      editKey(key);
    },
    null,
    ((n.words ? n.words.slice(0, 80) + ": " : "") + n.text).slice(0, 300),
  );
  b.className = "cue noteCue";
  b.dataset.label = "✎";
  b.setAttribute("aria-label", "הערה אישית");
  return b;
}
async function exportNotes() {
  let day = new Date().toISOString().slice(0, 10);
  let r = await call("export", {
    name: "iyun-notes-" + day + ".json",
    text: JSON.stringify(
      {
        iyun: 1,
        notes: prefs.notes,
        saved: prefs.saved,
        sets: prefs.sets,
        paint: prefs.paint,
        searches: prefs.searches,
      },
      null,
      1,
    ),
  });
  if (r.error) notice("הגיבוי נכשל. " + r.error);
  else if (r.saved) notice("ההערות והמקורות השמורים נשמרו בקובץ");
}
async function importNotes() {
  let r = await call("import");
  if (r.cancel) return;
  let data = r.data;
  if (
    r.error ||
    data?.iyun !== 1 ||
    !data.notes ||
    typeof data.notes !== "object" ||
    Array.isArray(data.notes)
  ) {
    notice(r.error || "זה אינו קובץ גיבוי של עיון");
    return;
  }
  await writes;
  const owned = () =>
    JSON.stringify([
      prefs.notes,
      prefs.saved,
      prefs.sets,
      prefs.paint,
      prefs.searches,
    ]);
  const prior = owned();
  // Nothing already written here is replaced. Different texts are joined.
  let notes = { ...prefs.notes },
    count = 0;
  for (let [key, n] of Object.entries(data.notes || {})) {
    if (![n?.q, n?.label, n?.text].every((s) => typeof s === "string"))
      continue;
    if (["__proto__", "constructor", "prototype"].includes(key)) continue;
    let old = notes[key];
    if (old?.text?.split("\n———\n").includes(n.text) || old?.text === n.text)
      continue;
    notes[key] = {
      q: n.q,
      label: n.label,
      text: old ? old.text + "\n———\n" + n.text : n.text,
      ...(typeof n.lid === "number" && typeof n.snip === "string"
        ? { lid: n.lid, snip: n.snip }
        : {}),
      ...(["words", "first"].every((k) => typeof n[k] === "string") &&
      ["bid", "from", "to"].every((k) => Number.isInteger(n[k]))
        ? {
            words: n.words,
            first: n.first,
            bid: n.bid,
            from: n.from,
            to: n.to,
          }
        : {}),
      ...Object.fromEntries(
        ["book", "on", "day"]
          .filter((k) => typeof n[k] === "string")
          .map((k) => [k, n[k]]),
      ),
    };
    count++;
  }
  let saved = [...prefs.saved];
  for (let s of Array.isArray(data.saved) ? data.saved : [])
    if (
      typeof s?.q === "string" &&
      typeof s.label === "string" &&
      !saved.some((x) => x.label === s.label)
    )
      saved.push({
        q: s.q,
        label: s.label,
        ...(typeof s.folder === "string" && s.folder.trim()
          ? { folder: s.folder.trim().slice(0, 60) }
          : {}),
      });
  let sets = [...prefs.sets];
  for (let s of Array.isArray(data.sets) ? data.sets : []) {
    let list = (Array.isArray(s?.tabs) ? s.tabs : [])
      .filter((t) => typeof t?.q === "string" && typeof t.label === "string")
      .slice(0, 12)
      .map((t) => ({
        q: t.q,
        label: t.label,
        y: Number(t.y) || 0,
        reading: t.reading,
      }));
    if (
      typeof s?.name === "string" &&
      list.length &&
      !sets.some((x) => x.name === s.name)
    )
      sets.push({
        name: s.name,
        tabs: list,
        at: Number.isInteger(s.at) ? s.at : 0,
      });
  }
  let paint = [...prefs.paint],
    drawn = 0;
  for (let r of Array.isArray(data.paint) ? data.paint : []) {
    if (
      ![r?.book, r?.q, r?.label, r?.snip, r?.text].every(
        (s) => typeof s === "string",
      ) ||
      ![r.bid, r.lid, r.from, r.to, r.c].every(Number.isInteger) ||
      !r.text ||
      !colours[r.c] ||
      r.from < 0 ||
      r.to <= r.from ||
      paint.some(
        (x) =>
          x.book === r.book &&
          x.snip === r.snip &&
          x.from < r.to &&
          r.from < x.to,
      )
    )
      continue;
    let { bid, lid, book, q, label, snip, from, to, text, c, day } = r;
    day = typeof day === "string" ? day : "";
    paint.push({ bid, lid, book, q, label, snip, from, to, text, c, day });
    drawn++;
  }
  let searches = [...prefs.searches];
  for (let s of Array.isArray(data.searches) ? data.searches : []) {
    if (typeof s?.q !== "string" || !s.q.trim() || !Object.hasOwn(WAYS, s.how)) continue;
    const one = {
      q: s.q.slice(0, 90),
      without: typeof s.without === "string" ? s.without.slice(0, 90) : "",
      how: s.how,
      gap: Number.isInteger(s.gap) ? s.gap : 5,
      ordered: !!s.ordered,
      prefix: !!s.prefix,
      spelling: !!s.spelling,
    };
    if (searches.length < 60 && !searches.some((x) => searchKey(x) === searchKey(one)))
      searches.push(one);
  }
  const proposed = { ...prefs, notes, saved, sets, paint, searches };
  if (
    new TextEncoder().encode(JSON.stringify(proposed)).length >
    8 * 1024 * 1024
  ) {
    notice("הגיבוי עם הנתונים הקיימים חורג ממגבלת 8 MiB. הייבוא בוטל.");
    return;
  }
  let result = await persist(() =>
    owned() === prior ? { notes, saved, sets, paint, searches } : null,
  );
  if (result.error) {
    notice("השחזור נכשל. " + result.error);
    return;
  }
  if (dialog.open || railsOn()) allNotes();
  repaint();
  markStar();
  notice(
    "שוחזרו " + count + " הערות" + (drawn ? " ו־" + drawn + " הדגשות" : ""),
  );
}

// The rest of the library, opened one branch at a time.
let librarySeq = 0;
async function drawLibrary(root, text) {
  const token = ++librarySeq;
  if (!connection.path) return;
  if (text.trim()) {
    let r = await call("titles", { q: text });
    if (token !== librarySeq) return;
    const by = (await call("authors", { q: text })).authors || [];
    if (token !== librarySeq) return;
    root.replaceChildren();
    if (by.length)
      root.append(node("h3", "מחברים"), ...by.map((a) => authorBranch(...a)));
    root.append(node("h3", "בכל הספרייה"));
    for (let [bid, title] of r.books || []) root.append(bookBranch(bid, title));
    if (!r.books?.length) root.append(node("small", "אין ספר בשם הזה"));
    else if (r.total > r.books.length)
      root.append(node("small", "ועוד " + (r.total - r.books.length)));
    return;
  }
  let branch = categoryBranch(null, "כל הספרייה");
  root.replaceChildren(branch);
}
function lazyBranch(title, fill) {
  let d = node("details"),
    loading;
  d.append(node("summary", title));
  d.load = () =>
    (loading ??= (async () => {
      let wait = node("small", "טוען…");
      d.append(wait);
      let list = await fill();
      wait.remove();
      d.append(...list);
    })());
  d.ontoggle = (e) => {
    if (e.target === d && d.open) d.load();
  };
  return d;
}
function categoryBranch(cat, title) {
  return lazyBranch(title, async () => {
    let r = await call("browse", { cat });
    if (r.error) return [node("small", r.error)];
    return [
      ...r.cats.map(([k, t]) => categoryBranch(k, t)),
      ...r.books.map(([k, t]) => bookBranch(k, t)),
    ];
  });
}
function openPlace(query, e) {
  // From a pane a place opens here, and with Ctrl in a new tab.
  const docked = !!e?.target.closest?.(".sidePane");
  dialog.close();
  if (docked) {
    if (e.detail) document.activeElement?.blur();
    const name = sides.left.el.contains(e.target) ? "left" : "right";
    if (sides[name].over) closeSide(name);
    if (!e.ctrlKey && !e.target.closest("#booksView")) return openAside(query);
  }
  return openRef(query, !docked || e.ctrlKey);
}
function headingRows(bid, parent) {
  return async () => {
    let r = await call("headings", { bid, parent });
    if (r.outside)
      return [
        node("small", r.error),
        button("פתיחת הקובץ בתוכנה אחרת", () => openOutside(r.outside), "book"),
      ];
    if (r.error) return [node("small", r.error)];
    let box = node("div", "", "treeRows"),
      out = parent == null ? [startButton(r.start)] : [];
    for (let [key, text, query, deeper] of r.rows) {
      if (!deeper) {
        const leaf = button(text, (e) => openPlace(query, e));
        leaf.dataset.key = key;
        box.append(leaf);
        continue;
      }
      let sub = lazyBranch(text, headingRows(bid, key));
      sub.dataset.key = key;
      let go = button(
        "",
        (e) => {
          e.preventDefault();
          openPlace(query, e);
        },
        "book",
        "פתיחת " + text,
      );
      go.className = "branchOpen";
      sub.firstChild.append(go);
      out.push(sub);
    }
    if (box.children.length) out.push(box);
    return out;
  };
}
function startButton(query) {
  let b = button("פתיחה מתחילת הספר", (e) => openPlace(query, e), "book");
  b.className = "entry";
  return b;
}
function bookBranch(bid, title) {
  const d = lazyBranch(title, headingRows(bid, null));
  d.className = "isBook";
  return d;
}

// Cross references of the open passage, or of the selected line only.
async function openRelated() {
  let v = current();
  if (!v) {
    if (viewing("related"))
      host("related", "הפניות").append(
        node("p", "פתח מקור כדי לראות את ההפניות שלו."),
      );
    return;
  }
  let line = v.pairMode === "cross" ? v.study?.line : v.line;
  const panel = host(
    "related",
    line == null ? "הפניות לקטע הזה" : "הפניות לשורה " + (line + 1),
  );
  let alive = guard(panel);
  panel.textContent = "מחפש הפניות…";
  let r = await call("related", {
    bid: v.bid,
    ids: line == null ? v.ids : [v.ids[line]],
  });
  if (!alive()) return;
  panel.replaceChildren();
  if (r.error || !r.kinds.length) {
    panel.append(node("p", r.error || "אין במאגר הפניות למקום הזה."));
    return;
  }
  r.kinds.forEach((kind, i) => {
    let d = node("details", "", "linkedBook");
    d.append(node("summary", kind.name + " · " + kind.items.length));
    d.open = i === 0;
    for (let item of kind.items) {
      let row = node("details", "", "refItem"),
        head = node("summary", item.ref || item.title);
      Object.assign(row.dataset, { q: item.q, bid: item.bid, id: item.id });
      row.append(head);
      row.ontoggle = async (e) => {
        e.stopPropagation();
        if (!row.open || row.dataset.loaded) return;
        row.dataset.loaded = "1";
        let t = await call("texts", { bid: item.bid, ids: [item.id] });
        if (!alive()) return;
        let body = node(
          "p",
          t.error || visibleText(t.items[0]?.text || "אין טקסט זמין"),
        );
        body.classList.toggle("locked", !!t.locked);
        row.append(
          body,
          button("פתיחה בלשונית", (e) => openPlace(item.q, e), "book"),
        );
        if (t.credit) row.append(node("small", t.credit, "credit"));
      };
      d.append(row);
    }
    panel.append(d);
  });
  referenceTools(panel, r, v);
  if (r.more) panel.append(node("small", "מוצגות עד 400 הפניות מכל סוג."));
}
// True while the same dialog content is still on screen.
function guard(box = panel) {
  if (box !== panel) {
    const turn = (sideTurn.get(box) || 0) + 1;
    sideTurn.set(box, turn);
    return () => box.isConnected && sideTurn.get(box) === turn;
  }
  const seq = ++popupGeneration;
  return () => dialog.open && popupGeneration === seq;
}
let searchMode = "words",
  lastSearch = {};
function insideLabel() {
  const v = current();
  return v ? "בספר: " + (v.kind === "U" ? "טור" : v.book) : "";
}
const WAYS = {
  phrase: "רצופות, כפי שנכתבו",
  near: "קרובות זו לזו",
  line: "בכל מקום באותה שורה",
};
const findWay = () =>
  prefs.find.how || (prefs.find.phrase === false ? "line" : "phrase");
const findGap = () =>
  Math.min(50, Math.max(0, Math.round(Number(prefs.find.gap ?? 5)) || 0));
// The commentaries on the open source, as the search is told of them.
function openScope() {
  const v = current();
  if (!v || !(v.bid > 0) || !v.ids?.length) return null;
  return {
    bid: v.bid,
    ids: v.ids,
    tur: v.kind === "U" ? v.book : null,
    siman: v.siman,
    label: v.label,
  };
}
const scopeName = (s) =>
  (s.books ? "רק בספרי " : "רק במפרשים על ") + visibleText(s.label);
const searchKey = (s) =>
  JSON.stringify([s.q, s.without || "", s.how, s.gap, !!s.ordered, !!s.prefix, !!s.spelling]);
const searchName = (s) =>
  s.q +
  (s.without ? " · בלי " + s.without : "") +
  (s.how === "near" ? " · עד " + s.gap + " מילים ביניהן" : "") +
  (s.how === "line" ? " · באותה שורה" : "");
function openSearch() {
  let v = current();
  const quiet = settling,
    panel = host("search", "חיפוש בספרייה", true);
  let field = node("input"),
    list = node("div"),
    modes = node("div", "", "row"),
    ways = node("div", "", "ways"),
    kept = node("div", "", "keptSearches"),
    form = node("form"),
    go = node("button", "חיפוש");
  if (!v && searchMode === "inside") searchMode = "words";
  go.type = "submit";
  go.className = "primary";
  field.maxLength = 90;
  field.id = "searchField";
  field.className = "grow";
  field.setAttribute("aria-label", "מילים לחיפוש");
  form.className = "row";
  form.append(field, go);
  let all = {
    words: "מילים, בכל הספרייה",
    openings: "דיבור המתחיל",
    inside: insideLabel(),
  };
  let buttons = Object.entries(all).map(([key, label]) => {
    let b = button(label, () => {
      searchMode = key;
      choose();
      field.focus();
    });
    b.dataset.mode = key;
    b.hidden = !label;
    return b;
  });
  const again = () => field.value.trim() && form.requestSubmit();
  const setFind = (more) => {
    prefs.find = { ...prefs.find, ...more };
    save();
    drawWays();
    again();
  };
  let without = lastSearch.without || "",
    scope = lastSearch.within || null,
    author = scope?.books ? scope : null;
  function tick(key, label, title, on, change) {
    let l = node("label"),
      box = node("input");
    box.type = "checkbox";
    box.dataset.key = key;
    box.checked = on;
    box.onchange = () => change(box.checked);
    l.title = title;
    l.append(box, label);
    return l;
  }
  function drawWays() {
    const way = findWay(),
      first = node("div", "", "row"),
      second = node("div", "", "row"),
      how = node("select"),
      bar = node("input");
    how.dataset.key = "how";
    how.setAttribute("aria-label", "איך המילים עומדות בשורה");
    for (const [k, t] of Object.entries(WAYS)) how.add(new Option("המילים " + t, k));
    how.value = way;
    how.onchange = () => setFind({ how: how.value });
    first.append(how);
    if (way === "near") {
      const gap = node("input"),
        l = node("label");
      Object.assign(gap, { type: "number", min: 0, max: 50, value: findGap() });
      gap.dataset.key = "gap";
      gap.setAttribute("aria-label", "כמה מילים לכל היותר בין מילה למילה");
      gap.onchange = () => setFind({ gap: Number(gap.value) });
      l.append("עד", gap, "מילים ביניהן");
      first.append(
        l,
        tick("ordered", "לפי הסדר", "המילה הראשונה שנכתבה באה ראשונה גם בשורה", !!prefs.find.ordered, (on) =>
          setFind({ ordered: on }),
        ),
      );
    }
    second.append(
      tick("prefix", "גם עם אותיות שימוש", "שולחן, וגם בשולחן, והשולחן", !!prefs.find.prefix, (on) =>
        setFind({ prefix: on }),
      ),
      tick("spelling", "כתיב מלא וחסר", "שולחן, וגם שלחן", !!prefs.find.spelling, (on) =>
        setFind({ spelling: on }),
      ),
    );
    bar.dataset.key = "without";
    bar.maxLength = 90;
    bar.value = without;
    bar.placeholder = "בלי המילים…";
    bar.title = "שורה שיש בה אחת מהמילים האלה לא תוצג. אפשר גם לכתוב מינוס לפני מילה בשדה החיפוש";
    bar.setAttribute("aria-label", "מילים שלא יופיעו בשורה");
    bar.oninput = () => (without = bar.value);
    bar.onkeydown = (e) => {
      if (e.key !== "Enter") return;
      e.preventDefault();
      form.requestSubmit();
    };
    second.append(bar);
    ways.replaceChildren(first, second);
    for (const place of [scope?.ids ? scope : openScope(), author])
      if (place) ways.append(
        tick(
          place.books ? "author" : "within",
          scopeName(place),
          place.books
            ? "החיפוש נעשה רק בספרים של המחבר הזה"
            : "החיפוש נעשה רק בקטעי המפרשים המקושרים לשורות של המקור הזה",
          scope === place,
          (on) => {
            scope = on ? place : null;
            drawWays();
            again();
          },
        ),
      );
  }
  // Searches which were kept, and those of late, while nothing is typed.
  function drawKept() {
    const run = (s) => {
      field.value = s.q;
      without = s.without || "";
      setFind({
        how: s.how,
        gap: s.gap,
        ordered: !!s.ordered,
        prefix: !!s.prefix,
        spelling: !!s.spelling,
      });
    };
    kept.replaceChildren();
    for (const [title, list, drop] of [
      ["חיפושים שמורים", prefs.searches, true],
      ["חיפושים אחרונים", prefs.keep ? prefs.looked : [], false],
    ]) {
      if (!list.length) continue;
      const box = node("div", "", "places");
      for (const s of list) {
        const b = button(searchName(s), () => run(s), drop ? "star" : "clock");
        if (!drop) {
          box.append(b);
          continue;
        }
        const x = button(
          "",
          () => {
            prefs.searches = prefs.searches.filter((o) => searchKey(o) !== searchKey(s));
            save();
            drawKept();
          },
          "x",
          "הסרת החיפוש השמור " + s.q,
        );
        x.className = "dropSearch";
        const pair = node("span", "", "savedSearch");
        pair.append(b, x);
        box.append(pair);
      }
      if (!drop)
        box.append(
          button("ניקוי", () => {
            prefs.looked = [];
            save();
            drawKept();
          }),
        );
      kept.append(node("h4", title), box);
    }
    kept.hidden = searchMode !== "words" || !!field.value.trim();
  }
  field.oninput = drawKept;
  function choose() {
    for (let b of buttons)
      b.classList.toggle("chosen", b.dataset.mode === searchMode);
    field.placeholder = {
      words: "למשל חתיכה הראויה להתכבד",
      openings: "תחילת הדיבור, למשל אילימא שליש",
      inside: "מילים רצופות, ללא ניקוד",
    }[searchMode];
    ways.hidden = searchMode !== "words";
    list.replaceChildren();
    drawKept();
  }
  if (panel === id("panel")) dialog.classList.toggle("withPreview", prefs.preview);
  modes.append(...buttons);
  panel.append(modes, form, ways, kept, list);
  drawWays();
  // The other books of whoever wrote the open source.
  if (!author && v?.bid > 0) {
    const alive = () => ways.isConnected && !author;
    (async () => {
      const one = (await call("about", { bid: v.bid })).authors?.[0];
      if (!one || one[2] < 2 || !alive()) return;
      const r = await call("author", { id: one[0] });
      if (r.error || !alive()) return;
      author = authorScope(one[0], one[1], r.books);
      drawWays();
    })();
  }
  choose();
  if (!quiet) field.focus();
  const words = (at, top) =>
    findWords(
      panel,
      list,
      {
        q: field.value,
        without: without.trim(),
        how: findWay(),
        gap: findGap(),
        ordered: !!prefs.find.ordered,
        prefix: !!prefs.find.prefix,
        spelling: !!prefs.find.spelling,
        within: scope,
      },
      at,
      top,
      setFind,
    );
  form.onsubmit = async (e) => {
    e.preventDefault();
    drawKept();
    if (searchMode === "words") return words();
    let alive = guard(panel);
    list.textContent = "מחפש…";
    let r = await call(searchMode, {
      q: field.value,
      bid: current()?.bid ?? null,
    });
    if (!alive()) return;
    list.replaceChildren();
    if (r.error || !r.items.length) {
      list.append(node("p", r.error || "לא נמצאו תוצאות."));
      return;
    }
    list.append(
      node(
        "small",
        r.more ? "מוצגות 300 התוצאות הראשונות" : r.items.length + " תוצאות",
      ),
    );
    for (let item of r.items) {
      let b = button("", (e) => openPlace(item.q, e));
      b.className = "entry result";
      b.append(node("small", item.ref), node("span", visibleText(item.text)));
      list.append(b);
    }
  };
  // Coming back to the search shows the results that were left.
  if (searchMode === "words" && lastSearch.q) {
    field.value = lastSearch.q;
    drawKept();
    if (!quiet) field.select();
    words(lastSearch.node, lastSearch.top);
  }
}
async function findWords(panel, list, asked, at = null, top = 0, setFind) {
  const guardView = guard(panel),
    dbVersion = libraryGeneration;
  const text = asked.q;
  let alive = () => guardView() && dbVersion === libraryGeneration,
    ask = { ...asked, node: at };
  const into = (n) => findWords(panel, list, asked, n, 0, setFind);
  list.textContent = !asked.within
    ? "מחפש בכל הספרייה…"
    : asked.within.books
      ? "מחפש בספרי המחבר…"
      : "מחפש במפרשים…";
  hidePreview();
  let r = await call("words", ask);
  if (!alive()) return;
  let wider = false;
  if (!r.error && !r.total && at == null && !(ask.prefix && ask.spelling)) {
    ask = { ...ask, prefix: true, spelling: true };
    r = await call("words", ask);
    if (!alive()) return;
    wider = r.total > 0;
  }
  list.replaceChildren();
  if (r.error) {
    list.append(node("p", r.error));
    if (r.error.includes("אינדקס"))
      list.append(
        button("בחירת תיקיית האינדקס", async () => {
          let x = await call("wordsPlace");
          if (x.error) notice(x.error);
          else if (x.ok) into(null);
        }),
      );
    return;
  }
  lastSearch = { q: text, without: asked.without, within: asked.within, node: at, top: 0 };
  const plainAsk = Object.fromEntries(
    ["q", "without", "how", "gap", "ordered", "prefix", "spelling"].map((k) => [k, asked[k]]),
  );
  if (r.total && prefs.keep && at == null) {
    prefs.looked = [
      plainAsk,
      ...prefs.looked.filter((s) => s.q !== text || s.without !== asked.without),
    ].slice(0, 12);
    save();
  }
  const number = (n) => n.toLocaleString("he-IL");
  list.append(
    node(
      "small",
      (r.total ? number(r.total) + " שורות" : "לא נמצאו תוצאות") +
        (asked.within ? scopeName(asked.within).replace("רק", "") : "") +
        (wider ? " · בכתיב מלא וחסר ועם אותיות שימוש" : "") +
        (r.absent && !asked.within
          ? " · " + number(r.absent) + " ספרים עדיין אינם באינדקס"
          : "") +
        (r.unread && !asked.within
          ? " · " + number(r.unread) + " ספרים אישיים שאין אפשרות לקרוא את תוכנם"
          : ""),
    ),
  );
  if (!r.total && /\S\s+[^\s-]/.test(text.trim()) && asked.how !== "line")
    list.append(
      button(
        asked.how === "near" ? "חיפוש בכל מקום באותה שורה" : "חיפוש כמילים קרובות",
        () => setFind({ how: asked.how === "near" ? "line" : "near" }),
        "search",
      ),
    );
  const found = { items: [], ask, next: null, total: r.total };
  if (r.total) {
    const kept = () => prefs.searches.some((s) => searchKey(s) === searchKey(plainAsk)),
      star = button("", () => {
        prefs.searches = kept()
          ? prefs.searches.filter((s) => searchKey(s) !== searchKey(plainAsk))
          : [plainAsk, ...prefs.searches].slice(0, 60);
        save();
        name();
      }, "star"),
      tools = node("div", "", "row foundTools"),
      name = () => {
        star.lastChild.textContent = kept() ? "החיפוש שמור" : "שמירת החיפוש";
        star.setAttribute("aria-pressed", String(kept()));
      };
    star.append(node("span"));
    name();
    tools.append(
      star,
      button("העתקת הרשימה", () => copyText(
        found.items
          .map((x) =>
            x.ref + "\n" + (x.locked ? "(העתקת הטקסט הוגבלה בידי בעלי הזכויות)" : x.parts.map((p) => p[0]).join("")),
          )
          .join("\n\n"),
      ), "copy", "העתקת התוצאות המוצגות, כל אחת עם מראה המקום שלה"),
    );
    list.append(tools);
  }
  let places = node("div", "", "places");
  if (at != null) {
    places.append(button("כל הספרייה", () => into(null)));
    for (let [n, title] of r.path) {
      let b = button(title, () => into(n));
      b.classList.toggle("chosen", n === at);
      places.append(b);
    }
    if (r.parts.length) places.append(node("span", "›"));
  }
  const chips = r.parts.map(([n, title, count]) => {
    let b = button(title, () => into(n));
    b.append(node("small", number(count)));
    return b;
  });
  places.append(...chips.slice(0, 24));
  if (chips.length > 24) {
    let rest = button("עוד " + (chips.length - 24), () =>
      rest.replaceWith(...chips.slice(24)),
    );
    places.append(rest);
  }
  if (chips.length || at != null) list.append(places);
  function add(r, from = 0) {
    keepFound(found, r, from);
    for (const [k, item] of r.items.entries()) {
      const i = from + k;
      let b = button("", (e) => {
        lastSearch.top = scrollerOf(panel).scrollTop;
        openFound(found, i, e);
      });
      b.className = "entry result";
      let line = node("span");
      for (let [text, hit] of item.parts)
        line.append(hit ? node("mark", text) : text);
      b.append(node("small", item.ref), line);
      if (item.aside)
        b.append(
          node(
            "small",
            "ההתאמה לא אומתה בגוף השורה · ייתכן שנמצאה בהערה או בנוסח קודם",
          ),
        );
      previewable(b, item, wordsOf(item), (e) => openPlace(item.q, e));
      list.append(b);
    }
    if (r.next == null) return;
    let more = button("תוצאות נוספות", async () => {
      more.disabled = true;
      let next = await call("words", { ...ask, from: r.next });
      if (!alive()) return;
      more.remove();
      if (next.error) list.append(node("p", next.error));
      else add(next, r.next);
    });
    list.append(more);
  }
  add(r);
  if (top) scrollerOf(panel).scrollTop = top;
}
// A result which is open: its words are marked in the text, and a small bar
// leads to the next one without going back to the list.
let walk = null,
  walking = false,
  walkTurn = 0;
const walkBar = node("div");
walkBar.id = "walk";
walkBar.hidden = true;
walkBar.setAttribute("role", "toolbar");
walkBar.setAttribute("aria-label", "מעבר בין תוצאות החיפוש");
document.body.append(walkBar);
// The list and the bar may each ask for the same page of results.
function keepFound(found, r, from) {
  r.items.forEach((item, k) => (found.items[from + k] = item));
  if (from + r.items.length >= found.items.length) found.next = r.next;
}
async function openFound(found, i, e) {
  const turn = ++walkTurn;
  walking = false;
  walkBar.querySelectorAll("button").forEach((b) => (b.disabled = true));
  const version = libraryGeneration;
  while (i >= found.items.length && found.next != null) {
    const from = found.next,
      r = await call("words", { ...found.ask, from });
    if (turn !== walkTurn || version !== libraryGeneration) return;
    if (r.error) {
      notice(r.error);
      return drawWalk();
    }
    keepFound(found, r, from);
  }
  const item = found.items[i];
  if (!item) return drawWalk();
  walking = true;
  // From the bar the next one takes the place of the one before it.
  const at = e ? -1 : tabs.findIndex((t) => t.data.q === walk?.q && !t.pinned);
  if (at >= 0) {
    if (at !== active) show(at);
    await openRef(item.q);
  } else await openPlace(item.q, e);
  if (turn !== walkTurn) return;
  walking = false;
  walk = {
    found,
    i,
    q: current()?.q,
    lid: item.lid,
    bid: item.bid,
    words: wordsOf(item),
  };
  paintFound();
  drawWalk();
}
const wordsOf = (item) =>
  new Set(
    item.parts
      .filter((p) => p[1])
      .flatMap((p) => p[0].split(/[\s־]+/))
      .map(sameLetters)
      .filter(Boolean),
  );
const sameLetters = (s) =>
  s
    .replace(/[^\p{L}\p{N}]/gu, "")
    .toLowerCase()
    .replace(/[ךםןףץ]/g, (c) => "כמנפצ"["ךםןףץ".indexOf(c)]);
function closeWalk() {
  walk = null;
  walking = false;
  walkTurn++;
  drawWalk();
  paintFound();
}
function drawWalk() {
  // It belongs to the result, and waits while another source is open.
  walkBar.hidden = !walk || !prefs.walk || current()?.q !== walk.q;
  walkBar.replaceChildren();
  if (walkBar.hidden) return;
  const { found, i } = walk,
    step = (n) => () => openFound(found, i + n),
    back = button("", step(-1), "right", "הקודמת (Shift+F3)"),
    on = button("", step(1), "left", "הבאה (F3)");
  back.disabled = !i;
  on.disabled = i + 1 >= found.total;
  walkBar.append(
    back,
    node("span", (found.noun || "תוצאה") + " " + (i + 1).toLocaleString("he-IL") + " מתוך " + found.total.toLocaleString("he-IL")),
    on,
    button(found.back ? "למקור" : "לרשימה", () => {
      if (found.back) return found.back();
      searchMode = "words";
      openSearch();
    }, found.back ? "undo" : "search"),
    button("", closeWalk, "x", "סגירה, והסרת הסימון מהמילים"),
  );
}
function paintFound() {
  if (!window.Highlight || !CSS.highlights) return;
  const marks = new Highlight();
  if (walk?.lid != null)
    for (const p of document.querySelectorAll('[data-lid="' + walk.lid + '"]')) {
      if (Number(p.dataset.bid) !== walk.bid || p.closest("dialog")) continue;
      const text = bodyText(p);
      for (const m of text.matchAll(/[^\s־]+/g)) {
        if (!walk.words.has(sameLetters(m[0]))) continue;
        const r = rangeIn(p, m.index, m.index + m[0].length);
        if (r) marks.add(r);
      }
    }
  CSS.highlights.set("found", marks);
}
// Books of the user's own, from a folder of any kind.
async function ownPlace(more = {}) {
  const r = await call("ownPlace", more);
  if (r.cancel) return null;
  if (r.error) {
    notice(r.error);
    return null;
  }
  if (!more.ask) {
    lastSearch = {};
    if (id("dockBody").children.length) openTree();
    notice(more.off ? "התיקייה הוסרה מהרשימה. הקבצים נשארו במקומם" : "בספרייה יש עכשיו " + r.count + " ספרים אישיים");
  }
  return r;
}
async function openOutside(bid) {
  const r = await call("outside", { bid });
  if (r.error) notice(r.error);
}
click("relatedBtn", openRelated);
click("searchAll", openSearch);

// A commentary beside its base text. Each side leads to the other by the
// links stored in the library.
function flashIn(box, p, more = []) {
  if (!p) return;
  // Scroll only the pane when it scrolls by itself, not the whole window.
  if (
    box.scrollHeight > box.clientHeight + 4 &&
    getComputedStyle(box).overflowY !== "visible"
  )
    box.scrollBy(
      0,
      p.getBoundingClientRect().top - box.getBoundingClientRect().top - 24,
    );
  else p.scrollIntoView({ block: "center" });
  for (let el of [p, ...more]) {
    el.classList.add("flash");
    setTimeout(() => el.classList.remove("flash"), 1900);
  }
}
// The arrows move from the chosen passage, or the chosen comment, to the
// next one. Without a choice they scroll the page as usual.
let picked = null,
  edge = null;
const pickable = "#glosses .gloss, .studyList p, #pairBody p";
function pick1(p, on = true) {
  picked?.classList.remove("picked");
  picked = on ? p : null;
  picked?.classList.add("picked");
  edge = null;
}
document.addEventListener("click", (e) => {
  if (!current() || !e.target.closest) return;
  const p = e.target.closest(pickable);
  if (!p) {
    if (e.target.closest("section")) pick1(null, false);
    return;
  }
  if (
    e.target.closest("button,.cite") ||
    !window.getSelection().isCollapsed ||
    (p.closest("#pairBody") && current().pairMode !== "direct")
  )
    return;
  pick1(p, p !== picked);
});
function unpick() {
  const v = current();
  if (picked?.isConnected) {
    pick1(null, false);
    clearHighlight();
    return true;
  }
  if (!v) return false;
  if (v.pairMode === "cross") {
    const side = v.stepSide;
    if (side?.study?.line == null) return false;
    studyFilter(side, side.study.line);
    return true;
  }
  if (v.line == null) return false;
  v.line = null;
  if (v.expanded && v.groups) drawPane(v);
  else paintSource();
  return true;
}
function chooseLine(v, n) {
  if (v.pairMode === "direct" && v.direct?.beside) followComments(v, n);
  else {
    v.line = n;
    v.which = "all";
    if (v.expanded && v.groups) drawPane(v);
    else openPane(v);
  }
  $("section").children[n]?.scrollIntoView({ block: "nearest" });
}
// A passage longer than the window is read to its end before moving on.
function readOn(p, d) {
  let box = p.parentElement;
  while (
    box !== document.body &&
    !(
      box.scrollHeight > box.clientHeight + 4 &&
      /auto|scroll/.test(getComputedStyle(box).overflowY)
    )
  )
    box = box.parentElement;
  const whole = box === document.body,
    r = p.getBoundingClientRect(),
    top = whole
      ? $("nav").getBoundingClientRect().bottom
      : box.getBoundingClientRect().top,
    bottom = whole ? innerHeight : box.getBoundingClientRect().bottom,
    left = d > 0 ? r.bottom - bottom : top - r.top;
  if (r.height < bottom - top || left < 4) return false;
  (whole ? window : box).scrollBy(
    0,
    d * Math.min(left + 20, Math.max(60, (bottom - top) * 0.3)),
  );
  return true;
}
// One press at the end says so, and another one goes on to the next source.
function step(d, held) {
  const v = current();
  if (!v) return false;
  if (picked?.isConnected) {
    const box = picked.closest("#glosses, .studyList, #pairBody"),
      list = [...box.querySelectorAll(pickable)];
    if (readOn(picked, d)) return true;
    const p = list[list.indexOf(picked) + d];
    if (!p) {
      if (!held) notice(d > 0 ? "זה הקטע האחרון" : "זה הקטע הראשון");
      return true;
    }
    pick1(p);
    p.scrollIntoView({ block: "nearest" });
    if (p.follow) p.follow();
    else if (p.dataset.refs) {
      const refs = p.dataset.refs.split(" ").map(Number);
      highlight("source", refs);
      if (document.body.classList.contains("side"))
        $("section").children[refs[0]]?.scrollIntoView({ block: "nearest" });
    }
    return true;
  }
  const cross = v.pairMode === "cross",
    side = cross ? v.stepSide : v,
    line = cross ? side?.study?.line : v.line;
  if (line == null) return false;
  const root = cross && side !== v ? id("pairBody") : $("section"),
    n = line + d;
  if (root.children[line] && readOn(root.children[line], d)) return true;
  if (root.children[n]) {
    edge = null;
    if (cross) {
      studyFilter(side, n);
      root.children[n].scrollIntoView({ block: "nearest" });
      if (side.kind === "S" && side.seifs?.[n] !== side.seifs?.[line])
        followSeif(
          side === v ? v.cross : v,
          side === v ? id("pairBody") : $("section"),
          side.seifs?.[n],
        );
    } else chooseLine(v, n);
    return true;
  }
  const query = d > 0 ? v.next : v.prev;
  if (held) return true;
  if (cross || !query || edge?.v !== v || edge.d !== d) {
    edge = { v, d };
    notice(
      (d > 0 ? "זה הקטע האחרון כאן. " : "זה הקטע הראשון כאן. ") +
        (cross || !query
          ? ""
          : "לחיצה נוספת פותחת את המקור " + (d > 0 ? "הבא" : "הקודם")),
    );
    return true;
  }
  edge = null;
  openRef(query).then(() => {
    const next = current();
    if (next && next !== v) chooseLine(next, d > 0 ? 0 : next.ids.length - 1);
  });
  return true;
}
function followComments(v, line) {
  const body = id("pairBody"),
    key = v.ids[line];
  v.line = v.line === line ? null : line;
  paintSource();
  if (v.line == null) return;
  const found = [...body.children].filter((p, i) =>
    v.direct.items[i]?.src.includes(key),
  );
  if (found.length) flashIn(body, found[0], found.slice(1));
  else notice("אין " + v.direct.name + " המקושר לשורה הזו");
}
function besideItem(v, item, p) {
  p.follow = () => {
    const root = $("section"),
      lines = item.src.map((x) => root.children[v.ids.indexOf(x)]);
    if (lines.length) flashIn(root, lines[0], lines.slice(1));
    else if (!item.away) notice("אין לקטע הזה קישור לשורה");
  };
  p.onclick = () => {
    if (window.getSelection().isCollapsed) p.follow();
  };
  if (!item.away) return;
  let b = button(
    "↗ " + item.away,
    (e) => {
      e.stopPropagation();
      openRef(item.away, true);
    },
    null,
    "פתיחת המקום שעליו נכתב הקטע",
  );
  b.className = "away";
  p.append(" ", b);
}

// Study sets: the open tabs, kept under a name.
function openTabs() {
  reading.snapshot();
  if (active >= 0) tabs[active].y = window.scrollY;
  return tabs.map((t) => ({
    q: t.data.q,
    label: t.data.label,
    y: Math.round(t.y || 0),
    reading: t.stub ? t.stub.reading : reading.pack(t.data),
    ...(t.pinned ? { pinned: true } : {}),
  }));
}
let restoringSet = false;
async function openSet(set, add = false) {
  if (restoringSet) return;
  restoringSet = true;
  try {
    await restoreSet(set, add);
  } finally {
    restoringSet = false;
    remember();
  }
}
async function restoreSet(set, add) {
  dialog.close();
  if (!add && tabs.length) {
    // The tabs which are put away can be brought back.
    if (set !== prefs.before)
      prefs.before = { tabs: openTabs(), at: Math.max(0, active) };
    else prefs.before = null;
    tabs = [];
    active = -1;
  }
  let failed = 0;
  for (let t of set.tabs) await openRef(t.q, true);
  // Opening a tab notes where the one before it stood, so the places are
  // put back only when all of them are open.
  for (let t of set.tabs) {
    let i = tabs.findIndex((x) => x.data.label === t.label);
    if (i < 0) failed++;
    else {
      tabs[i].y = t.y || 0;
      reading.unpack(tabs[i].data, t.reading);
      if (t.pinned) tabs[i].pinned = true;
    }
  }
  if (tabs.length) {
    reading.unbind();
    tidyTabs();
    const want = set.tabs[set.at] || set.tabs[0];
    let first = tabs.findIndex((x) => x.data.label === want.label);
    active = -1;
    show(Math.max(0, first));
  }
  save();
  if (failed) notice(failed + " מקורות לא נפתחו");
}
function studySets() {
  modal("סדרי לימוד");
  let form = node("form", "", "row"),
    field = node("input"),
    keep = node("button", "שמירת הלשוניות הפתוחות", "primary");
  field.placeholder = "שם הסדר, למשל חבורה בתערובות";
  field.setAttribute("aria-label", "שם הסדר");
  field.maxLength = 60;
  field.className = "grow";
  keep.type = "submit";
  form.append(field, keep);
  form.onsubmit = async (e) => {
    e.preventDefault();
    let name = field.value.trim();
    if (!name) {
      field.focus();
      return;
    }
    let old = prefs.sets.find((s) => s.name === name);
    if (old && !confirm("כבר יש סדר בשם הזה. להחליף אותו?")) return;
    prefs.sets = [
      { name, tabs: openTabs(), at: Math.max(0, active) },
      ...prefs.sets.filter((s) => s !== old),
    ];
    await save();
    studySets();
  };
  if (tabs.length) panel.append(form);
  else if (!prefs.sets.length)
    panel.append(node("p", "פתח כמה מקורות בלשוניות, ואז שמור אותם כאן בשם."));
  if (prefs.before?.tabs.length)
    panel.append(button("חזרה ללשוניות הקודמות", () => openSet(prefs.before)));
  for (let s of prefs.sets) {
    let row = node("div", "", "row"),
      b = button("", () => openSet(s), "shelf");
    b.className = "entry result";
    b.append(
      node("strong", s.name),
      node("small", s.tabs.map((t) => t.label).join(" · ")),
    );
    row.append(b);
    if (tabs.length)
      row.append(
        button("", () => openSet(s, true), "plus", "הוספה ללשוניות הפתוחות"),
      );
    row.append(
      button(
        "",
        () => {
          if (!confirm("למחוק את הסדר ״" + s.name + "״?")) return;
          prefs.sets = prefs.sets.filter((x) => x !== s);
          save();
          studySets();
        },
        "x",
        "מחיקה",
      ),
    );
    panel.append(row);
  }
}

// One page, for the printer or for Word. Books whose owners restrict copying
// are left out of both.
async function pageItems(v, want) {
  let items = [{ style: "title", text: v.sourceLabel || v.label }],
    left = [];
  let only = want.line ? v.ids[v.line] : null;
  let put = (style, text, lead) =>
    items.push({ style, text: visibleText(text), lead: lead || "" });
  if (want.source)
    v.lines.forEach((t, i) => {
      if (only == null || v.ids[i] === only) put("", t);
    });
  if (want.source && v.credit) put("small", v.credit);
  if (want.note)
    for (let [, n] of pageNotes(v, only))
      put("", n.text, n.words ? closed(n.words) : "הערה אישית:");
  let side = v.pairMode === "cross" ? v.cross : v.direct;
  if (want.side && side && !(only != null && v.pairMode === "cross")) {
    if (side.locked) left.push(side.label);
    else {
      put("head", side.label);
      if (v.pairMode === "cross" && only == null)
        side.lines.forEach((t) => put("", t));
      else if (v.pairMode !== "cross")
        for (let t of side.items)
          if (only == null || t.src?.includes(only)) put("", t.text);
      if (side.credit) put("small", side.credit);
    }
  }
  for (let g of want.groups) {
    let entries = g.entries.filter((e) => only == null || e.src.includes(only));
    if (!entries.length) continue;
    g.texts ??= new Map();
    let ids = entries.filter((e) => !g.texts.has(e.id)).map((e) => e.id);
    if (ids.length) {
      let r = await call("texts", { bid: g.id, ids });
      if (r.error) throw Error(g.title + ": " + r.error);
      for (let item of r.items) g.texts.set(item.id, item);
      g.credit = r.credit;
      g.locked = r.locked;
    }
    if (g.locked) {
      left.push(g.title);
      continue;
    }
    put("head", g.title);
    let before = "";
    for (let e of entries) {
      let item = g.texts.get(e.id);
      if (!item) continue;
      let ref = (item.label || "").startsWith(g.title)
        ? item.label.slice(g.title.length).replace(/^[ ,·]+/, "")
        : item.label || "";
      if (ref && ref !== before) put("part", ref);
      before = ref;
      put("", item.text);
    }
    if (g.credit) put("small", g.credit);
  }
  return { items, left };
}
function pageNotes(v, only = null) {
  return Object.entries(prefs.notes).filter(([key, n]) =>
    only == null
      ? noteHere(v, key, n)
      : !n.on && noteLine(v, n) === v.ids.indexOf(only),
  );
}
async function pageSetup() {
  let v = current();
  if (!v) return;
  if (v.locked) {
    notice("בעלי הזכויות הגבילו את ההעתקה מהספר הזה");
    return;
  }
  modal("הדפסה, Word ו־PDF");
  let alive = guard();
  let side = v.pairMode === "cross" ? v.cross : v.pairMode ? v.direct : null;
  let boxes = {};
  let check = (key, label, on) => {
    let l = node("label"),
      box = node("input");
    box.type = "checkbox";
    box.checked = on;
    l.append(box, label);
    boxes[key] = box;
    return l;
  };
  panel.append(check("source", v.sourceLabel || v.label, true));
  if (side) panel.append(check("side", side.label, true));
  if (pageNotes(v).length)
    panel.append(check("note", "ההערות האישיות שלי", false));
  if (v.line != null)
    panel.append(check("line", "רק השורה המסומנת והפירושים שעליה", true));
  if (boxes.line) {
    const refreshScope = () => {
      if (boxes.note) {
        const count = pageNotes(
          v,
          boxes.line.checked ? v.ids[v.line] : null,
        ).length;
        boxes.note.disabled = !count;
        if (!count) boxes.note.checked = false;
        boxes.note.parentElement.lastChild.textContent =
          "ההערות האישיות שלי (" + count + ")";
      }
      if (boxes.side && v.pairMode === "cross") {
        boxes.side.disabled = boxes.line.checked;
        if (boxes.line.checked) boxes.side.checked = false;
      }
    };
    boxes.line.onchange = refreshScope;
    refreshScope();
  }
  let list = node("div", "", "picks"),
    status = node("small", "איתור מפרשים מקושרים…");
  let act = async (work) => {
    let want = Object.fromEntries(
      Object.entries(boxes).map(([k, b]) => [k, b.checked]),
    );
    want.groups = (v.groups || []).filter((g) => boxes["g" + g.id]?.checked);
    if (!want.source && !want.side && !want.note && !want.groups.length) {
      status.textContent = "יש לבחור מה להוציא.";
      return;
    }
    status.textContent = "מכין את הדף…";
    print.disabled = word.disabled = pdf.disabled = true;
    try {
      let { items, left } = await pageItems(v, want);
      if (!alive()) return;
      await work(items, left);
    } catch (e) {
      status.textContent = e.message;
    }
    print.disabled = word.disabled = pdf.disabled = false;
  };
  let skipped = (left) =>
    left.length ? "לא נכללו, בגלל הגבלת העתקה: " + left.join(", ") : "";
  let print = button("הדפסה", () =>
    act((items, left) => {
      dialog.close();
      if (left.length) notice(skipped(left));
      printPage(items, boxes.columns.checked);
    }),
  );
  const fileName = (ext) =>
    (v.sourceLabel || v.label).replace(/[\\/:*?"<>|]+/g, " ").trim() + ext;
  const saved = (r, left) => {
    status.textContent = r.error
      ? "השמירה נכשלה. " + r.error
      : r.saved
        ? "נשמר: " + r.saved + (left.length ? " · " + skipped(left) : "")
        : skipped(left);
    openers(status, r);
  };
  const pdf = button("שמירה כ־PDF", () =>
    act(async (items, left) =>
      saved(
        await printPage(items, boxes.columns.checked, fileName(".pdf")),
        left,
      ),
    ),
  );
  let word = button("שמירה כקובץ Word", () =>
    act(async (items, left) => {
      let r = await call("word", {
        items,
        name: fileName(".docx"),
        font: prefs.font,
        size: Math.round(prefs.size * 0.6),
        justify: prefs.align === "justify",
      });
      saved(r, left);
    }),
  );
  print.className = "primary";
  let tools = node("div", "", "row");
  tools.append(print, word, pdf, button("דף מעוצב לרושם", pageForm));
  panel.append(
    node("strong", "מפרשים"),
    list,
    check(
      "columns",
      "המפרשים בשני טורים (בהדפסה וב־PDF)",
      !!prefs.page.columns,
    ),
    tools,
    status,
  );
  boxes.columns.onchange = () => {
    prefs.page.columns = boxes.columns.checked;
    save();
  };
  try {
    await groups(v);
    if (!alive()) return;
    let order = layout(v).order;
    list.append(
      ...sorted(v).map((g) =>
        check("g" + g.id, g.title, order.includes(g.title) && v.expanded),
      ),
    );
    status.textContent = v.groups.length ? "" : "אין מפרשים מקושרים לקטע הזה.";
  } catch (e) {
    if (alive()) status.textContent = e.message;
  }
}
function pageItem(i) {
  const p = node(
    { title: "h1", head: "h2", part: "h3", sub: "h4" }[i.style] || "p",
    "",
    i.style,
  );
  if (i.lead) p.append(node("b", i.lead), " ");
  p.append(i.text);
  return p;
}
async function printPage(items, columns = false, file = null) {
  id("sheet")?.remove();
  let sheet = node("div");
  sheet.id = "sheet";
  let box = sheet;
  for (let i of items) {
    // The comments may stand in two columns, under the source.
    if (columns && i.style === "head") {
      box = node("div", "", "twoColumns");
      sheet.append(box);
    }
    box.append(pageItem(i));
  }
  document.body.append(sheet);
  if (file) {
    const r = await call("pdf", { name: file });
    sheet.remove();
    return r;
  }
  let name = document.title;
  document.title = items[0].text;
  window.addEventListener(
    "afterprint",
    () => {
      document.title = name;
      sheet.remove();
    },
    { once: true },
  );
  window.print();
}

// Back and forward inside one tab.
function travel(d) {
  const tab = tabs[active],
    from = d < 0 ? tab?.back : tab?.on,
    to = d < 0 ? tab?.on : tab?.back;
  if (!from?.length) return;
  reading.snapshot();
  const next = from.pop();
  to.push({ data: tab.data, y: window.scrollY });
  tab.data = next.data;
  tab.y = next.y;
  const i = active;
  active = -1;
  show(i);
}
click("goBack", () => travel(-1));
click("goOn", () => travel(1));
window.addEventListener("mouseup", (e) => {
  if (e.button !== 3 && e.button !== 4) return;
  e.preventDefault();
  if (!dialog.open) travel(e.button === 3 ? -1 : 1);
});

// The open tabs are written down, so the next run can go on from here.
// A window which was opened from another one leaves the list of tabs to it.
let guest = false,
  session = null,
  sessionTimer;
function remember(wait = 300) {
  clearTimeout(sessionTimer);
  sessionTimer = setTimeout(flushSession, wait);
}
function flushSession() {
  clearTimeout(sessionTimer);
  if (guest || restoringSet || !prefs.keep || !tabs.length) return;
  // Pinned tabs alone, as they came back, do not push out the last sources.
  if (session?.tabs.some((t) => !t.pinned) && tabs.every((t) => t.stub)) return;
  const list = openTabs(),
    at = Math.max(0, active);
  if (
    JSON.stringify([list, at]) ===
    JSON.stringify([prefs.last?.tabs, prefs.last?.at])
  )
    return;
  prefs.last = { tabs: list, at };
  save();
}
window.addEventListener("blur", flushSession);
window.addEventListener("pagehide", flushSession);
window.addEventListener("scroll", () => remember(220));
function drawSession() {
  const box = id("session");
  box.replaceChildren();
  if (!session || !connection.path) return;
  const b = button("", () => openSet(session), "clock");
  b.className = "entry result";
  b.append(
    node("strong", "המשך מהפעם הקודמת"),
    node("small", session.tabs.map((t) => t.label).join(" · ")),
  );
  box.append(b);
}
// Two windows share one file of notes. Take in what the other one wrote.
window.addEventListener("focus", async () => {
  if (dialog.open || draft || storageError) return;
  const refreshed = await enqueue(async () => {
    if (draft || dialog.open) return false;
    let r = await call("changed");
    if (r.error) {
      storageError = r.error;
      notice(storageError);
      return false;
    }
    if (!r.prefs) return false;
    Object.assign(prefs, r.prefs);
    return true;
  });
  if (!refreshed) return;
  apply();
  latest();
  markStar();
  paintNote();
  repaint();
});

// The daily daf, by the civil date. The fourteenth cycle opened on 5.1.2020.
const dafim = [
  ["ברכות", 64],
  ["שבת", 157],
  ["עירובין", 105],
  ["פסחים", 121],
  ["שקלים", 22],
  ["יומא", 88],
  ["סוכה", 56],
  ["ביצה", 40],
  ["ראש השנה", 35],
  ["תענית", 31],
  ["מגילה", 32],
  ["מועד קטן", 29],
  ["חגיגה", 27],
  ["יבמות", 122],
  ["כתובות", 112],
  ["נדרים", 91],
  ["נזיר", 66],
  ["סוטה", 49],
  ["גיטין", 90],
  ["קידושין", 82],
  ["בבא קמא", 119],
  ["בבא מציעא", 119],
  ["בבא בתרא", 176],
  ["סנהדרין", 113],
  ["מכות", 24],
  ["שבועות", 49],
  ["עבודה זרה", 76],
  ["הוריות", 14],
  ["זבחים", 120],
  ["מנחות", 110],
  ["חולין", 142],
  ["בכורות", 61],
  ["ערכין", 34],
  ["תמורה", 34],
  ["כריתות", 28],
  ["מעילה", 22],
  ["קינים", 25, 23],
  ["תמיד", 33, 26],
  ["מדות", 37, 34],
  ["נדה", 73],
];
function dafOf(date) {
  let n = Math.round(
    (Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) -
      Date.UTC(2020, 0, 5)) /
      864e5,
  );
  n = ((n % 2711) + 2711) % 2711;
  for (const [name, last, first = 2] of dafim) {
    const days = last - first + 1;
    if (n < days) {
      // These three have no pages of their own in the library.
      const whole = {
        שקלים: "תלמוד ירושלמי שקלים",
        קינים: "משנה קינים",
        מדות: "משנה מדות",
      }[name];
      return {
        label: name + " " + hebrew(first + n),
        q: whole || name + " " + hebrew(first + n) + " עמוד א",
      };
    }
    n -= days;
  }
}
function drawDaily() {
  const b = id("daily"),
    daf = dafOf(new Date());
  b.textContent = "הדף היומי: " + daf.label;
  b.title = "לפי התאריך הלועזי";
}
click("daily", () => openRef(dafOf(new Date()).q));
drawDaily();
window.addEventListener("focus", drawDaily);

// Marked words. A mark keeps its place by letters alone, so it stays right
// with or without vowels, and it is drawn without touching the text itself.
const colours = ["צהוב", "ירוק", "תכלת", "ורוד"],
  points = /[\u0591-\u05bd\u05bf\u05c1\u05c2\u05c4\u05c5\u05c7]/g,
  letters = (s) => s.replace(points, "");
let paintTimer;
function paintSoon() {
  clearTimeout(paintTimer);
  paintTimer = setTimeout(paintAll, 0);
}
function bookOf(bid) {
  const v = current();
  for (const x of [v, v?.cross]) {
    if (!x) continue;
    if (x.bid === bid) return x.book;
    const g = x.groups?.find((g) => g.id === bid);
    if (g) return g.title;
  }
  return v?.direct?.bid === bid ? v.direct.title : "";
}
// The words of the line itself, without the buttons that stand after it.
function bodyNodes(p) {
  let total = 0;
  return textNodes(p)
    .filter((t) => !t.n.parentElement.closest("button"))
    .map(({ n }) => {
      const start = total;
      total += letters(n.data).length;
      return { n, start, end: total };
    });
}
function leadOf(p) {
  const v = current();
  return p.closest("section") ? v?.lead?.[p.dataset.lid] || 0 : 0;
}
function bodyText(p) {
  return letters(
    bodyNodes(p)
      .map((t) => t.n.data)
      .join(""),
  ).slice(leadOf(p));
}
function spot(n, count, end) {
  // At the end of a word its last vowels belong to it.
  let i = 0,
    seen = 0;
  while (i < n.length && (seen < count || (end && letters(n[i]) === ""))) {
    if (letters(n[i])) seen++;
    i++;
  }
  if (!end) while (i < n.length && letters(n[i]) === "") i++;
  return i;
}
function rangeIn(p, from, to) {
  const lead = leadOf(p),
    list = bodyNodes(p),
    a = list.find((t) => t.end > from + lead),
    b = list.find((t) => t.end >= to + lead);
  if (!a || !b) return null;
  const r = document.createRange();
  r.setStart(a.n, spot(a.n.data, from + lead - a.start, false));
  r.setEnd(b.n, spot(b.n.data, to + lead - b.start, true));
  return r;
}
// Where the marked words stand now. A new release of the library may have
// moved them a little.
function settle(rec, text) {
  if (!rec.text) return -1;
  if (text.slice(rec.from, rec.to) === rec.text) return rec.from;
  let best = -1;
  for (
    let i = text.indexOf(rec.text);
    i >= 0;
    i = text.indexOf(rec.text, i + 1)
  )
    if (best < 0 || Math.abs(i - rec.from) < Math.abs(best - rec.from))
      best = i;
  return best;
}
function marksOn(p, index) {
  if (!prefs.paint.length) return [];
  const text = bodyText(p),
    lid = Number(p.dataset.lid),
    bid = Number(p.dataset.bid),
    snip = snippet(text);
  const same = (r) =>
    r.lid === lid &&
    r.bid === bid &&
    r.snip === snip &&
    (!r.book || r.book === bookOf(bid));
  const list = index
    ? new Set([...(index.lid.get(lid) || []), ...(index.snip.get(snip) || [])])
    : prefs.paint;
  return [...list].filter(same).flatMap((rec) => {
    const from = settle(rec, text);
    return from < 0 ? [] : [{ rec, from, to: from + rec.text.length }];
  });
}
function paintAll() {
  if (!window.Highlight || !CSS.highlights) return;
  const sets = colours.map(() => new Highlight());
  if (prefs.paint.length) {
    const index = { lid: new Map(), snip: new Map() };
    for (const r of prefs.paint)
      for (const k of ["lid", "snip"])
        index[k].set(r[k], [...(index[k].get(r[k]) || []), r]);
    for (const p of document.querySelectorAll("[data-lid]"))
      for (const m of marksOn(p, index)) {
        const r = rangeIn(p, m.from, m.to);
        if (r) sets[m.rec.c]?.add(r);
      }
  }
  sets.forEach((s, i) => CSS.highlights.set("ink" + i, s));
  // The words of a note get a fine line under them, also in a comment.
  const noted = new Highlight(),
    list = Object.entries(prefs.notes).filter(
      ([, n]) => prefs.noteInk && n.words,
    );
  for (const b of document.querySelectorAll(".glossNote")) b.remove();
  if (list.length)
    for (const p of document.querySelectorAll("[data-lid]")) {
      if (p.closest("dialog")) continue;
      const lid = Number(p.dataset.lid),
        bid = Number(p.dataset.bid),
        near = list.filter(
          ([, n]) =>
            n.bid === bid &&
            n.lid === lid &&
            (!n.book || n.book === bookOf(bid)),
        );
      if (!near.length) continue;
      const text = bodyText(p),
        snip = snippet(text);
      for (const [key, n] of near) {
        if (n.snip !== snip) continue;
        const from = settle({ from: n.from, to: n.to, text: n.first }, text);
        const r = from < 0 ? null : rangeIn(p, from, from + n.first.length);
        if (r) noted.add(r);
        if (!p.closest("section")) {
          const b = noteCue(key, n);
          b.classList.add("glossNote");
          p.append(b);
        }
      }
    }
  CSS.highlights.set("noted", noted);
  paintFound();
}

// The chosen words, line by line.
function chosen() {
  const sel = window.getSelection();
  if (dialog.open || !current() || sel.isCollapsed || !sel.rangeCount)
    return [];
  const range = sel.getRangeAt(0),
    out = [];
  for (const p of document.querySelectorAll("[data-lid]")) {
    if (!range.intersectsNode(p) || p.closest(".locked, dialog")) continue;
    let from = null,
      to = null;
    for (const { n, start } of bodyNodes(p)) {
      if (!range.intersectsNode(n)) continue;
      const a = n === range.startContainer ? range.startOffset : 0,
        b = n === range.endContainer ? range.endOffset : n.length;
      if (a >= b) continue;
      from ??= start + letters(n.data.slice(0, a)).length;
      to = start + letters(n.data.slice(0, b)).length;
    }
    if (from == null) continue;
    const lead = leadOf(p),
      text = bodyText(p);
    from = Math.max(0, from - lead);
    to -= lead;
    while (from < to && /\s/.test(text[from])) from++;
    while (to > from && /\s/.test(text[to - 1])) to--;
    if (from >= to) continue;
    out.push({
      p,
      from,
      to,
      text: text.slice(from, to),
      snip: snippet(text),
      bid: Number(p.dataset.bid),
      lid: Number(p.dataset.lid),
    });
  }
  return out;
}
const acts = id("acts");
function hideActs() {
  acts.hidden = true;
}
// Colour the chosen words, or clear them when no colour is given.
async function paintChosen(c) {
  const list = chosen();
  if (!list.length) return;
  hideActs();
  let keep = [...prefs.paint],
    fresh = [];
  for (const piece of list) {
    for (const { rec, from, to } of marksOn(piece.p)) {
      if (from >= piece.to || to <= piece.from) continue;
      keep = keep.filter((r) => r !== rec);
      // What was marked outside the chosen words stays.
      for (let [a, b] of [
        [from, piece.from],
        [piece.to, to],
      ]) {
        let text = rec.text.slice(a - from, b - from);
        a += text.length - text.trimStart().length;
        text = text.trim();
        if (a < b && text)
          keep.push({ ...rec, from: a, to: a + text.length, text });
      }
    }
    if (c == null) continue;
    const { bid, lid, snip, from, to, text } = piece;
    const rec = {
      bid,
      lid,
      snip,
      from,
      to,
      text,
      c,
      book: bookOf(bid),
      q: current().q,
      label: current().label,
      day: new Date().toISOString().slice(0, 10),
    };
    keep.unshift(rec);
    fresh.push(rec);
  }
  if (c != null) prefs.colour = c;
  prefs.paint = keep;
  window.getSelection().removeAllRanges();
  paintAll();
  // The reference is of the line itself, also when it is a comment.
  for (const rec of fresh) {
    const r = await call("where", { bid: rec.bid, lid: rec.lid });
    if (!r.error) Object.assign(rec, { q: r.q, label: r.label });
  }
  save();
  if (viewing("ink")) {
    const only = sides.right.body.dataset.only;
    allPaint(only ? Number(only) : null);
  }
}
function brush() {
  const list = chosen();
  if (!list.length) {
    notice("יש לסמן מילים בטקסט ואז ללחוץ Ctrl+H");
    return;
  }
  const done = list.every((x) =>
    marksOn(x.p).some((m) => m.from <= x.from && m.to >= x.to),
  );
  paintChosen(done ? null : prefs.colour);
}
async function copyChosen(named) {
  const list = chosen();
  if (!list.length) return;
  const text = list
    .map((x) => rangeIn(x.p, x.from, x.to))
    .map((r) => r.toString())
    .join("\n");
  hideActs();
  if (!named) {
    await copyText(text);
    notice("המילים הועתקו");
    return;
  }
  const r = await call("where", { bid: list[0].bid, lid: list[0].lid });
  copyText(text + "\n(" + (r.label || current().label) + ")");
}
let actsToken = 0;
function showActs() {
  const list = prefs.acts ? chosen() : [],
    token = ++actsToken;
  if (!list.length) {
    hideActs();
    return;
  }
  const words = list.map((x) => x.text).join(" ");
  acts.replaceChildren();
  colours.forEach((name, c) => {
    const b = button("", () => paintChosen(c), null, "הדגשה ב" + name);
    b.className = "ink ink" + c;
    b.setAttribute("aria-label", b.title);
    acts.append(b);
  });
  if (
    list.some((x) => marksOn(x.p).some((m) => m.from < x.to && m.to > x.from))
  )
    acts.append(
      button("", () => paintChosen(null), "x", "הסרת ההדגשה (Ctrl+H)"),
    );
  acts.append(
    button("העתקה", () => copyChosen(false), null, "Ctrl+C"),
    button("עם מקור", () => copyChosen(true), null, "Ctrl+Shift+C"),
    button(
      "חיפוש",
      () => {
        hideActs();
        searchMode = "words";
        // A dash in the text is not a word to leave out.
        lastSearch = {
          q: words.replace(/(^|\s)[-–]+/g, "$1").replace(/\s+/g, " ").trim().slice(0, 90),
        };
        openSearch();
      },
      null,
      "חיפוש המילים בכל הספרייה",
    ),
  );
  acts.append(
    button(
      "הערה",
      () => {
        hideActs();
        editNote(null, list);
      },
      null,
      "הערה אישית על המילים (Ctrl+M)",
    ),
  );
  acts.hidden = false;
  placeActs();
  // Words that are a reference can be opened as one.
  if (words.length > 40 || !/\s/.test(words)) return;
  call("hint", { q: words.replace(/[()[\]{},;]/g, " ").trim() }).then((r) => {
    if (!r.hint || token !== actsToken || acts.hidden) return;
    const b = button(
      "פתיחה: " + r.hint,
      () => {
        hideActs();
        openRef(words.replace(/[()[\]{},;]/g, " ").trim(), true);
      },
      null,
      "פתיחה בלשונית חדשה",
    );
    b.className = "openIt";
    acts.append(b);
    placeActs();
  });
}
function placeActs() {
  const r = window.getSelection().getRangeAt(0).getClientRects(),
    top = $("nav").getBoundingClientRect().bottom;
  const list = [...r].filter((x) => x.bottom > top && x.top < innerHeight);
  const a = list[0],
    b = list[list.length - 1];
  if (!a) {
    hideActs();
    return;
  }
  const h = acts.offsetHeight,
    w = acts.offsetWidth;
  let y = a.top - h - 8,
    x = a.right - w;
  if (y < top + 2) {
    y = Math.min(innerHeight - h - 6, b.bottom + 8);
    x = b.right - w;
  }
  acts.style.top = y + "px";
  acts.style.left = Math.max(6, Math.min(innerWidth - w - 6, x)) + "px";
}
acts.addEventListener("pointerdown", (e) => e.preventDefault());
acts.addEventListener("mousedown", (e) => e.preventDefault());
document.addEventListener("pointerup", (e) => {
  if (e.button || acts.contains(e.target)) return;
  // The browser settles the selection only after this event.
  setTimeout(() => {
    if (prefs.words) wholeWords();
    dragFrom = null;
    showActs();
  }, 0);
});
// A drag that began or ended inside a word takes in the whole word, already
// while the button is held. A choice that only touches the edge of a word does
// not pull it in.
const inWord = (c) => c !== undefined && /[\p{L}\p{M}\p{N}"'״׳]/u.test(c);
// The letters around a place, over the marks which cut a line into pieces.
function lettersAround(n) {
  const el = n.parentElement,
    p = el?.closest("[data-lid]");
  let list = p ? bodyNodes(p).map((x) => x.n) : [];
  if (!list.includes(n)) {
    const box =
      el?.closest("p, h1, h2, h3, h4, li, td, small, summary, button") || el;
    list = [];
    const walk = document.createTreeWalker(box, NodeFilter.SHOW_TEXT);
    while (walk.nextNode()) list.push(walk.currentNode);
  }
  return list;
}
function wordEdge(n, offset, end) {
  if (n.nodeType !== Node.TEXT_NODE) return [n, offset];
  const list = lettersAround(n),
    text = list.map((x) => x.data).join("");
  let from = offset;
  for (const x of list) {
    if (x === n) break;
    from += x.length;
  }
  let to = from;
  if (end) {
    if (inWord(text[to - 1])) while (to < text.length && inWord(text[to])) to++;
    // A quotation mark around the words is not a part of them.
    while (to > from && /["״]/.test(text[to - 1])) to--;
  } else {
    if (inWord(text[to])) while (to > 0 && inWord(text[to - 1])) to--;
    while (to < from && /["״]/.test(text[to])) to++;
  }
  if (to === from) return [n, offset];
  for (const x of list) {
    if (end ? to <= x.length : to < x.length) return [x, to];
    to -= x.length;
  }
  return [n, offset];
}
let dragFrom = null;
function wholeWords() {
  const sel = window.getSelection();
  if (sel.isCollapsed || !sel.rangeCount) return;
  const [an, ao] = dragFrom?.at || [sel.anchorNode, sel.anchorOffset],
    [fn, fo] = [sel.focusNode, sel.focusOffset];
  if (!an.isConnected) return;
  const r = document.createRange();
  r.setStart(an, ao);
  const back = r.comparePoint(fn, fo) < 0,
    start = back ? wordEdge(fn, fo, false) : wordEdge(an, ao, false),
    end = back ? wordEdge(an, ao, true) : wordEdge(fn, fo, true),
    [a, b] =
      an === fn && ao === fo
        ? [
            [an, ao],
            [an, ao],
          ]
        : back
          ? [end, start]
          : [start, end];
  if (
    a[0] === sel.anchorNode &&
    a[1] === sel.anchorOffset &&
    b[0] === fn &&
    b[1] === fo
  )
    return;
  sel.setBaseAndExtent(...a, ...b);
}
document.addEventListener("pointerdown", (e) => {
  dragFrom = null;
  if (
    e.button ||
    e.pointerType === "touch" ||
    e.target.closest?.("input, textarea, select, .grip, #divider, #acts")
  )
    return;
  const sel = window.getSelection(),
    at = document.caretRangeFromPoint(e.clientX, e.clientY);
  if (e.shiftKey && sel.anchorNode)
    dragFrom = { at: [sel.anchorNode, sel.anchorOffset] };
  else if (at) dragFrom = { at: [at.startContainer, at.startOffset] };
});
// A double click chooses by words of itself.
document.addEventListener("mousedown", (e) => {
  if (e.detail > 1) dragFrom = null;
});
document.addEventListener("selectionchange", () => {
  if (dragFrom && prefs.words) wholeWords();
});
document.addEventListener("pointermove", (e) => {
  if (dragFrom && !(e.buttons & 1)) dragFrom = null;
});
document.addEventListener("keyup", (e) => {
  if (e.shiftKey && /^(Arrow|Home|End)/.test(e.key)) showActs();
});
document.addEventListener("selectionchange", () => {
  if (window.getSelection().isCollapsed) hideActs();
});
// The bar stays with its words while the text moves under it.
window.addEventListener(
  "scroll",
  () => {
    if (!acts.hidden && window.getSelection().rangeCount) placeActs();
  },
  true,
);
window.addEventListener("resize", hideActs);
document.addEventListener(
  "keydown",
  (e) => {
    if (e.key !== "Escape" || acts.hidden) return;
    e.preventDefault();
    e.stopPropagation();
    window.getSelection().removeAllRanges();
    hideActs();
  },
  true,
);
// The right button chooses the marked words under it, or the whole passage.
// Words that were already chosen stay as they are.
document.addEventListener("contextmenu", (e) => {
  const p = e.target.closest?.("[data-lid]");
  if (!p || dialog.open || p.closest(".locked")) return;
  e.preventDefault();
  const sel = window.getSelection();
  if (sel.isCollapsed || !sel.getRangeAt(0).intersectsNode(p)) {
    const at = document.caretRangeFromPoint(e.clientX, e.clientY),
      node = bodyNodes(p).find((t) => t.n === at?.startContainer);
    if (!node) return;
    const text = bodyText(p),
      k =
        node.start +
        letters(node.n.data.slice(0, at.startOffset)).length -
        leadOf(p);
    const m = marksOn(p).find((m) => m.from <= k && k <= m.to);
    const from = m ? m.from : 0,
      to = m ? m.to : text.trimEnd().length;
    const r = from < to && rangeIn(p, from, to);
    if (!r) return;
    sel.removeAllRanges();
    sel.addRange(r);
  }
  showActs();
});
function filterBox(panel, label) {
  const field = node("input", "", "siftBox");
  field.placeholder = label;
  field.setAttribute("aria-label", label);
  field.oninput = () => {
    const want = fold(field.value);
    for (const el of panel.querySelectorAll(".sift"))
      el.hidden = !fold(el.textContent).includes(want);
  };
  return field;
}
function allPaint(only = null) {
  if (typeof only !== "number") only = null;
  const panel = host("ink", "הדגשות", true);
  panel.dataset.only = only ?? "";
  if (!prefs.paint.length) {
    panel.append(
      node("p", "סמן מילים במקור או בפירוש ובחר צבע. ההדגשות יופיעו כאן."),
    );
    return;
  }
  const tools = node("div", "", "row"),
    status = node("small", ""),
    list = prefs.paint.filter((r) => only == null || r.c === only);
  const all = button("הכול · " + prefs.paint.length, () => allPaint());
  all.classList.toggle("chosen", only == null);
  tools.append(all);
  colours.forEach((name, c) => {
    const n = prefs.paint.filter((r) => r.c === c).length;
    if (!n) return;
    const b = button(name + " · " + n, () => allPaint(c));
    b.prepend(node("span", "", "ink ink" + c));
    b.classList.toggle("chosen", only === c);
    tools.append(b);
  });
  tools.append(
    node("span", "", "grow"),
    button("שמירה כקובץ Word", async () => {
      const items = [{ style: "title", text: "ההדגשות שלי", lead: "" }];
      for (const [book, rows] of byBook(list)) {
        items.push({ style: "head", text: book, lead: "" });
        for (const r of rows)
          items.push({ style: "", text: r.text, lead: r.label + ":" });
      }
      const r = await call("word", {
        items,
        name: "ההדגשות שלי.docx",
        font: prefs.font,
        size: Math.round(prefs.size * 0.6),
        justify: prefs.align === "justify",
      });
      status.textContent = r.error
        ? "השמירה נכשלה. " + r.error
        : r.saved
          ? "נשמר: " + r.saved
          : "";
      openers(status, r);
    }),
    button("גיבוי לקובץ", exportNotes),
  );
  panel.append(tools, status);
  if (list.length > 5) panel.append(filterBox(panel, "חיפוש בהדגשות"));
  for (const [book, rows] of byBook(list)) {
    panel.append(node("h4", book));
    for (const r of rows) {
      const row = node("div", "", "row sift"),
        b = button("", (e) => openMark(r, e));
      b.className = "entry result";
      b.append(node("small", r.label), node("span", r.text, "ink" + r.c));
      row.append(
        b,
        button(
          "",
          () => {
            prefs.paint = prefs.paint.filter((x) => x !== r);
            save();
            paintAll();
            allPaint(only);
          },
          "x",
          "הסרת ההדגשה",
        ),
      );
      panel.append(row);
    }
  }
}
function byBook(list) {
  const out = new Map();
  for (const r of list) {
    const book = r.book || r.label;
    out.set(book, [...(out.get(book) || []), r]);
  }
  return out;
}
async function openMark(r, e) {
  await openPlace(r.q, e);
  for (const p of document.querySelectorAll("[data-lid]")) {
    const m = marksOn(p).find((m) => m.rec === r);
    if (!m) continue;
    flashIn(p.parentElement, p);
    return;
  }
}

// Two narrow strips of icons, as in Roshem. Each icon opens a pane beside the
// text, and pressing it again closes it. Where there is no room the pane
// stands over the text, and a press on the text closes it. Without the
// strips everything opens in a dialog as before.
const dockEl = id("dock"),
  views = {
    books: ["עץ הספרים", "shelf", () => openBooks(), "F4"],
    search: ["חיפוש בספרייה", "search", () => openSearch(), "Ctrl+Shift+F"],
    saved: ["שמורים והיסטוריה", "star", () => records("saved")],
    ink: ["הדגשות", "pen", () => allPaint()],
    notes: ["הערות אישיות", "note", () => allNotes()],
    related: ["הפניות", "link", () => openRelated(), "Ctrl+E"],
    legend: ["מקרא הציונים", "marks", () => legend()],
    look: ["מראה", "palette", () => openLook()],
  },
  sides = {
    right: {
      el: dockEl,
      body: id("rightBody"),
      title: id("dockTitle"),
      width: "treeWidth",
      list: ["books", "search", "saved", "ink"],
    },
    left: {
      el: id("dockL"),
      body: id("leftBody"),
      title: id("leftTitle"),
      width: "leftWidth",
      list: ["related", "legend", "notes", "look"],
    },
  },
  sideOf = (view) => (sides.left.list.includes(view) ? "left" : "right"),
  bound = (n) => Math.max(230, Math.min(520, Number(n) || 290));
for (const s of Object.values(sides)) s.over = s.floating = null;
function railsOn() {
  return prefs.rails && innerWidth >= 700;
}
// Which pane stands at this side now, if any.
function openView(name) {
  const s = sides[name];
  return s.floating ? s.over : prefs[name];
}
function viewing(view) {
  return openView(sideOf(view)) === view;
}
function placeSides() {
  const rail = railsOn() ? stripWidth() : 0,
    top = Math.max(0, $("header").getBoundingClientRect().bottom) + "px",
    style = document.body.style;
  // Text alone needs less room than text with something beside it.
  const v = current(),
    beside =
      v &&
      (v.pairMode ||
        (v.expanded && innerWidth >= 850 && layout(v).mode === "side"));
  let room = innerWidth - 2 * rail - (beside ? 640 : 430);
  for (const name of ["right", "left"]) {
    const s = sides[name],
      width = bound(prefs[s.width]);
    s.floating = room < width;
    if (!s.floating) s.over = null;
    // Without the strips only the books keep a place of their own.
    if (!railsOn() && prefs[name] !== "books" && !s.floating)
      prefs[name] = null;
    const view = openView(name),
      docked = !!view && !s.floating;
    if (docked) room -= width;
    s.el.hidden = !view;
    s.el.classList.toggle("over", s.floating);
    s.el.style.top = top;
    s.el.style.width = width + "px";
    if (view) s.title.textContent = views[view][0];
    style.setProperty("--" + name, rail + (docked ? width : 0) + "px");
  }
  style.setProperty("--rail", rail + "px");
  id("booksView").hidden = openView("right") !== "books";
  sides.right.body.hidden = !openView("right") || !id("booksView").hidden;
  for (const [el, name] of [
    ["railR", "right"],
    ["railL", "left"],
  ]) {
    id(el).hidden = !rail;
    id(el).style.top = top;
    for (const b of id(el).querySelectorAll("[data-view]"))
      b.setAttribute("aria-pressed", String(b.dataset.view === openView(name)));
  }
  id("railComments").setAttribute(
    "aria-pressed",
    String(!!current()?.expanded),
  );
  id("railComments").disabled = !current();
  id("library").classList.toggle("on", viewing("books"));
  id("library").setAttribute("aria-expanded", String(viewing("books")));
  document.body.classList.toggle("strips", rail > 0);
  drawShell();
}
function setView(name, view) {
  const s = sides[name];
  if (s.floating) s.over = view;
  else if (prefs[name] !== view) {
    prefs[name] = view;
    save();
  }
  placeSides();
  // The room may have changed, and with it the way the pane stands.
  if (view && openView(name) !== view) {
    s.over = view;
    placeSides();
  }
}
function closeSide(name) {
  const s = sides[name];
  if (s.el.contains(document.activeElement)) document.activeElement.blur();
  sideTurn.set(s.body, (sideTurn.get(s.body) || 0) + 1);
  if (s.floating) s.over = null;
  setView(name, null);
}
function pressView(view) {
  if (viewing(view)) closeSide(sideOf(view));
  else views[view][2]();
}
// Where a list is shown: in its pane, or in the dialog without the strips.
const sideTurn = new Map();
function host(view, title, wide = false) {
  if (!railsOn()) {
    modal(title, wide);
    return panel;
  }
  const name = sideOf(view),
    s = sides[name];
  if (dialog.open) dialog.close();
  document.body.classList.remove("focus");
  setView(name, view);
  s.title.textContent = title;
  s.body.dataset.view = view;
  s.body.replaceChildren();
  s.body.scrollTop = 0;
  sideTurn.set(s.body, (sideTurn.get(s.body) || 0) + 1);
  return s.body;
}
function scrollerOf(box) {
  return box === panel ? dialog : box;
}
function makeRails() {
  for (const [el, name] of [
    ["railR", "right"],
    ["railL", "left"],
  ])
    for (const view of sides[name].list) {
      const [title, symbol, , keys] = views[view],
        b = button("", () => pressView(view), symbol);
      b.dataset.view = view;
      b.setAttribute("aria-label", title);
      b.append(
        node("span", title + (keys ? " · " + keys : ""), "railTip"),
        node("span", NAMES[view], "railName"),
      );
      id(el).append(b);
    }
  const b = button("", togglePane, "book");
  b.id = "railComments";
  b.setAttribute("aria-label", "מפרשים");
  b.append(
    node("span", "מפרשים · F7", "railTip"),
    node("span", "מפרשים", "railName"),
  );
  id("railL").prepend(b);
}
function openBooks() {
  setView("right", "books");
  document.body.classList.remove("focus");
  if (!id("dockBody").children.length) openTree();
  else followBook();
  id("dockFilter").focus({ preventScroll: true });
  id("dockFilter").select();
}
function toggleTree(on = !viewing("books")) {
  if (on) openBooks();
  else if (viewing("books")) closeSide("right");
}
// Show again what was open, without taking the keyboard.
let settling = false;
function restoreSides(names = ["right", "left"]) {
  placeSides();
  settling = true;
  for (const name of names) {
    const view = openView(name);
    if (view === "books") openTree();
    else if (view) views[view][2]();
  }
  settling = false;
}
click("dockClose", () => closeSide("right"));
click("leftClose", () => closeSide("left"));
window.addEventListener("resize", () => {
  const before = ["right", "left"].map(openView);
  placeSides();
  restoreSides(
    ["right", "left"].filter(
      (name, i) => openView(name) && openView(name) !== before[i],
    ),
  );
});
window.addEventListener("scroll", () => {
  if (!current()) placeSides();
});
document.addEventListener("pointerdown", (e) => {
  if (
    e.target.closest?.(
      ".sidePane, .rail, #library, #menu, dialog, #acts, header",
    )
  )
    return;
  for (const [name, s] of Object.entries(sides)) if (s.over) closeSide(name);
});
// The panes of the open source follow the chosen line.
let followed = "";
function followSides() {
  const v = current(),
    line = v?.pairMode === "cross" ? v.study?.line : v?.line,
    key = (v?.label || "") + "|" + (line ?? "");
  placeSides();
  if (key === followed) return;
  const whole = followed.split("|")[0] !== (v?.label || "");
  followed = key;
  if (!railsOn()) return;
  if (viewing("related")) openRelated();
  if (viewing("legend") && whole) legend();
  if (
    viewing("notes") &&
    whole &&
    !sides.left.body.contains(document.activeElement)
  )
    allNotes();
  const inside = $(".sideBody [data-mode=inside]");
  if (inside) {
    inside.textContent = insideLabel();
    inside.hidden = !v;
  }
}
// A place chosen in a pane opens in one tab, which the next choice uses
// again, so the source being learned stays where it is.
async function openAside(query) {
  const at = tabs.findIndex((t) => t.aside);
  if (at >= 0) {
    if (at !== active) show(at);
    return openRef(query);
  }
  const count = tabs.length;
  await openRef(query, true);
  if (tabs.length > count) tabs[active].aside = true;
}
// One side shows the open book at the place which is being read, and the
// other all the books. Typing a name always searches in all of them.
let dockBook = true;
function dockSide() {
  const typed = !!id("dockFilter").value.trim(),
    book = dockBook && !typed && !!current();
  id("dockOpen").disabled = !current();
  id("dockOpen").classList.toggle("chosen", book);
  id("dockAll").classList.toggle("chosen", !book);
  for (const box of id("dockBody").children)
    box.hidden = (box.id === "openBook") !== book;
  showToc();
}
click("dockOpen", () => {
  dockBook = true;
  id("dockFilter").value = "";
  id("dockFilter").oninput?.();
  dockSide();
  showHere();
});
click("dockAll", () => {
  dockBook = false;
  dockSide();
  id("dockBody").scrollTop = 0;
});
let followSeq = 0;
async function followBook() {
  const box = id("openBook"),
    v = current();
  if (!box) return;
  dockSide();
  const token = ++followSeq;
  if (!v) {
    box.replaceChildren();
    delete box.dataset.bid;
    dockSide();
    return;
  }
  if (box.dataset.bid !== String(v.bid)) {
    tocFind.value = "";
    showToc();
    const branch = bookBranch(v.bid, v.book);
    box.dataset.bid = v.bid;
    box.replaceChildren(branch);
    branch.open = true;
  }
  const { keys } = await call("chain", { bid: v.bid, lid: v.ids[0] });
  if (token !== followSeq || !keys) return;
  let at = box.querySelector("details"),
    here = null;
  await at.load();
  for (const key of keys) {
    if (token !== followSeq) return;
    const next = at.querySelector('[data-key="' + key + '"]');
    if (!next) continue;
    here = next;
    if (next.tagName !== "DETAILS") break;
    next.open = true;
    await next.load();
    at = next;
  }
  if (token !== followSeq) return;
  box.querySelectorAll(".here").forEach((x) => x.classList.remove("here"));
  if (!here) return;
  here.classList.add("here");
  showHere();
}
function showHere() {
  const here = $("#dock .here");
  if (!here?.offsetParent) return;
  const body = id("dockBody"),
    spot = (here.querySelector("summary") || here).getBoundingClientRect(),
    frame = body.getBoundingClientRect();
  if (spot.top < frame.top || spot.bottom > frame.bottom)
    body.scrollTop += spot.top - frame.top - frame.height / 3;
}
// Up and down pass over the visible rows, left opens a branch, right closes.
dockEl.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    e.preventDefault();
    e.stopPropagation();
    const field = id("dockFilter");
    if (viewing("books") && field.value) {
      field.value = "";
      field.oninput();
      field.focus();
    } else if (sides.right.over) closeSide("right");
    else document.activeElement.blur();
    return;
  }
  const typing = e.target.tagName === "INPUT",
    d = { ArrowDown: 1, ArrowUp: -1 }[e.key];
  if (e.altKey || e.ctrlKey || e.shiftKey || (!d && typing)) return;
  if (e.target.classList.contains("grip")) return;
  const branch = e.target.closest("summary")?.parentElement;
  if (branch && ["ArrowLeft", "ArrowRight"].includes(e.key)) {
    e.preventDefault();
    branch.open = e.key === "ArrowLeft";
    return;
  }
  if (!d) return;
  e.preventDefault();
  e.stopPropagation();
  const rows = [
    ...(viewing("books") ? id("dockBody") : id("rightBody")).querySelectorAll(
      "summary, .treeRows button, .entry",
    ),
  ].filter((x) => x.offsetParent);
  const i = rows.indexOf(e.target);
  if (i + d < 0) dockEl.querySelector("input:not([hidden])")?.focus();
  else rows[i + d]?.focus();
});
// Dragging the edge sets the width.
for (const [name, s] of Object.entries(sides)) {
  const grip = s.el.querySelector(".grip"),
    set = (n) => {
      prefs[s.width] = bound(n);
      placeSides();
    };
  grip.onpointerdown = (e) => {
    e.preventDefault();
    grip.setPointerCapture(e.pointerId);
    const r = s.el.getBoundingClientRect();
    grip.onpointermove = (m) =>
      set(
        Math.round(name === "right" ? r.right - m.clientX : m.clientX - r.left),
      );
  };
  grip.onpointerup = grip.onpointercancel = () => {
    if (!grip.onpointermove) return;
    grip.onpointermove = null;
    save();
  };
  grip.ondblclick = () => {
    set(290);
    save();
  };
  grip.onkeydown = (e) => {
    const d = { ArrowLeft: 20, ArrowRight: -20 }[e.key];
    if (!d) return;
    e.preventDefault();
    e.stopPropagation();
    set(prefs[s.width] + (name === "right" ? d : -d));
    save();
  };
}

// The notes as a document: book, siman and seif as headings, and under them
// the chosen words in bold with the note after them.
function closed(words) {
  words = words.trim();
  return /[.:;,!?–—]$/.test(words) ? words : words + ".";
}
// Numbers get their usual signs: סימן קפט becomes סימן קפ״ט.
function pretty(head) {
  return head.replace(
    /^(סימן|סעיף קטן|סעיף|פרק|פסוק|הלכה|משנה|כלל|דף|שורש|מצוה|אות|שער) ([א-ת]{1,5})([.:]?)$/,
    (_, unit, n, side) =>
      unit +
      " " +
      (n.length > 1 ? n.slice(0, -1) + "״" + n.slice(-1) : n + "׳") +
      (unit === "דף" && side ? (side === "." ? " ע״א" : " ע״ב") : side),
  );
}
async function notePlaces(list) {
  const got =
      (await call("places", { ids: list.map((n) => n.lid ?? null) })).places ||
      [],
    out = [];
  for (const [i, n] of list.entries()) {
    let p = got[i];
    // A later release of the library may have numbered its lines anew.
    if (
      !p ||
      (n.book && p.book !== n.book) ||
      (n.snip && snippet(p.text) !== n.snip)
    ) {
      p = null;
      const o = await call("open", { q: n.q, context: {} });
      if (!o.error && o.ids?.length) {
        // A comment can open beside its book, and is then looked for there.
        const at = n.snip ? noteLine(o, n) : 0,
          id =
            o.ids[at] ??
            o.direct?.items?.find((i) => snippet(i.text) === n.snip)?.id;
        if (id != null) {
          p = (await call("places", { ids: [id] })).places?.[0];
          // A note on the whole passage stands before those on its lines.
          if (p && !n.snip) {
            p.line -= 0.5;
            const last = o.label.split(" ").slice(-2)[0];
            if (!p.own || !p.own.startsWith(last)) p.own = null;
          }
        }
      }
    }
    let book, heads;
    if (p) {
      book = p.book;
      heads = [...p.heads, ...(p.own ? [p.own] : [])].map(pretty);
      // The four parts are named together with the book.
      if (/^(אורח חיים|יורה דעה|אבן העזר|חושן משפט)$/.test(heads[0]))
        book += ", " + heads.shift();
    } else {
      book = noteBook(n);
      heads = [
        n.label
          .slice(n.label.startsWith(book) ? book.length : 0)
          .replace(/ · שורה \d+$/, "")
          .replace(/^[ ,·]+/, ""),
      ].filter(Boolean);
    }
    out.push({
      n,
      book,
      part: heads.length > 1 ? heads.slice(0, -1).join(" · ") : heads[0] || "",
      sub: heads.length > 1 ? heads.at(-1) : "",
      sort: [p ? p.bid : Infinity, p ? p.line : Infinity, n.from ?? -1],
    });
  }
  return out.sort((a, b) => {
    for (const i of [0, 1, 2])
      if (a.sort[i] !== b.sort[i]) return a.sort[i] < b.sort[i] ? -1 : 1;
    return 0;
  });
}
function noteItems(places, apart) {
  const items = [{ style: "title", text: "הערות אישיות", lead: "" }],
    put = (style, text, lead = "") => items.push({ style, text, lead });
  let book, part, sub;
  for (const x of places) {
    if (x.book !== book) {
      put("head", (book = x.book));
      part = sub = "";
    }
    if (x.part !== part) {
      if ((part = x.part)) put("part", part);
      sub = "";
    }
    if (x.sub !== sub && (sub = x.sub)) put("sub", sub);
    // The number that opens a seif is already in the heading.
    const words = (x.n.words || "").replace(/^\([א-ת]{1,4}\)\s*/, ""),
      lead = words && closed(words),
      lines = x.n.text.split(/\n+/).filter((s) => s.trim());
    if (lead && apart) put("", "", lead);
    lines.forEach((s, i) => put("", s, i || apart ? "" : lead));
  }
  return items;
}
// After saving, the document can be opened at once.
function openers(status, r) {
  if (!r.saved) return;
  const row = node("div", "", "row openers"),
    add = (label, id) =>
      row.append(
        button(label, async () => {
          const x = await call("read", id ? { with: id } : {});
          if (x.error) notice(x.error);
        }),
      );
  add("פתיחת הקובץ", null);
  for (const p of r.programs || []) add("פתיחה ב" + p.name, p.id);
  status.append(row);
}
async function exportForm() {
  modal("ייצוא ההערות", true);
  const alive = guard(),
    all = Object.values(prefs.notes),
    scope = node("select"),
    apart = node("input"),
    label = node("label"),
    view = node("div", "", "paper"),
    status = node("small", "מסדר את ההערות…"),
    row = node("div", "", "row");
  scope.setAttribute("aria-label", "אילו הערות");
  apart.type = "checkbox";
  apart.checked = !!prefs.noteApart;
  label.append(apart, "ההערה בשורה חדשה, אחרי המילים");
  const save_ = button("שמירה כקובץ Word", async () => {
      status.textContent = "";
      const r = await call("word", {
        items: items(),
        name: "הערות אישיות.docx",
        font: prefs.font,
        size: Math.round(prefs.size * 0.6),
        justify: prefs.align === "justify",
      });
      if (!alive()) return;
      status.textContent = r.error
        ? "השמירה נכשלה. " + r.error
        : r.saved
          ? "נשמר: " + r.saved
          : "";
      openers(status, r);
    }),
    print = button("הדפסה", () => {
      const list = items();
      dialog.close();
      printPage(list);
    });
  save_.className = "primary";
  save_.disabled = print.disabled = true;
  row.append(save_, print);
  panel.append(
    node(
      "small",
      "ההערות מסודרות לפי ספר, סימן וסעיף. המילים שעליהן נכתבה ההערה מודגשות. הקובץ נפתח ב־Word, ב־ONLYOFFICE וברושם.",
    ),
    scope,
    label,
    view,
    row,
    status,
  );
  const places = await notePlaces(all);
  if (!alive()) return;
  const books = [...new Set(places.map((x) => x.book))];
  scope.append(new Option("כל ההערות · " + all.length, ""));
  for (const b of books)
    scope.append(
      new Option(b + " · " + places.filter((x) => x.book === b).length, b),
    );
  const items = () =>
    noteItems(
      places.filter((x) => !scope.value || x.book === scope.value),
      apart.checked,
    );
  const draw = () => view.replaceChildren(...items().map(pageItem));
  scope.onchange = draw;
  apart.onchange = () => {
    prefs.noteApart = apart.checked;
    save();
    draw();
  };
  status.textContent = "";
  save_.disabled = print.disabled = false;
  draw();
}
