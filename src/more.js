
// A small menu at any place, for tabs, saved sources and the like.
function popMenu(at, items, from) {
  hideMenu();
  anchor = from;
  menu.replaceChildren();
  for (const [title, fn, meta] of items.filter(Boolean)) {
    if (title === "-") {
      if (menu.lastChild && menu.lastChild.tagName !== "HR") menu.append(node("hr"));
      continue;
    }
    const b = button(title, () => {
      hideMenu();
      fn();
    });
    b.setAttribute("role", "menuitem");
    if (meta) b.append(node("small", meta));
    menu.append(b);
  }
  menu.hidden = false;
  menu.style.left = Math.max(6, Math.min(innerWidth - menu.offsetWidth - 6, at.x - menu.offsetWidth)) + "px";
  menu.style.top = Math.max(5, Math.min(innerHeight - menu.offsetHeight - 6, at.y)) + "px";
  menu.querySelector("button")?.focus({ preventScroll: true });
}

// Tabs: some are pinned, those closed by mistake come back, and one can be
// taken out to a window of its own.
let shut = [];
function closeTab(j) {
  if (!tabs[j]) return;
  reading.snapshot();
  if (active >= 0 && tabs[active]) tabs[active].y = window.scrollY;
  shut = [{ tab: tabs[j], at: j }, ...shut].slice(0, 15);
  const next = active === j ? Math.min(j, tabs.length - 2) : active > j ? active - 1 : active;
  tabs.splice(j, 1);
  active = -1;
  show(next);
}
function reopenTab() {
  const last = shut.shift();
  if (!last) return notice("אין לשונית שנסגרה");
  const same = tabs.findIndex((t) => t.data.label === last.tab.data.label);
  if (same >= 0) return show(same);
  if (tabs.length >= 12) {
    shut.unshift(last);
    return notice("אפשר לפתוח עד 12 לשוניות. יש לסגור לשונית אחת.");
  }
  reading.snapshot();
  if (active >= 0 && tabs[active]) tabs[active].y = window.scrollY;
  last.tab.aside = false;
  tabs.splice(Math.min(last.at, tabs.length), 0, last.tab);
  tidyTabs();
  active = -1;
  show(tabs.indexOf(last.tab));
}
// The pinned ones stand first.
function tidyTabs() {
  tabs = [...tabs.filter((t) => t.pinned), ...tabs.filter((t) => !t.pinned)];
}
function pinTab(j) {
  const here = tabs[active],
    tab = tabs[j];
  if (!tab) return;
  reading.snapshot();
  if (here) here.y = window.scrollY;
  tab.pinned = !tab.pinned;
  tab.aside = false;
  tidyTabs();
  active = -1;
  show(here ? tabs.indexOf(here) : -1);
}
async function toWindow(j) {
  const tab = tabs[j];
  if (!tab) return;
  const r = await call("window", { q: tab.data.q });
  if (r.error) return notice("החלון לא נפתח. " + r.error);
  const at = tabs.indexOf(tab);
  if (at >= 0 && !tab.pinned) closeTab(at);
}
const tabTools = (j) => [
  [tabs[j].pinned ? "ביטול ההצמדה" : "הצמדת הלשונית", () => pinTab(j)],
  ["העברה לחלון נפרד", () => toWindow(j)],
  ["-"],
  !tabs[j].pinned && ["סגירת הלשונית", () => closeTab(j), "Ctrl+W"],
  tabs.some((t, i) => i !== j && !t.pinned) && ["סגירת שאר הלשוניות", () => closeOthers(j)],
  shut.length && ["פתיחה מחדש של ״" + shut[0].tab.data.label.slice(0, 40) + "״", reopenTab, "Ctrl+Shift+T"],
];
function closeOthers(j) {
  const kept = tabs[j];
  reading.snapshot();
  if (active >= 0 && tabs[active]) tabs[active].y = window.scrollY;
  shut = [
    ...tabs.map((tab, at) => ({ tab, at })).filter((x) => x.tab !== kept && !x.tab.pinned),
    ...shut,
  ].slice(0, 15);
  tabs = tabs.filter((t) => t === kept || t.pinned);
  active = -1;
  show(tabs.indexOf(kept));
}
function dressTab(box, tab, j) {
  box.classList.toggle("pinned", !!tab.pinned);
  box.oncontextmenu = (e) => {
    e.preventDefault();
    e.stopPropagation();
    popMenu({ x: e.clientX, y: e.clientY }, tabTools(j), box.firstChild);
  };
  box.onauxclick = (e) => {
    if (e.button !== 1) return;
    e.preventDefault();
    if (!tab.pinned) closeTab(j);
  };
  box.onmousedown = (e) => e.button === 1 && e.preventDefault();
  // Let go outside of the window, the tab becomes a window.
  box.ondragend = (e) => {
    const away = e.clientX < -8 || e.clientY < -8 || e.clientX > innerWidth + 8 || e.clientY > innerHeight + 8;
    if (away && e.dataTransfer.dropEffect === "none") toWindow(tabs.indexOf(tab));
  };
}
function tabKeys(e) {
  if (!e.ctrlKey || e.altKey) return false;
  if (e.shiftKey && e.code === "KeyT") reopenTab();
  else if (!e.shiftKey && e.code === "KeyW") {
    if (tabs[active]?.pinned) notice("הלשונית מוצמדת. לביטול לוחצים על הנעץ שעליה");
    else closeTab(active);
  } else if (e.key === "Tab" && tabs.length) {
    const n = tabs.length;
    show(active < 0 ? 0 : (active + (e.shiftKey ? n - 1 : 1)) % n);
  } else return false;
  e.preventDefault();
  return true;
}
// Pinned tabs come back in the next run. Each is read only when it is entered.
function bringPinned(list) {
  const typed = q.value;
  tabs = list.slice(0, 12).map((t) => ({
    data: { label: t.label, q: t.q },
    stub: t,
    pinned: true,
    y: t.y || 0,
    back: [],
    on: [],
  }));
  show(-1);
  q.value = typed;
  id("clear").hidden = !typed;
}
async function wake(i) {
  const tab = tabs[i];
  if (tab.waking) return;
  tab.waking = true;
  const opened = await openRef(tab.data.q, true);
  tab.waking = false;
  // A source that did not open leaves the tab as it was, with the reason shown.
  if (opened && tab.stub && tabs[active]?.data === opened && tabs[active] !== tab) {
    // The library names this place otherwise now. The new one takes its place.
    const fresh = tabs[active];
    fresh.pinned = true;
    tabs = tabs.filter((t) => t !== tab);
    tidyTabs();
    active = -1;
    show(tabs.indexOf(fresh));
  }
}

