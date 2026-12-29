// The commands of the program in one list: an id, the name shown, the key
// that runs it, whether it needs an open source, and what it does. The list of
// all commands (Ctrl+K) is built from here, and each command can be run by its
// id without the interface: runCommand("togglePane"). The tests run every
// one of them this way, and docs/catalog.md names each by its id.
// The menus and the keyboard still have lists of their own; bringing them
// here is the next step (see docs/status.md).
const COMMANDS = [
  // With a source open.
  { id: "pageForm", label: "דף מעוצב לרושם", source: true, run: () => pageForm() },
  { id: "pageSetup", label: "הדפסה, Word ו־PDF", keys: "Ctrl+P", source: true, run: () => pageSetup() },
  { id: "editNote", label: "הערה אישית", keys: "Ctrl+M", source: true, run: () => editNote() },
  { id: "togglePane", label: "מפרשים", keys: "F7", source: true, run: () => togglePane() },
  { id: "openRelated", label: "הפניות", keys: "Ctrl+E", source: true, run: () => openRelated() },
  { id: "aboutBook", label: "על הספר ועל המחבר", source: true, run: () => aboutBook(current().bid) },
  { id: "pinTab", label: "הצמדת הלשונית וביטולה", source: true, run: () => pinTab(active) },
  { id: "toWindow", label: "העברת הלשונית לחלון נפרד", source: true, run: () => toWindow(active) },
  { id: "legend", label: "מקרא הציונים", source: true, run: () => legend() },
  { id: "markers", label: "הסתרת הציונים והצגתם", keys: "F9", source: true, run: () => setMarkers(prefs.markers === "off" ? "native" : "off") },
  { id: "togglePoints", label: "ניקוד", keys: "F6", source: true, run: () => togglePoints() },
  { id: "find", label: "חיפוש בטקסט", keys: "Ctrl+F", source: true, run: () => id("find").click() },
  { id: "copy", label: "העתקה עם מראה מקום", source: true, run: () => id("copy").click() },
  { id: "bookmark", label: "שמירת המקור", keys: "Ctrl+D", source: true, run: () => id("bookmark").click() },
  { id: "full", label: "מצב קריאה", keys: "F8", source: true, run: () => id("full").click() },
  { id: "next", label: "המקור הבא", keys: "Alt+PageDown", source: true, run: () => id("next").click() },
  { id: "prev", label: "המקור הקודם", keys: "Alt+PageUp", source: true, run: () => id("prev").click() },
  // At any time.
  { id: "home", label: "פתיחת מקור חדש", keys: "Ctrl+L", run: () => show(-1) },
  { id: "tree", label: "עץ הספרים", keys: "F4", run: () => toggleTree(true) },
  { id: "openSearch", label: "חיפוש מילים או דיבור המתחיל", keys: "Ctrl+Shift+F", run: () => openSearch() },
  { id: "ownPlace", label: "תיקיית ספרים אישיים", run: () => ownPlace() },
  { id: "saved", label: "מקורות שמורים", run: () => records("saved") },
  { id: "history", label: "נפתחו לאחרונה", run: () => records("history") },
  { id: "allPaint", label: "הדגשות", run: () => allPaint() },
  { id: "allNotes", label: "הערות אישיות", run: () => allNotes() },
  { id: "exportForm", label: "ייצוא ההערות ל־Word", run: () => (Object.keys(prefs.notes).length ? exportForm() : notice("אין הערות")) },
  { id: "studySets", label: "סדרי לימוד", run: () => studySets() },
  { id: "dailyBackups", label: "גיבויים יומיים של ההערות", when: () => prefs.dailyBackups, run: () => dailyBackups() },
  { id: "reopenTab", label: "פתיחה מחדש של לשונית שנסגרה", keys: "Ctrl+Shift+T", run: () => reopenTab() },
  { id: "daily", label: "הדף היומי", run: () => id("daily").click() },
  { id: "settings", label: "הגדרות", run: () => settings() },
  { id: "openLook", label: "ערכות צבע ומראה", run: () => openLook() },
  { id: "tools", label: "כפתורים וסרגלים", run: () => settings("tools") },
  { id: "guide", label: "מדריך וקיצורים", run: () => id("guide").click() },
  { id: "connect", label: "חיבור למאגר", run: () => id("connect").click() },
];
// The commands that can run now: with a source open, or without one.
function commandsNow() {
  const v = current();
  return COMMANDS.filter((c) => (!c.source || v) && (!c.when || c.when()));
}
// Runs a command by its id. False when it can not run now.
function runCommand(name) {
  const c = COMMANDS.find((c) => c.id === name);
  if (!c) throw Error("אין פקודה " + name);
  if (!commandsNow().includes(c)) return false;
  c.run();
  return true;
}
