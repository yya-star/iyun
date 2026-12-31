// The source and its commentaries in two columns side by side: the source on
// the right and all the commentaries on the left, each column with a title
// line of its own and scrolled by itself. It is another way to read, beside the
// usual one, and has a switch of its own in the settings. The choice of commentators stays in the pane, folded under
// a button.
let columnLinks = [],
  wantedComment = null;
const columnsOn = () => !!prefs.columns;
// Two more switches, for the columns and for the usual view alike. With the
// first a comment opens with its opening words (the dibur hamatchil) in larger
// letters, then a dash and the explanation. With the second these words are
// marked where they stand in the source, and a press on them brings their
// comment into view. Until one is set it goes with the two columns.
const boldOpenings = () => prefs.openingBold ?? columnsOn(),
  markedOpenings = () => prefs.openingMarks ?? columnsOn();

// Where the opening words of a comment end in its text, and whether a dash has
// to be shown after them. The library marks them in bold in many books;
// otherwise they are the words before the first dash, or before the first
// stop when they are few.
function commentOpening(item, text) {
  const bold = item.opening && visibleText(item.opening).trim();
  if (bold) {
    const at = text.indexOf(bold);
    if (at >= 0 && at < 4) {
      const end = at + bold.length;
      return { end, dash: !/^\s*[-–—]/.test(text.slice(end)) };
    }
  }
  const dash = text.slice(0, 100).match(/^(\S.{1,80}?)\s+[-–—]\s/);
  if (dash) return { end: dash[1].length, dash: false };
  const stop = text.slice(0, 70).match(/^([^.:]{2,60}?)[.:](\s|$)/);
  if (stop && stop[1].trim().split(/\s+/).length <= 8) return { end: stop[1].length, dash: false };
  return null;
}

// Puts the first letters of a paragraph, up to `end`, in a span of their own,
// without changing its text: the places of the marks in it stay as they are.
function markOpening(para, end, dash) {
  let seen = 0;
  for (const { n } of textNodes(para)) {
    if (seen >= end) break;
    // The marks of other commentators inside the words are not counted.
    if (n.parentElement.closest("button")) continue;
    // What comes after the opening goes on in a node of its own.
    if (seen + n.length > end) n.splitText(end - seen);
    seen += n.length;
    const span = node("span", "", "opening");
    n.before(span);
    span.append(n);
  }
  const last = [...para.querySelectorAll(".opening")].pop();
  if (last && dash) last.dataset.dash = "";
}

// The same for a comment that is shown anywhere else: beside the source, in the
// comparison, or opened from a mark. `add` puts in the marks of the paragraph.
// The opening is found before them, and set apart after them.
function withOpening(para, item, add) {
  const opening = boldOpenings() && commentOpening(item, para.textContent);
  add?.();
  if (opening) markOpening(para, opening.end, opening.dash);
}

// The words of an opening as they are looked for in the source: without
// vowels, without "וכו'" and without the signs around them.
function openingWords(text) {
  return letters(text)
    .replace(/["'״׳.,:;()[\]]/g, "")
    .split(/\s+/)
    .filter((w) => w && !/^ו?כו$/.test(w))
    .slice(0, 5);
}

// Marks in the source the opening words of the comments that are shown.
function linkOpenings(v, cards) {
  columnLinks = [];
  if (!markedOpenings() || v !== current()) return paintLinks();
  const lines = $("section").children;
  for (const { place, refs, opening } of cards) {
    let words = openingWords(opening);
    for (const i of refs) {
      const p = lines[i];
      if (!p || !words.length) continue;
      // The text of the line without the signs that the words were looked
      // for without, and where each of its letters stands in the line.
      const raw = bodyText(p),
        map = [];
      let text = "";
      for (let k = 0; k < raw.length; k++)
        if (!/["'״׳.,:;()[\]]/.test(raw[k])) {
          map.push(k);
          text += raw[k];
        }
      // Fewer words when the whole opening is not there, down to two.
      for (let n = words.length; n >= Math.min(2, words.length); n--) {
        const want = words.slice(0, n).join(" ");
        const at = text.indexOf(want);
        if (at < 0) continue;
        columnLinks.push({ p, from: map[at], to: map[at + want.length - 1] + 1, place });
        break;
      }
    }
  }
  paintLinks();
}
function paintLinks() {
  if (!window.Highlight || !CSS.highlights) return;
  const set = new Highlight();
  for (const l of columnLinks) {
    l.range = rangeIn(l.p, l.from, l.to);
    if (l.range) set.add(l.range);
  }
  CSS.highlights.set("commented", set);
}

// The comment of the words that were pressed comes into view.
function goToComment(place) {
  const card = $(`:is(#glosses, #belowSource) .gloss[data-place="${CSS.escape(String(place))}"]`);
  if (!card) return false;
  // Beside the source only the commentaries move, not the page.
  const y = window.scrollY,
    seen = () => {
      const r = card.getBoundingClientRect();
      return r.top >= 0 && r.top < innerHeight - 40;
    };
  card.scrollIntoView({ block: "start" });
  if (document.body.classList.contains("side") && innerWidth >= 850) {
    window.scrollTo(0, y);
    if (!seen()) card.scrollIntoView({ block: "nearest" });
  }
  card.classList.add("flash");
  setTimeout(() => card.classList.remove("flash"), 2400);
  return true;
}
// Heard before the line itself, which redraws the page: after it the words may
// stand elsewhere, and a second press on a line would let go of it.
$("section").addEventListener(
  "click",
  (e) => {
    wantedComment = null;
    if (!markedOpenings() || !columnLinks.length || !document.caretRangeFromPoint) return;
    if (e.target.closest("button, a") || !window.getSelection().isCollapsed) return;
    const at = document.caretRangeFromPoint(e.clientX, e.clientY);
    if (!at) return;
    const hit = columnLinks.find((l) => l.range?.isPointInRange(at.startContainer, at.startOffset));
    if (!hit) return;
    // Also when a press on a line leaves the commentaries as they are.
    if (hit.p.classList.contains("lineFocus") || !prefs.clickComments) {
      e.stopPropagation();
      goToComment(hit.place);
    } else wantedComment = hit.place; // shown once the line is chosen and drawn
  },
  true,
);

// The title line of the commentaries column, and the folded choice of
// commentators.
function columnsHead(v) {
  let head = id("columnsHead");
  if (!head) {
    head = node("div", "", "columnsHead");
    head.id = "columnsHead";
    const title = node("strong", "", "grow"),
      fold = button("בחירת מפרשים ▾", () => id("commentPane").classList.toggle("chooseOpen"));
    fold.id = "columnsChoose";
    head.append(title, fold);
    id("commentTabs").before(head);
  }
  head.hidden = !columnsOn();
  // The commentators that are shown, by name, unless all of them are.
  const shown = v?.groups && v.which !== "all" ? selected(v).filter((g) => showing(v, g)) : null;
  head.firstChild.textContent = !v
    ? ""
    : shown?.length
      ? shown.map((g) => shortName(g, v)).join(", ") + " · " + v.label
      : "כל המפרשים ל" + v.label;
  head.firstChild.title = head.firstChild.textContent;
}

function setColumns() {
  document.body.classList.toggle("columns", columnsOn());
  const v = current();
  columnsHead(v);
  if (!v) return;
  if (columnsOn() && !v.expanded) togglePane();
  else if (v.expanded && v.groups) drawGlosses(v);
}