// The lines around a result, shown beside the list before it is opened.
const view = node("aside");
view.id = "preview";
view.hidden = true;
view.setAttribute("aria-label", "תצוגה מקדימה");
let viewTimer,
  viewTurn = 0,
  viewed = new Map(),
  viewedOf = -1;
function hidePreview(wait = 0) {
  clearTimeout(viewTimer);
  viewTimer = setTimeout(() => {
    viewTurn++;
    view.hidden = true;
    document.querySelectorAll(".previewed").forEach((b) => b.classList.remove("previewed"));
  }, wait);
}
view.onpointerenter = () => clearTimeout(viewTimer);
view.onpointerleave = () => !view.classList.contains("fixedView") && hidePreview(300);
function previewable(b, item, words, open) {
  const start = (wait) => () => {
    if (!prefs.preview || item.lid == null) return;
    clearTimeout(viewTimer);
    viewTimer = setTimeout(() => preview(b, item, words, open), wait);
  };
  b.addEventListener("pointerenter", start(220));
  b.addEventListener("focus", () => b.matches(":focus-visible") && start(90)());
  b.addEventListener("pointerleave", () => !dialog.open && hidePreview(300));
  b.addEventListener("blur", () => !dialog.open && hidePreview(300));
  // What was chosen is opened, and the preview would only cover it.
  b.addEventListener("click", () => hidePreview());
}
async function preview(b, item, words, open) {
  const turn = ++viewTurn,
    key = item.bid + "/" + item.lid;
  if (viewedOf !== libraryGeneration) {
    viewed.clear();
    viewedOf = libraryGeneration;
  }
  if (!viewed.has(key)) {
    const r = await call("around", { bid: item.bid, lid: item.lid, more: 4 });
    if (turn !== viewTurn) return;
    if (viewed.size > 200) viewed.clear();
    if (!r.error) viewed.set(key, r);
    else return hidePreview();
  }
  if (turn !== viewTurn || !b.isConnected) return;
  const r = viewed.get(key),
    text = node("div", "", "quoted"),
    row = node("div", "", "row");
  for (const line of r.items) {
    const p = node("p"),
      said = visibleText(line.text);
    if (line.id !== item.lid) p.textContent = said;
    else {
      p.className = "here";
      for (const part of said.split(/([\s־]+)/))
        p.append(words?.has(sameLetters(part)) ? node("mark", part) : part);
    }
    text.append(p);
  }
  text.classList.toggle("locked", !!r.locked);
  const go = (e) => {
    hidePreview();
    open(e);
  };
  row.append(
    node("strong", item.ref || r.title, "grow"),
    button("פתיחה", () => {
      hidePreview();
      b.click();
    }, "book"),
    button("", () => go({ ctrlKey: true, target: b }), "plus", "פתיחה בלשונית חדשה"),
    button("", () => hidePreview(), "x", "סגירה. אפשר לבטל את התצוגה המקדימה בהגדרות"),
  );
  view.replaceChildren(row, text);
  if (r.credit) view.append(node("small", r.credit, "credit"));
  document.querySelectorAll(".previewed").forEach((x) => x.classList.remove("previewed"));
  b.classList.add("previewed");
  placePreview(b);
  const here = text.querySelector(".here");
  if (here) view.scrollTop = here.offsetTop - view.clientHeight / 3;
}
function placePreview(b) {
  const beside = dialog.open && dialog.contains(b);
  (beside ? dialog : document.body).append(view);
  view.classList.toggle("fixedView", beside);
  view.hidden = false;
  // In the middle of the window the list leaves room at its left.
  const page = b.closest("#searchPage"),
    edge = page ? page.getBoundingClientRect().left : 0,
    frame = (beside ? dialog : b.closest(".sidePane, #foundPane") || b).getBoundingClientRect(),
    onLeft = frame.left + frame.width / 2 > innerWidth / 2 || beside || !!page,
    room = (onLeft ? frame.left - edge : innerWidth - frame.right) - 16;
  if (page && room < 240) return hidePreview();
  view.style.width = Math.max(240, Math.min(460, room)) + "px";
  const w = view.offsetWidth,
    h = view.offsetHeight,
    at = b.getBoundingClientRect();
  view.style.left = Math.max(edge + 6, onLeft ? frame.left - w - 8 : Math.min(innerWidth - w - 6, frame.right + 8)) + "px";
  view.style.top = Math.max(8, Math.min(innerHeight - h - 8, beside ? frame.top : at.top - 60)) + "px";
}
dialog.addEventListener("close", () => {
  dialog.classList.remove("withPreview");
  hidePreview();
});
document.addEventListener("pointerdown", (e) => {
  if (!view.hidden && !view.contains(e.target)) hidePreview();
});
window.addEventListener("resize", () => hidePreview());

