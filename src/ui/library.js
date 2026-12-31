// The rest of the library, opened one branch at a time.
let librarySeq = 0;
async function drawLibrary(root, text) {
  const token = ++librarySeq;
  if (!connection.path) return;
  if (text.trim()) {
    let r = await call("titles", { q: text });
    if (token !== librarySeq) return;
    const by = (await call("authors", { q: text })).authors || [];
    if (token !== librarySeq) return;
    root.replaceChildren();
    if (by.length)
      root.append(node("h3", "מחברים"), ...by.map((a) => authorBranch(...a)));
    root.append(node("h3", "בכל הספרייה"));
    for (let [bid, title, note] of r.books || []) root.append(bookBranch(bid, title, note));
    if (!r.books?.length) root.append(node("small", "אין ספר בשם הזה"));
    else if (r.total > r.books.length)
      root.append(node("small", "ועוד " + (r.total - r.books.length)));
    return;
  }
  let branch = categoryBranch(null, "כל הספרייה");
  root.replaceChildren(branch);
}
function lazyBranch(title, fill) {
  let d = node("details"),
    loading;
  d.append(node("summary", title));
  d.load = () =>
    (loading ??= (async () => {
      let wait = node("small", "טוען…");
      d.append(wait);
      let list = await fill();
      wait.remove();
      d.append(...list);
      // A branch that could not be read is read again when it is opened again.
      if (list.failed) {
        loading = undefined;
        d.addEventListener("toggle", () => list.forEach((n) => n.remove()), { once: true });
      }
    })());
  d.ontoggle = (e) => {
    if (e.target === d && d.open) d.load();
  };
  return d;
}
function categoryBranch(cat, title) {
  return lazyBranch(title, async () => {
    let r = await call("browse", { cat });
    if (r.error) return Object.assign([node("small", r.error)], { failed: true });
    return [
      ...r.cats.map(([k, t]) => categoryBranch(k, t)),
      ...r.books.map(([k, t, note]) => bookBranch(k, t, note)),
    ];
  });
}
function openPlace(query, e) {
  // From a pane a place opens here, and with Ctrl in a new tab.
  const paged = !!e?.target.closest?.("#searchPage"),
    docked = !!e?.target.closest?.(".sidePane");
  dialog.close();
  // From the search in the middle too: the source that was open stays.
  if (paged && !e.ctrlKey) {
    closeSearchPage();
    return openAside(query);
  }
  if (e?.target.closest?.("#foundPane") && !e.ctrlKey) return openAside(besideFound(query));
  if (docked) {
    if (e.detail) document.activeElement?.blur();
    const name = sides.left.el.contains(e.target) ? "left" : "right";
    if (sides[name].over) closeSide(name);
    if (!e.ctrlKey && !e.target.closest("#booksView")) return openAside(query);
  }
  return openRef(query, !docked || e.ctrlKey);
}
function headingRows(bid, parent) {
  return async () => {
    let r = await call("headings", { bid, parent });
    if (r.outside)
      return [
        node("small", r.error),
        button("פתיחת הקובץ בתוכנה אחרת", () => openOutside(r.outside), "book"),
      ];
    if (r.error) return Object.assign([node("small", r.error)], { failed: true });
    let box = node("div", "", "treeRows"),
      out = parent == null ? [startButton(r.start)] : [];
    for (let [key, text, query, deeper] of r.rows) {
      if (!deeper) {
        const leaf = button(text, (e) => openPlace(query, e));
        leaf.dataset.key = key;
        box.append(leaf);
        continue;
      }
      let sub = lazyBranch(text, headingRows(bid, key));
      sub.dataset.key = key;
      let go = button(
        "",
        (e) => {
          e.preventDefault();
          openPlace(query, e);
        },
        "book",
        "פתיחת " + text,
      );
      go.className = "branchOpen";
      sub.firstChild.append(go);
      out.push(sub);
    }
    if (box.children.length) out.push(box);
    return out;
  };
}
function startButton(query) {
  let b = button("פתיחה מתחילת הספר", (e) => openPlace(query, e), "book");
  b.className = "entry";
  return b;
}
// A note goes beside the name, like "ללא טקסט" for a scanned PDF file.
function bookBranch(bid, title, note) {
  const d = lazyBranch(title, headingRows(bid, null));
  d.className = "isBook";
  if (note) d.querySelector("summary")?.append(" ", node("small", note, "bookNote"));
  return d;
}

