// Marked words. A mark keeps its place by letters alone, so it stays right
// with or without vowels, and it is drawn without touching the text itself.
const colours = ["צהוב", "ירוק", "תכלת", "ורוד"],
  points = /[\u0591-\u05bd\u05bf\u05c1\u05c2\u05c4\u05c5\u05c7]/g,
  letters = (s) => s.replace(points, "");
let paintTimer;
function paintSoon() {
  clearTimeout(paintTimer);
  paintTimer = setTimeout(paintAll, 0);
}
function bookOf(bid) {
  const v = current();
  for (const x of [v, v?.cross]) {
    if (!x) continue;
    if (x.bid === bid) return x.book;
    const g = x.groups?.find((g) => g.id === bid);
    if (g) return g.title;
  }
  return v?.direct?.bid === bid ? v.direct.title : "";
}
// The words of the line itself, without the buttons that stand after it.
function bodyNodes(p) {
  let total = 0;
  return textNodes(p)
    .filter((t) => !t.n.parentElement.closest("button"))
    .map(({ n }) => {
      const start = total;
      total += letters(n.data).length;
      return { n, start, end: total };
    });
}
function leadOf(p) {
  const v = current();
  return p.closest("section") ? v?.lead?.[p.dataset.lid] || 0 : 0;
}
function bodyText(p) {
  return letters(
    bodyNodes(p)
      .map((t) => t.n.data)
      .join(""),
  ).slice(leadOf(p));
}
function spot(n, count, end) {
  // At the end of a word its last vowels belong to it.
  let i = 0,
    seen = 0;
  while (i < n.length && (seen < count || (end && letters(n[i]) === ""))) {
    if (letters(n[i])) seen++;
    i++;
  }
  if (!end) while (i < n.length && letters(n[i]) === "") i++;
  return i;
}
function rangeIn(p, from, to) {
  const lead = leadOf(p),
    list = bodyNodes(p),
    a = list.find((t) => t.end > from + lead),
    b = list.find((t) => t.end >= to + lead);
  if (!a || !b) return null;
  const r = document.createRange();
  r.setStart(a.n, spot(a.n.data, from + lead - a.start, false));
  r.setEnd(b.n, spot(b.n.data, to + lead - b.start, true));
  return r;
}
// Where the marked words stand now. A new release of the library may have
// moved them a little.
function settle(rec, text) {
  if (!rec.text) return -1;
  if (text.slice(rec.from, rec.to) === rec.text) return rec.from;
  let best = -1;
  for (
    let i = text.indexOf(rec.text);
    i >= 0;
    i = text.indexOf(rec.text, i + 1)
  )
    if (best < 0 || Math.abs(i - rec.from) < Math.abs(best - rec.from))
      best = i;
  return best;
}
function marksOn(p, index) {
  if (!prefs.paint.length) return [];
  const text = bodyText(p),
    lid = Number(p.dataset.lid),
    bid = Number(p.dataset.bid),
    snip = snippet(text);
  const same = (r) =>
    r.lid === lid &&
    r.bid === bid &&
    r.snip === snip &&
    (!r.book || r.book === bookOf(bid));
  const list = index
    ? new Set([...(index.lid.get(lid) || []), ...(index.snip.get(snip) || [])])
    : prefs.paint;
  return [...list].filter(same).flatMap((rec) => {
    const from = settle(rec, text);
    return from < 0 ? [] : [{ rec, from, to: from + rec.text.length }];
  });
}
function paintAll() {
  if (!window.Highlight || !CSS.highlights) return;
  const sets = colours.map(() => new Highlight());
  if (prefs.paint.length) {
    const index = { lid: new Map(), snip: new Map() };
    for (const r of prefs.paint)
      for (const k of ["lid", "snip"])
        index[k].set(r[k], [...(index[k].get(r[k]) || []), r]);
    for (const p of document.querySelectorAll("[data-lid]"))
      for (const m of marksOn(p, index)) {
        const r = rangeIn(p, m.from, m.to);
        if (r) sets[m.rec.c]?.add(r);
      }
  }
  sets.forEach((s, i) => CSS.highlights.set("ink" + i, s));
  // The words of a note get a fine line under them, also in a comment.
  const noted = new Highlight(),
    list = Object.entries(prefs.notes).filter(
      ([, n]) => prefs.noteInk && n.words,
    );
  for (const b of document.querySelectorAll(".glossNote")) b.remove();
  if (list.length)
    for (const p of document.querySelectorAll("[data-lid]")) {
      if (p.closest("dialog")) continue;
      const lid = Number(p.dataset.lid),
        bid = Number(p.dataset.bid),
        near = list.filter(
          ([, n]) =>
            n.bid === bid &&
            n.lid === lid &&
            (!n.book || n.book === bookOf(bid)),
        );
      if (!near.length) continue;
      const text = bodyText(p),
        snip = snippet(text);
      for (const [key, n] of near) {
        if (n.snip !== snip) continue;
        const from = settle({ from: n.from, to: n.to, text: n.first }, text);
        const r = from < 0 ? null : rangeIn(p, from, from + n.first.length);
        if (r) noted.add(r);
        if (!p.closest("section")) {
          const b = noteCue(key, n);
          b.classList.add("glossNote");
          p.append(b);
        }
      }
    }
  CSS.highlights.set("noted", noted);
  paintFound();
}

