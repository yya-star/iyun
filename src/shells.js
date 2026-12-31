
// The dress of the whole window. The usual one is Iyun's own. The others are
// for those who are used to a window with menus, a tool bar and tabs at the
// foot, or to rounded panes with named buttons. Nothing is lost in any of
// them, since every button calls the same action.
Object.assign(paths, {
  zoomIn: "M18 10a8 8 0 1 1-16 0a8 8 0 1 1 16 0M16 16L22 22M10 7V13M7 10H13",
  zoomOut: "M18 10a8 8 0 1 1-16 0a8 8 0 1 1 16 0M16 16L22 22M7 10H13",
  print: "M7 8V3H17V8M7 17H3V8H21V17H17M7 13H17V21H7Z",
  lines: "M4 6H20M4 12H20M4 18H13",
  gear: "M9 12a3 3 0 1 0 6 0a3 3 0 1 0-6 0M12 2V5M12 19V22M2 12H5M19 12H22M4.900 4.900L7 7M17 17L19.100 19.100M4.900 19.100L7 17M17 7L19.100 4.900",
  pair: "M3 4H10V20H3ZM14 4H21V20H14Z",
  points: "M6 5H18M12 5V14M7 19v.2M12 19v.2M17 19v.2",
});
const SHELLS = {
  iyun: {
    name: "עיון",
    hint: "הממשק הרגיל",
    set: {},
    art: "M2 2H70V9H2ZM2 11H6V46H2ZM8 11H20V46H8ZM22 11H45V46H22ZM47 11H64V46H47ZM66 11H70V46H66Z",
  },
  classic: {
    name: "קלאסי",
    hint: "תפריטים, סרגל כלים וסרגלי צד",
    set: { theme: "window", font: "Arial", align: "justify", space: 1.7 },
    art: "M2 2H70V5H2ZM2 7H70V12H2ZM4 15H68V39H4ZM46 42H70V46H46ZM24 42H44V46H24ZM2 42H22V46H2Z",
  },
  cards: {
    name: "כרטיסים",
    hint: "כפתורים עם שמות ולוחות מעוגלים",
    set: { theme: "mist", align: "justify" },
    art: "M4 4H8Q10 4 10 6V42Q10 44 8 44H4Q2 44 2 42V6Q2 4 4 4ZM15 4H27Q29 4 29 6V42Q29 44 27 44H15Q13 44 13 42V6Q13 4 15 4ZM34 4H45Q47 4 47 6V42Q47 44 45 44H34Q32 44 32 42V6Q32 4 34 4ZM52 4H57Q59 4 59 6V42Q59 44 57 44H52Q50 44 50 42V6Q50 4 52 4ZM64 4H68Q70 4 70 6V42Q70 44 68 44H64Q62 44 62 42V6Q62 4 64 4Z",
  },
  // The classic window as a tool for long hours: it opens at work, with no
  // home page, with tools told apart by colour and shape, and dense lists.
  desk: {
    name: "שולחן עבודה",
    hint: "נפתח ישר לעבודה, סמלים בצבע ורשימות צפופות",
    base: "classic",
    set: { theme: "window", font: "Arial", align: "justify", space: 1.7, hueIcons: true, workStart: true, denseLists: true, plainControls: true, deskGround: true },
    art: "M2 2H70V4H2ZM2 6H5V10H2ZM7 6H10V10H7ZM12 6H15V10H12ZM19 6H22V10H19ZM24 6H27V10H24ZM31 6H50V10H31ZM52 13H70V15H52ZM54 17H68V18H54ZM56 20H68V21H56ZM56 23H68V24H56ZM54 26H68V27H54ZM56 29H68V30H56ZM2 13H50V40H2ZM2 42H18V46H2ZM20 42H36V46H20Z",
  },
};
// Each dress keeps its own colours and font, so going back restores them.
// The parts of the work desk are switches of their own (settings: חלקי הסגנון),
// so any dress may take some of them. A dress that does not name a part
// starts without it.
const PARTS = ["hueIcons", "workStart", "denseLists", "plainControls", "deskGround"],
  partsOff = Object.fromEntries(PARTS.map((k) => [k, false]));