// The way to the open place, from the shelf to the siman. Each step opens the
// list it was taken from, so that a neighbour is one press away.
const trail = node("div");
trail.id = "trail";
trail.hidden = true;
trail.setAttribute("role", "navigation");
trail.setAttribute("aria-label", "המקום בספרייה");
$("article h2").before(trail);
const steps = node("div");
steps.id = "steps";
steps.hidden = true;
document.body.append(steps);
let trailTurn = 0,
  stepFrom = null;
async function drawTrail() {
  const v = current(),
    turn = ++trailTurn;
  hideSteps();
  if (!v || !prefs.trail || !v.ids?.length) {
    trail.hidden = true;
    return;
  }
  const at = v.focus ?? 0,
    r = await call("trail", { bid: v.bid, lid: v.ids[at] ?? v.ids[0] });
  if (turn !== trailTurn || v !== current()) return;
  trail.hidden = !!r.error;
  if (r.error) return;
  const crumb = (label, list, title) => {
    const b = button(label, () => openSteps(b, list), null, title);
    b.setAttribute("aria-haspopup", "true");
    if (trail.children.length) trail.append(node("i", "›"));
    trail.append(b);
  };
  trail.replaceChildren();
  const cats = [...r.cats];
  cats.forEach(([, name, up], i) => {
    // The first shelf of the user's own books has the number of a book list.
    crumb(name, () => shelfSteps(up, name, i), "מדפים וספרים ליד ״" + name + "״");
  });
  const [bid, title] = r.book;
  crumb(title, () => shelfSteps(cats.at(-1)?.[0] ?? null, title), "ספרים אחרים באותו מדף");
  for (const [key, text, , up] of r.heads)
    crumb(text, () => headSteps(bid, up, key), "כותרות נוספות ליד ״" + text + "״");
  trail.append(button("", () => aboutBook(bid), "help", "על הספר ועל המחבר"));
}
const steppedInto = (cat) => async () => shelfSteps(cat);
async function shelfSteps(cat, now) {
  const r = await call("browse", { cat });
  if (r.error) return [];
  return [
    ...r.cats.map(([k, t]) => ({ text: t, into: steppedInto(k), now: t === now })),
    ...r.books.map(([k, t]) => ({ text: t, now: t === now, go: (e) => openPlace("מקור::#" + k + "#" + t + "::0", e) })),
  ];
}
async function headSteps(bid, parent, now) {
  const r = await call("headings", { bid, parent });
  return (r.rows || []).map(([key, text, query]) => ({
    text,
    now: key === now,
    go: (e) => openPlace(query, e),
  }));
}
function hideSteps() {
  steps.hidden = true;
  stepFrom?.setAttribute("aria-expanded", "false");
  stepFrom = null;
}
async function openSteps(from, list) {
  if (stepFrom === from) return hideSteps();
  hideSteps();
  hideMenu();
  stepFrom = from;
  from.setAttribute("aria-expanded", "true");
  const field = node("input"),
    box = node("div", "", "stepList");
  field.placeholder = "סינון";
  field.setAttribute("aria-label", "סינון הרשימה");
  field.maxLength = 60;
  steps.replaceChildren(field, box);
  let all = [];
  const back = [];
  const draw = () => {
    const want = fold(field.value);
    const rows = all.filter((x) => !want || fold(x.text).includes(want));
    box.replaceChildren(
      ...rows.slice(0, 600).map((x) => {
        const b = button(x.text, async (e) => {
          if (!x.into) {
            hideSteps();
            return x.go(e);
          }
          back.push(all);
          await load(x.into);
        });
        if (x.into) b.append(node("small", "‹"));
        b.classList.toggle("chosen", !!x.now);
        return b;
      }),
      ...(rows.length > 600 ? [node("small", "ועוד " + (rows.length - 600) + ". אפשר לסנן למעלה")] : []),
      ...(rows.length ? [] : [node("small", "אין כאן פריט כזה")]),
    );
    if (back.length)
      box.prepend(
        button("חזרה", () => {
          all = back.pop();
          field.value = "";
          draw();
        }, "right"),
      );
  };
  const load = async (get) => {
    const got = await get();
    if (stepFrom !== from) return;
    all = got;
    field.value = "";
    draw();
    const spot = from.getBoundingClientRect();
    steps.hidden = false;
    steps.style.left = Math.max(6, Math.min(innerWidth - steps.offsetWidth - 6, spot.right - steps.offsetWidth)) + "px";
    steps.style.top = Math.max(6, Math.min(innerHeight - steps.offsetHeight - 6, spot.bottom + 4)) + "px";
    box.querySelector(".chosen")?.scrollIntoView({ block: "center" });
    field.focus({ preventScroll: true });
  };
  field.oninput = draw;
  steps.onkeydown = (e) => {
    const rows = [...box.querySelectorAll("button")],
      i = rows.indexOf(document.activeElement),
      d = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    e.stopPropagation();
    if (e.key === "Escape") {
      e.preventDefault();
      from.focus({ preventScroll: true });
      hideSteps();
    } else if (d) {
      e.preventDefault();
      if (i < 0 && d > 0) (box.querySelector(".chosen") || rows[0])?.focus();
      else if (i + d < 0) field.focus();
      else rows[i + d]?.focus();
    } else if (e.key === "Enter" && document.activeElement === field) {
      e.preventDefault();
      rows[back.length && rows.length > 1 ? 1 : 0]?.click();
    }
  };
  await load(list);
}
document.addEventListener("pointerdown", (e) => {
  if (!steps.contains(e.target) && !trail.contains(e.target)) hideSteps();
});
window.addEventListener("scroll", hideSteps);
window.addEventListener("resize", hideSteps);

