// Menus share keyboard navigation and keep their anchor inside small windows.
const menu = id("menu");
let anchor;
// What to undo when the menu at the pointer is closed with nothing chosen.
let undoMenu = null,
  atPointer = false;
function hideMenu() {
  anchor?.setAttribute("aria-expanded", "false");
  anchor = null;
  menu.hidden = true;
  atPointer = false;
  const undo = undoMenu;
  undoMenu = null;
  undo?.();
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
    fillMenu(items());
    let r = trigger.getBoundingClientRect();
    placeMenu(r.right, r.bottom + 5);
  };
}
function fillMenu(list) {
  menu.replaceChildren();
  for (let [title, fn, meta] of list) {
    if (title === "-") {
      if (menu.lastChild && menu.lastChild.tagName !== "HR")
        menu.append(node("hr"));
      continue;
    }
    let b = button(title, () => {
      undoMenu = null;
      hideMenu();
      fn();
    });
    b.setAttribute("role", "menuitem");
    if (meta) b.append(node("small", meta));
    menu.append(b);
  }
  if (menu.lastChild?.tagName === "HR") menu.lastChild.remove();
  menu.hidden = false;
}
// The menu with its right edge at x, from y down, inside the window.
function placeMenu(x, y) {
  menu.style.left =
    Math.max(6, Math.min(innerWidth - menu.offsetWidth - 6, x - menu.offsetWidth)) + "px";
  menu.style.top =
    Math.max(5, Math.min(innerHeight - menu.offsetHeight - 6, y)) + "px";
  menu.firstChild?.focus({ preventScroll: true });
}
// A menu where the pointer is, as for the right button on the text.
function menuAt(x, y, list, owner, undo = null) {
  hideMenu();
  anchor = owner;
  atPointer = true;
  undoMenu = undo;
  fillMenu(list);
  placeMenu(x, y);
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
  if (!menu.contains(e.target) && (atPointer || !anchor?.contains(e.target))) hideMenu();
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
    (prefs.columns ? "✓ " : "") + "מקור ומפרשים בשני טורים",
    () => {
      prefs.columns = !prefs.columns;
      setColumns();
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
