// One press takes the points away, and the next brings back what was shown.
function togglePoints() {
  if (prefs.marks !== "plain") {
    prefs.unpointed = prefs.marks;
    setMarks("plain");
  } else setMarks(markLabels[prefs.unpointed] ? prefs.unpointed : "source");
}
function setMarks(mode) {
  prefs.marks = mode;
  apply();
  repaint();
  save();
}
const pointItems = () =>
  Object.entries(markLabels).map(([key, label]) => [
    (prefs.marks === key ? "✓ " : "") + label,
    () => setMarks(key),
  ]);
dropdown("points", pointItems);
click("findComment", () => {
  let field = id("filterComments");
  field.hidden = !field.hidden;
  if (!field.hidden) {
    field.focus();
    field.select();
  } else {
    field.value = "";
    if (current()?.groups) drawGlosses(current());
  }
});
// Re-render from the untouched strings, keeping the first visible paragraph
// at the same position even when diacritics change line breaks.
async function repaint() {
  reading.snapshot();
  let v = current();
  if (!v) return;
  const top = $("nav").getBoundingClientRect().bottom;
  let first = Array.from($("section").children).find(
    (p) => p.getBoundingClientRect().bottom > top,
  );
  const anchor = first?.getBoundingClientRect().top,
    idx = first?.dataset.idx,
    pairY = id("pairBody").scrollTop;
  const oldMatch = at;
  renderText(id("needle").value);
  if (matches.length && oldMatch > 0) jump(oldMatch);
  if (v.expanded && v.groups) {
    const scopeLabel = id("scope").querySelector("small");
    if (scopeLabel && v.line != null)
      scopeLabel.textContent =
        "לפי שורה " +
        (v.line + 1) +
        " · " +
        visibleText(v.lines[v.line]).slice(0, 44);
    await drawGlosses(v);
    if (current() !== v) return;
    // Each visible commentary restores its own place.
  }
  if (v.pairMode) {
    paintPair(v);
    if (v.pairMode === "cross") {
      drawStudy(v);
      drawStudy(v.cross);
    }
    id("pairBody").scrollTop = pairY;
    reading.bases(v);
  }
  if (idx !== undefined && !matches.length && $("section").children[idx])
    window.scrollBy(
      0,
      $("section").children[idx].getBoundingClientRect().top - anchor,
    );
}

// The lookup field lives in the persistent header while reading.
const markerLabels = {
  native: "ציונים",
  linked: "ציונים וקישורים",
  off: "ללא ציונים",
};
function resizeReader() {
  let root = document.body.style;
  root.setProperty("--headH", $("header").offsetHeight + "px");
  root.setProperty("--navH", $("nav").offsetHeight + "px");
  root.setProperty("--findH", id("finder").offsetHeight + "px");
}
let resizeFrame = 0;
function scheduleReader() {
  if (resizeFrame) return;
  resizeFrame = requestAnimationFrame(() => {
    resizeFrame = 0;
    resizeReader();
    placeSides();
  });
}
const readerObserver = new ResizeObserver(scheduleReader);
for (let n of [$("header"), $("nav"), id("finder")]) readerObserver.observe(n);
function lookupContext() {
  let v = current();
  if (!v) return {};
  return {
    kind: v.kind,
    book: v.book,
    siman: v.siman,
    part: v.part,
    directName: v.direct?.name || v.direct?.label.split(" ·")[0],
  };
}
q.addEventListener("focus", () => {
  if (q.value === current()?.q) q.select();
});
function setMarkers(mode) {
  prefs.markers = mode;
  apply();
  repaint();
  save();
  if (
    mode === "native" &&
    current() &&
    !current().markers?.some((a) => a.length) &&
    !current().pairMode
  )
    notice("אין ציונים בתוך המקור הזה. אפשר לבחור ציונים וקישורים");
}
const markerItems = () => [
  ["מקרא הציונים: מה שייך למי", legend],
  ...Object.entries({
    native: "ציונים בתוך הטקסט",
    linked: "גם קישורים בסוף השורה",
    off: "הסתרת הציונים",
  }).map(([key, label]) => [
    (prefs.markers === key ? "✓ " : "") + label,
    () => setMarkers(key),
  ]),
  ...[
    ["names", "שם המפרש ליד הציון"],
    ["cites", "מראי מקומות לחיצים"],
  ].map(([key, label]) => [
    (prefs[key] ? "✓ " : "") + label,
    () => {
      prefs[key] = !prefs[key];
      repaint();
      save();
    },
  ]),
  [(markedOpenings() ? "✓ " : "") + "קו כחול מתחת למילים שיש עליהן פירוש", toggleOpenings],
];
// The blue lines under the opening words of the comments (setting openingMarks).
function toggleOpenings() {
  setOption(option("openingMarks"), !markedOpenings());
}
dropdown("markers", markerItems);
function paintPair(v) {
  const body = id("pairBody"),
    cross = v.pairMode === "cross";
  body.replaceChildren();
  body.classList.toggle("commentary", !cross);
  const items = cross
    ? v.cross.lines.map((text, i) => ({
        text,
        id: v.cross.ids[i],
        markers: v.cross.markers?.[i],
      }))
    : v.direct.items;
  for (let item of items) {
    let p = node("p", visibleText(item.text));
    const add = () =>
      addAnchors(
        p,
        item.text,
        item.markers,
        cross ? v.cross.bid : v.direct.bid,
        item.id,
      );
    // Beside the source stands a commentary. In the comparison it is a source.
    if (!cross && v.direct.beside) withOpening(p, item, add);
    else add();
    if (!cross && v.direct.beside) besideItem(v, item, p);
    body.append(p);
  }
  if (prefs.markers === "linked")
    appendLineLinks(
      cross ? v.cross : { bid: v.direct.bid, ids: items.map((i) => i.id) },
      body,
      v,
    );
}
function canonical(s) {
  return fold(s || "").replace(/[^א-תa-z0-9]/g, "");
}
// Every commentator has a colour and a shape of its own. Those that are not
// in the table get a free pair, and keep it as long as the program is open.
const looks = new Map(),
  shapes = "plain square round curly box line pill angle dots double".split(
    " ",
  );
