// A page for Roshem: the source, and every comment tied to its own word, in
// one of the page plans which Roshem draws. Only Roshem lays the page out.
const PLANS = {
  sa: {
    name: "שולחן ערוך",
    slots: ["בצד הפנימי", "בצד החיצוני", "בתחתית", "בתחתית, שני"],
    side: 0.27,
    at: ["inner", "outer", "bottom", "bottom"],
    columns: [1, 1, 2, 2],
    size: [9.5, 9.5, 9, 9],
    art: "M17 4H35V40H17ZM4 4H14V46H4ZM38 4H48V46H38ZM4 50H24V64H4ZM28 50H48V64H28Z",
  },
  gemara: {
    name: "דף גמרא",
    slots: ["הפירוש הפנימי", "הפירוש החיצוני", "בתחתית", "בתחתית, שני"],
    side: 0.28,
    at: ["inner", "outer", "bottom", "bottom"],
    columns: [1, 1, 3, 2],
    size: [9.5, 9.5, 8.5, 9],
    art: "M16 12H36V48H16ZM4 4H24V9H13V60H4ZM27 4H48V60H39V9H27Z",
  },
  mb: {
    name: "משנה ברורה",
    slots: ["בתחתית, ראשון", "בתחתית, שני", "בתחתית, שלישי", "בתחתית, רביעי"],
    side: 0.26,
    at: ["bottom", "bottom", "bottom", "bottom"],
    columns: [2, 2, 2, 2],
    size: [10.5, 10, 9, 9],
    art: "M4 4H48V24H4ZM4 29H24V48H4ZM28 29H48V48H28ZM4 52H24V64H4ZM28 52H48V64H28Z",
  },
  regular: {
    name: "הערות בתחתית",
    slots: ["ראשון", "שני", "שלישי", "רביעי"],
    side: 0.26,
    at: ["bottom", "bottom", "bottom", "bottom"],
    columns: [1, 1, 1, 1],
    size: [10.5, 10.5, 9.5, 9.5],
    art: "M4 4H48V34H4ZM4 40H48V50H4ZM4 54H48V64H4Z",
  },
  parallel: {
    name: "טקסט מקביל",
    // What stands opposite takes the whole height of the page, so there is no
    // room under it, and the others come after the text.
    slots: ["מול הטקסט", "אחרי הטקסט", "אחריו, שני", "אחריו, שלישי"],
    side: 0.26,
    at: ["bottom", "end", "end", "end"],
    columns: [1, 1, 1, 1],
    size: [10.5, 10.5, 9.5, 9.5],
    art: "M28 4H48V22H28ZM4 4H24V22H4ZM28 26H48V42H28ZM4 26H24V42H4ZM28 46H48V64H28ZM4 46H24V64H4Z",
  },
};
const slotColours = ["#7a4b12", "#1d5e8c", "#5b6b2a", "#8f3d3d"],
  slotMarks = ["paren-heb", "bracket-heb", "heb", "heb-g"];