// The book and who wrote it, with the way to all the books of that author.
const authorScope = (id_, name, books) => ({ author: id_, label: name, books: books.map((b) => b[0]) });
async function searchAuthor(id_, name) {
  const r = await call("author", { id: id_ });
  if (r.error) return notice(r.error);
  dialog.close();
  lastSearch = { within: authorScope(id_, name, r.books) };
  searchMode = "words";
  openSearch();
}
async function aboutBook(bid) {
  modal("על הספר");
  const alive = guard(),
    r = await call("about", { bid });
  if (!alive()) return;
  if (r.error) return panel.append(node("p", r.error));
  id("title").textContent = r.title;
  const facts = [...r.age, ...(r.place.length ? ["נדפס ב" + r.place.join(", ")] : []), ...r.date.map((d) => "שנת " + d)];
  if (facts.length) panel.append(node("small", facts.join(" · ")));
  panel.append(node("p", r.text || "אין במאגר תיאור של הספר הזה."));
  for (const [key, name, count] of r.authors) {
    const d = authorBranch(key, name, count);
    panel.append(d);
    if (r.authors.length === 1 && count < 13) d.open = true;
  }
  if (r.credit) panel.append(node("small", r.credit, "credit"));
}
function authorBranch(key, name, count) {
  const d = lazyBranch(name + " · " + (count === 1 ? "ספר אחד" : count + " ספרים"), async () => {
    const r = await call("author", { id: key });
    if (r.error) return [node("small", r.error)];
    return [
      button("חיפוש בכל ספרי המחבר", () => searchAuthor(key, name), "search"),
      ...r.books.map(([bid, title]) => bookBranch(bid, title)),
    ];
  });
  d.classList.add("author", "tree");
  return d;
}