function nameOf(m) {
  return m.name || m.who || "";
}
function look(name) {
  if (!looks.has(name)) {
    let n = 0;
    for (let c of name) n = (n * 31 + c.charCodeAt(0)) % 90;
    const taken = new Set(
      [...looks.values()].filter((l) => l.auto).map((l) => l.auto - 1),
    );
    for (let i = 0; i < 90 && taken.has(n); i++) n = (n + 7) % 90;
    looks.set(name, {
      short: name.split(" ").slice(0, 2).join(" "),
      colour: n % 9,
      shape: shapes[Math.floor(n / 9)],
      auto: n + 1,
    });
  }
  return looks.get(name);
}
function dress(b, name, label) {
  const { short, colour, shape } = look(name);
  b.className = "cue c" + colour + " s-" + shape;
  // A single letter needs no geresh to be read as a number here.
  b.dataset.label =
    (prefs.names ? short + " " : "") + label.replace(/^([א-ת])[׳']$/, "$1");
}
function hides(m) {
  if (m.seif) return false;
  if (m.cite) return !prefs.cites;
  if (prefs.markers === "off") return true;
  return !m.note && prefs.hidden.includes(nameOf(m));
}
// Which commentators are marked in what is now on the screen.
function present() {
  const v = current(),
    count = new Map();
  if (!v) return count;
  const lists = [
    ...(v.markers || []),
    ...(v.pairMode === "cross" ? v.cross?.markers || [] : []),
    ...(v.pairMode === "direct" ? v.direct.items.map((i) => i.markers) : []),
    // The commentaries count once they have been read again.
    ...(v.expanded && v.groups ? selected(v) : [])
      .filter((g) => showing(v, g))
      .flatMap((g) => [...(g.texts?.values() || [])].map((i) => i.markers)),
  ];
  for (let m of lists.flat())
    if (m && !m.seif && !m.cite && !m.note)
      count.set(nameOf(m), (count.get(nameOf(m)) || 0) + 1);
  return count;
}
function legend() {
  const panel = host("legend", "מקרא הציונים");
  const count = [...present()].sort((a, b) => b[1] - a[1]);
  if (!count.length) {
    panel.append(node("p", "אין ציוני מפרשים בקטע שמוצג כעת."));
    return;
  }
  const change = (names, on) => {
    prefs.hidden = prefs.hidden.filter((n) => !names.includes(n));
    if (!on) prefs.hidden.push(...names);
    if (on && prefs.markers === "off") {
      prefs.markers = "native";
      apply();
    }
    repaint();
    save();
  };
  const rows = node("div", "", "legend"),
    tools = node("div", "", "row");
  const draw = () => {
    rows.replaceChildren();
    for (let [name, n] of count) {
      let row = node("label"),
        box = node("input"),
        mark = node("span");
      box.type = "checkbox";
      box.checked = prefs.markers !== "off" && !prefs.hidden.includes(name);
      box.onchange = () => {
        // Turning one on from a clean page brings back only that one.
        if (prefs.markers === "off")
          prefs.hidden = [
            ...new Set([...prefs.hidden, ...count.map((c) => c[0])]),
          ];
        change([name], box.checked);
        draw();
      };
      dress(mark, name, "א");
      row.append(
        box,
        mark,
        node("span", name, "grow"),
        node("small", String(n)),
      );
      rows.append(row);
    }
  };
  const all = count.map((c) => c[0]);
  tools.append(
    button("הצגת כולם", () => {
      change(all, true);
      draw();
    }),
    button("הסתרת כולם", () => {
      change(all, false);
      draw();
    }),
    button("שם ליד הציון", () => {
      prefs.names = !prefs.names;
      repaint();
      save();
      draw();
    }),
  );
  panel.append(
    node("small", "אפשר להסתיר מפרש אחד או יותר. הבחירה נשמרת לכל הספרים."),
    tools,
    rows,
  );
  draw();
}
function sameBook(g, m) {
  let names = [g.title, g.collective, shortTitle(g.title)]
    .map(canonical)
    .filter(Boolean);
  return [m.who, m.name].some((n) => n && names.includes(canonical(n)));
}