// The opening words of a comment, and what of them to look for in the source.
function openingOf(text) {
  const m = /^.{2,110}?(?:[.:]|\s[-–](?=\s))/su.exec(text);
  if (!m) return null;
  const lead = m[0].replace(/\s[-–]$/u, ""),
    words = letters(lead)
      .replace(/\s(?:ו?כו|ו?גו|וכולי)['׳]?(?=[\s.:,]|$)[^]*/u, "")
      .replace(/[^א-ת\s]/g, "")
      .trim()
      .split(/\s+/)
      .filter(Boolean);
  return { lead: m[0], words };
}
// Where these words stand in the line. The place is that of the line as it is
// written, with its vowels.
function findOpening(line, words, from = 0) {
  const map = [];
  let bare = " ";
  map.push(0);
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (/[א-ת]/.test(c)) {
      bare += c;
      map.push(i);
    } else if (/[\s־–-]/.test(c) && !bare.endsWith(" ")) {
      bare += " ";
      map.push(i + 1);
    }
  }
  const least = Math.min(2, words.length);
  for (const start of from ? [from, 0] : [0])
    for (let n = words.length; n >= least && n > 0; n--) {
      const part = words.slice(0, n).join(" ");
      if (part.length < 3) break;
      let k = bare.indexOf(" " + part);
      while (k >= 0 && map[k + 1] < start) k = bare.indexOf(" " + part, k + 1);
      if (k >= 0) return map[k + 1];
    }
  return -1;
}
async function commentTexts(g) {
  g.texts ??= new Map();
  const ids = g.entries.map((e) => e.id).filter((i) => !g.texts.has(i));
  for (let i = 0; i < ids.length; i += 400) {
    const r = await call("texts", { bid: g.id, ids: ids.slice(i, i + 400) });
    if (r.error) throw Error(g.title + ": " + r.error);
    for (const item of r.items) g.texts.set(item.id, item);
    g.credit = r.credit;
    g.locked = r.locked;
  }
  return g.texts;
}
function isHeading(v, i) {
  const t = v.lines[i];
  if (v.kind === "S")
    return (
      v.seifs?.[i] == null &&
      i < 3 &&
      v.seifs?.some((n) => n != null) &&
      /^(סימן|הלכות|שולחן ערוך) /.test(t)
    );
  return (
    i === 0 &&
    v.lines.length > 1 &&
    t.length < 40 &&
    /^(סימן|פרק|דף|הלכות) /.test(t)
  );
}
const bareLabel = (s) => (s || "").replace(/["'׳״()[\]]/g, "");
// A local number is the final address component. An earlier component can
// refer to the siman or seif and cannot identify a comment on its own.
function numberedEntry(v, g, entry, i, m) {
  const label = g.texts.get(entry.id)?.label || "";
  if (!label.startsWith(g.title)) return false;
  const parts = fold(label.slice(g.title.length))
    .replace(/[,.:]/g, " ")
    .trim()
    .split(/\s+/)
    .filter((x) => !["סימן", "סעיף", "קטן", "סק", "אות"].includes(x));
  if (parts.length !== 2 && parts.length !== 3) return false;
  const nums = parts.map(refNumber);
  if (nums.some((n) => !n)) return false;
  if (v.siman != null && nums[0] !== v.siman) return false;
  if (parts.length === 3 && v.seifs?.[i] != null && nums[1] !== v.seifs[i])
    return false;
  return nums.at(-1) === m.number;
}
function unplaced(g) {
  return g.chapter ? g.entries.filter((e) => !e.src.length) : [];
}
// Every comment with the line and the letter it stands at.
async function tieComments(v, chosen, lines, joined) {
  const inside = new Set(lines.map((i) => v.ids[i])),
    out = lines.map(() => []),
    r = await call("pins", {
      bid: v.bid,
      ids: [...inside],
      books: chosen.map((c) => c.group.id),
    });
  if (r.error) throw Error(r.error);
  const pins = new Map();
  for (const p of r.pins) {
    const key = [p.lid, p.at, p.book].join();
    pins.set(key, [...(pins.get(key) || []), ...p.ids]);
  }
  out.appendix = [];
  out.uncertain = 0;
  for (const { group: g, slot } of chosen) {
    const texts = await commentTexts(g),
      used = new Set(),
      notes = [];
    if (g.locked) continue;
    const entries = g.entries.filter((e) => e.src.some((s) => inside.has(s))),
      known = new Set(entries.map((e) => e.id)),
      reserved = new Set(
        r.pins.filter((p) => p.book === g.id).flatMap((p) => p.ids),
      );
    lines.forEach((i, row) => {
      const lid = v.ids[i];
      const marks = (v.markers?.[i] || [])
        .filter(
          (m) =>
            !m.cite &&
            !m.seif &&
            !m.note &&
            (m.book != null ? m.book === g.id : sameBook(g, m)),
        )
        .sort((a, b) => a.at - b.at);
      for (const m of marks) {
        let ids = pins.get([lid, m.src ?? m.at, g.id].join()) || [];
        if (!ids.length && m.number && (!m.order || m.order === m.number)) {
          const candidates = entries.filter(
            (e) =>
              !reserved.has(e.id) &&
              e.src.includes(lid) &&
              numberedEntry(v, g, e, i, m),
          );
          if (
            candidates.length === 1 &&
            marks.filter((x) => x.number === m.number).length === 1
          )
            ids = [candidates[0].id];
          else if (candidates.length) out.uncertain++;
        }
        ids = [...new Set(ids)].filter((x) => !used.has(x));
        const missing = ids.filter((x) => !texts.has(x));
        if (missing.length)
          for (const x of missing)
            if (!known.has(x)) {
              known.add(x);
              // Fetch additional pinned rows without changing the live reader's associations.
              notes.extra ??= new Set();
              notes.extra.add(x);
            }
        ids.forEach((x) => used.add(x));
        if (ids.length)
          notes.push({ row, at: m.at, ids, label: m.label, number: m.number });
      }
    });
    if (notes.extra)
      await commentTexts({
        ...g,
        entries: [...notes.extra].map((id) => ({ id })),
        texts,
      });
    const extra = unplaced(g)
      .filter((e) => !used.has(e.id))
      .map((e) => texts.get(e.id))
      .filter(Boolean);
    if (extra.length) out.appendix.push({ title: g.title, items: extra });
    // The rest are placed by their opening words, or else at the line's start.
    const last = new Map();
    for (const e of entries) {
      if (used.has(e.id) || !known.has(e.id)) continue;
      const lid = e.src.find((s) => inside.has(s)),
        row = lines.findIndex((i) => v.ids[i] === lid),
        line = v.lines[lines[row]],
        words = openingOf(texts.get(e.id)?.text || "")?.words || [];
      let at = words.length ? findOpening(line, words, last.get(row) || 0) : -1;
      if (at >= 0) last.set(row, at);
      else
        at =
          last.get(row) ?? (/^\([א-ת]{1,4}\)\s*/.exec(line)?.[0].length || 0);
      used.add(e.id);
      notes.push({ row, at, ids: [e.id], label: "", number: null });
    }
    notes.sort((a, b) => a.row - b.row || a.at - b.at || a.ids[0] - b.ids[0]);
    // Roshem counts from one. Where the source counts otherwise, as in a part
    // of a siman, the letters are written out and not left to be counted.
    const marked = notes.some((n) => n.label),
      counted =
        marked && slot !== joined && notes.every((n, i) => n.number === i + 1);
    for (const n of notes) {
      let text = n.ids
        .map((x) => texts.get(x)?.text || "")
        .filter(Boolean)
        .join(" ");
      const own = /^[([]?([א-ת"'׳״]{1,5})[)\]]\s*/.exec(text);
      if (own && n.label && bareLabel(own[1]) === bareLabel(n.label))
        text = text.slice(own[0].length);
      if (text)
        out[n.row].push({ slot, at: n.at, text, label: n.label, counted });
    }
    g.marked = marked ? (counted ? "count" : "write") : "none";
  }
  for (const list of out) list.sort((a, b) => a.at - b.at || a.slot - b.slot);
  return out;
}
let pageIds = 0;
const newId = (c) =>
  c + "iyun" + Date.now().toString(36) + (++pageIds).toString(36);
function run(text, marks) {
  const t = visibleText(text).replace(/\s+/g, " ");
  if (!t) return [];
  return [
    {
      type: "text",
      text: t,
      ...(marks ? { marks: marks.map((type) => ({ type })) } : {}),
    },
  ];
}
function wrote(slot, label) {
  const x = label.replace(/^([א-ת])[׳']$/, "$1");
  if (!/^[א-ת]/.test(x)) return x;
  return [`(${x})`, `[${x}]`, x, `${x}׳`.replace("׳׳", "׳")][slot];
}
async function ktavOf(v, want) {
  const { plan: planName, chosen, lines, notes, rashi, paper } = want,
    plan = PLANS[planName],
    // Face to face, a line stands against all of its comments as one piece.
    joined = planName === "parallel" ? 0 : -1,
    tied = await tieComments(v, chosen, lines, joined),
    title = (v.sourceLabel || v.label).replace(/ · /g, ", "),
    heading = (level, text) => ({
      type: "heading",
      attrs: { id: newId("b"), level, deco: "plain", numbered: false },
      content: run(text),
    }),
    content = [heading(2, title)];
  let count = 0,
    mine = 0;
  lines.forEach((i, row) => {
    const line = v.lines[i],
      put = [...tied[row]];
    if (notes)
      for (const [, n] of Object.entries(prefs.notes)) {
        if (n.on || noteLine(v, n) !== i || !n.text) continue;
        const lead = letters(line.slice(0, v.lead?.[v.ids[i]] || 0)).length;
        const found = n.first
          ? settle(
              { from: n.from, to: n.to, text: n.first },
              letters(line).slice(lead),
            )
          : -1;
        const from = found < 0 ? -1 : found + lead;
        put.push({
          slot: 4,
          at: from < 0 ? line.length : spot(line, from + n.first.length, true),
          text: n.text,
          label: "",
        });
        mine++;
      }
    put.sort((a, b) => a.at - b.at || a.slot - b.slot);
    if (isHeading(v, i)) {
      if (i > 0) content.push(heading(3, line));
      return;
    }
    const inner = [],
      last = new Map();
    let at = 0;
    for (const c of put) {
      if (c.at > at) {
        inner.push(...run(line.slice(at, c.at)));
        at = c.at;
      }
      const open = c.slot < 4 ? openingOf(c.text) : null,
        write =
          c.label && !c.counted && c.slot < 4 ? wrote(c.slot, c.label) : "";
      if (write)
        inner.push(...run(write, c.slot === 2 ? ["bold", "sup"] : ["bold"]));
      const said = [
          ...(write ? run(write + " ", ["bold"]) : []),
          ...(open
            ? [
                ...run(open.lead, ["bold"]),
                ...run(c.text.slice(open.lead.length)),
              ]
            : run(c.text)),
        ],
        before = last.get(c.slot);
      count++;
      // Comments on one and the same word go on in one piece. Roshem starts
      // every piece on the page of its word, and many long ones would not fit.
      if (
        before &&
        (c.slot === joined || (before.at === c.at && !before.label && !c.label))
      ) {
        before.content.push(...run(" "), ...said);
        continue;
      }
      inner.push({
        type: "note",
        attrs: {
          id: newId("n"),
          sys: "s" + (c.slot === 4 ? 4 : c.slot === 3 ? 7 : c.slot + 1),
          done: false,
        },
        content: said,
      });
      last.set(c.slot, { at: c.at, label: c.label, content: said });
    }
    inner.push(...run(line.slice(at)));
    content.push({
      type: "paragraph",
      attrs: { id: newId("b") },
      content: inner,
    });
  });
  let extraCount = 0;
  if (want.appendix && lines.length === v.lines.length) {
    for (const a of tied.appendix) {
      content.push(heading(3, a.title + " · קטעים לפי סימן ללא שיוך לשורה"));
      for (const item of a.items) {
        content.push({
          type: "paragraph",
          attrs: { id: newId("b") },
          content: run(item.text),
        });
        extraCount++;
      }
    }
  }
  const credits = [v.credit, ...chosen.map((c) => c.group.credit)].filter(
    Boolean,
  );
  for (const c of new Set(credits))
    content.push({
      type: "paragraph",
      attrs: { id: newId("b") },
      content: run(c),
    });
  const roles = ["main", "ext", "source", "foot", "extra"],
    systems = [0, 1, 2, 4, 3].map((slot, i) => {
      const g = chosen.find((c) => c.slot === slot)?.group,
        fmt =
          slot === 4
            ? "num"
            : !g || g.marked === "count"
              ? slotMarks[slot]
              : "none";
      return {
        id: slot === 3 ? "s7" : slot === 4 ? "s4" : "s" + (slot + 1),
        name:
          slot === 4 ? "ההערות שלי" : g ? shortName(g, v) : plan.slots[slot],
        role: roles[i],
        key: "Mod-" + (slot === 3 ? 7 : slot === 4 ? 4 : slot + 1),
        markFmt: fmt,
        labelFmt: fmt,
        raise: slot === 2 || slot === 4,
        markSize: slot === 2 || slot === 4 ? 0.7 : 0.8,
        color: slot === 4 ? "#6a3d8f" : slotColours[slot],
        open: "",
        close: "",
      };
    });
  const sections = [0, 1, 2, 3, 4].map((slot) => {
    const g = chosen.find((c) => c.slot === slot)?.group;
    return {
      id: "x" + (slot + 1),
      title: slot === 4 ? "הערות" : g ? shortName(g, v) : plan.slots[slot],
      systems: [slot === 3 ? "s7" : slot === 4 ? "s4" : "s" + (slot + 1)],
      position: slot === 4 ? (joined < 0 ? "bottom" : "end") : plan.at[slot],
      columns: slot === 4 ? 1 : plan.columns[slot],
      widthFrac: 1,
      sideBySide: false,
      runIn: true,
      fontSize: slot === 4 ? 9.5 : plan.size[slot],
      lh: 1.35,
      font: rashi && slot < 4 ? "Noto Rashi Hebrew" : "Frank Ruhl Libre",
      showTitle: planName !== "gemara" && slot < 4,
      rule: true,
      labelBold: true,
      lead: "none",
      leadN: 2,
      contMark: true,
    };
  });
  const size =
    paper === "book"
      ? {
          size: "ספר 17×24",
          w: 170,
          h: 240,
          top: 16,
          bottom: 16,
          inner: 18,
          outer: 14,
        }
      : {
          size: "A4",
          w: 210,
          h: 297,
          top: 20,
          bottom: 20,
          inner: 22,
          outer: 18,
        };
  const now = new Date().toISOString();
  return {
    count: count - mine + extraCount,
    extraCount,
    uncertain: tied.uncertain,
    mine,
    title,
    text: JSON.stringify({
      format: "ktav-yad",
      version: 1,
      generator: "עיון " + VERSION,
      docId: newId("d"),
      saved: now,
      meta: {
        title,
        created: now,
        systems,
        layout: {
          template: planName,
          // A stretched page with side columns runs over its own number.
          ...(plan.at[0] === "inner" ? { fillPage: false } : {}),
          page: {
            ...size,
            mirror: true,
            header: true,
            headerText: "auto",
            pageNum: "bottom-center",
            pageNumFmt: "heb",
            firstPage: 1,
            headerRule: true,
          },
          body: { columns: 1, sideWidth: plan.side, sideGap: 5, expand: true },
          sections,
        },
      },
      doc: { type: "doc", content },
      orphans: [],
    }),
  };
}
// Which commentators to offer first in each place.
function firstChoice(v, plan) {
  const list = sorted(v),
    good = list.filter((g) => g.preferred || layout(v).order.includes(g.title)),
    find = (re, from = list) =>
      from.find((g) => re.test(g.collective || g.turName || g.title));
  if (plan === "mb" && find(/^משנה ברורה/))
    return [find(/^משנה ברורה/), find(/^ביאור הלכה/), find(/^שער הציון/)];
  const low = /באר הגולה|ביאור הגר|דרכי משה|עין משפט|תרגום/,
    high = (good.length ? good : list).filter((g) => !low.test(g.title));
  return [high[0], high[1], find(low, good.length ? good : list)];
}
async function pageForm() {
  const v = current();
  if (!v) {
    notice("יש לפתוח מקור תחילה");
    return;
  }
  if (v.locked) {
    notice("בעלי הזכויות הגבילו את ההעתקה מהספר הזה");
    return;
  }
  modal("דף מעוצב לרושם", true);
  const alive = guard(),
    status = node("small", "איתור מפרשים מקושרים…"),
    plans = node("div", "", "plans"),
    slots = node("div", "", "slots"),
    more = node("div", "", "span2"),
    row = node("div", "", "row");
  plans.setAttribute("role", "radiogroup");
  plans.setAttribute("aria-label", "תבנית הדף");
  panel.append(
    node(
      "small",
      "המקור עם המפרשים סביבו, כל דיבור במקומו. את צורת הדף מסדר רושם, ושם אפשר לערוך אותו ולהפיק ממנו PDF.",
    ),
    plans,
    slots,
    more,
    status,
    row,
  );
  try {
    await groups(v);
  } catch (e) {
    if (alive()) status.textContent = e.message;
    return;
  }
  if (!alive()) return;
  if (!v.groups.length) {
    status.textContent = "אין מפרשים מקושרים לקטע הזה.";
    return;
  }
  const kept = prefs.page;
  kept.slots ??= {};
  let plan = PLANS[kept.plan?.[v.kind]]
    ? kept.plan[v.kind]
    : { S: "sa", U: "sa" }[v.kind] || "gemara";
  const all = sorted(v),
    choose = (key, label, choices, value) => {
      const l = node("label"),
        c = node("select");
      for (const [k, t] of choices) c.add(new Option(t, k));
      c.value = value;
      l.append(node("span", label), c);
      more.append(l);
      c.onchange = () => {
        if (["rashi", "paper"].includes(key)) {
          kept[key] = c.value;
          save();
        }
        measure();
      };
      return c;
    },
    check = (label, on) => {
      const l = node("label"),
        box = node("input");
      box.type = "checkbox";
      box.checked = on;
      l.append(box, label);
      more.append(l);
      return box;
    };
  // The lines of the source, to take only a part of it.
  const body = v.lines.map((t, i) => i).filter((i) => !isHeading(v, i)),
    names = body.map((i) => [
      String(i),
      (unitOf(v, i) || "קטע " + (i + 1)) +
        (unitOf(v, i) ? "" : ": " + letters(v.lines[i]).slice(0, 24) + "…"),
    ]);
  if (!body.length) {
    status.textContent = "אין שורות טקסט לייצוא בקטע הזה.";
    return;
  }
  let picks = [];
  const drawPlans = () => {
    plans.replaceChildren(
      ...Object.entries(PLANS).map(([key, p]) => {
        const b = button("", () => {
          plan = key;
          (kept.plan ??= {})[v.kind] = key;
          save();
          drawPlans();
          drawSlots();
          measure();
        });
        b.className = "plan";
        b.setAttribute("role", "radio");
        b.setAttribute("aria-checked", String(key === plan));
        b.innerHTML =
          '<svg viewBox="0 0 52 68" fill="currentColor" aria-hidden="true"><path fill-opacity=".12" stroke="currentColor" stroke-opacity=".4" d="M1 1H51V67H1Z"/><path fill-opacity=".55" d="' +
          p.art +
          '"/></svg>';
        b.append(p.name);
        return b;
      }),
    );
  };
  const drawSlots = () => {
    const stored = kept.slots[v.book + "|" + plan],
      first = stored
        ? stored.map((t) => all.find((g) => g.title === t))
        : firstChoice(v, plan);
    slots.replaceChildren();
    picks = PLANS[plan].slots.map((label, i) => {
      const l = node("label"),
        c = node("select"),
        name = node("span", label),
        dot = node("i", "", "dot");
      dot.style.background = slotColours[i];
      name.prepend(dot);
      c.add(new Option("ללא", ""));
      for (const g of all)
        c.add(new Option(g.title + " · " + g.entries.length, g.id));
      c.value = first[i] ? String(first[i].id) : "";
      c.onchange = () => {
        // One commentator stands in one place only.
        for (const other of picks)
          if (other !== c && c.value && other.value === c.value)
            other.value = "";
        kept.slots[v.book + "|" + plan] = picks.map(
          (p) => all.find((g) => String(g.id) === p.value)?.title || "",
        );
        save();
        measure();
      };
      l.append(name, c);
      slots.append(l);
      return c;
    });
  };
  drawPlans();
  drawSlots();
  const from = choose("from", "מ־", names, String(body[0])),
    to = choose("to", "עד", names, String(body.at(-1))),
    rashi = choose(
      "rashi",
      "אותיות המפרשים",
      [
        ["yes", "כתב רש״י"],
        ["no", "מרובעות"],
      ],
      kept.rashi || "yes",
    ),
    paper = choose(
      "paper",
      "גודל הדף",
      [
        ["A4", "A4"],
        ["book", "ספר, 17×24 ס״מ"],
      ],
      kept.paper || "A4",
    ),
    mine = Object.values(prefs.notes).some((n) => !n.on && noteLine(v, n) >= 0)
      ? check("גם ההערות האישיות שלי", false)
      : null;
  const appendix = all.some((g) => unplaced(g).length)
    ? check("בסימן שלם, הוספת קטעים ללא קישור לשורה בסוף הדף", true)
    : null;
  if (appendix) appendix.onchange = () => measure();
  const wanted = () => {
    let a = Number(from.value),
      b = Number(to.value);
    if (a > b) [a, b] = [b, a];
    const whole = a === body[0];
    return {
      plan,
      chosen: picks
        .map((p, slot) => ({
          slot,
          group: all.find((g) => String(g.id) === p.value),
        }))
        .filter((c) => c.group),
      lines: v.lines
        .map((t, i) => i)
        .filter((i) => (isHeading(v, i) ? whole : i >= a && i <= b)),
      appendix: !!appendix?.checked && whole && b === body.at(-1),
      notes: !!mine?.checked,
      rashi: rashi.value === "yes",
      paper: paper.value,
    };
  };
  let turn = 0;
  const measure = async () => {
    const token = ++turn,
      w = wanted();
    make.disabled = !w.chosen.length;
    if (!w.chosen.length) {
      status.textContent = "יש לבחור מפרש אחד לפחות.";
      return;
    }
    status.textContent = "מחשב את אורך הדף…";
    try {
      const inside = new Set(w.lines.map((i) => v.ids[i]));
      let n = w.lines.reduce((s, i) => s + letters(v.lines[i]).length * 1.7, 0),
        shut = [],
        extra = [];
      for (const { group: g } of w.chosen) {
        const texts = await commentTexts(g);
        if (g.locked) shut.push(g.title);
        else {
          const loose = unplaced(g);
          if (loose.length) extra.push(g.title + " (" + loose.length + ")");
          for (const e of g.entries)
            if (
              e.src.some((s) => inside.has(s)) ||
              (w.appendix && !e.src.length && g.chapter)
            )
              n += letters(texts.get(e.id)?.text || "").length;
        }
      }
      if (token !== turn || !alive()) return;
      const pages = Math.max(
        1,
        Math.round(n / (w.paper === "book" ? 3300 : 5600)),
      );
      status.textContent =
        (pages === 1 ? "כעמוד אחד." : "כ־" + pages + " עמודים, לפי הערכה.") +
        (pages > 12 ? " אפשר לקצר בבחירת סעיפים או בפחות מפרשים." : "") +
        (extra.length
          ? (w.appendix
              ? " קטעים שיופיעו בסוף לפי סימן · "
              : " קטעים ללא שיוך לשורה שלא ייכללו · ") + extra.join(", ")
          : "") +
        (shut.length ? " לא ייכללו, בגלל הגבלת העתקה: " + shut.join(", ") : "");
    } catch (e) {
      if (token === turn && alive()) status.textContent = e.message;
    }
  };
  const make = button("יצירת הדף", async () => {
    make.disabled = true;
    turn++;
    status.textContent = "מסדר את המפרשים במקומם…";
    try {
      const doc = await ktavOf(v, wanted());
      if (!alive()) return;
      if (!doc.count) {
        status.textContent = "למפרשים שנבחרו אין פירושים בקטע הזה.";
        make.disabled = false;
        return;
      }
      if (
        doc.uncertain &&
        !confirm(
          "נמצאו " +
            doc.uncertain +
            " ציונים ללא התאמה יחידה. הקטעים נשמרים לפי השורה או דיבור המתחיל. להמשיך?",
        )
      ) {
        make.disabled = false;
        status.textContent = "הייצוא בוטל";
        return;
      }
      const r = await call("ktav", {
        text: doc.text,
        name: doc.title.replace(/[\\/:*?"<>|]+/g, " ").trim() + ".ktav",
      });
      if (!alive()) return;
      status.textContent = r.error
        ? "השמירה נכשלה. " + r.error
        : r.saved
          ? `נשמרו ${doc.count} קטעים, מהם ${doc.extraCount} בסוף לפי סימן · ${r.saved}`
          : "";
      if (r.saved && !(r.programs || []).length)
        status.append(
          node(
            "small",
            "רושם אינו מותקן במחשב הזה. הקובץ ייפתח במחשב שיש בו רושם.",
          ),
        );
      openers(status, r);
    } catch (e) {
      if (alive()) status.textContent = e.message;
    }
    make.disabled = false;
  });
  make.className = "primary";
  row.append(make);
  measure();
}
