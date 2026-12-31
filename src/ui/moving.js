// Books of the user's own, from a folder of any kind.
async function ownPlace(more = {}) {
  const r = await call("ownPlace", more);
  if (r.cancel) return null;
  if (r.error) {
    notice(r.error);
    return null;
  }
  if (!more.ask) {
    lastSearch = {};
    if (id("dockBody").children.length) openTree();
    notice(more.off ? "התיקייה הוסרה מהרשימה. הקבצים נשארו במקומם" : "בספרייה יש עכשיו " + r.count + " ספרים אישיים");
  }
  return r;
}
async function openOutside(bid) {
  const r = await call("outside", { bid });
  if (r.error) notice(r.error);
}
click("relatedBtn", openRelated);
click("searchAll", openSearch);

// A commentary beside its base text. Each side leads to the other by the
// links stored in the library.
function flashIn(box, p, more = []) {
  if (!p) return;
  // Scroll only the pane when it scrolls by itself, not the whole window.
  if (
    box.scrollHeight > box.clientHeight + 4 &&
    getComputedStyle(box).overflowY !== "visible"
  )
    box.scrollBy(
      0,
      p.getBoundingClientRect().top - box.getBoundingClientRect().top - 24,
    );
  else p.scrollIntoView({ block: "center" });
  for (let el of [p, ...more]) {
    el.classList.add("flash");
    setTimeout(() => el.classList.remove("flash"), 1900);
  }
}
// The arrows move from the chosen passage, or the chosen comment, to the
// next one. Without a choice they scroll the page as usual.
let picked = null,
  edge = null;
const pickable = "#glosses .gloss, .studyList p, #pairBody p";
function pick1(p, on = true) {
  picked?.classList.remove("picked");
  picked = on ? p : null;
  picked?.classList.add("picked");
  edge = null;
}
document.addEventListener("click", (e) => {
  if (!current() || !e.target.closest) return;
  const p = e.target.closest(pickable);
  if (!p) {
    if (e.target.closest("section")) pick1(null, false);
    return;
  }
  if (
    e.target.closest("button,.cite") ||
    !window.getSelection().isCollapsed ||
    (p.closest("#pairBody") && current().pairMode !== "direct")
  )
    return;
  pick1(p, p !== picked);
});
function unpick() {
  const v = current();
  if (picked?.isConnected) {
    pick1(null, false);
    clearHighlight();
    return true;
  }
  if (!v) return false;
  if (v.pairMode === "cross") {
    const side = v.stepSide;
    if (side?.study?.line == null) return false;
    studyFilter(side, side.study.line);
    return true;
  }
  if (v.line == null) return false;
  v.line = null;
  if (v.expanded && v.groups) drawPane(v);
  else paintSource();
  return true;
}
function chooseLine(v, n) {
  if (v.pairMode === "direct" && v.direct?.beside) followComments(v, n);
  else {
    v.line = n;
    v.which = "all";
    if (v.expanded && v.groups) drawPane(v);
    else if (prefs.clickComments) openPane(v);
    else paintSource();
  }
  $("section").children[n]?.scrollIntoView({ block: "nearest" });
}
// A passage longer than the window is read to its end before moving on.
function readOn(p, d) {
  let box = p.parentElement;
  while (
    box !== document.body &&
    !(
      box.scrollHeight > box.clientHeight + 4 &&
      /auto|scroll/.test(getComputedStyle(box).overflowY)
    )
  )
    box = box.parentElement;
  const whole = box === document.body,
    r = p.getBoundingClientRect(),
    top = whole
      ? $("nav").getBoundingClientRect().bottom
      : box.getBoundingClientRect().top,
    bottom = whole ? innerHeight : box.getBoundingClientRect().bottom,
    left = d > 0 ? r.bottom - bottom : top - r.top;
  if (r.height < bottom - top || left < 4) return false;
  (whole ? window : box).scrollBy(
    0,
    d * Math.min(left + 20, Math.max(60, (bottom - top) * 0.3)),
  );
  return true;
}
// One press at the end says so, and another one goes on to the next source.
function step(d, held) {
  const v = current();
  if (!v) return false;
  if (picked?.isConnected) {
    const box = picked.closest("#glosses, .studyList, #pairBody"),
      list = [...box.querySelectorAll(pickable)];
    if (readOn(picked, d)) return true;
    const p = list[list.indexOf(picked) + d];
    if (!p) {
      if (!held) notice(d > 0 ? "זה הקטע האחרון" : "זה הקטע הראשון");
      return true;
    }
    pick1(p);
    p.scrollIntoView({ block: "nearest" });
    if (p.follow) p.follow();
    else if (p.dataset.refs) {
      const refs = p.dataset.refs.split(" ").map(Number);
      highlight("source", refs);
      if (document.body.classList.contains("side"))
        $("section").children[refs[0]]?.scrollIntoView({ block: "nearest" });
    }
    return true;
  }
  const cross = v.pairMode === "cross",
    side = cross ? v.stepSide : v,
    line = cross ? side?.study?.line : v.line;
  if (line == null) return false;
  const root = cross && side !== v ? id("pairBody") : $("section"),
    n = line + d;
  if (root.children[line] && readOn(root.children[line], d)) return true;
  if (root.children[n]) {
    edge = null;
    if (cross) {
      studyFilter(side, n);
      root.children[n].scrollIntoView({ block: "nearest" });
      if (side.kind === "S" && side.seifs?.[n] !== side.seifs?.[line])
        followSeif(
          side === v ? v.cross : v,
          side === v ? id("pairBody") : $("section"),
          side.seifs?.[n],
        );
    } else chooseLine(v, n);
    return true;
  }
  const query = d > 0 ? v.next : v.prev;
  if (held) return true;
  if (cross || !query || edge?.v !== v || edge.d !== d) {
    edge = { v, d };
    notice(
      (d > 0 ? "זה הקטע האחרון כאן. " : "זה הקטע הראשון כאן. ") +
        (cross || !query
          ? ""
          : "לחיצה נוספת פותחת את המקור " + (d > 0 ? "הבא" : "הקודם")),
    );
    return true;
  }
  edge = null;
  openRef(query).then((next) => {
    // Only the source that this step opened, and only while it is shown.
    if (next && next === current()) chooseLine(next, d > 0 ? 0 : next.ids.length - 1);
  });
  return true;
}
// Turning the wheel on at the end of the source opens the next one, and at its
// head the one before (setting wheelNext). The turn that brought the reader to
// the end does not count, nor does what is left of it once the next is open.
const WHEEL_REST = 250;
let turning = { v: null, d: 0, sum: 0, from: 0, last: 0 },
  turned = false;
