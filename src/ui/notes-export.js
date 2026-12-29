// The notes as a document: book, siman and seif as headings, and under them
// the chosen words in bold with the note after them.
function closed(words) {
  words = words.trim();
  return /[.:;,!?–—]$/.test(words) ? words : words + ".";
}
// Numbers get their usual signs: סימן קפט becomes סימן קפ״ט.
function pretty(head) {
  return head.replace(
    /^(סימן|סעיף קטן|סעיף|פרק|פסוק|הלכה|משנה|כלל|דף|שורש|מצוה|אות|שער) ([א-ת]{1,5})([.:]?)$/,
    (_, unit, n, side) =>
      unit +
      " " +
      (n.length > 1 ? n.slice(0, -1) + "״" + n.slice(-1) : n + "׳") +
      (unit === "דף" && side ? (side === "." ? " ע״א" : " ע״ב") : side),
  );
}
async function notePlaces(list) {
  const got =
      (await call("places", { ids: list.map((n) => n.lid ?? null) })).places ||
      [],
    out = [];
  for (const [i, n] of list.entries()) {
    let p = got[i];
    // A later release of the library may have numbered its lines anew.
    if (
      !p ||
      (n.book && p.book !== n.book) ||
      (n.snip && snippet(p.text) !== n.snip)
    ) {
      p = null;
      const o = await call("open", { q: n.q, context: {} });
      if (!o.error && o.ids?.length) {
        // A comment can open beside its book, and is then looked for there.
        const at = n.snip ? noteLine(o, n) : 0,
          id =
            o.ids[at] ??
            o.direct?.items?.find((i) => snippet(i.text) === n.snip)?.id;
        if (id != null) {
          p = (await call("places", { ids: [id] })).places?.[0];
          // A note on the whole passage stands before those on its lines.
          if (p && !n.snip) {
            p.line -= 0.5;
            const last = o.label.split(" ").slice(-2)[0];
            if (!p.own || !p.own.startsWith(last)) p.own = null;
          }
        }
      }
    }
    let book, heads;
    if (p) {
      book = p.book;
      heads = [...p.heads, ...(p.own ? [p.own] : [])].map(pretty);
      // The four parts are named together with the book.
      if (/^(אורח חיים|יורה דעה|אבן העזר|חושן משפט)$/.test(heads[0]))
        book += ", " + heads.shift();
    } else {
      book = noteBook(n);
      heads = [
        n.label
          .slice(n.label.startsWith(book) ? book.length : 0)
          .replace(/ · שורה \d+$/, "")
          .replace(/^[ ,·]+/, ""),
      ].filter(Boolean);
    }
    out.push({
      n,
      book,
      part: heads.length > 1 ? heads.slice(0, -1).join(" · ") : heads[0] || "",
      sub: heads.length > 1 ? heads.at(-1) : "",
      sort: [p ? p.bid : Infinity, p ? p.line : Infinity, n.from ?? -1],
    });
  }
  return out.sort((a, b) => {
    for (const i of [0, 1, 2])
      if (a.sort[i] !== b.sort[i]) return a.sort[i] < b.sort[i] ? -1 : 1;
    return 0;
  });
}
function noteItems(places, apart) {
  const items = [{ style: "title", text: "הערות אישיות", lead: "" }],
    put = (style, text, lead = "") => items.push({ style, text, lead });
  let book, part, sub;
  for (const x of places) {
    if (x.book !== book) {
      put("head", (book = x.book));
      part = sub = "";
    }
    if (x.part !== part) {
      if ((part = x.part)) put("part", part);
      sub = "";
    }
    if (x.sub !== sub && (sub = x.sub)) put("sub", sub);
    // The number that opens a seif is already in the heading.
    const words = (x.n.words || "").replace(/^\([א-ת]{1,4}\)\s*/, ""),
      lead = words && closed(words),
      lines = x.n.text.split(/\n+/).filter((s) => s.trim());
    if (lead && apart) put("", "", lead);
    lines.forEach((s, i) => put("", s, i || apart ? "" : lead));
  }
  return items;
}
// After saving, the document can be opened at once.
function openers(status, r) {
  if (!r.saved) return;
  const row = node("div", "", "row openers"),
    add = (label, id) =>
      row.append(
        button(label, async () => {
          const x = await call("read", id ? { with: id } : {});
          if (x.error) notice(x.error);
        }),
      );
  add("פתיחת הקובץ", null);
  for (const p of r.programs || []) add("פתיחה ב" + p.name, p.id);
  status.append(row);
}
async function exportForm() {
  modal("ייצוא ההערות", true);
  const alive = guard(),
    all = Object.values(prefs.notes),
    scope = node("select"),
    apart = node("input"),
    label = node("label"),
    view = node("div", "", "paper"),
    status = node("small", "מסדר את ההערות…"),
    row = node("div", "", "row");
  scope.setAttribute("aria-label", "אילו הערות");
  apart.type = "checkbox";
  apart.checked = !!prefs.noteApart;
  label.append(apart, "ההערה בשורה חדשה, אחרי המילים");
  const save_ = button("שמירה כקובץ Word", async () => {
      status.textContent = "";
      const r = await call("word", {
        items: items(),
        name: "הערות אישיות.docx",
        font: prefs.font,
        size: Math.round(prefs.size * 0.6),
        justify: prefs.align === "justify",
      });
      if (!alive()) return;
      status.textContent = r.error
        ? "השמירה נכשלה. " + r.error
        : r.saved
          ? "נשמר: " + r.saved
          : "";
      openers(status, r);
    }),
    print = button("הדפסה", () => {
      const list = items();
      dialog.close();
      printPage(list);
    });
  save_.className = "primary";
  save_.disabled = print.disabled = true;
  row.append(save_, print);
  panel.append(
    node(
      "small",
      "ההערות מסודרות לפי ספר, סימן וסעיף. המילים שעליהן נכתבה ההערה מודגשות. הקובץ נפתח ב־Word, ב־ONLYOFFICE וברושם.",
    ),
    scope,
    label,
    view,
    row,
    status,
  );
  const places = await notePlaces(all);
  if (!alive()) return;
  const books = [...new Set(places.map((x) => x.book))];
  scope.append(new Option("כל ההערות · " + all.length, ""));
  for (const b of books)
    scope.append(
      new Option(b + " · " + places.filter((x) => x.book === b).length, b),
    );
  const items = () =>
    noteItems(
      places.filter((x) => !scope.value || x.book === scope.value),
      apart.checked,
    );
  const draw = () => view.replaceChildren(...items().map(pageItem));
  scope.onchange = draw;
  apart.onchange = () => {
    prefs.noteApart = apart.checked;
    save();
    draw();
  };
  status.textContent = "";
  save_.disabled = print.disabled = false;
  draw();
}
