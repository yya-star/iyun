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
    head.after(openAsMain(g, entries[0].id));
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
      withOpening(line, item, () => addAnchors(line, item.text, item.markers, g.id, item.id));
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