// The headings of the open book by their words.
const tocFind = node("input"),
  tocHits = node("div");
tocFind.id = "tocFind";
tocHits.id = "tocHits";
tocHits.className = "tree treeRows";
tocHits.hidden = true;
tocFind.placeholder = "חיפוש בתוכן העניינים";
tocFind.setAttribute("aria-label", "חיפוש בתוכן העניינים של הספר הפתוח");
tocFind.maxLength = 60;
id("dockTabs").after(tocFind, tocHits);
let tocTurn = 0;
tocFind.oninput = async () => {
  const v = current(),
    turn = ++tocTurn,
    asked = tocFind.value.trim();
  if (!asked || !v) return showToc();
  const r = await call("heading", { bid: v.bid, q: asked });
  if (turn !== tocTurn) return;
  tocHits.replaceChildren(
    ...(r.rows || []).map(([text, over, query]) => {
      const b = button(text, (e) => openPlace(query, e));
      if (over) b.append(node("small", over));
      return b;
    }),
  );
  if (!r.rows?.length) tocHits.append(node("small", r.error || "אין כותרת כזאת בספר"));
  if (r.more) tocHits.append(node("small", "מוצגות 200 הכותרות הראשונות"));
  showToc();
};
tocFind.onkeydown = (e) => {
  if (e.key === "ArrowDown") {
    e.preventDefault();
    e.stopPropagation();
    tocHits.querySelector("button")?.focus();
  }
  if (e.key === "Enter") tocHits.querySelector("button")?.click();
  if (e.key === "Escape" && tocFind.value) {
    e.preventDefault();
    e.stopPropagation();
    tocFind.value = "";
    tocFind.oninput();
  }
};
function showToc() {
  const book = id("dockOpen").classList.contains("chosen"),
    hits = book && !!tocFind.value.trim();
  tocFind.hidden = !book;
  tocHits.hidden = !hits;
  id("dockBody").hidden = hits;
}

