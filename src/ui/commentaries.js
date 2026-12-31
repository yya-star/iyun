function layout(v) {
  return (prefs.layouts[v.book] ??= { mode: "side", open: false, order: [] });
}
function resetPane() {
  document.body.classList.remove("comparing");
  document.querySelectorAll(".study").forEach((x) => x.remove());
  id("pairBody").onclick = null;
  $("section").scrollTop = 0;
  id("parallel").hidden = true;
  id("commentPane").hidden = true;
  document.body.classList.remove("side", "withPane");
  id("glosses").replaceChildren();
  id("belowSource")?.replaceChildren();
  id("commentTabs").replaceChildren();
  id("scope").hidden = true;
  id("filterComments").value = "";
  id("filterComments").hidden = true;
  markHits("");
  placeFound();
}
function initPane(v) {
  paintNote();
  id("parallelBtn").title = "השוואת טור ושולחן ערוך עם מפרשים לכל צד";
  id("parallelBtn").hidden = !["S", "U"].includes(v.kind);
  id("parallelBtn").textContent = v.kind === "U" ? "שו״ע" : "טור";
  id("directBtn").hidden = !v.direct;
  if (v.direct)
    id("directBtn").textContent =
      v.direct.name || v.direct.label.split(" ·")[0];
  if (v.pendingPair) v.pairMode = v.pendingPair;
  if (v.pairMode === undefined && v.direct) v.pairMode = "direct";
  if (v.pairMode) {
    showPair(v, v.pairMode);
    return;
  }
  if (v.expanded ?? layout(v).open) openPane(v);
}
function splitWidth(v, n) {
  const width = Math.min(60, Math.max(36, Math.round(n)));
  layout(v).width = width;
  id("spread").style.setProperty("--pane", width + "%");
  id("divider").setAttribute("aria-valuenow", width);
}
const divider = id("divider");
divider.onpointerdown = (e) => {
  divider.setPointerCapture(e.pointerId);
  document.body.classList.add("dragging");
};
divider.onpointermove = (e) => {
  if (divider.hasPointerCapture(e.pointerId) && current()) {
    let r = id("spread").getBoundingClientRect();
    splitWidth(current(), (100 * (e.clientX - r.left)) / r.width);
  }
};
divider.onlostpointercapture = () => {
  document.body.classList.remove("dragging");
  save();
};
divider.onkeydown = (e) => {
  if (["ArrowLeft", "ArrowRight"].includes(e.key)) {
    e.preventDefault();
    splitWidth(
      current(),
      layout(current()).width + (e.key === "ArrowLeft" ? -2 : 2),
    );
    save();
  }
};
divider.ondblclick = () => {
  splitWidth(current(), 46);
  save();
};
function positionPane(v) {
  splitWidth(v, layout(v).width || 46);
  document.body.classList.add("withPane");
  // Two columns always stand side by side.
  document.body.classList.toggle("side", columnsOn() || layout(v).mode === "side");
  id("mode").textContent = layout(v).mode === "side" ? "⇩" : "⇄";
  id("mode").title =
    layout(v).mode === "side" ? "הצגה מתחת למקור" : "הצגה לצד המקור";
  placeFound();
}
function closePane() {
  reading.snapshot();
  remember();
  let v = current();
  v.expanded = false;
  layout(v).open = false;
  v.line = null;
  save();
  resetPane();
  paintSource();
  // Nothing is shown, so nothing is marked in the source either.
  linkOpenings(v, []);
}
function togglePane() {
  if (current()?.pairMode === "cross") {
    toggleStudy(current());
    return;
  }
  // The results of the search stood over the commentaries.
  if (closeFound() && (current().expanded || current().pairMode)) return;
  if (!id("commentPane").hidden) {
    closePane();
    return;
  }
  let v = current();
  openPane(v);
  if (innerWidth < 850 || layout(v).mode === "below")
    id("commentPane").scrollIntoView({ block: "start" });
}
function arrange(mode) {
  let v = current();
  layout(v).mode = mode;
  save();
  openPane(v);
  if (mode === "below") id("commentPane").scrollIntoView({ block: "nearest" });
}
click("hidePane", closePane);
click("mode", () =>
  arrange(layout(current()).mode === "side" ? "below" : "side"),
);
const commentItems = () =>
  current()?.pairMode === "cross"
    ? [
        [
          "מפרשי הטור",
          () =>
            toggleStudy(current().kind === "U" ? current() : current().cross),
        ],
        [
          "מפרשי השולחן ערוך",
          () =>
            toggleStudy(current().kind === "S" ? current() : current().cross),
        ],
        ["יציאה מההשוואה ופתיחת מפרשים", () => openPane(current())],
      ]
    : [
        [
          id("commentPane").hidden ? "פתיחת מפרשים" : "הסתרת מפרשים",
          togglePane,
          "F7",
        ],
        ["בחירת מפרשים וסדר", choose],
        ["עין משפט, מסורת הש״ס והפניות", openRelated, "Ctrl+E"],
        ...(innerWidth >= 850 ? [["לצד המקור", () => arrange("side")]] : []),
        ["מתחת למקור", () => arrange("below")],
        [
          "כל הפירושים שנבחרו",
          async () => {
            let v = current();
            v.which = "all";
            await openPane(v);
          },
        ],
        [
          "איפוס תצוגה לספר זה",
          () => {
            let v = current();
            delete prefs.layouts[v.book];
            v.which = null;
            v.line = null;
            save();
            openPane(v);
          },
        ],
      ];