// The chosen words, line by line.
function chosen() {
  const sel = window.getSelection();
  if (dialog.open || !current() || sel.isCollapsed || !sel.rangeCount)
    return [];
  const range = sel.getRangeAt(0),
    out = [];
  for (const p of document.querySelectorAll("[data-lid]")) {
    if (!range.intersectsNode(p) || p.closest(".locked, dialog")) continue;
    let from = null,
      to = null;
    for (const { n, start } of bodyNodes(p)) {
      if (!range.intersectsNode(n)) continue;
      const a = n === range.startContainer ? range.startOffset : 0,
        b = n === range.endContainer ? range.endOffset : n.length;
      if (a >= b) continue;
      from ??= start + letters(n.data.slice(0, a)).length;
      to = start + letters(n.data.slice(0, b)).length;
    }
    if (from == null) continue;
    const lead = leadOf(p),
      text = bodyText(p);
    from = Math.max(0, from - lead);
    to -= lead;
    while (from < to && /\s/.test(text[from])) from++;
    while (to > from && /\s/.test(text[to - 1])) to--;
    if (from >= to) continue;
    out.push({
      p,
      from,
      to,
      text: text.slice(from, to),
      snip: snippet(text),
      bid: Number(p.dataset.bid),
      lid: Number(p.dataset.lid),
    });
  }
  return out;
}
const acts = id("acts");
// More to do with the line under the words (setting rightMenu): its
// commentaries, a note, a copy with its place, opening it by itself.
function lineItems(x) {
  const v = current(),
    p = x.p,
    inSource = !!p.closest("section"),
    i = inSource ? [...$("section").children].indexOf(p) : -1,
    done = (fn) => () => {
      hideActs();
      fn();
    },
    items = [];
  if (inSource && v) {
    items.push(
      ["מפרשים על השורה הזאת", done(() => {
        closeFound();
        v.line = i;
        if (!v.expanded) togglePane();
        else drawPane(v);
      })],
      ["הערה על השורה הזאת", done(() => editNote(x.lid))],
    );
  }
  items.push(
    ["העתקת כל השורה עם מראה מקום", done(async () => {
      const r = await call("where", { bid: x.bid, lid: x.lid });
      copyText(copyWords(bodyText(p).trim(), inSource && v) + "\n(" + (r.label || v?.label || "") + ")");
    })],
    [inSource ? "פתיחת השורה בלשונית חדשה" : "פתיחת הפירוש כספר", done(async () => {
      if (!inSource) return openAsBook(x.bid, x.lid);
      const r = await call("where", { bid: x.bid, lid: x.lid });
      if (r.error) return notice(r.error);
      openRef(r.q, true);
    })],
  );
  if (v) items.push(["-"], ["שמירת המקור", done(() => runCommand("bookmark")), "Ctrl+D"]);
  return items;
}
function hideActs() {
  acts.hidden = true;
}
// Colour the chosen words, or clear them when no colour is given.
async function paintChosen(c) {
  const list = chosen();
  if (!list.length) return;
  hideActs();
  let keep = [...prefs.paint],
    fresh = [];
  for (const piece of list) {
    for (const { rec, from, to } of marksOn(piece.p)) {
      if (from >= piece.to || to <= piece.from) continue;
      keep = keep.filter((r) => r !== rec);
      // What was marked outside the chosen words stays.
      for (let [a, b] of [
        [from, piece.from],
        [piece.to, to],
      ]) {
        let text = rec.text.slice(a - from, b - from);
        a += text.length - text.trimStart().length;
        text = text.trim();
        if (a < b && text)
          keep.push({ ...rec, from: a, to: a + text.length, text });
      }
    }
    if (c == null) continue;
    const { bid, lid, snip, from, to, text } = piece;
    const rec = {
      bid,
      lid,
      snip,
      from,
      to,
      text,
      c,
      book: bookOf(bid),
      q: current().q,
      label: current().label,
      day: new Date().toISOString().slice(0, 10),
    };
    keep.unshift(rec);
    fresh.push(rec);
  }
  if (c != null) prefs.colour = c;
  prefs.paint = keep;
  window.getSelection().removeAllRanges();
  paintAll();
  // The reference is of the line itself, also when it is a comment.
  for (const rec of fresh) {
    const r = await call("where", { bid: rec.bid, lid: rec.lid });
    if (!r.error) Object.assign(rec, { q: r.q, label: r.label });
  }
  save();
  if (viewing("ink")) {
    const only = sides[sideOf("ink")].body.dataset.only;
    allPaint(only ? Number(only) : null);
  }
}
function brush() {
  const list = chosen();
  if (!list.length) {
    notice("יש לסמן מילים בטקסט ואז ללחוץ Ctrl+H");
    return;
  }
  const done = list.every((x) =>
    marksOn(x.p).some((m) => m.from <= x.from && m.to >= x.to),
  );
  paintChosen(done ? null : prefs.colour);
}
async function copyChosen(named) {
  const list = chosen();
  if (!list.length) return;
  const text = list
    .map((x) => rangeIn(x.p, x.from, x.to))
    .map((r, i) => copyWords(r.toString(), list[i].bid === current().bid && current()))
    .join("\n");
  hideActs();
  if (!named) {
    await copyText(text);
    notice("המילים הועתקו");
    return;
  }
  const r = await call("where", { bid: list[0].bid, lid: list[0].lid });
  copyText(text + "\n(" + (r.label || current().label) + ")");
}
let actsToken = 0;
function showActs() {
  const list = prefs.acts ? chosen() : [],
    token = ++actsToken;
  if (!list.length) {
    hideActs();
    return;
  }
  const words = list.map((x) => x.text).join(" ");
  acts.replaceChildren();
  colours.forEach((name, c) => {
    const b = button("", () => paintChosen(c), null, "הדגשה ב" + name);
    b.className = "ink ink" + c;
    b.setAttribute("aria-label", b.title);
    acts.append(b);
  });
  if (
    list.some((x) => marksOn(x.p).some((m) => m.from < x.to && m.to > x.from))
  )
    acts.append(
      button("", () => paintChosen(null), "x", "הסרת ההדגשה (Ctrl+H)"),
    );
  acts.append(
    button("העתקה", () => copyChosen(false), null, "Ctrl+C"),
    button("עם מקור", () => copyChosen(true), null, "Ctrl+Shift+C"),
    button(
      "חיפוש",
      () => {
        hideActs();
        searchMode = "words";
        // A dash in the text is not a word to leave out.
        lastSearch = {
          q: words.replace(/(^|\s)[-–]+/g, "$1").replace(/\s+/g, " ").trim().slice(0, 90),
        };
        openSearch();
      },
      null,
      "חיפוש המילים בכל הספרייה",
    ),
  );
  acts.append(
    button(
      "הערה",
      () => {
        hideActs();
        editNote(null, list);
      },
      null,
      "הערה אישית על המילים (Ctrl+M)",
    ),
  );
  if (prefs.rightMenu) {
    const more = button("עוד", null, null, "עוד פעולות על השורה");
    more.id = "actsMore";
    acts.append(more);
    dropdown("actsMore", () => lineItems(list[0]));
  }
  acts.hidden = false;
  placeActs();
  // Words that are a reference can be opened as one.
  if (words.length > 40 || !/\s/.test(words)) return;
  call("hint", { q: words.replace(/[()[\]{},;]/g, " ").trim() }).then((r) => {
    if (!r.hint || token !== actsToken || acts.hidden) return;
    const b = button(
      "פתיחה: " + r.hint,
      () => {
        hideActs();
        openRef(words.replace(/[()[\]{},;]/g, " ").trim(), true);
      },
      null,
      "פתיחה בלשונית חדשה",
    );
    b.className = "openIt";
    acts.append(b);
    placeActs();
  });
}
function placeActs() {
  const r = window.getSelection().getRangeAt(0).getClientRects(),
    top = $("nav").getBoundingClientRect().bottom;
  const list = [...r].filter((x) => x.bottom > top && x.top < innerHeight);
  const a = list[0],
    b = list[list.length - 1];
  if (!a) {
    hideActs();
    return;
  }
  const h = acts.offsetHeight,
    w = acts.offsetWidth;
  let y = a.top - h - 8,
    x = a.right - w;
  if (y < top + 2) {
    y = Math.min(innerHeight - h - 6, b.bottom + 8);
    x = b.right - w;
  }
  acts.style.top = y + "px";
  acts.style.left = Math.max(6, Math.min(innerWidth - w - 6, x)) + "px";
}
acts.addEventListener("pointerdown", (e) => e.preventDefault());
acts.addEventListener("mousedown", (e) => e.preventDefault());
document.addEventListener("pointerup", (e) => {
  if (e.button || acts.contains(e.target)) return;
  // The browser settles the selection only after this event.
  clearTimeout(lateEnd);
  lateEnd = setTimeout(() => {
    lateEnd = 0;
    if (prefs.words) wholeWords();
    dragFrom = null;
    showActs();
  }, 0);
});
// A drag that began or ended inside a word takes in the whole word, already
// while the button is held. A choice that only touches the edge of a word does
// not pull it in.
const inWord = (c) => c !== undefined && /[\p{L}\p{M}\p{N}"'״׳]/u.test(c);
// The letters around a place, over the marks which cut a line into pieces.
function lettersAround(n) {
  const el = n.parentElement,
    p = el?.closest("[data-lid]");
  let list = p ? bodyNodes(p).map((x) => x.n) : [];
  if (!list.includes(n)) {
    const box =
      el?.closest("p, h1, h2, h3, h4, li, td, small, summary, button") || el;
    list = [];
    const walk = document.createTreeWalker(box, NodeFilter.SHOW_TEXT);
    while (walk.nextNode()) list.push(walk.currentNode);
  }
  return list;
}
function wordEdge(n, offset, end) {
  if (n.nodeType !== Node.TEXT_NODE) return [n, offset];
  const list = lettersAround(n),
    text = list.map((x) => x.data).join("");
  let from = offset;
  for (const x of list) {
    if (x === n) break;
    from += x.length;
  }
  let to = from;
  if (end) {
    if (inWord(text[to - 1])) while (to < text.length && inWord(text[to])) to++;
    // A quotation mark around the words is not a part of them.
    while (to > from && /["״]/.test(text[to - 1])) to--;
  } else {
    if (inWord(text[to])) while (to > 0 && inWord(text[to - 1])) to--;
    while (to < from && /["״]/.test(text[to])) to++;
  }
  if (to === from) return [n, offset];
  for (const x of list) {
    if (end ? to <= x.length : to < x.length) return [x, to];
    to -= x.length;
  }
  return [n, offset];
}
let dragFrom = null,
  lateEnd = 0;
function wholeWords() {
  const sel = window.getSelection();
  if (sel.isCollapsed || !sel.rangeCount) return;
  const [an, ao] = dragFrom?.at || [sel.anchorNode, sel.anchorOffset],
    [fn, fo] = [sel.focusNode, sel.focusOffset];
  if (!an.isConnected) return;
  const r = document.createRange();
  r.setStart(an, ao);
  const back = r.comparePoint(fn, fo) < 0,
    start = back ? wordEdge(fn, fo, false) : wordEdge(an, ao, false),
    end = back ? wordEdge(an, ao, true) : wordEdge(fn, fo, true),
    [a, b] =
      an === fn && ao === fo
        ? [
            [an, ao],
            [an, ao],
          ]
        : back
          ? [end, start]
          : [start, end];
  if (
    a[0] === sel.anchorNode &&
    a[1] === sel.anchorOffset &&
    b[0] === fn &&
    b[1] === fo
  )
    return;
  sel.setBaseAndExtent(...a, ...b);
}
document.addEventListener("pointerdown", (e) => {
  // On a busy computer the last choice may not be settled yet. It is settled
  // now, so that its end does not fall in the middle of the next one.
  if (lateEnd) {
    clearTimeout(lateEnd);
    lateEnd = 0;
    if (prefs.words) wholeWords();
  }
  dragFrom = null;
  if (
    e.button ||
    e.pointerType === "touch" ||
    e.target.closest?.("input, textarea, select, .noteForm, .grip, #divider, #acts")
  )
    return;
  const sel = window.getSelection(),
    at = document.caretRangeFromPoint(e.clientX, e.clientY);
  if (e.shiftKey && sel.anchorNode)
    dragFrom = { at: [sel.anchorNode, sel.anchorOffset] };
  else if (at) dragFrom = { at: [at.startContainer, at.startOffset] };
});
// A double click chooses by words of itself.
document.addEventListener("mousedown", (e) => {
  if (e.detail > 1) dragFrom = null;
});
document.addEventListener("selectionchange", () => {
  if (dragFrom && prefs.words) wholeWords();
});
document.addEventListener("pointermove", (e) => {
  if (dragFrom && !(e.buttons & 1)) dragFrom = null;
});
document.addEventListener("keyup", (e) => {
  if (e.shiftKey && /^(Arrow|Home|End)/.test(e.key)) showActs();
});
document.addEventListener("selectionchange", () => {
  if (window.getSelection().isCollapsed) hideActs();
});
// The bar stays with its words while the text moves under it.
window.addEventListener(
  "scroll",
  () => {
    if (!acts.hidden && window.getSelection().rangeCount) placeActs();
  },
  true,
);
window.addEventListener("resize", hideActs);
document.addEventListener(
  "keydown",
  (e) => {
    if (e.key !== "Escape" || acts.hidden) return;
    e.preventDefault();
    e.stopPropagation();
    window.getSelection().removeAllRanges();
    hideActs();
  },
  true,
);
// The right button chooses the marked words under it, or the whole passage.
// Words that were already chosen stay as they are.
document.addEventListener("contextmenu", (e) => {
  const p = e.target.closest?.("[data-lid]");
  if (!p || dialog.open || p.closest(".locked")) return;
  e.preventDefault();
  const sel = window.getSelection();
  let undo = null;
  if (sel.isCollapsed || !sel.getRangeAt(0).intersectsNode(p)) {
    const at = document.caretRangeFromPoint(e.clientX, e.clientY),
      node = bodyNodes(p).find((t) => t.n === at?.startContainer);
    if (!node) return;
    const text = bodyText(p),
      k =
        node.start +
        letters(node.n.data.slice(0, at.startOffset)).length -
        leadOf(p);
    const m = marksOn(p).find((m) => m.from <= k && k <= m.to);
    const from = m ? m.from : 0,
      to = m ? m.to : text.trimEnd().length;
    const r = from < to && rangeIn(p, from, to);
    if (!r) return;
    sel.removeAllRanges();
    sel.addRange(r);
    // Chosen here and not by the reader, so it goes with the menu: otherwise
    // the next click on the line only clears it and does not choose the line.
    undo = () => sel.removeAllRanges();
  }
  if (prefs.rightMenu) {
    const list = chosen();
    if (list.length) {
      // The menu stands instead of the bar of words, and Escape closes it.
      hideActs();
      return menuAt(e.clientX, e.clientY, wordItems(list), p, undo);
    }
  }
  showActs();
});
// What can be done with the chosen words, for the menu of the right button.
function wordItems(list) {
  const words = list.map((x) => x.text).join(" ");
  return [
    ["העתקה", () => copyChosen(false), "Ctrl+C"],
    ["העתקה עם מראה מקום", () => copyChosen(true), "Ctrl+Shift+C"],
    ["חיפוש המילים בספרייה", () => {
      searchMode = "words";
      lastSearch = { q: words.replace(/(^|\s)[-–]+/g, "$1").replace(/\s+/g, " ").trim().slice(0, 90) };
      openSearch();
    }],
    ["הדגשה", () => paintChosen(prefs.colour), "Ctrl+H"],
    ["הערה על המילים", () => editNote(null, list), "Ctrl+M"],
    ["-"],
    ...lineItems(list[0]),
  ];
}
function filterBox(panel, label) {
  const field = node("input", "", "siftBox");
  field.placeholder = label;
  field.setAttribute("aria-label", label);
  field.oninput = () => {
    const want = fold(field.value);
    for (const el of panel.querySelectorAll(".sift"))
      el.hidden = !fold(el.textContent).includes(want);
  };
  return field;
}
function allPaint(only = null) {
  if (typeof only !== "number") only = null;
  const panel = host("ink", "הדגשות", true);
  panel.dataset.only = only ?? "";
  if (!prefs.paint.length) {
    panel.append(
      node("p", "סמן מילים במקור או בפירוש ובחר צבע. ההדגשות יופיעו כאן."),
    );
    return;
  }
  const tools = node("div", "", "row"),
    status = node("small", ""),
    list = prefs.paint.filter((r) => only == null || r.c === only);
  const all = button("הכול · " + prefs.paint.length, () => allPaint());
  all.classList.toggle("chosen", only == null);
  tools.append(all);
  colours.forEach((name, c) => {
    const n = prefs.paint.filter((r) => r.c === c).length;
    if (!n) return;
    const b = button(name + " · " + n, () => allPaint(c));
    b.prepend(node("span", "", "ink ink" + c));
    b.classList.toggle("chosen", only === c);
    tools.append(b);
  });
  tools.append(
    node("span", "", "grow"),
    button("שמירה כקובץ Word", async () => {
      const items = [{ style: "title", text: "ההדגשות שלי", lead: "" }];
      for (const [book, rows] of byBook(list)) {
        items.push({ style: "head", text: book, lead: "" });
        for (const r of rows)
          items.push({ style: "", text: r.text, lead: r.label + ":" });
      }
      const r = await call("word", {
        items,
        name: "ההדגשות שלי.docx",
        font: prefs.font,
        size: Math.round(prefs.size * 0.6),
        justify: prefs.align === "justify",
      });
      status.textContent = r.error
        ? "השמירה נכשלה. " + r.error
        : r.saved
          ? "נשמר: " + r.saved
          : "";
      openers(status, r);
    }),
    button("גיבוי לקובץ", exportNotes),
  );
  panel.append(tools, status);
  if (list.length > 5) panel.append(filterBox(panel, "חיפוש בהדגשות"));
  for (const [book, rows] of byBook(list)) {
    panel.append(node("h4", book));
    for (const r of rows) {
      const row = node("div", "", "row sift"),
        b = button("", (e) => openMark(r, e));
      b.className = "entry result";
      b.append(node("small", r.label), node("span", r.text, "ink" + r.c));
      row.append(
        b,
        button(
          "",
          () => {
            prefs.paint = prefs.paint.filter((x) => x !== r);
            save();
            paintAll();
            allPaint(only);
          },
          "x",
          "הסרת ההדגשה",
        ),
      );
      panel.append(row);
    }
  }
}
function byBook(list) {
  const out = new Map();
  for (const r of list) {
    const book = r.book || r.label;
    out.set(book, [...(out.get(book) || []), r]);
  }
  return out;
}
async function openMark(r, e) {
  await openPlace(r.q, e);
  for (const p of document.querySelectorAll("[data-lid]")) {
    const m = marksOn(p).find((m) => m.rec === r);
    if (!m) continue;
    flashIn(p.parentElement, p);
    return;
  }
}