// Saved sources, in folders of the user's own.
const folderNames = () =>
  [...new Set(prefs.saved.map((s) => s.folder).filter(Boolean))].sort((a, b) => a.localeCompare(b, "he"));
const openFolders = new Set();
function savedList(panel) {
  const names = folderNames();
  if (prefs.saved.length > 8) panel.append(filterBox(panel, "חיפוש בשמורים"));
  const move = (item, folder) => {
    prefs.saved = prefs.saved.map((s) => {
      if (s !== item) return s;
      const { folder: _, ...rest } = s;
      return folder ? { ...rest, folder } : rest;
    });
    if (folder) openFolders.add(folder);
    save();
    records("saved");
  };
  const target = (el, folder) => {
    el.addEventListener("dragover", (e) => {
      if (!e.dataTransfer.types.includes("application/x-iyun-saved")) return;
      e.preventDefault();
      el.classList.add("drop");
    });
    el.addEventListener("dragleave", () => el.classList.remove("drop"));
    el.addEventListener("drop", (e) => {
      const label = e.dataTransfer.getData("application/x-iyun-saved"),
        item = prefs.saved.find((s) => s.label === label);
      el.classList.remove("drop");
      if (!item) return;
      e.preventDefault();
      move(item, folder);
    });
  };
  const row = (item) => {
    const row = node("div", "", "row sift"),
      b = button(item.label, (e) => openPlace(item.q, e), "book"),
      tools = button("", () => {
        const r = tools.getBoundingClientRect();
        popMenu({ x: r.right, y: r.bottom + 4 }, [
          ...names.filter((n) => n !== item.folder).map((n) => ["לתיקייה ״" + n + "״", () => move(item, n)]),
          ["תיקייה חדשה…", () => askName("תיקייה חדשה", "", (n) => move(item, n))],
          item.folder && ["הוצאה מהתיקייה", () => move(item, null)],
          ["-"],
          ["הסרה מהשמורים", () => {
            prefs.saved = prefs.saved.filter((s) => s !== item);
            save();
            records("saved");
            markStar();
          }],
        ], tools);
      }, "tune", "תיקייה והסרה");
    b.className = "entry";
    row.draggable = true;
    row.ondragstart = (e) => {
      e.dataTransfer.setData("application/x-iyun-saved", item.label);
      e.dataTransfer.effectAllowed = "move";
    };
    row.append(b, tools);
    return row;
  };
  for (const name of names) {
    const items = prefs.saved.filter((s) => s.folder === name),
      d = node("details", "", "folder"),
      head = node("summary", name);
    head.append(node("small", String(items.length)));
    const tools = button("", (e) => {
      e.preventDefault();
      const r = tools.getBoundingClientRect();
      popMenu({ x: r.right, y: r.bottom + 4 }, [
        ["שינוי השם…", () => askName("שם התיקייה", name, (n) => rename(name, n))],
        ["ביטול התיקייה, המקורות נשארים", () => rename(name, null)],
      ], tools);
    }, "tune", "שינוי שם וביטול");
    head.append(tools);
    d.append(head, ...items.map(row));
    d.open = openFolders.has(name);
    d.ontoggle = () => (d.open ? openFolders.add(name) : openFolders.delete(name));
    target(d, name);
    panel.append(d);
  }
  const rename = (from, to) => {
    prefs.saved = prefs.saved.map((s) => {
      if (s.folder !== from) return s;
      const { folder: _, ...rest } = s;
      return to ? { ...rest, folder: to } : rest;
    });
    if (to) openFolders.add(to);
    save();
    records("saved");
  };
  const loose = node("div", "", "loose");
  loose.append(...prefs.saved.filter((s) => !s.folder).map(row));
  if (names.length) target(loose, null);
  panel.append(loose);
}
function askName(title, was, done) {
  modal(title);
  const form = node("form", "", "row"),
    field = node("input", "", "grow"),
    ok = node("button", "אישור", "primary");
  ok.type = "submit";
  field.value = was;
  field.maxLength = 60;
  field.setAttribute("aria-label", title);
  form.append(field, ok);
  form.onsubmit = (e) => {
    e.preventDefault();
    const name = field.value.trim().replace(/\s+/g, " ");
    if (!name) return field.focus();
    dialog.close();
    done(name);
  };
  panel.append(form);
  field.focus();
  field.select();
}

