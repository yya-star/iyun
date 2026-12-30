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
// The sooner of two times asked for is kept, so that a long wait after a
// scroll does not put off what a change of tab asked to keep soon.
let sessionDue = 0;
function remember(wait = 300) {
  const due = Date.now() + wait;
  if (sessionDue && sessionDue <= due) return;
  clearTimeout(sessionTimer);
  sessionDue = due;
  sessionTimer = setTimeout(flushSession, wait);
}
function flushSession() {
  clearTimeout(sessionTimer);
  sessionDue = 0;
  if (guest || restoringSet || storageError || !prefs.keep || !tabs.length) return;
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
// Keeping the place writes the whole personal file, with all the notes. After
// a scroll it waits some seconds; leaving the window or closing it keeps at once.
const SCROLL_KEEP = 5000;
window.addEventListener("scroll", () => remember(SCROLL_KEEP));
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
    tidyPrefs();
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

