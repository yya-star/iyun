// A reading place belongs to a tab. DOM nodes, text and link maps never enter preferences.
const reading = (() => {
  const bindings = new WeakMap();
  const state = (v) => (v.places ??= { positions: {}, locks: {} });
  const source = () => $("section");
  const pair = () => id("pairBody");
  const comparing = () => document.body.classList.contains("comparing");
  const scroller = (el) =>
    el === source() && !comparing() ? document.scrollingElement : el;
  const top = (el) =>
    scroller(el) === document.scrollingElement
      ? Math.max(0, $("nav").getBoundingClientRect().bottom)
      : el.getBoundingClientRect().top + el.clientTop;
  function first(el) {
    const rows = el.children,
      edge = top(el) + 1;
    let lo = 0,
      hi = rows.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (rows[mid].getBoundingClientRect().bottom <= edge) lo = mid + 1;
      else hi = mid;
    }
    return rows[lo];
  }
  function capture(el) {
    const b = bindings.get(el);
    if (
      !b ||
      !el.isConnected ||
      !el.clientHeight ||
      !b.key ||
      b.owner !== current()
    )
      return;
    const row = first(el),
      y = scroller(el).scrollTop;
    const pos = { y };
    if (row?.dataset.place && y > 0) {
      pos.id = row.dataset.place;
      pos.dy = row.getBoundingClientRect().top - top(el);
    }
    state(b.owner).positions[b.key] = pos;
  }
  function snapshot(root = document) {
    root.querySelectorAll("[data-reading]").forEach(capture);
  }
  function bind(el, key, ids, side, book) {
    if (!current()) return;
    const b = { owner: current(), key, side, book, links: new Map() };
    el.dataset.reading = key;
    bindings.set(el, b);
    if (ids)
      Array.from(el.children).forEach((row, i) => {
        if (ids[i] != null) row.dataset.place = ids[i];
      });
    if (book)
      for (const row of el.children) {
        for (const ref of row.readRefs || [])
          if (
            !b.links.has(ref) ||
            b.links.get(ref).readRefs.length > row.readRefs.length
          )
            b.links.set(ref, row);
      }
    const pos = state(b.owner).positions[key],
      scroll = scroller(el);
    if (pos && Number.isFinite(pos.y)) {
      const row =
        pos.id &&
        Array.from(el.children).find((x) => x.dataset.place === pos.id);
      scroll.scrollTop =
        row && Number.isFinite(pos.dy)
          ? scroll.scrollTop +
            row.getBoundingClientRect().top -
            top(el) -
            pos.dy
          : pos.y;
    } else if (el !== source()) scroll.scrollTop = 0;
    b.y = scroll.scrollTop;
    if (!book) b.active = activeId(el);
    return b;
  }
  function activeId(el) {
    const scroll = scroller(el);
    if (
      scroll.scrollTop > 0 &&
      scroll.scrollHeight - scroll.clientHeight - scroll.scrollTop <= 1
    )
      return el.lastElementChild?.dataset.place;
    return first(el)?.dataset.place;
  }
  function align(el, ref, force = false) {
    const b = bindings.get(el);
    if (!b?.book || b.owner !== current() || !el.clientHeight) return;
    const locked = state(b.owner).locks[b.book];
    if (locked || !prefs.autoFollow) return;
    const row = b.links.get(Number(ref));
    b.indicate?.(ref);
    if (row === b.mark && !force) return;
    b.mark?.classList.remove("aligned");
    b.mark = row;
    if (!row) return;
    row.classList.add("aligned");
    el.scrollTop += row.getBoundingClientRect().top - top(el) - 3;
  }
  function follow(el, force = false) {
    const b = bindings.get(el);
    if (!b || b.owner !== current() || b.book || !b.side) return;
    const ref = activeId(el);
    if (!force && b.active === ref) return;
    b.active = ref;
    document.querySelectorAll("[data-reading]").forEach((x) => {
      const c = bindings.get(x);
      if (c?.side === b.side && c.book) align(x, ref, force);
    });
  }
  function control(head, el, title) {
    const b = bindings.get(el),
      locks = state(b.owner).locks;
    const locate = button(
      "",
      () => {
        const ref = activeId(b.side);
        if (!b.links.has(Number(ref))) {
          notice("אין קישור לשורה הנוכחית בפירוש הזה");
          return;
        }
        align(el, ref, true);
      },
      "locateReading",
      "חזרה לשורת המקור בפירוש הזה",
    );
    locate.className = "readingLocate";
    locate.setAttribute("aria-label", locate.title + " · " + title);
    b.indicate = (ref) => {
      const linked = b.links.has(Number(ref));
      locate.classList.toggle("noLink", !linked);
      locate.title = linked
        ? "חזרה לשורת המקור בפירוש הזה"
        : "אין קישור לשורה הנוכחית";
    };
    const btn = button("", () => {
      if (locks[b.book]) delete locks[b.book];
      else locks[b.book] = true;
      refresh();
      if (!locks[b.book]) align(el, activeId(b.side), true);
      remember(0);
    });
    function refresh() {
      const frozen = !!locks[b.book];
      locate.hidden = frozen || !prefs.autoFollow || !b.links.size || !b.key;
      b.indicate(activeId(b.side));
      btn.className = "followToggle";
      btn.setAttribute("aria-pressed", String(frozen));
      btn.title =
        (frozen ? "שחרור נעילה וחזרה למקור" : "נעילת המיקום בגלילת המקור") +
        " · " +
        title;
      btn.setAttribute("aria-label", btn.title);
      // The word beside the icon is shown only when the setting asks for it;
      // the title always says it.
      const word = node(
        "span",
        frozen
          ? "נעול"
          : !prefs.autoFollow
            ? "ידני"
            : b.links.size
              ? "מסונכרן"
              : "ידני",
        "followWord",
      );
      btn.replaceChildren(icon(frozen ? "fixedPlace" : "followPlace"), word);
      if (!b.links.size && !frozen)
        btn.title = "אין קישורים לשורות בקטע הזה · " + title;
      if (!prefs.autoFollow && !frozen)
        btn.title = "הסנכרון מושהה בתפריט מפרשים · " + title;
      if (frozen || !prefs.autoFollow) b.mark?.classList.remove("aligned");
    }
    b.refresh = refresh;
    refresh();
    head.append(locate, btn);
    if (b.key && !state(b.owner).positions[b.key]) align(el, activeId(b.side));
  }
  function group(list, g, side, heading, scope) {
    const wrap = node("div", "", "readingBook"),
      head = node("div", "", "readingHead"),
      body = node("div", "", "readingText");
    heading.title = heading.textContent;
    head.append(heading);
    wrap.append(head, body);
    list.append(wrap);
    body.tabIndex = 0;
    body.setAttribute("aria-label", g.title);
    body.setup = () => {
      const book = (side === pair() ? "peer" : "main") + "-" + g.id;
      const key =
        scope === false ? "" : scope == null ? book : book + "-line-" + scope;
      bind(body, key, null, side, book);
      control(head, body, g.title);
    };
    return body;
  }
  function finish(list, side, filtered) {
    list.classList.toggle(
      "several",
      list.querySelectorAll(".readingBook").length > 1,
    );
    // What was said on one line is read in one piece. Places of their own,
    // each with its scroll bar, are for following a whole passage.
    list.classList.toggle("whole", !!filtered);
    const boxes = list.querySelectorAll(".readingText");
    if (!filtered && boxes.length > 1)
      bind(
        list,
        "list-" +
          (side === pair() ? "peer" : "main") +
          "-" +
          (comparing() ? "cross" : "normal"),
        null,
        null,
      );
    else {
      bindings.delete(list);
      delete list.dataset.reading;
      list.scrollTop = 0;
    }
    for (const body of boxes) body.setup();
    remember();
  }
  function bases(v) {
    if (v !== current()) return;
    const main = source(),
      other = pair();
    bind(main, comparing() ? "base-cross" : "base", v.ids, main);
    if (comparing()) bind(other, "peer-base", v.cross.ids, other);
    else if (v.pairMode === "direct") {
      const d = v.direct;
      Array.from(other.children).forEach(
        (p, i) => (p.readRefs = d.items[i]?.src || []),
      );
      const key = "direct-" + d.bid;
      bind(
        other,
        key,
        d.items.map((x) => x.id),
        main,
        key,
      );
      const tools = id("pairTools");
      tools
        .querySelectorAll(".followToggle,.readingLocate")
        .forEach((x) => x.remove());
      control(tools, other, d.title);
    }
    remember();
  }
  function unbind() {
    document.querySelectorAll("[data-reading]").forEach((el) => {
      bindings.delete(el);
      delete el.dataset.reading;
    });
  }
  function study(st) {
    if (st)
      return {
        title: typeof st.title === "string" ? st.title : undefined,
        closed: !!st.closed,
        line: Number.isInteger(st.line) ? st.line : null,
      };
  }
  function pack(v) {
    return {
      ...structuredClone(state(v)),
      mode: v.pendingPair || v.pairMode || null,
      expanded: !!v.expanded,
      which: v.which,
      line: v.line,
      main: study(v.study),
      peer: study(v.cross?.study || v.peerStudy),
    };
  }
  function unpack(v, r) {
    if (!r || typeof r !== "object") return;
    const clean = (obj) =>
      Object.fromEntries(
        Object.entries(obj || {})
          .filter(([k]) =>
            /^(base|peer|main|direct|list)(-[a-z0-9]+)*$/.test(k),
          )
          .slice(0, 500),
      );
    v.places = { positions: clean(r.positions), locks: clean(r.locks) };
    v.pairMode =
      r.mode === "cross" && ["S", "U"].includes(v.kind)
        ? "cross"
        : r.mode === "direct" && v.direct
          ? "direct"
          : null;
    v.expanded = !!r.expanded;
    v.which =
      Number.isInteger(r.which) || r.which === "all" ? r.which : undefined;
    v.line = Number.isInteger(r.line) && v.ids[r.line] != null ? r.line : null;
    v.study = study(r.main);
    v.peerStudy = study(r.peer);
    if (v.cross) v.cross.study = v.peerStudy;
    v.positioned = true;
  }
  let frame = 0;
  const dirty = new Set();
  window.addEventListener(
    "scroll",
    (e) => {
      if (!current()) return;
      const el =
        e.target === document ? (comparing() ? null : source()) : e.target;
      if (!bindings.has(el)) return;
      dirty.add(el);
      if (!frame)
        frame = requestAnimationFrame(() => {
          frame = 0;
          for (const item of dirty) {
            const b = bindings.get(item);
            if (!b || b.owner !== current() || !item.isConnected) continue;
            const y = scroller(item).scrollTop;
            if (b.y !== y) {
              b.y = y;
              follow(item);
            }
          }
          dirty.clear();
          remember(200);
        });
    },
    true,
  );
  function update() {
    document
      .querySelectorAll("[data-reading]")
      .forEach((el) => bindings.get(el)?.refresh?.());
    if (prefs.autoFollow) {
      follow(source(), true);
      if (comparing()) follow(pair(), true);
    }
  }
  return { snapshot, group, finish, bases, pack, unpack, unbind, update };
})();
paths.locateReading =
  "M12 2V6M12 18V22M2 12H6M18 12H22M20 12A8 8 0 1 0 4 12A8 8 0 1 0 20 12M12 11V13";
paths.fixedPlace = "M5 10H19V21H5ZM8 10V7A4 4 0 0 1 16 7V10M12 14V17";
paths.followPlace =
  "M9 15L15 9M10 7L13 4A5 5 0 0 1 20 11L17 14M14 17L11 20A5 5 0 0 1 4 13L7 10";
window.finishReading = async () => {
  try {
    flushSession();
    // A note that is being written when the window closes waits as a draft.
    if (draft && dirty() && draft.text.trim()) keepDraft(draft);
    await writes;
  } finally {
    window.ipc.postMessage("reading-saved");
  }
};