// The home page: the date, the weekly portion, and its aliyot to be read twice
// and once in the Targum, with a mark on what was done.
const today = node("div");
today.id = "today";
today.hidden = true;
$("#landing .row:has(#guide)").before(today);
const DAYS = ["ראשון", "שני", "שלישי", "רביעי", "חמישי", "שישי", "שביעי"];
const signed = (n) => {
  const s = hebrew(n).replace(/[״׳]/g, "");
  return s.length > 1 ? s.slice(0, -1) + "״" + s.slice(-1) : s + "׳";
};
const aliyot = (name) => (name === "וזאת הברכה" ? 2 : 7);
const weekKey = (p) => p.year + "·" + p.names.join("־");
const doneNow = (p) => (prefs.mikra?.key === weekKey(p) ? prefs.mikra.done : []);
function drawToday() {
  today.hidden = !prefs.week || !connection.path;
  if (today.hidden) return;
  const now = new Date(),
    h = hebrewDate(dayOf(now)),
    p = portionNow(now, prefs.abroad === "yes"),
    done = doneNow(p);
  const day = now.getDay() === 6 ? "שבת קודש" : "יום " + DAYS[now.getDay()];
  const head = node("div", "", "row");
  head.append(
    node("strong", day + ", " + signed(h.day) + " ב" + h.month + " תש" + signed(h.year - 5700)),
    node("span", (p.later ? "הפרשה הבאה: " : "פרשת ") + p.names.join("־"), "grow"),
    node("small", "שניים מקרא ואחד תרגום"),
  );
  head.firstChild.title = "לפי התאריך הלועזי, עד השקיעה";
  today.replaceChildren(head);
  for (const name of p.names) {
    const row = node("div", "", "aliyot");
    if (p.names.length > 1) row.append(node("small", name));
    for (let i = 1; i <= aliyot(name); i++) {
      const b = button(DAYS[i - 1], () => openAliyah(p, name, i)),
        mark = done.includes(name + i);
      b.classList.toggle("done", mark);
      b.classList.toggle("due", !mark && i === Math.min(aliyot(name), now.getDay() + 1));
      if (mark) b.setAttribute("aria-label", DAYS[i - 1] + ", נלמד");
      row.append(b);
    }
    today.append(row);
  }
}
async function openAliyah(p, name, part) {
  modal("פרשת " + name + " · " + DAYS[part - 1], true);
  const alive = guard();
  panel.textContent = "פותח…";
  const r = await call("aliyah", { q: name, part });
  if (!alive()) return;
  panel.replaceChildren();
  if (r.error) return panel.append(node("p", r.error));
  const text = node("div", "", "quoted mikra"),
    row = node("div", "", "row"),
    twice = node("input"),
    label = node("label");
  twice.type = "checkbox";
  twice.checked = !!prefs.twice;
  label.append(twice, "כל פסוק פעמיים");
  const draw = () =>
    text.replaceChildren(
      ...r.verses.flatMap((v) => [
        ...(twice.checked ? [node("p", visibleText(v.text))] : []),
        node("p", visibleText(v.text)),
        ...(v.targum ? [node("p", visibleText(v.targum).replace(/^\([א-ת]{1,4}\)\s*/, ""), "targum")] : []),
      ]),
    );
  twice.onchange = () => {
    prefs.twice = twice.checked;
    save();
    draw();
  };
  const last = part >= aliyot(name),
    mark = (on) => {
      const done = doneNow(p).filter((k) => k !== name + part);
      if (on) done.push(name + part);
      prefs.mikra = { key: weekKey(p), done };
      save();
      drawToday();
    };
  const was = doneNow(p).includes(name + part),
    end = button(was ? "ביטול הסימון שנלמד" : last ? "סיימתי" : "סיימתי, לעלייה הבאה", () => {
      mark(!was);
      if (was) openAliyah(p, name, part);
      else if (last) dialog.close();
      else openAliyah(p, name, part + 1);
    });
  if (!was) end.className = "primary";
  row.append(
    node("small", r.verses[0].ref + " עד " + r.verses.at(-1).ref.split(", ").slice(1).join(", ")),
    node("span", "", "grow"),
    label,
    button("פתיחה בספר", (e) => openPlace(r.q, e), "book"),
  );
  const foot = node("div", "", "row");
  foot.append(end);
  if (part > 1) foot.append(button("לעלייה הקודמת", () => openAliyah(p, name, part - 1)));
  if (!last) foot.append(button("לעלייה הבאה", () => openAliyah(p, name, part + 1)));
  panel.append(row, text, foot);
  draw();
}
window.addEventListener("focus", () => !today.hidden && drawToday());
// A window that stays in front over midnight shows the new day.
let todayOf = new Date().toDateString();
function newDay(now = new Date()) {
  if (now.toDateString() === todayOf) return false;
  todayOf = now.toDateString();
  if (!today.hidden) drawToday();
  return true;
}
setInterval(newDay, 60000);

