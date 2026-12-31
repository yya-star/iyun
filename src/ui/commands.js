// The commands of the program in one list: an id, the name shown, the key
// that runs it, whether it needs an open source, and what it does. The list of
// all commands (Ctrl+K) is built from here, and each command can be run by its
// id without the interface: runCommand("togglePane"). The tests run every
// one of them this way, and docs/catalog.md names each by its id.
// A command marked `bound` runs by its key from here (keys.js asks
// keyCommand). The keys of the others, and the menus, still have code of
// their own (see docs/status.md).
const COMMANDS = [
  // With a source open.
  { id: "pageForm", label: "דף מעוצב לרושם", source: true, run: () => pageForm() },
  { id: "pageSetup", bound: true, label: "הדפסה, Word ו־PDF", keys: "Ctrl+P", source: true, run: () => pageSetup() },
  { id: "editNote", bound: true, label: "הערה אישית", keys: "Ctrl+M", source: true, run: () => editNote() },
  { id: "togglePane", bound: true, label: "מפרשים", keys: "F7", source: true, run: () => togglePane() },
  { id: "openRelated", bound: true, label: "הפניות", keys: "Ctrl+E", source: true, run: () => openRelated() },
  { id: "noteOnPart", label: "הערה על הקטע הנוכחי", source: true, run: () => noteOnPart() },
  { id: "goToPart", label: "מעבר לסעיף בקטע", source: true, run: () => goToPart() },
  { id: "aboutBook", label: "על הספר ועל המחבר", source: true, run: () => aboutBook(current().bid) },
  { id: "pinTab", label: "הצמדת הלשונית וביטולה", source: true, run: () => pinTab(active) },
  { id: "toWindow", label: "העברת הלשונית לחלון נפרד", source: true, run: () => toWindow(active) },
  { id: "legend", label: "מקרא הציונים", source: true, run: () => legend() },
  { id: "markers", bound: true, label: "הסתרת הציונים והצגתם", keys: "F9", source: true, run: () => setMarkers(prefs.markers === "off" ? "native" : "off") },
  { id: "openingMarks", label: "קו כחול מתחת למילים שיש עליהן פירוש: הצגה והסתרה", source: true, run: () => toggleOpenings() },
  { id: "togglePoints", bound: true, label: "ניקוד", keys: "F6", source: true, run: () => togglePoints() },
  { id: "find", bound: true, label: "חיפוש בטקסט", keys: "Ctrl+F", source: true, run: () => id("find").click() },
  { id: "copy", label: "העתקה עם מראה מקום", source: true, run: () => id("copy").click() },
  { id: "bookmark", bound: true, label: "שמירת המקור", keys: "Ctrl+D", source: true, run: () => id("bookmark").click() },
  { id: "full", bound: true, label: "מצב קריאה", keys: "F8", source: true, run: () => id("full").click() },
  { id: "next", bound: true, label: "המקור הבא", keys: "Alt+PageDown", source: true, run: () => id("next").click() },
  { id: "prev", bound: true, label: "המקור הקודם", keys: "Alt+PageUp", source: true, run: () => id("prev").click() },
  // At any time.
  { id: "home", label: "פתיחת מקור חדש", keys: "Ctrl+L", run: () => show(-1) },
  { id: "tree", label: "עץ הספרים", keys: "F4", run: () => toggleTree(true) },
  { id: "openSearch", bound: true, label: "חיפוש מילים או דיבור המתחיל", keys: "Ctrl+Shift+F", run: () => openSearch() },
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
// Whether a key press is the key of a command, with exactly its modifiers:
// "Ctrl+Shift+F", "Alt+PageDown", "F6".
function keyMatches(e, keys) {
  const parts = keys.split("+"),
    key = parts.pop();
  if (
    e.ctrlKey !== parts.includes("Ctrl") ||
    e.shiftKey !== parts.includes("Shift") ||
    e.altKey !== parts.includes("Alt") ||
    e.metaKey
  )
    return false;
  return key.length === 1 ? e.code === "Key" + key.toUpperCase() : e.key === key;
}
// The command whose key this is, among those that can run now.
function keyCommand(e) {
  return commandsNow().find((c) => c.bound && c.keys && keyMatches(e, c.keys));
}
