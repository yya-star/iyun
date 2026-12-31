// Two narrow strips of icons, as in Roshem. Each icon opens a pane beside the
// text, and pressing it again closes it. Where there is no room the pane
// stands over the text, and a press on the text closes it. Without the
// strips everything opens in a dialog as before.
const dockEl = id("dock"),
  views = {
    books: ["עץ הספרים", "shelf", () => openBooks(), "F4"],
    search: ["חיפוש בספרייה", "search", () => openSearch(), "Ctrl+Shift+F"],
    saved: ["שמורים והיסטוריה", "star", () => records("saved")],
    ink: ["הדגשות", "pen", () => allPaint()],
    notes: ["הערות אישיות", "note", () => allNotes()],
    related: ["הפניות", "link", () => openRelated(), "Ctrl+E"],
    legend: ["מקרא הציונים", "marks", () => legend()],
    look: ["מראה", "palette", () => openLook()],
    tabs: ["לשוניות פתוחות", "tabs", () => showTabList()],
  },
  sides = {
    right: {
      el: dockEl,
      body: id("rightBody"),
      title: id("dockTitle"),
      width: "treeWidth",
      list: ["books", "search", "saved", "ink", "tabs"],
    },
    left: {
      el: id("dockL"),
      body: id("leftBody"),
      title: id("leftTitle"),
      width: "leftWidth",
      list: ["related", "legend", "notes", "look"],
    },
  },
  sideOf = (view) => (sides.left.list.includes(view) ? "left" : "right"),
  bound = (n) => Math.max(230, Math.min(520, Number(n) || 290));