const shellKeys = ["theme", "font", "align", "space", ...PARTS];
const shellName = () => (SHELLS[prefs.shell] ? prefs.shell : "iyun");
// The dress that this one is built on. What is asked of the classic window is
// asked of this, so that a dress built on it has its menus, bar and tabs.
const shellBase = () => SHELLS[shellName()].base || shellName();
function chooseShell(name) {
  const from = shellName();
  if (name === from) return;
  prefs.shells = {
    ...prefs.shells,
    [from]: Object.fromEntries(shellKeys.map((k) => [k, prefs[k]])),
  };
  Object.assign(prefs, partsOff, prefs.shells.iyun, name === "iyun" ? {} : partsOff, SHELLS[name].set, prefs.shells[name]);
  prefs.shell = name;
  apply();
  latest();
  restoreSides();
  drawStatus();
  save();
}
// The classic window is the usual one. Whoever comes from the former default
// moves to it once, and what was set before waits under its own name.
function firstDress() {
  if (prefs.dressed) return;
  prefs.dressed = true;
  if (shellName() !== "iyun") return;
  prefs.shells = {
    ...prefs.shells,
    iyun: Object.fromEntries(shellKeys.map((k) => [k, prefs[k]])),
  };
  Object.assign(prefs, SHELLS.classic.set, prefs.shells.classic);
  prefs.shell = "classic";
}
function shellPicker(redraw) {
  const box = node("div", "", "plans shells");
  box.setAttribute("role", "radiogroup");
  box.setAttribute("aria-label", "סגנון הממשק");
  for (const [name, s] of Object.entries(SHELLS)) {
    const b = button("", () => {
      chooseShell(name);
      redraw();
    });
    b.className = "plan";
    b.dataset.shellName = name;
    b.setAttribute("role", "radio");
    b.setAttribute("aria-checked", String(name === shellName()));
    b.innerHTML =
      '<svg viewBox="0 0 72 48" fill="currentColor" aria-hidden="true"><path fill-opacity=".1" stroke="currentColor" stroke-opacity=".35" d="M.5 .5H71.500V47.500H.5Z"/><path fill-opacity=".5" d="' +
      s.art +
      '"/></svg>';
    b.append(node("b", s.name), node("small", s.hint));
    box.append(b);
  }
  return box;
}

