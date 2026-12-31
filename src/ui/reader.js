// Only remove combining marks. Maqaf, paseq, sof pasuq and letters are text.
function visibleText(s) {
  if (prefs.marks === "source") return s;
  if (prefs.marks === "vowels") return s.replace(/[\u0591-\u05af\u05bd]/gu, "");
  return s.replace(/[\u0591-\u05bd\u05bf\u05c1\u05c2\u05c4\u05c5\u05c7]/gu, "");
}
function dock() {
  let slot = id("searchDock"),
    bar = id("search");
  // At the work desk the field stays in the tool bar, with or without a source.
  let move = !!current() || atDesk();
  if (move && bar.parentNode !== slot) slot.append(bar);
  if (!move && bar.parentNode === slot) id("info").before(bar);
}
window.addEventListener("resize", dock);
function apply() {
  document.body.dataset.density = prefs.density;
  document.body.classList.toggle("numbered", prefs.numbers);
  document.body.classList.toggle("flow", prefs.flow);
  document.body.classList.toggle("columns", !!prefs.columns);
  document.body.classList.toggle("quietGlosses", !!prefs.quietGlosses);
  document.body.classList.toggle("followWords", !!prefs.followWords);
  document.body.classList.toggle("railNames", !!prefs.railNames);
  document.body.classList.toggle("smallRails", !!prefs.smallRails);
  document.body.classList.toggle("barNames", !!prefs.barNames);
  document.body.classList.toggle("notePaper", !!prefs.notePaper);
  document.body.classList.toggle("linkMarks", !!prefs.linkMarks);
  document.body.classList.toggle("oneScroll", !!prefs.oneScroll);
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
  dialog.classList.remove("writing");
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
  const searching = searchPageOpen();
  if (viewing("search")) openSearch();
  if (viewing("books")) openTree();
  let query = q.value;
  tabs = [];
  shut = [];
  show(-1);
  if (searching) openSearch();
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
  drawDeskStart();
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
  if (viewing("saved") && sides[sideOf("saved")].body.dataset.list === "saved")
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
  // Tabs that are brought back one after the other are not stopped by typing
  // in the meantime.
  if (token !== generation && !restoringSet) return;
  if (v.error) {
    info(v.error, true);
    q.focus();
    q.select();
    if (v.choices?.length) {
      id("options").replaceChildren(
        ...v.choices.slice(0, 40).map((t, i) => {
          // Books of one name are offered each by its own place. The reader
          // sees the name, and which of them it is.
          const twin = /^מקור::#-?\d+#(.*)::\d+$/.exec(t);
          return button(twin ? twin[1] + " · ספר " + (i + 1) : t, () => openRef(t, newTab), "book");
        }),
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
      ...(from?.pinned ? { pinned: true } : {}),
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
  // What was opened, so that a caller knows that it was.
  return v;
}
// One open tab, in the row of the tabs or in the list at the side.
function tabBox(tab, j) {
  let box = node("div", "", "tab" + (j === active ? " active" : ""));
  box.append(button(tab.data.label, () => show(j), null, tab.data.label));
  if (tab.pinned)
    box.append(button("", () => pinTab(j), "pin", "ביטול ההצמדה"));
  else {
    const pin = button("", () => pinTab(j), "pin", "הצמדת הלשונית, שלא תיסגר ולא תוחלף");
    pin.className = "pinTab";
    box.append(pin, button("", () => closeTab(j), "x", "סגירת לשונית"));
  }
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
  return box;
}
function show(i) {
  closeSearchPage();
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
  bar.append(...tabs.map(tabBox));
  drawSideTabs();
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
    drawDeskStart();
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
id("needle").oninput = () => {
  const linked = columnLinks.length,
    v = current();
  renderText(id("needle").value);
  // The marks of the opening words stood on the lines that were drawn anew.
  if (linked && v?.expanded) drawGlosses(v);
};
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
// The words of the Gemara are copied without the question marks, exclamation
// marks and dashes that its editors put in (setting copyPlain). What joins two
// words stays, and so does all other punctuation.
const isGemara = (v) => v?.kind === "B" || !!v?.book?.startsWith("תלמוד ירושלמי");
function copyWords(text, v) {
  if (!prefs.copyPlain || !isGemara(v)) return text;
  return visibleText(text)
    .replace(/[^\S\n]*[?!]+/g, "")
    .replace(/[^\S\n]*[—–][^\S\n]*|[^\S\n]+-(?=\s|$)[^\S\n]*/gm, " ")
    .replace(/^[^\S\n]+|[^\S\n]+$/gm, "");
}
// The same for words that are marked in the source and copied with Ctrl+C.
document.addEventListener("copy", (e) => {
  const v = current(),
    s = window.getSelection(),
    root = $("section");
  if (!prefs.copyPlain || !isGemara(v) || v.locked || s.isCollapsed) return;
  if (!root.contains(s.anchorNode) || !root.contains(s.focusNode)) return;
  e.clipboardData.setData("text/plain", copyWords(s.toString(), v));
  e.preventDefault();
});
click("copy", async () => {
  let v = current(),
    text = (v.sourceLabel || v.label) + "\n\n" + copyWords(v.lines.join("\n\n"), v);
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
