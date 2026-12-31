// One page, for the printer or for Word. Books whose owners restrict copying
// are left out of both.
async function pageItems(v, want) {
  let items = [{ style: "title", text: v.sourceLabel || v.label }],
    left = [];
  let only = want.line ? v.ids[v.line] : null;
  let put = (style, text, lead) =>
    items.push({ style, text: visibleText(text), lead: lead || "" });
  if (want.source)
    v.lines.forEach((t, i) => {
      if (only == null || v.ids[i] === only) put("", t);
    });
  if (want.source && v.credit) put("small", v.credit);
  if (want.note)
    for (let [, n] of pageNotes(v, only)) {
      // The reader's own words go out as written, vowels and paragraphs too.
      const lead = n.words ? closed(n.words) : "הערה אישית:";
      const lines = noteLines(n);
      if (lines[0]?.list) items.push({ style: "", text: "", lead });
      lines.forEach((s, i) => items.push({ style: "", ...s, lead: i || s.list ? "" : lead }));
    }
  let side = v.pairMode === "cross" ? v.cross : v.direct;
  if (want.side && side && !(only != null && v.pairMode === "cross")) {
    if (side.locked) left.push(side.label);
    else {
      put("head", side.label);
      if (v.pairMode === "cross" && only == null)
        side.lines.forEach((t) => put("", t));
      else if (v.pairMode !== "cross")
        for (let t of side.items)
          if (only == null || t.src?.includes(only)) put("", t.text);
      if (side.credit) put("small", side.credit);
    }
  }
  for (let g of want.groups) {
    let entries = g.entries.filter((e) => only == null || e.src.includes(only));
    if (!entries.length) continue;
    g.texts ??= new Map();
    let ids = entries.filter((e) => !g.texts.has(e.id)).map((e) => e.id);
    if (ids.length) {
      let r = await call("texts", { bid: g.id, ids });
      if (r.error) throw Error(g.title + ": " + r.error);
      for (let item of r.items) g.texts.set(item.id, item);
      g.credit = r.credit;
      g.locked = r.locked;
    }
    if (g.locked) {
      left.push(g.title);
      continue;
    }
    put("head", g.title);
    let before = "";
    for (let e of entries) {
      let item = g.texts.get(e.id);
      if (!item) continue;
      let ref = (item.label || "").startsWith(g.title)
        ? item.label.slice(g.title.length).replace(/^[ ,·]+/, "")
        : item.label || "";
      if (ref && ref !== before) put("part", ref);
      before = ref;
      put("", item.text);
    }
    if (g.credit) put("small", g.credit);
  }
  return { items, left };
}
function pageNotes(v, only = null) {
  return Object.entries(prefs.notes).filter(([key, n]) =>
    only == null
      ? noteHere(v, key, n)
      : !n.on && noteLine(v, n) === v.ids.indexOf(only),
  );
}
async function pageSetup() {
  let v = current();
  if (!v) return;
  if (v.locked) {
    notice("בעלי הזכויות הגבילו את ההעתקה מהספר הזה");
    return;
  }
  modal("הדפסה, Word ו־PDF");
  let alive = guard();
  let side = v.pairMode === "cross" ? v.cross : v.pairMode ? v.direct : null;
  let boxes = {};
  let check = (key, label, on) => {
    let l = node("label"),
      box = node("input");
    box.type = "checkbox";
    box.checked = on;
    l.append(box, label);
    boxes[key] = box;
    return l;
  };
  panel.append(check("source", v.sourceLabel || v.label, true));
  if (side) panel.append(check("side", side.label, true));
  if (pageNotes(v).length)
    panel.append(check("note", "ההערות האישיות שלי", false));
  if (v.line != null)
    panel.append(check("line", "רק השורה המסומנת והפירושים שעליה", true));
  if (boxes.line) {
    const refreshScope = () => {
      if (boxes.note) {
        const count = pageNotes(
          v,
          boxes.line.checked ? v.ids[v.line] : null,
        ).length;
        boxes.note.disabled = !count;
        if (!count) boxes.note.checked = false;
        boxes.note.parentElement.lastChild.textContent =
          "ההערות האישיות שלי (" + count + ")";
      }
      if (boxes.side && v.pairMode === "cross") {
        boxes.side.disabled = boxes.line.checked;
        if (boxes.line.checked) boxes.side.checked = false;
      }
    };
    boxes.line.onchange = refreshScope;
    refreshScope();
  }
  let list = node("div", "", "picks"),
    status = node("small", "איתור מפרשים מקושרים…");
  let act = async (work) => {
    let want = Object.fromEntries(
      Object.entries(boxes).map(([k, b]) => [k, b.checked]),
    );
    want.groups = (v.groups || []).filter((g) => boxes["g" + g.id]?.checked);
    if (!want.source && !want.side && !want.note && !want.groups.length) {
      status.textContent = "יש לבחור מה להוציא.";
      return;
    }
    status.textContent = "מכין את הדף…";
    print.disabled = word.disabled = pdf.disabled = true;
    try {
      let { items, left } = await pageItems(v, want);
      if (!alive()) return;
      await work(items, left);
    } catch (e) {
      status.textContent = e.message;
    }
    print.disabled = word.disabled = pdf.disabled = false;
  };
  let skipped = (left) =>
    left.length ? "לא נכללו, בגלל הגבלת העתקה: " + left.join(", ") : "";
  let print = button("הדפסה", () =>
    act((items, left) => {
      dialog.close();
      if (left.length) notice(skipped(left));
      printPage(items, boxes.columns.checked);
    }),
  );
  const fileName = (ext) =>
    (v.sourceLabel || v.label).replace(/[\\/:*?"<>|]+/g, " ").trim() + ext;
  const saved = (r, left) => {
    status.textContent = r.error
      ? "השמירה נכשלה. " + r.error
      : r.saved
        ? "נשמר: " + r.saved + (left.length ? " · " + skipped(left) : "")
        : skipped(left);
    openers(status, r);
  };
  const pdf = button("שמירה כ־PDF", () =>
    act(async (items, left) =>
      saved(
        await printPage(items, boxes.columns.checked, fileName(".pdf")),
        left,
      ),
    ),
  );
  let word = button("שמירה כקובץ Word", () =>
    act(async (items, left) => {
      let r = await call("word", {
        items,
        name: fileName(".docx"),
        font: prefs.font,
        size: Math.round(prefs.size * 0.6),
        justify: prefs.align === "justify",
      });
      saved(r, left);
    }),
  );
  print.className = "primary";
  let tools = node("div", "", "row");
  tools.append(print, word, pdf, button("דף מעוצב לרושם", pageForm));
  panel.append(
    node("strong", "מפרשים"),
    list,
    check(
      "columns",
      "המפרשים בשני טורים (בהדפסה וב־PDF)",
      !!prefs.page.columns,
    ),
    tools,
    status,
  );
  boxes.columns.onchange = () => {
    prefs.page.columns = boxes.columns.checked;
    save();
  };
  try {
    await groups(v);
    if (!alive()) return;
    let order = layout(v).order;
    list.append(
      ...sorted(v).map((g) =>
        check("g" + g.id, g.title, order.includes(g.title) && v.expanded),
      ),
    );
    status.textContent = v.groups.length ? "" : "אין מפרשים מקושרים לקטע הזה.";
  } catch (e) {
    if (alive()) status.textContent = e.message;
  }
}
function pageItem(i) {
  const p = node(
    { title: "h1", head: "h2", part: "h3", sub: "h4" }[i.style] || "p",
    "",
    i.style,
  );
  if (i.lead) p.append(node("b", i.lead), " ");
  if (i.list) {
    p.classList.add("listLine");
    p.style.marginInlineStart = 1.6 * (i.list.depth + 1) + "em";
    p.append(node("span", i.list.mark, "listMark"));
  }
  if (i.runs) p.append(...runNodes(i.runs));
  else p.append(i.text);
  return p;
}
async function printPage(items, columns = false, file = null) {
  id("sheet")?.remove();
  let sheet = node("div");
  sheet.id = "sheet";
  let box = sheet;
  for (let i of items) {
    // The comments may stand in two columns, under the source.
    if (columns && i.style === "head") {
      box = node("div", "", "twoColumns");
      sheet.append(box);
    }
    box.append(pageItem(i));
  }
  document.body.append(sheet);
  if (file) {
    const r = await call("pdf", { name: file });
    sheet.remove();
    return r;
  }
  let name = document.title;
  document.title = items[0].text;
  window.addEventListener(
    "afterprint",
    () => {
      document.title = name;
      sheet.remove();
    },
    { once: true },
  );
  window.print();
}