// The menus of the classic window.
const press = (name) => () => id(name).click();
const MENUS = {
  file: ["קובץ", (v) => [
    ["פתיחת מקור", () => show(-1), "Ctrl+L"],
    ["סדרי לימוד", studySets],
    v && ["הדפסה, Word ו־PDF", pageSetup, "Ctrl+P"],
    v && ["דף מעוצב לרושם", pageForm],
    ["ייצוא ההערות ל־Word", () => (Object.keys(prefs.notes).length ? exportForm() : notice("אין הערות"))],
    ["-"],
    ["חיבור למאגר", press("connect")],
    ["הגדרות", () => settings()],
    ["-"],
    v && !tabs[active].pinned && ["סגירת הלשונית", () => closeTab(active), "Ctrl+W"],
    shut.length && ["פתיחה מחדש של לשונית שנסגרה", reopenTab, "Ctrl+Shift+T"],
  ]],
  edit: ["עריכה", (v) => [
    v && ["העתקה עם מראה מקום", press("copy")],
    v && ["חיפוש בטקסט", press("find"), "Ctrl+F"],
    v && ["הערה אישית", () => editNote(), "Ctrl+M"],
    v && ["שמירת המקור", press("bookmark"), "Ctrl+D"],
    ["-"],
    ["הערות אישיות", allNotes],
    ["הדגשות", () => allPaint()],
  ]],
  view: ["תצוגה", (v) => [
    ...pointItems(),
    ["-"],
    ...Object.entries({ compact: "קומפקטית", dense: "צפופה", roomy: "מרווחת" }).map(([k, label]) => [
      (prefs.density === k ? "✓ " : "") + "תצוגה " + label,
      () => {
        prefs.density = k;
        apply();
        save();
      },
    ]),
    [
      (prefs.flow ? "✓ " : "") + "טקסט רציף",
      () => {
        prefs.flow = !prefs.flow;
        apply();
        save();
      },
    ],
    ["-"],
    [
      (prefs.rails ? "✓ " : "") + "סרגלי צד",
      () => {
        prefs.rails = !prefs.rails;
        restoreSides();
        save();
      },
    ],
    v && ["מצב קריאה", press("full"), "F8"],
    ["סגנון הממשק", () => settings("look")],
    ["ערכות צבע ומראה", openLook],
    ["כפתורים וסרגלים", () => settings("tools")],
  ]],
  search: ["חיפוש", (v) => [
    ["חיפוש מילים או דיבור המתחיל", openSearch, "Ctrl+Shift+F"],
    v && ["חיפוש בטקסט הפתוח", press("find"), "Ctrl+F"],
    ["חיפוש פעולה או הגדרה", openActions, "Ctrl+K"],
  ]],
  study: ["עיון", (v) => [
    v && ["המקור הבא", press("next"), "Alt+PageDown"],
    v && ["המקור הקודם", press("prev"), "Alt+PageUp"],
    ["-"],
    v && !id("parent").hidden && [id("parent").textContent, press("parent")],
    v && !id("goBack").hidden && ["חזרה למקור הקודם", press("goBack"), "Alt+←"],
    v && !id("goOn").hidden && ["שוב קדימה", press("goOn"), "Alt+→"],
    ["-"],
    ["הדף היומי", press("daily")],
    ["נפתחו לאחרונה", () => records("history")],
    ["מקורות שמורים", () => records("saved")],
  ]],
  links: ["קשרים", (v) =>
    v
      ? [
          ...commentItems(),
          ["-"],
          ...syncItems(),
          ["-"],
          ...markerItems(),
          ["-"],
          !id("parallelBtn").hidden && ["השוואה ל" + id("parallelBtn").textContent, press("parallelBtn")],
          !id("directBtn").hidden && ["פתיחה לצד " + id("directBtn").textContent, press("directBtn")],
        ]
      : [["יש לפתוח מקור תחילה", () => q.focus()]]],
  books: ["ספרים", () => [
    [(viewing("books") ? "✓ " : "") + "עץ הספרים", () => toggleTree(), "F4"],
    ["הדף היומי", press("daily")],
    ["חיבור למאגר", press("connect")],
  ]],
  window: ["חלון", () => tabItems()],
  help: ["עזרה", () => [
    ["מדריך וקיצורים", press("guide")],
    ["כל הפעולות", openActions, "Ctrl+K"],
    ["סגנון הממשק", () => settings("look")],
  ]],
};
// The letter of each menu, and the key it stands on in the Hebrew layout. The
// key is the same when the keyboard is set to English.
const ACCESS = {
  file: ["ק", "KeyE"],
  edit: ["ר", "KeyR"],
  view: ["ת", "Comma"],
  search: ["פ", "KeyP"],
  study: ["ע", "KeyG"],
  links: ["ש", "KeyA"],
  books: ["ס", "KeyX"],
  window: ["ח", "KeyJ"],
  help: ["ז", "KeyZ"],
};
// name, icon, title, action, kind: source = needs an open source
const BAR = [
  ["tree", "shelf", "עץ הספרים (F4)", () => toggleTree(), "library", "books"],
  ["words", "search", "חיפוש בספרייה (Ctrl+Shift+F)", () => pressView("search"), "searchAll", "search"],
  ["saved", "clock", "שמורים והיסטוריה", () => pressView("saved"), "stars", "saved"],
  null,
  ["prev", "right", "המקור הקודם", press("prev"), "", "", "prev"],
  ["next", "left", "המקור הבא", press("next"), "", "", "next"],
  ["back", "undo", "חזרה למקור שהיה פתוח (Alt+←)", press("goBack"), "", "", "goBack"],
  ["on", "redo", "שוב למקור שממנו חזרת (Alt+→)", press("goOn"), "", "", "goOn"],
  null,
  ["comments", "book", "מפרשים (F7)", () => togglePane(), "", "pane", "copy"],
  ["links", "link", "הפניות (Ctrl+E)", () => pressView("related"), "", "related", "copy"],
  ["legend", "marks", "מקרא הציונים", () => pressView("legend"), "", "legend", "copy"],
  ["pair", "pair", "", () => id(pairWith()).click(), "", "", "copy"],
  ["write", "pen", "הערה אישית (Ctrl+M)", () => editNote(), "", "", "copy"],
  ["notes", "note", "הערות אישיות", () => pressView("notes"), "", "notes"],
  null,
  ["find", "lines", "חיפוש בטקסט (Ctrl+F)", press("find"), "find", "", "copy"],
  ["copy", "copy", "העתקה עם מראה מקום", press("copy"), "copy", "", "copy"],
  ["print", "print", "הדפסה, Word ו־PDF (Ctrl+P)", () => pageSetup(), "", "", "copy"],
  ["keep", "star", "שמירת המקור (Ctrl+D)", press("bookmark"), "bookmark", "", "copy"],
  null,
  ["points", "", "ניקוד וטעמים (F6)", () => togglePoints(), "points"],
  ["bigger", "zoomIn", "הגדלת האותיות", press("bigger")],
  ["smaller", "zoomOut", "הקטנת האותיות", press("smaller")],
  ["full", "expand", "מצב קריאה (F8)", press("full"), "full", "", "copy"],
  ["look", "palette", "מראה", () => pressView("look"), "type", "look"],
];
function makeClassic() {
  const menus = node("div"),
    bar = node("div");
  menus.id = "menubar";
  bar.id = "bar";
  menus.setAttribute("role", "menubar");
  bar.setAttribute("role", "toolbar");
  bar.setAttribute("aria-label", "סרגל כלים");
  $("header").prepend(menus, bar);
  const names = Object.keys(MENUS).map((k) => "mb-" + k);
  for (const [key, [title, items]] of Object.entries(MENUS)) {
    const b = button(title);
    b.id = "mb-" + key;
    // The letter that opens the menu with Alt is underlined.
    const [letter] = ACCESS[key],
      at = title.indexOf(letter);
    const word = node("span", title.slice(0, at));
    word.append(node("u", letter), title.slice(at + 1));
    b.replaceChildren(word);
    b.title = "Alt+" + letter;
    menus.append(b);
    dropdown(b.id, () => items(current()).filter(Boolean));
    // With one menu open, the pointer opens its neighbour, as in Windows.
    b.onpointerenter = () => {
      if (anchor && anchor !== b && menus.contains(anchor)) b.click();
    };
  }
  document.addEventListener("keydown", (e) => {
    if (shellBase() !== "classic" || document.body.classList.contains("focus") || dialog.open) return;
    if (e.altKey && !e.ctrlKey && !e.shiftKey) {
      const key = Object.keys(ACCESS).find((k) => ACCESS[k][1] === e.code);
      if (!key) return;
      e.preventDefault();
      if (anchor !== id("mb-" + key)) id("mb-" + key).click();
      return;
    }
    if (e.key === "F10" && !e.ctrlKey && !e.shiftKey) {
      e.preventDefault();
      if (anchor) return hideMenu();
      id(names[0]).focus();
      return;
    }
    if (e.key === "ArrowDown" && !anchor && names.includes(document.activeElement?.id)) {
      e.preventDefault();
      document.activeElement.click();
      return;
    }
    const d = { ArrowLeft: 1, ArrowRight: -1 }[e.key],
      at = d ? names.indexOf((anchor || document.activeElement)?.id) : -1;
    if (at < 0) return;
    e.preventDefault();
    const next = id(names[(at + d + names.length) % names.length]);
    if (anchor) next.click();
    else next.focus();
  });
  for (const t of BAR) {
    if (!t) {
      bar.append(node("i", "", "split"));
      continue;
    }
    const [name, symbol, title, fn, tool, view, needs] = t,
      b = button(symbol ? "" : "בָּ", fn, symbol || null, title);
    b.setAttribute("aria-label", title);
    Object.assign(b.dataset, { bar: name, tool: tool || "", view: view || "", needs: needs || "" });
    bar.append(b);
  }
  const font = node("select"),
    size = node("select");
  font.id = "barFont";
  size.id = "barSize";
  font.title = "גופן המקור";
  size.title = "גודל האותיות";
  font.onchange = () => {
    prefs.font = font.value;
    apply();
    save();
  };
  size.onchange = () => {
    prefs.size = Number(size.value);
    apply();
    save();
  };
  bar.append(node("i", "", "split"), font, size);
  arrangeBar();
}
// The button that would compare the open source with another, if there is one.
const pairWith = () => ["parallelBtn", "directBtn"].find((n) => !id(n).hidden) || "parallelBtn";
function drawBar() {
  const font = id("barFont"),
    size = id("barSize");
  if (!font) return;
  if (!font.options.length) for (const [k, t] of fonts()) font.add(new Option(t, k));
  if (![...font.options].some((o) => o.value === prefs.font)) font.add(new Option(prefs.font, prefs.font));
  font.value = prefs.font;
  if (!size.options.length) for (let n = 15; n <= 48; n++) size.add(new Option(n, n));
  size.value = prefs.size;
  const v = current();
  $('[data-bar="keep"]').setAttribute("aria-pressed", String(!!v && id("bookmark").classList.contains("active")));
  for (const b of id("bar").querySelectorAll("button")) {
    const { needs, tool, view } = b.dataset;
    b.disabled = !!needs && (!v || id(needs).disabled || id(needs).hidden);
    b.classList.toggle("off", (!!tool && prefs.tools.includes(tool)) || prefs.tools.includes("bar-" + b.dataset.bar));
    if (b.dataset.command) b.disabled = !commandsNow().some((c) => c.id === b.dataset.command);
    if (view)
      b.setAttribute("aria-pressed", String(view === "pane" ? !!v?.expanded : viewing(view)));
  }
  $('[data-bar="points"]').setAttribute("aria-pressed", String(prefs.marks !== "plain"));
  const other = id(pairWith()),
    pair = $('[data-bar="pair"]'),
    shown = !id("parallel").hidden;
  pair.disabled = !v || (other.hidden && !shown);
  pair.title = other.hidden ? "השוואה" : "השוואה ל" + other.textContent.trim();
  pair.setAttribute("aria-label", pair.title);
  pair.setAttribute("aria-pressed", String(shown));
}