for (const s of Object.values(sides)) s.over = s.floating = null;
function railsOn() {
  return prefs.rails && innerWidth >= 700;
}
// Where the open tabs stand (setting tabsAt): over the text, at the foot of the
// window, or as a list in a side pane, which needs the strips.
function tabsAt() {
  const usual = shellBase() === "classic" ? "bottom" : "top",
    want = prefs.tabsAt;
  if (want === "side") return railsOn() ? "side" : usual;
  return ["top", "bottom"].includes(want) ? want : usual;
}
function showTabList() {
  host("tabs", "לשוניות פתוחות");
  drawSideTabs();
}
function drawSideTabs() {
  if (tabsAt() !== "side" || !viewing("tabs")) return;
  const box = node("div", "", "sideTabs");
  box.append(...tabs.map(tabBox), button("לשונית חדשה", () => show(-1), "plus"));
  sides[sideOf("tabs")].body.replaceChildren(box);
}
// The place was changed in the settings, which stay open.
function moveTabs() {
  placeSides();
  resizeReader();
  if (tabsAt() !== "side") return;
  const name = sideOf("tabs"),
    body = sides[name].body;
  setView(name, "tabs");
  sideTurn.set(body, (sideTurn.get(body) || 0) + 1);
  body.dataset.view = "tabs";
  drawSideTabs();
}
// Which pane stands at this side now, if any.
function openView(name) {
  const s = sides[name];
  return s.floating ? s.over : prefs[name];
}
function viewing(view) {
  return openView(sideOf(view)) === view;
}
function placeSides() {
  document.body.dataset.tabs = tabsAt();
  const rail = railsOn() ? stripWidth() : 0,
    top = Math.max(0, $("header").getBoundingClientRect().bottom) + "px",
    style = document.body.style;
  // Text alone needs less room than text with something beside it.
  const v = current(),
    beside =
      v &&
      (v.pairMode ||
        (v.expanded && innerWidth >= 850 && layout(v).mode === "side"));
  let room = innerWidth - 2 * rail - (beside ? 640 : 430);
  for (const name of ["right", "left"]) {
    const s = sides[name],
      width = bound(prefs[s.width]);
    s.floating = room < width;
    if (!s.floating) s.over = null;
    // Without the strips only the books keep a place of their own.
    if (!railsOn() && prefs[name] !== "books" && !s.floating)
      prefs[name] = null;
    // The search has a place of its own.
    if (!searchAtSide()) {
      if (prefs[name] === "search") prefs[name] = null;
      if (s.over === "search") s.over = null;
    }
    if (tabsAt() !== "side") {
      if (prefs[name] === "tabs") prefs[name] = null;
      if (s.over === "tabs") s.over = null;
    }
    const view = openView(name),
      docked = !!view && !s.floating;
    if (docked) room -= width;
    s.el.hidden = !view;
    s.el.classList.toggle("over", s.floating);
    s.el.style.top = top;
    s.el.style.width = width + "px";
    if (view) s.title.textContent = views[view][0];
    style.setProperty("--" + name, rail + (docked ? width : 0) + "px");
  }
  style.setProperty("--rail", rail + "px");
  placeFound();
  id("booksView").hidden = openView("right") !== "books";
  sides.right.body.hidden = !openView("right") || !id("booksView").hidden;
  for (const [el, name] of [
    ["railR", "right"],
    ["railL", "left"],
  ]) {
    id(el).hidden = !rail;
    id(el).style.top = top;
    for (const b of id(el).querySelectorAll("[data-view]"))
      b.setAttribute(
        "aria-pressed",
        String(b.dataset.view === openView(name) || (b.dataset.view === "search" && searchPageOpen())),
      );
  }
  id("railComments").setAttribute(
    "aria-pressed",
    String(!!current()?.expanded),
  );
  id("railComments").disabled = !current();
  id("railNote").disabled = !current();
  id("library").classList.toggle("on", viewing("books"));
  id("library").setAttribute("aria-expanded", String(viewing("books")));
  document.body.classList.toggle("strips", rail > 0);
  drawShell();
  placeSearchPage();
}
function setView(name, view) {
  const s = sides[name];
  if (s.floating) s.over = view;
  else if (prefs[name] !== view) {
    prefs[name] = view;
    save();
  }
  placeSides();
  // The room may have changed, and with it the way the pane stands.
  if (view && openView(name) !== view) {
    s.over = view;
    placeSides();
  }
}
function closeSide(name) {
  const s = sides[name];
  if (s.el.contains(document.activeElement)) document.activeElement.blur();
  sideTurn.set(s.body, (sideTurn.get(s.body) || 0) + 1);
  if (s.floating) s.over = null;
  setView(name, null);
}
function pressView(view) {
  if (view === "search" && searchPageOpen()) closeSearchPage();
  else if (viewing(view)) closeSide(sideOf(view));
  else views[view][2]();
}
// Where a list is shown: in its pane, or in the dialog without the strips.
const sideTurn = new Map();
function host(view, title, wide = false) {
  if (view === "search" && searchPlace() === "main") return openSearchPage();
  if (!railsOn() || (view === "search" && searchPlace() === "dialog")) {
    modal(title, wide);
    return panel;
  }
  const name = sideOf(view),
    s = sides[name];
  if (dialog.open) dialog.close();
  document.body.classList.remove("focus");
  setView(name, view);
  s.title.textContent = title;
  s.body.dataset.view = view;
  s.body.replaceChildren();
  s.body.scrollTop = 0;
  sideTurn.set(s.body, (sideTurn.get(s.body) || 0) + 1);
  return s.body;
}
function scrollerOf(box) {
  return box === panel ? dialog : box;
}
function makeRails() {
  for (const [el, name] of [
    ["railR", "right"],
    ["railL", "left"],
  ])
    for (const view of sides[name].list) {
      const [title, symbol, , keys] = views[view],
        b = button("", () => pressView(view), symbol);
      b.dataset.view = view;
      b.setAttribute("aria-label", title);
      b.append(
        node("span", title + (keys ? " · " + keys : ""), "railTip"),
        node("span", NAMES[view], "railName"),
      );
      id(el).append(b);
    }
  const b = button("", togglePane, "book");
  b.id = "railComments";
  b.setAttribute("aria-label", "מפרשים");
  b.append(
    node("span", "מפרשים · F7", "railTip"),
    node("span", "מפרשים", "railName"),
  );
  id("railL").prepend(b);
  // A note on the part being read, from the strip.
  const n = button("", () => noteOnPart(), "pen");
  n.id = "railNote";
  n.setAttribute("aria-label", "הערה על הקטע הנוכחי");
  n.append(node("span", "הערה על הקטע הנוכחי", "railTip"), node("span", "הערה", "railName"));
  b.after(n);
  // All the settings, always at the foot of the right strip.
  const all = button("", () => settings(), "tune");
  all.id = "railSettings";
  all.setAttribute("aria-label", "כל ההגדרות");
  all.append(node("span", "כל ההגדרות", "railTip"), node("span", "הגדרות", "railName"));
  id("railR").append(all);
  arrangeRails();
}
function openBooks() {
  setView(sideOf("books"), "books");
  document.body.classList.remove("focus");
  if (!id("dockBody").children.length) openTree();
  else followBook();
  id("dockFilter").focus({ preventScroll: true });
  id("dockFilter").select();
}
function toggleTree(on = !viewing("books")) {
  if (on) openBooks();
  else if (viewing("books")) closeSide(sideOf("books"));
}
// Show again what was open, without taking the keyboard.
let settling = false;
function restoreSides(names = ["right", "left"]) {
  placeSides();
  settling = true;
  for (const name of names) {
    const view = openView(name);
    if (view === "books") openTree();
    else if (view) views[view][2]();
  }
  settling = false;
}
click("dockClose", () => closeSide("right"));
click("leftClose", () => closeSide("left"));
window.addEventListener("resize", () => {
  const before = ["right", "left"].map(openView);
  placeSides();
  restoreSides(
    ["right", "left"].filter(
      (name, i) => openView(name) && openView(name) !== before[i],
    ),
  );
});
window.addEventListener("scroll", () => {
  if (!current()) placeSides();
});
document.addEventListener("pointerdown", (e) => {
  if (
    e.target.closest?.(
      ".sidePane, .rail, #library, #menu, dialog, #acts, header, #foundPane",
    )
  )
    return;
  for (const [name, s] of Object.entries(sides)) if (s.over) closeSide(name);
});
// The panes of the open source follow the chosen line.
let followed = "";
function followSides() {
  const v = current(),
    line = v?.pairMode === "cross" ? v.study?.line : v?.line,
    key = (v?.label || "") + "|" + (line ?? "");
  placeSides();
  if (key === followed) return;
  const whole = followed.split("|")[0] !== (v?.label || "");
  followed = key;
  if (!railsOn()) return;
  if (viewing("related")) openRelated();
  if (viewing("legend") && whole) legend();
  if (
    viewing("notes") &&
    whole &&
    !sides.left.body.contains(document.activeElement)
  )
    allNotes();
  const inside = $(".sideBody [data-mode=inside]");
  if (inside) {
    inside.textContent = insideLabel();
    inside.hidden = !v;
  }
}
// A place chosen in a pane opens in one tab, which the next choice uses
// again, so the source being learned stays where it is.
async function openAside(query) {
  const at = tabs.findIndex((t) => t.aside);
  if (at >= 0) {
    if (at !== active) show(at);
    return openRef(query);
  }
  const count = tabs.length;
  await openRef(query, true);
  if (tabs.length > count) tabs[active].aside = true;
}
// One side shows the open book at the place which is being read, and the
// other all the books. Typing a name always searches in all of them.
let dockBook = true;
function dockSide() {
  const typed = !!id("dockFilter").value.trim(),
    book = dockBook && !typed && !!current();
  id("dockOpen").disabled = !current();
  id("dockOpen").classList.toggle("chosen", book);
  id("dockAll").classList.toggle("chosen", !book);
  for (const box of id("dockBody").children)
    box.hidden = (box.id === "openBook") !== book;
  showToc();
}
click("dockOpen", () => {
  dockBook = true;
  id("dockFilter").value = "";
  id("dockFilter").oninput?.();
  dockSide();
  showHere();
});
click("dockAll", () => {
  dockBook = false;
  dockSide();
  id("dockBody").scrollTop = 0;
});
let followSeq = 0;
async function followBook() {
  const box = id("openBook"),
    v = current();
  if (!box) return;
  dockSide();
  const token = ++followSeq;
  if (!v) {
    box.replaceChildren();
    delete box.dataset.bid;
    dockSide();
    return;
  }
  if (box.dataset.bid !== String(v.bid)) {
    tocFind.value = "";
    showToc();
    const branch = bookBranch(v.bid, v.book);
    box.dataset.bid = v.bid;
    box.replaceChildren(branch);
    branch.open = true;
  }
  const { keys } = await call("chain", { bid: v.bid, lid: v.ids[0] });
  if (token !== followSeq || !keys) return;
  let at = box.querySelector("details"),
    here = null;
  await at.load();
  for (const key of keys) {
    if (token !== followSeq) return;
    const next = at.querySelector('[data-key="' + key + '"]');
    if (!next) continue;
    here = next;
    if (next.tagName !== "DETAILS") break;
    next.open = true;
    await next.load();
    at = next;
  }
  if (token !== followSeq) return;
  box.querySelectorAll(".here").forEach((x) => x.classList.remove("here"));
  if (!here) return;
  here.classList.add("here");
  showHere();
}
function showHere() {
  const here = $("#dock .here");
  if (!here?.offsetParent) return;
  const body = id("dockBody"),
    spot = (here.querySelector("summary") || here).getBoundingClientRect(),
    frame = body.getBoundingClientRect();
  if (spot.top < frame.top || spot.bottom > frame.bottom)
    body.scrollTop += spot.top - frame.top - frame.height / 3;
}
// Up and down pass over the visible rows, left opens a branch, right closes.
dockEl.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    e.preventDefault();
    e.stopPropagation();
    const field = id("dockFilter");
    if (viewing("books") && field.value) {
      field.value = "";
      field.oninput();
      field.focus();
    } else if (sides.right.over) closeSide("right");
    else document.activeElement.blur();
    return;
  }
  const typing = e.target.tagName === "INPUT",
    d = { ArrowDown: 1, ArrowUp: -1 }[e.key];
  if (e.altKey || e.ctrlKey || e.shiftKey || (!d && typing)) return;
  if (e.target.classList.contains("grip")) return;
  const branch = e.target.closest("summary")?.parentElement;
  if (branch && ["ArrowLeft", "ArrowRight"].includes(e.key)) {
    e.preventDefault();
    branch.open = e.key === "ArrowLeft";
    return;
  }
  if (!d) return;
  e.preventDefault();
  e.stopPropagation();
  const rows = [
    ...(viewing("books") ? id("dockBody") : id("rightBody")).querySelectorAll(
      "summary, .treeRows button, .entry",
    ),
  ].filter((x) => x.offsetParent);
  const i = rows.indexOf(e.target);
  if (i + d < 0) dockEl.querySelector("input:not([hidden])")?.focus();
  else rows[i + d]?.focus();
});
// Dragging the edge sets the width.
for (const [name, s] of Object.entries(sides)) {
  const grip = s.el.querySelector(".grip"),
    set = (n) => {
      prefs[s.width] = bound(n);
      placeSides();
    };
  grip.onpointerdown = (e) => {
    e.preventDefault();
    grip.setPointerCapture(e.pointerId);
    const r = s.el.getBoundingClientRect();
    grip.onpointermove = (m) =>
      set(
        Math.round(name === "right" ? r.right - m.clientX : m.clientX - r.left),
      );
  };
  grip.onpointerup = grip.onpointercancel = () => {
    if (!grip.onpointermove) return;
    grip.onpointermove = null;
    save();
  };
  grip.ondblclick = () => {
    set(290);
    save();
  };
  grip.onkeydown = (e) => {
    const d = { ArrowLeft: 20, ArrowRight: -20 }[e.key];
    if (!d) return;
    e.preventDefault();
    e.stopPropagation();
    set(prefs[s.width] + (name === "right" ? d : -d));
    save();
  };
}