// Cross references: some of them by their words, and one after another.
function referenceTools(box, r, v) {
  const row = node("div", "", "row"),
    field = node("input", "", "siftBox grow"),
    all = r.kinds.flatMap((k) => k.items),
    count = node("small", "");
  field.placeholder = "סינון לפי ספר או סוג";
  field.setAttribute("aria-label", field.placeholder);
  field.maxLength = 60;
  const list = () => [...box.querySelectorAll(".refItem")].filter((x) => !x.hidden && !x.parentElement.hidden);
  field.oninput = () => {
    const want = fold(field.value).split(/\s+/).filter(Boolean);
    for (const kind of box.querySelectorAll(".linkedBook")) {
      const own = fold(kind.firstChild.textContent);
      let left = 0;
      for (const x of kind.querySelectorAll(".refItem")) {
        const said = own + " " + fold(x.firstChild.textContent);
        x.hidden = !want.every((w) => said.includes(w));
        if (!x.hidden) left++;
      }
      kind.hidden = !left;
      if (want.length) kind.open = true;
    }
    count.textContent = want.length ? list().length + " מתוך " + all.length : "";
  };
  const texts = button("הצגת הטקסטים", () => {
    for (const x of list().slice(0, 40)) {
      x.parentElement.open = true;
      x.open = true;
    }
    if (list().length > 40) notice("הוצגו 40 הראשונים. סינון יקצר את הרשימה");
  }, "lines");
  const walkAll = button("מעבר אחת אחת", () => {
    const items = list().map((x) => ({ q: x.dataset.q, bid: Number(x.dataset.bid), lid: Number(x.dataset.id), parts: [] }));
    if (!items.length) return;
    const found = { items, ask: null, next: null, total: items.length, noun: "הפניה" };
    found.back = () => openRef(v.q, !tabs.some((t) => t.data.label === v.label));
    openFound(found, 0, { target: walkAll, detail: 1 });
  }, "left", "פתיחת ההפניות זו אחר זו. F3 עובר לבאה");
  row.append(field, count);
  const tools = node("div", "", "row foundTools");
  tools.append(texts, walkAll);
  box.prepend(row, tools);
}