// Cross references of the open passage, or of the selected line only.
async function openRelated() {
  let v = current();
  if (!v) {
    if (viewing("related"))
      host("related", "הפניות").append(
        node("p", "פתח מקור כדי לראות את ההפניות שלו."),
      );
    return;
  }
  let line = v.pairMode === "cross" ? v.study?.line : v.line;
  const panel = host(
    "related",
    line == null ? "הפניות לקטע הזה" : "הפניות לשורה " + (line + 1),
  );
  let alive = guard(panel);
  panel.textContent = "מחפש הפניות…";
  let r = await call("related", {
    bid: v.bid,
    ids: line == null ? v.ids : [v.ids[line]],
  });
  if (!alive()) return;
  panel.replaceChildren();
  if (r.error || !r.kinds.length) {
    panel.append(node("p", r.error || "אין במאגר הפניות למקום הזה."));
    return;
  }
  r.kinds.forEach((kind, i) => {
    let d = node("details", "", "linkedBook refKind"),
      name = node("summary", kind.name);
    name.append(" ", node("small", String(kind.items.length)));
    d.append(name);
    d.open = i === 0;
    for (let item of kind.items) {
      let row = node("details", "", "refItem"),
        head = node("summary");
      // The name of the book stands out, and its place comes after it.
      const book = visibleText(item.title || ""),
        full = item.ref || book,
        named = book && full.startsWith(book);
      head.append(node("b", named ? book : full));
      if (named && full.length > book.length) head.append(node("span", full.slice(book.length)));
      Object.assign(row.dataset, { q: item.q, bid: item.bid, id: item.id });
      row.append(head);
      row.ontoggle = async (e) => {
        e.stopPropagation();
        if (!row.open || row.dataset.loaded) return;
        row.dataset.loaded = "1";
        let t = await call("texts", { bid: item.bid, ids: [item.id] });
        if (!alive()) return;
        let body = node(
          "p",
          t.error || visibleText(t.items[0]?.text || "אין טקסט זמין"),
        );
        body.classList.toggle("locked", !!t.locked);
        row.append(
          body,
          button("פתיחה בלשונית", (e) => openPlace(item.q, e), "book"),
        );
        if (t.credit) row.append(node("small", t.credit, "credit"));
      };
      d.append(row);
    }
    panel.append(d);
  });
  referenceTools(panel, r, v);
  if (r.more) panel.append(node("small", "מוצגות עד 400 הפניות מכל סוג."));
}
// True while the same dialog content is still on screen.
function guard(box = panel) {
  if (box !== panel) {
    const turn = (sideTurn.get(box) || 0) + 1;
    sideTurn.set(box, turn);
    return () => box.isConnected && sideTurn.get(box) === turn;
  }
  const seq = ++popupGeneration;
  return () => dialog.open && popupGeneration === seq;
}
let searchMode = "words",
  lastSearch = {};
function insideLabel() {
  const v = current();
  return v ? "בספר: " + (v.kind === "U" ? "טור" : v.book) : "";
}
const WAYS = {
  phrase: "רצופות, כפי שנכתבו",
  near: "קרובות זו לזו",
  line: "בכל מקום באותה שורה",
};
const findWay = () =>
  prefs.find.how || (prefs.find.phrase === false ? "line" : "phrase");
const findGap = () =>
  Math.min(50, Math.max(0, Math.round(Number(prefs.find.gap ?? 5)) || 0));
