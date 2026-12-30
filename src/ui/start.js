// The keyboard is in the search field from the first moment. What is entered
// before the library is ready opens as soon as it is.
let starting = true,
  waiting = null;
q.focus({ preventScroll: true });
(async () => {
  let p = await call("preferences");
  if (p.error) storageError = p.error;
  Object.assign(prefs, p.prefs);
  tidyPrefs();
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
        tidyPrefs();
        apply();
        restoreSides();
        dialog.close();
        notice("הגיבוי שוחזר. הקובץ הפגום נשמר לידו בשם preferences.damaged");
      }),
    );
  }
  // One part that fails does not keep the others from being drawn.
  const attempt = (part) => {
    try {
      part();
    } catch (e) {
      console.error(e);
    }
  };
  attempt(drawSession);
  attempt(drawFresh);
  attempt(restoreSides);
  starting = false;
  attempt(drawToday);
  const held = (session?.tabs || []).filter((t) => t.pinned);
  if (session && prefs.resume && connection.path) await openSet(session);
  else if (held.length && connection.path && !tabs.length) bringPinned(held);
  if (waiting) await openRef(...waiting);
  else if (!dialog.open && prefs.ready) {
    q.focus({ preventScroll: true });
    if (current()) q.select();
  }
})();

