// A note belongs to a whole source, to one line, or to chosen words.
// What is being written is kept here while other panes are opened.
let draft = null,
  notesOpen = false;
// From a passage, what is usually brought: its opening words (dibur
// hamatchil), and וכו׳ where more follows.
function firstWords(text, n = 5) {
  const words = String(text || "")
    .replace(/<[^>]*>/g, " ")
    .replace(/^\s*[([][א-ת]{1,4}[)\]]\s*/, "")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  return words.length > n ? words.slice(0, n).join(" ") + " וכו'" : words.join(" ");
}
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
  if (prefs.dailyBackups) tools.append(button("גיבויים יומיים", dailyBackups));
  panel.append(tools);
  const kept = Object.entries(prefs.noteDrafts || {}).filter(([key]) => key !== draft?.key);
  if (kept.length) {
    panel.append(node("h4", "טיוטות שלא נשמרו"));
    for (const [key, d] of kept) {
      const b = button(d.base.label, () => write({ key, base: { ...d.base }, text: d.text }), "pen", "המשך הכתיבה");
      b.className = "entry noteDraft";
      const item = node("div", "", "sift");
      item.append(b, node("p", d.text.slice(0, 160), "noteBody"));
      panel.append(item);
    }
  }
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
      if (n.words) {
        const w = node("p", prefs.noteRoom ? firstWords(n.words) : n.words, "noteWords");
        w.title = n.words;
        item.append(w);
      }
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
// A note on the line chosen, or else on the line at the top of the view.
function noteOnPart() {
  const v = current();
  if (!v) return;
  if (v.line != null) return editNote(v.ids[v.line]);
  const rows = [...$("section").children],
    top = Math.max(0, $("nav")?.getBoundingClientRect().bottom || 0);
  const i = rows.findIndex((p) => p.getBoundingClientRect().bottom > top + 30);
  editNote(v.ids[i < 0 ? 0 : i]);
}
function dirty() {
  return !!draft && draft.text.trim() !== (prefs.notes[draft.key]?.text || "");
}
async function write(next) {
  // Another note that was begun is not lost.
  if (draft && draft.key !== next.key && dirty() && draft.text.trim()) {
    if (draft.aside) {
      // Its form was closed without saving: the text waits as a draft, and the
      // note that is saved stays as it is.
      const r = await keepDraft(draft);
      if (r.error) return notice("הטיוטה הקודמת לא נשמרה. " + r.error);
      draft = null;
      notice("מה שנכתב בהערה הקודמת מחכה ב״טיוטות שלא נשמרו״");
    } else {
      if (!(await saveDraft())) return;
      notice("ההערה הקודמת נשמרה");
    }
  }
  if (draft?.key !== next.key || !dirty()) {
    next.original = prefs.notes[next.key]?.text;
    // A draft that was kept and never saved comes back.
    const kept = prefs.noteDrafts?.[next.key];
    if (kept && kept.text.trim() !== (next.original || "")) {
      next.text = kept.text;
      next.restored = kept.at;
    }
    draft = next;
  }
  if (railsOn()) allNotes();
  else {
    modal("הערה אישית");
    panel.append(noteForm());
    const mine = draft;
    mine.aside = false;
    // Closed with Escape or the X: what was written is neither saved over the
    // note nor thrown away.
    dialog.addEventListener(
      "close",
      () => {
        if (draft !== mine || !dirty()) return;
        mine.aside = true;
        if (mine.text.trim()) {
          keepDraft(mine);
          notice("ההערה לא נשמרה. מה שנכתב מחכה כטיוטה");
        }
      },
      { once: true },
    );
  }
  (railsOn() ? sides[sideOf("notes")].body : panel).querySelector("textarea")?.focus();
}
function noteForm(wide = false) {
  const form = node("div", "", "noteForm" + (wide ? " wide" : "")),
    area = node("textarea"),
    old = !!prefs.notes[draft.key],
    row = node("div", "", "row"),
    warning = node(
      "small",
      draft.base.words
        ? "Ctrl+Enter שומר. ההערה נשמרת במחשב זה."
        : "ההערה נשמרת במחשב זה. סימון מילים לפני פתיחת ההערה משייך אותה אליהן, ולחיצה על שורה משייכת אותה לשורה.",
    );
  area.maxLength = prefs.noteRoom ? 20000 : 4000;
  area.value = draft.text;
  area.placeholder = "שאלה לחזרה או הערה על הקטע…";
  area.setAttribute("aria-label", "תוכן ההערה");
  area.oninput = () => {
    draft.text = area.value;
    tools?.count();
    tools?.keep();
  };
  const done = async (sure = false) => {
    const had = draft.text.trim();
    // Saving an emptied note deletes it, so it asks as the delete button does.
    if (!had && old && sure !== true && !confirm("ההערה ריקה. למחוק אותה?")) return;
    const error = await saveDraft(true);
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
  const commit = button("שמירה", () => done());
  commit.className = "primary";
  row.append(
    commit,
    button("ביטול", () => {
      if (dirty() && draft.text.trim() && !confirm("לבטל את מה שנכתב? הטקסט לא יישמר.")) return;
      if (draft) dropDraft(draft.key);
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
        done(true);
      }),
    );
  form.append(node("strong", draft.base.label));
  if (draft.base.words) {
    const w = node("p", prefs.noteRoom ? firstWords(draft.base.words) : draft.base.words, "noteWords");
    w.title = draft.base.words;
    form.append(w);
  }
  const tools = prefs.noteRoom ? writingTools(area, wide) : null;
  form.append(area);
  if (tools) form.append(tools.refs, tools.row);
  form.append(warning, row);
  return form;
}
// For writing at length (setting noteRoom): a wide page, the place of the open
// source and the marked words put in with a press, a count of the words, and a
// draft that is kept on the computer while writing, until it is saved or
// given up. A draft left when the program closed comes back with its note.
let keepTimer = 0;
function writingTools(area, wide) {
  const row = node("div", "", "row noteTools"),
    count = node("small", "", "noteCount"),
    state = node("small", draft.restored ? "הטיוטה שלא נשמרה חזרה" : "", "noteState"),
    put = (text) => {
      area.focus();
      area.setRangeText(text, area.selectionStart, area.selectionEnd, "end");
      area.dispatchEvent(new Event("input"));
    };
  if (!wide) row.append(button("כתיבה רחבה", () => noteRoom(), "expand", "דף גדול לכתיבת חידוש"));
  row.append(
    button("מראה מקום", () => current() && put("(" + current().label + ") "), "book", "הוספת מקומו של המקור הפתוח"),
  );
  if (draft.base.words)
    row.append(button("ציטוט", () => put("״" + firstWords(draft.base.words) + "״ "), "copy", "הוספת דיבור המתחיל של המילים המסומנות"));
  row.append(node("span", "", "grow"), state, count);
  const refs = node("div", "", "noteRefs");
  let refTimer = 0,
    refToken = 0;
  const findRefs = () => {
    clearTimeout(refTimer);
    const token = ++refToken;
    refTimer = setTimeout(async () => {
      const found = await refsIn(area.value);
      if (token !== refToken || !refs.isConnected) return;
      refs.replaceChildren(...found.map((r) => refChip(r, put)));
    }, 600);
  };
  const tools = {
    row,
    refs,
    count: () => {
      const n = area.value.trim().split(/\s+/).filter(Boolean).length;
      count.textContent = n === 1 ? "מילה אחת" : n + " מילים";
    },
    keep: () => {
      clearTimeout(keepTimer);
      const editing = draft;
      keepTimer = setTimeout(async () => {
        if (draft !== editing) return;
        const r = await keepDraft(editing);
        if (!r.error && draft === editing)
          state.textContent = "הטיוטה נשמרה במחשב " + new Date().toTimeString().slice(0, 5);
      }, 1500);
    },
  };
  const keep = tools.keep;
  tools.keep = () => {
    keep();
    findRefs();
  };
  tools.count();
  findRefs();
  return tools;
}
// The sources named in a note, in brackets as they are usually written:
// (שו״ע יו״ד קי ג). Each is looked up as a reference, like the address bar.
const refHints = new Map();
async function refsIn(text) {
  const asked = [
    ...new Set(
      [...text.matchAll(/[([]([^()[\]\n]{2,60})[)\]]/g)]
        .map((m) => m[1].replace(/[{},;]/g, " ").replace(/\s+/g, " ").trim())
        .filter(Boolean),
    ),
  ].slice(0, 12);
  const out = [];
  for (const q of asked) {
    if (!refHints.has(q)) {
      const r = await call("hint", { q });
      if (r.error) continue;
      if (refHints.size > 500) refHints.clear();
      refHints.set(q, r.hint || "");
    }
    const label = refHints.get(q);
    if (label && !out.some((x) => x.label === label)) out.push({ q, label });
  }
  return out;
}
function refChip(r, put) {
  const chip = node("span", "", "noteRef");
  chip.dataset.q = r.q;
  chip.append(
    node("span", r.label, "noteRefLabel"),
    button("פתיחה", () => openRef(r.q, true), null, "פתיחת המקור בלשונית חדשה"),
    button(
      "ציטוט",
      async () => {
        const o = await call("open", { q: r.q, context: {} });
        if (o.error) return notice(o.error);
        const line = o.lines?.[o.focus ?? 0];
        if (line) put("״" + firstWords(visibleText(line)) + "״ ");
      },
      null,
      "הוספת דיבור המתחיל של המקור",
    ),
  );
  return chip;
}
function noteRoom() {
  if (!draft) return;
  modal(draft.base.label, true);
  dialog.classList.add("writing");
  panel.append(noteForm(true));
  const area = panel.querySelector("textarea");
  area.focus();
  area.setSelectionRange(area.value.length, area.value.length);
  dialog.addEventListener(
    "close",
    () => {
      dialog.classList.remove("writing");
      if (viewing("notes")) allNotes();
    },
    { once: true },
  );
}
let keeping = 0;
function keepDraft(editing) {
  const text = editing.text;
  keeping++;
  return persist(() => {
    const drafts = { ...(prefs.noteDrafts || {}) };
    if (text.trim() && text.trim() !== (prefs.notes[editing.key]?.text || ""))
      drafts[editing.key] = { text, at: new Date().toISOString(), base: editing.base };
    else delete drafts[editing.key];
    return { noteDrafts: drafts };
  }).finally(() => keeping--);
}
function dropDraft(key) {
  clearTimeout(keepTimer);
  // A draft that is being kept at this moment is dropped after it.
  if (!prefs.noteDrafts?.[key] && !keeping) return;
  persist(() => {
    const drafts = { ...(prefs.noteDrafts || {}) };
    delete drafts[key];
    return { noteDrafts: drafts };
  });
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
  dropDraft(key);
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