function atEnd(el, d) {
  for (let box = el; box && box !== document.body; box = box.parentElement) {
    if (box.scrollHeight <= box.clientHeight + 4 || !/auto|scroll/.test(getComputedStyle(box).overflowY)) continue;
    if (d > 0 ? box.scrollTop + box.clientHeight < box.scrollHeight - 3 : box.scrollTop > 3) return false;
  }
  const page = document.documentElement;
  return d > 0 ? window.scrollY + innerHeight >= page.scrollHeight - 3 : window.scrollY <= 3;
}
function wheelOn(e, now = performance.now()) {
  const v = current();
  if (!prefs.wheelNext || !v || turned || !e.deltaY || e.ctrlKey || e.shiftKey || e.altKey) return;
  if (dialog.open || searchPageOpen() || !e.target.closest?.("article")) return;
  const d = e.deltaY > 0 ? 1 : -1;
  if (!atEnd(e.target, d)) {
    turning.v = null;
    return;
  }
  if (turning.v !== v || turning.d !== d || now - turning.last > 1500)
    turning = { v, d, sum: 0, from: now + WHEEL_REST, last: now };
  turning.last = now;
  if (now < turning.from) return;
  turning.sum += Math.abs(e.deltaY) * (e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? innerHeight : 1);
  // Going back asks for more: a quick return to the head is common.
  if (turning.sum < (d > 0 ? 200 : 400)) return;
  turning.v = null;
  const query = d > 0 ? v.next : v.prev;
  if (!query) return;
  turned = true;
  openRef(query)
    .then((next) => {
      if (d < 0 && next && next === current()) window.scrollTo(0, document.documentElement.scrollHeight);
    })
    .finally(() => setTimeout(() => (turned = false), 400));
}
document.addEventListener("wheel", (e) => wheelOn(e), { passive: true });
function followComments(v, line) {
  const body = id("pairBody"),
    key = v.ids[line];
  v.line = v.line === line ? null : line;
  paintSource();
  if (v.line == null) return;
  const found = [...body.children].filter((p, i) =>
    v.direct.items[i]?.src.includes(key),
  );
  if (found.length) flashIn(body, found[0], found.slice(1));
  else notice("אין " + v.direct.name + " המקושר לשורה הזו");
}
function besideItem(v, item, p) {
  p.follow = () => {
    const root = $("section"),
      lines = item.src.map((x) => root.children[v.ids.indexOf(x)]);
    if (lines.length) flashIn(root, lines[0], lines.slice(1));
    else if (!item.away) notice("אין לקטע הזה קישור לשורה");
  };
  p.onclick = () => {
    if (window.getSelection().isCollapsed) p.follow();
  };
  if (!item.away) return;
  let b = button(
    "↗ " + item.away,
    (e) => {
      e.stopPropagation();
      openRef(item.away, true);
    },
    null,
    "פתיחת המקום שעליו נכתב הקטע",
  );
  b.className = "away";
  p.append(" ", b);
}

