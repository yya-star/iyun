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
  await mergeBackup(r.data, r.error);
}
// A backup, from a file or of a day, joins what is here: nothing already
// written here is replaced or erased.
async function mergeBackup(data, error) {
  if (
    error ||
    data?.iyun !== 1 ||
    !data.notes ||
    typeof data.notes !== "object" ||
    Array.isArray(data.notes)
  ) {
    notice(error || "זה אינו קובץ גיבוי של עיון");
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
    // A note that was joined before holds several texts. Only those which
    // are not here yet are added, so that a second restore adds nothing.
    const parts = (t) => String(t || "").split("\n———\n"),
      here = old ? parts(old.text) : [],
      all = parts(n.text),
      looks = richParts(n, all.length),
      fresh = all.map((text, i) => ({ text, rich: looks?.[i] })).filter((x) => !here.includes(x.text));
    if (old && !fresh.length) {
      // The same words, with a look that was lost here.
      if (old.text.trim() === n.text.trim() && !richOf(old) && richOf(n)) {
        notes[key] = { ...old, rich: richOf(n) };
        count++;
      }
      continue;
    }
    if (old) {
      // What the note here knows of its place stays as it is.
      notes[key] = {
        ...old,
        text: [old.text, ...fresh.map((x) => x.text)].join("\n———\n"),
        rich: joinRich([old, ...fresh]),
      };
      count++;
      continue;
    }
    notes[key] = {
      q: n.q,
      label: n.label,
      text: n.text,
      rich: richOf(n) || undefined,
      ...(typeof n.lid === "number" && typeof n.snip === "string"
        ? { lid: n.lid, snip: n.snip, ...(Number.isInteger(n.bid) ? { bid: n.bid } : {}) }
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


// The daily backups: what each holds, and a way to bring it back. Bringing
// back joins the backup to what is here, as a backup from a file does.
async function dailyBackups() {
  modal("גיבויים יומיים של ההערות");
  const alive = guard(panel);
  panel.append(node("p", "לפני השינוי הראשון בכל יום נשמר מה שהיה עד אז. 14 הגיבויים האחרונים נשמרים בתיקייה backups שבתיקיית הנתונים."));
  const r = await call("days");
  if (!alive()) return;
  if (r.error) return panel.append(node("p", r.error));
  if (!r.days?.length) return panel.append(node("p", "עדיין אין גיבויים יומיים. הראשון נשמר עם השינוי הראשון בהערות ביום אחר."));
  const date = (day) => day.split("-").reverse().map(Number).join(".");
  const count = (n, one, many) => (n === 1 ? one : n + " " + many);
  for (const d of r.days) {
    const box = node("div", "", "dayBackup");
    box.dataset.day = d.day;
    const head = node("div", "", "row");
    head.append(node("strong", "מצב בתחילת יום " + date(d.day), "grow"));
    if (d.damaged) {
      box.append(head, node("small", "קובץ הגיבוי פגום ואינו ניתן לשחזור"));
      panel.append(box);
      continue;
    }
    head.append(
      button("שחזור", async () => {
        const one = await call("day", { day: d.day });
        if (one.error) return notice(one.error);
        await mergeBackup(one.data);
      }),
    );
    const parts = [
      count(d.notes, "הערה אחת", "הערות"),
      d.paint && count(d.paint, "הדגשה אחת", "הדגשות"),
      d.saved && count(d.saved, "מקור שמור אחד", "מקורות שמורים"),
      d.sets && count(d.sets, "סדר לימוד אחד", "סדרי לימוד"),
      d.searches && count(d.searches, "חיפוש שמור אחד", "חיפושים שמורים"),
    ].filter(Boolean);
    const list = node("details");
    list.append(node("summary", parts.join(" · ")));
    for (const n of d.list || []) {
      const item = node("div", "", "dayNote");
      item.append(node("small", n.label), node("span", n.text));
      list.append(item);
    }
    box.append(head, list);
    panel.append(box);
  }
}