// The named buttons of the rounded panes.
const NAMES = {
  books: "ספרים",
  search: "חיפוש",
  saved: "שמורים",
  ink: "הדגשות",
  notes: "הערות",
  related: "הפניות",
  legend: "מקרא",
  look: "מראה",
  tabs: "לשוניות",
};
function named(rail, name, title, symbol, fn, needs) {
  const b = button("", fn, symbol, title);
  b.id = name;
  b.classList.add("extra");
  b.dataset.needs = needs ? "source" : "";
  b.append(node("span", title, "railName"));
  id(rail).append(b);
  return b;
}
function makeCards() {
  named("railR", "cardToc", "תוכן עניינים", "lines", () => {
    if (!viewing("books")) openBooks();
    id("dockOpen").click();
  }, true);
  named("railR", "cardSettings", "הגדרות", "gear", () => settings());
  named("railL", "cardBigger", "הגדל", "zoomIn", press("bigger"));
  named("railL", "cardSmaller", "הקטן", "zoomOut", press("smaller"));
  named("railL", "cardPoints", "ניקוד", "points", () => togglePoints());
  named("railL", "cardGo", "מעבר לסעיף", "lines", null, true);
  named("railL", "cardFind", "חיפוש בטקסט", "search", press("find"), true);
  dropdown("cardGo", partItems);
  // Where the commentators stand, said in words.
  const where = node("div");
  where.id = "cardSeg";
  where.setAttribute("role", "group");
  where.setAttribute("aria-label", "מקום המפרשים");
  for (const [mode, label] of [["side", "לצד"], ["below", "למטה"]]) {
    const b = button(label, () => arrange(mode));
    b.dataset.mode = mode;
    where.append(b);
  }
  id("mode").before(where);
}
function applyShell() {
  const name = shellBase();
  document.body.dataset.shell = name;
  if (name === "classic" && !id("menubar")) makeClassic();
  dressDesk();
  if (name === "cards" && !id("cardToc")) makeCards();
  arrangeBar();
  arrangeRails();
  if (name !== "cards") for (const b of document.querySelectorAll(".rail .extra")) b.remove();
  if (name !== "cards") id("cardSeg")?.remove();
  drawShell();
}
// Narrow tabs begin with what tells one source from another.
const tabName = (s) =>
  [
    [/^שולחן ערוך,? */, "שו״ע "],
    [/^משנה תורה,? */, "רמב״ם "],
    ["אורח חיים", "או״ח"],
    ["יורה דעה", "יו״ד"],
    ["אבן העזר", "אה״ע"],
    ["חושן משפט", "חו״מ"],
    [/ · (סימן )?/g, " "],
  ].reduce((t, [a, b]) => t.replace(a, b), s);