const syncItems = () => [
  [
    prefs.autoFollow ? "השהיית סנכרון הגלילה" : "הפעלת סנכרון הגלילה",
    () => {
      prefs.autoFollow = !prefs.autoFollow;
      reading.update();
      save();
    },
  ],
  ...(prefs.autoFollow ? [["סנכרון עכשיו למקור", reading.update]] : []),
];
dropdown("comments", () => [...commentItems(), ...syncItems()]);
async function groups(v) {
  if (!v.links)
    v.links = call("links", {
      ids: v.ids,
      bid: v.bid,
      tur: v.kind === "U" ? v.book : null,
      siman: v.siman,
    });
  let res = await v.links;
  if (res.error) {
    v.links = null;
    throw Error(res.error);
  }
  if (res.warning && !v.warnedLinks) {
    v.warnedLinks = true;
    notice(res.warning);
  }
  v.groups = res.groups;
  return v.groups;
}
function sorted(v) {
  let order = layout(v).order;
  let rank = (g) => {
    let n = order.indexOf(g.title);
    return n < 0 ? Infinity : n;
  };
  return [...v.groups].sort((a, b) => rank(a) - rank(b));
}
function selected(v) {
  let list = sorted(v),
    order = layout(v).order,
    chosen = list.filter((g) => order.includes(g.title));
  if (!order.length) return list;
  return chosen;
}
async function choose() {
  let v = current();
  modal("בחירת מפרשים");
  panel.textContent = "איתור קישורים…";
  try {
    await groups(v);
  } catch (e) {
    panel.textContent = e.message;
    return;
  }
  if (
    v !== current() ||
    !dialog.open ||
    id("title").textContent !== "בחירת מפרשים"
  )
    return;
  if (!v.groups.length) {
    panel.textContent = "לא נמצאו פירושים מקושרים בקטע זה.";
    return;
  }
  let list = sorted(v),
    order = layout(v).order;
  let chosen = new Set(order.length ? order : list.map((g) => g.title)),
    below = new Set(layout(v).below || []);
  let filter = node("input");
  filter.placeholder = "סינון לפי שם מפרש";
  let rows = node("div"),
    tools = node("div", "", "row");
  function draw() {
    rows.replaceChildren();
    list.forEach((g, i) => {
      if (!fold(g.title).includes(fold(filter.value))) return;
      let r = node("div", "", "row"),
        label = node("label"),
        c = node("input");
      c.type = "checkbox";
      c.checked = chosen.has(g.title);
      c.onchange = () =>
        c.checked ? chosen.add(g.title) : chosen.delete(g.title);
      label.append(c, g.title + " (" + g.entries.length + ")");
      label.className = "grow";
      function move(d) {
        [list[i], list[i + d]] = [list[i + d], list[i]];
        draw();
      }
      let up = button("↑", () => move(-1), null, "הזזה למעלה"),
        down = button("↓", () => move(1), null, "הזזה למטה");
      // While only some are listed, the one beside may be hidden.
      const sifted = !!filter.value.trim();
      up.disabled = sifted || i === 0;
      down.disabled = sifted || i === list.length - 1;
      if (sifted) up.title = down.title = "אפשר להזיז כשהסינון ריק";
      // Where the commentator stands: in the pane, or under the source.
      const place = node("select");
      place.setAttribute("aria-label", "מקום ההופעה של " + g.title);
      place.className = "commentPlace";
      for (const [value, text] of [["pane", "בחלונית"], ["below", "מתחת למקור"]]) {
        const o = node("option", text);
        o.value = value;
        place.append(o);
      }
      place.value = below.has(g.title) ? "below" : "pane";
      place.onchange = () =>
        place.value === "below" ? below.add(g.title) : below.delete(g.title);
      r.append(label, place, up, down);
      rows.append(r);
    });
  }
  filter.oninput = draw;
  let commit = button("הצגה", () => {
    let names = list.map((g) => g.title).filter((t) => chosen.has(t));
    if (!names.length) {
      help.textContent = "בחר לפחות מפרש אחד או לחץ על כל המפרשים.";
      return;
    }
    let l = layout(v);
    l.order = names.concat(
      order.filter((t) => !list.some((g) => g.title === t)),
    );
    l.which = names[0];
    l.below = [...below];
    v.which = null;
    v.line = null;
    save();
    dialog.close();
    openPane(v);
  });
  let help = node(
    "small",
    "הסדר והבחירה יישמרו לספר זה. בעזרת החצים אפשר לשנות את הסדר.",
  );
  commit.className = "primary";
  tools.append(
    button("כל המפרשים", () => {
      layout(v).order = [];
      layout(v).which = null;
      v.which = null;
      save();
      dialog.close();
      openPane(v);
    }),
    button("ניקוי בחירה", () => {
      chosen.clear();
      draw();
    }),
    node("span", "", "grow"),
    commit,
  );
  panel.replaceChildren(help, filter, tools, rows);
  draw();
}
click("choose", choose);
let renderToken = 0;
async function openPane(v) {
  if (!v || v !== current()) return;
  reading.snapshot();
  v.pendingPair = null;
  v.pairToken = null;
  if (v.pairMode === "cross") resetPane();
  id("parallel").hidden = true;
  v.pairMode = null;
  let l = layout(v);
  if (!l.open) {
    l.open = true;
    save();
  }
  v.expanded = true;
  id("commentPane").hidden = false;
  positionPane(v);
  if (
    !$("section").dataset.reading ||
    $("section").dataset.reading === "base-cross"
  )
    reading.bases(v);
  id("glosses").textContent = "איתור מפרשים מקושרים…";
  try {
    await groups(v);
  } catch (e) {
    if (v === current()) id("glosses").textContent = e.message;
    return;
  }
  if (v === current() && v.expanded) drawPane(v);
}
function paintSource() {
  let v = current();
  if (!v) return;
  followSides();
  let linked = new Set(
    v.groups ? selected(v).flatMap((g) => g.entries.flatMap((e) => e.src)) : [],
  );
  Array.from($("section").children).forEach((p, i) => {
    p.classList.toggle("linked", !!v.expanded && linked.has(v.ids[i]));
    p.classList.toggle("lineFocus", v.line === i);
    p.classList.toggle("targetLine", !!v.direct?.linked.includes(v.ids[i]));
    p.title = !prefs.clickComments
      ? ""
      : v.expanded
        ? "לחיצה לסינון לפי שורה זו"
        : "לחיצה לפתיחת מפרשים לשורה זו";
  });
}
function selectLine(i) {
  if (!window.getSelection().isCollapsed) return;
  let v = current();
  if (v.pairMode === "cross") {
    studyFilter(v, i);
    return;
  }
  // With the setting off a press only marks the line, for the arrows and for a
  // note. Commentaries that are already open stay as they are.
  if (!prefs.clickComments) {
    if (v.expanded) return;
    v.line = v.line === i ? null : i;
    paintSource();
    return;
  }
  closeFound();
  v.line = v.line === i ? null : i;
  v.which = "all";
  id("filterComments").value = "";
  openPane(v);
  if (layout(v).mode === "below" || innerWidth < 850)
    id("commentPane").scrollIntoView({ block: "start" });
}
function fold(s) {
  return s
    .replace(/[\u0591-\u05bd\u05bf-\u05c7״׳'"]/g, "")
    .toLowerCase()
    .trim();
}
function shortName(g, v) {
  let name = g.title.split(" על ")[0];
  return v.groups.filter((x) => x.title.split(" על ")[0] === name).length === 1
    ? name
    : g.title;
}
function chooseTab(v, g) {
  v.which = g?.id ?? "all";
  v.more = [];
  layout(v).which = g?.title ?? "*";
  layout(v).more = [];
  save();
  drawPane(v);
}
// Several commentators at once: a commentator joins those shown, or leaves
// them, as Shach and Taz together.
function addTab(v, g) {
  if (v.which === "all" || v.which == null) return chooseTab(v, g);
  let all = [v.which, ...(v.more || [])];
  all = all.includes(g.id) ? all.filter((x) => x !== g.id) : [...all, g.id];
  if (!all.length) return chooseTab(v, null);
  v.which = all[0];
  v.more = all.slice(1);
  const title = (id) => v.groups.find((x) => x.id === id)?.title;
  layout(v).which = title(v.which);
  layout(v).more = v.more.map(title);
  save();
  drawPane(v);
}
// Whether a commentator is shown now: all of them, the chosen one, or one of
// those added to it.
function showing(v, g) {
  return v.which === "all" || g.id === v.which || !!v.more?.includes(g.id);
}
function drawPane(v) {
  let list = selected(v),
    l = layout(v),
    bar = id("commentTabs"),
    scope = id("scope");
  bar.replaceChildren();
  scope.replaceChildren();
  scope.hidden = v.line == null;
  if (!scope.hidden)
    scope.append(
      node(
        "small",
        "לפי שורה " +
          (v.line + 1) +
          " · " +
          visibleText(v.lines[v.line]).slice(0, 44),
      ),
      button(
        "כל הקטע",
        () => {
          v.line = null;
          drawPane(v);
        },
        "x",
      ),
    );
  if (v.which == null)
    v.which =
      l.which === "*"
        ? "all"
        : (list.find((g) => g.title === l.which) || list[0])?.id;
  if (v.which !== "all" && !list.some((g) => g.id === v.which))
    v.which = list[0]?.id;
  if (v.more == null)
    v.more = (l.more || [])
      .map((t) => list.find((g) => g.title === t)?.id)
      .filter((x) => x != null && x !== v.which);
  v.more = v.which === "all" ? [] : v.more.filter((x) => list.some((g) => g.id === x));
  if (list.length) {
    let all = button("הכול", () => chooseTab(v, null));
    if (v.which === "all") all.className = "chosen";
    bar.append(all);
    const here = (g) =>
      g.entries.filter((e) => v.line == null || e.src.includes(v.ids[v.line])).length;
    // A commentator with nothing on this place goes to the end, or is not shown
    // (setting emptyComments). A chosen one always stays.
    const mine = (g) => g.id === v.which || v.more?.includes(g.id),
      order =
        prefs.emptyComments === "keep"
          ? list
          : [...list.filter((g) => here(g)), ...list.filter((g) => !here(g) && (prefs.emptyComments !== "hide" || mine(g)))];
    for (let g of order) {
      let count = here(g);
      let b = button(
        shortName(g, v) + " · " + count,
        (e) => (e?.ctrlKey || prefs.multiComments ? addTab(v, g) : chooseTab(v, g)),
        null,
        g.title + " · Ctrl+לחיצה מוסיפה אותו לנבחרים",
      );
      if (g.id === v.which || v.more?.includes(g.id)) b.className = "chosen";
      if (!count) b.classList.add("emptyHere");
      bar.append(b);
    }
    let target = bar.querySelector(".chosen");
    if (target) {
      let box = target.getBoundingClientRect(),
        r = bar.getBoundingClientRect();
      if (box.left < r.left || box.right > r.right)
        bar.scrollLeft += box.left - r.left;
    }
  }
  paintSource();
  drawGlosses(v);
}
async function drawGlosses(v) {
  reading.snapshot(id("glosses"));
  remember();
  let token = ++renderToken,
    box = id("glosses"),
    filter = fold(id("filterComments").value);
  let valid = () => v === current() && v.expanded && token === renderToken;
  let list = selected(v).filter((g) => showing(v, g));
  // Commentators chosen to stand under the source are drawn there.
  const below = new Set(layout(v).below || []),
    under = document.createDocumentFragment();
  if (!list.length) {
    linkOpenings(v, []);
    box.textContent = v.groups.length
      ? "המפרשים שבחרת אינם מקושרים לקטע הזה. אפשר לשנות את הבחירה."
      : "לא נמצאו פירושים מקושרים לקטע הזה במאגר.";
    markHits(filter);
    return;
  }
  box.textContent = "טוען פירושים…";
  let shown = 0,
    missing = 0,
    cards = [];
  let frag = document.createDocumentFragment();
  for (let g of list) {
    let entries = g.entries.filter(
      (e) => v.line == null || e.src.includes(v.ids[v.line]),
    );
    if (!entries.length) continue;
    g.texts ??= new Map();
    let ids = entries.filter((e) => !g.texts.has(e.id)).map((e) => e.id);
    if (ids.length) {
      let r = await call("texts", { bid: g.id, ids });
      if (!valid()) return;
      if (r.error) {
        box.textContent = r.error;
        return;
      }
      for (let item of r.items) g.texts.set(item.id, item);
      g.credit = r.credit;
      g.locked = r.locked;
    }
    let title = true,
      pane,
      texts;
    for (let e of entries) {
      let item = g.texts.get(e.id);
      if (!item) {
        missing++;
        continue;
      }
      if (
        filter &&
        !fold(item.text + " " + (item.label || "") + " " + g.title).includes(
          filter,
        )
      )
        continue;
      if (title && below.has(g.title)) {
        pane = node("div", "", "belowGroup");
        texts = [];
        pane.append(node("h4", visibleText(g.title)), ...headCopy(g, texts), openAsMain(g, e.id));
        under.append(pane);
        // One heading for all the comments of the commentator, as in the pane.
        title = false;
      } else if (title) {
        const h = node("h4", visibleText(g.title));
        pane = reading.group(
          frag,
          g,
          $("section"),
          h,
          filter ? false : (v.ids[v.line] ?? null),
        );
        texts = [];
        h.after(...headCopy(g, texts), openAsMain(g, e.id));
        if (g.credit) pane.append(node("small", g.credit, "credit"));
        title = false;
      }
      let card = node("div", "", "gloss"),
        line = node("div", "", "row");
      let refs = e.src
        .map((s) => v.ids.indexOf(s))
        .filter((i) => i >= 0)
        .sort((a, b) => a - b);
      let heading = visibleText(item.label || g.title);
      let brief = heading.startsWith(visibleText(g.title))
        ? heading.slice(visibleText(g.title).length).replace(/^[ ,·]+/, "")
        : heading;
      line.title = heading;
      card.dataset.refs = refs.join(" ");
      card.onpointerenter = () => highlight("source", refs);
      card.onpointerleave = clearHighlight;
      line.append(
        node("small", brief, "grow"),
        button(
          "",
          () => copyText(heading + "\n" + item.text, g.locked),
          "copy",
          "העתקת הפירוש",
        ),
      );
      texts.push({ text: heading + "\n" + item.text, own: line.lastChild });
      let links = node("div", "", "refs");
      for (let i of refs)
        links.append(
          button(
            "↗ שורה " + (i + 1),
            () => {
              let p = $("section").children[i];
              p.scrollIntoView({ block: "center" });
              p.classList.add("flash");
              setTimeout(() => p.classList.remove("flash"), 2400);
            },
            null,
            visibleText(v.lines[i]).slice(0, 120),
          ),
        );
      const para = node("p", visibleText(item.text));
      para.classList.toggle("locked", !!g.locked);
      // The opening words may stand out, here and in the source (columns.js).
      const opening = (boldOpenings() || markedOpenings()) && commentOpening(item, para.textContent);
      addAnchors(para, item.text, item.markers, g.id, item.id);
      if (opening) {
        if (boldOpenings()) markOpening(para, opening.end, opening.dash);
        cards.push({ place: e.id, refs, opening: visibleText(item.text).slice(0, opening.end) });
      }
      card.append(line, para, links);
      card.dataset.place = e.id;
      card.readRefs = e.src;
      pane.append(card);
      shown++;
    }
  }
  if (!valid()) return;
  for (const done of frag.querySelectorAll(".headCopy")) done.settle();
  for (const done of under.querySelectorAll(".headCopy")) done.settle();
  if (missing) frag.append(node("small", "שורות חסרות במאגר: " + missing));
  if (!shown && !missing)
    frag.append(
      node(
        "small",
        filter
          ? "לא נמצאו תוצאות בפירושים שנבחרו."
          : "אין פירוש מקושר לשורה זו בבחירה הנוכחית.",
      ),
    );
  box.replaceChildren(frag);
  belowSource().replaceChildren(under);
  linkOpenings(v, cards);
  columnsHead(v);
  markHits(filter);
  reading.finish(box, $("section"), filter || v.line != null);
  if (wantedComment != null) {
    goToComment(wantedComment);
    wantedComment = null;
  }
}
id("filterComments").oninput = () => {
  let v = current();
  if (v?.groups) drawGlosses(v);
};
// What was looked for in the comments is marked in them, and there is a way
// from each place to the next: the arrows, Enter and Shift+Enter.
let hits = [],
  hitAt = 0,
  hitWords = "",
  // Whether the present place was already brought into view.
  hitSeen = false,
  hitMarks = null;
const hitBar = node("div", "", "hitBar"),
  hitBack = button("", () => stepHit(-1), "right", "התוצאה הקודמת (Shift+Enter)"),
  hitCount = node("span"),
  hitOn = button("", () => stepHit(1), "left", "התוצאה הבאה (Enter)");
hitCount.setAttribute("role", "status");
hitBar.append(hitBack, hitCount, hitOn);
hitBar.hidden = true;
id("filterComments").after(hitBar);
function markHits(filter) {
  hits = [];
  if (filter !== hitWords) hitAt = 0;
  hitWords = filter;
  hitSeen = false;
  if (filter)
    for (const p of document.querySelectorAll(":is(#glosses, #belowSource) .gloss > p")) {
      // As the filter reads the text, and where each of its letters stands. The
      // places are gathered once for the whole comment, which may be long.
      const spots = [];
      let text = "";
      for (const { n } of bodyNodes(p))
        for (let k = 0; k < n.length; k++) {
          const letter = letters(n.data[k]);
          if (!letter) continue;
          for (const c of /\s/.test(letter) ? " " : fold(letter)) {
            spots.push([n, k]);
            text += c;
          }
        }
      for (let i = text.indexOf(filter); i >= 0; i = text.indexOf(filter, i + filter.length)) {
        const range = document.createRange(),
          [last, at] = spots[i + filter.length - 1];
        let end = at + 1;
        // The vowels of the last letter belong to it.
        while (end < last.length && !letters(last.data[end])) end++;
        range.setStart(...spots[i]);
        range.setEnd(last, end);
        hits.push({ p, range });
      }
    }
  hitAt = Math.max(0, Math.min(hitAt, hits.length - 1));
  countHits();
  if (!window.Highlight || !CSS.highlights) return;
  hitMarks = { all: new Highlight(), here: new Highlight() };
  hits.forEach((h, i) => hitMarks[i === hitAt ? "here" : "all"].add(h.range));
  // Over the other marks, and the present one over them all.
  hitMarks.all.priority = 5;
  hitMarks.here.priority = 6;
  CSS.highlights.set("hit", hitMarks.all);
  CSS.highlights.set("hitHere", hitMarks.here);
}
function countHits() {
  hitBar.hidden = !hitWords;
  hitBack.disabled = hitOn.disabled = !hits.length;
  hitCount.textContent = hits.length ? "תוצאה " + (hitAt + 1) + " מתוך " + hits.length : "אין תוצאות בלשון הפירושים";
}
function stepHit(n) {
  if (!hits.length) return;
  // The first press after a search shows the first place, when it is not in
  // view yet. Only then the next one comes.
  if (!hitSeen) {
    hitSeen = true;
    if (showHit()) return;
  }
  const from = hits[hitAt].range;
  hitAt = (hitAt + n + hits.length) % hits.length;
  if (hitMarks) {
    hitMarks.here.delete(from);
    hitMarks.all.add(from);
    hitMarks.all.delete(hits[hitAt].range);
    hitMarks.here.add(hits[hitAt].range);
  }
  countHits();
  showHit();
}
// Brings the words into view, and says whether anything had to move. Each box that scrolls does its part, from the
// commentator to the pane, and the page itself only when that is not enough.
function showHit() {
  const { p, range } = hits[hitAt];
  let moved = false;
  const middle = (r) => (r.top + r.bottom) / 2;
  for (let box = p.parentElement; box && box !== document.body; box = box.parentElement) {
    if (box.scrollHeight <= box.clientHeight + 1 || !/auto|scroll/.test(getComputedStyle(box).overflowY)) continue;
    const at = range.getBoundingClientRect(),
      room = box.getBoundingClientRect();
    if (at.top >= room.top && at.bottom <= room.bottom) continue;
    box.scrollTop += middle(at) - middle(room);
    moved = true;
  }
  const at = range.getBoundingClientRect(),
    top = Math.max(0, $("nav")?.getBoundingClientRect().bottom || 0);
  if (at.top < top || at.bottom > innerHeight - 40) {
    window.scrollBy(0, middle(at) - innerHeight / 2);
    moved = true;
  }
  return moved;
}
id("filterComments").addEventListener("keydown", (e) => {
  if (e.key !== "Enter") return;
  e.preventDefault();
  stepHit(e.shiftKey ? -1 : 1);
});


// The copy button in the heading of a commentator (setting headCopy). It takes
// all that is shown of the commentator. A single comment then needs no button
// of its own; one of several keeps it.
function headCopy(g, texts) {
  if (!prefs.headCopy) return [];
  const b = button("", () => copyText(texts.map((x) => x.text).join("\n\n"), g.locked), "copy");
  b.className = "headCopy";
  b.settle = () => {
    b.title = texts.length > 1 ? "העתקת " + texts.length + " הפירושים המוצגים של " + visibleText(g.title) : "העתקת הפירוש";
    b.setAttribute("aria-label", b.title);
    if (texts.length === 1) texts[0].own.remove();
  };
  return [b];
}
// Opens a commentary as a book of its own, in a new tab, at this comment, and
// not beside its source, where it already stands.
async function openAsBook(bid, lid) {
  const r = await call("where", { bid, lid });
  if (r.error) return notice(r.error);
  return openRef(r.q.replace(/^מקור::/, "ספר::"), true);
}
function openAsMain(g, lid, words = "") {
  const b = button(
    words,
    (e) => {
      e?.stopPropagation();
      return openAsBook(g.id, lid);
    },
    "book",
    "פתיחת " + visibleText(g.title) + " כספר, בלשונית חדשה",
  );
  b.className = "openAsMain";
  b.setAttribute("aria-label", b.title);
  return b;
}
// The place under the source for commentators chosen to stand there.
function belowSource() {
  let box = id("belowSource");
  if (!box) {
    box = node("div", "", "belowSource");
    box.id = "belowSource";
    box.setAttribute("aria-label", "מפרשים מתחת למקור");
    $("article section").after(box);
  }
  return box;
}