function drawShell() {
  const name = shellBase(),
    v = current();
  document.title = v ? v.label + " - עיון" : "עיון " + VERSION;
  document.querySelectorAll("#tabs .tab button:first-child").forEach((b, i) => {
    const full = tabs[i]?.data.label;
    if (!full) return;
    const said = name === "classic" ? tabName(full) : full;
    if (b.textContent !== said) b.textContent = said;
    b.title = full;
  });
  if (name === "classic") drawBar();
  if (name === "cards") {
    for (const b of document.querySelectorAll(".rail .extra")) b.disabled = !!b.dataset.needs && !v;
    for (const b of document.querySelectorAll("#cardSeg button"))
      b.setAttribute("aria-pressed", String(!!v && layout(v).mode === b.dataset.mode));
  }
}
// How wide the strips are.
// With names under the icons (settings: סרגלי צד עם שמות) the strips are wider.
const stripWidth = () =>
  ({ cards: innerWidth < 940 ? 64 : prefs.smallRails ? 66 : 84 })[shellName()] ??
  (prefs.railNames ? (prefs.smallRails ? 50 : 64) : prefs.smallRails ? 30 : 40);
// Header changes are batched by scheduleReader in ui.js.
for (const [el, what] of [
  [id("bookmark"), "class"],
  [document.body, "class"],
  [id("parallel"), "hidden"],
])
  new MutationObserver(drawShell).observe(el, { attributeFilter: [what] });
makeRails();
