// The commentaries on the open source, as the search is told of them.
function openScope() {
  const v = current();
  if (!v || !(v.bid > 0) || !v.ids?.length) return null;
  return {
    bid: v.bid,
    ids: v.ids,
    tur: v.kind === "U" ? v.book : null,
    siman: v.siman,
    label: v.label,
  };
}
const scopeName = (s) =>
  s.chosen ? "רק ב־" + s.label :
  (s.books ? "רק בספרי " : "רק במפרשים על ") + visibleText(s.label);
const searchKey = (s) =>
  JSON.stringify([s.q, s.without || "", s.how, s.gap, !!s.ordered, !!s.prefix, !!s.spelling]);
const searchName = (s) =>
  s.q +
  (s.without ? " · בלי " + s.without : "") +
  (s.how === "near" ? " · עד " + s.gap + " מילים ביניהן" : "") +
  (s.how === "line" ? " · באותה שורה" : "");
function openSearch() {
  let v = current();
  // One search at a time: what is left of it at another place goes.
  for (const old of document.querySelectorAll("#searchField"))
    old.closest("#panel, .sideBody")?.replaceChildren();
  const quiet = settling,
    panel = host("search", "חיפוש בספרייה", true);
  let field = node("input"),
    list = node("div"),
    modes = node("div", "", "row"),
    ways = node("div", "", "ways"),
    kept = node("div", "", "keptSearches"),
    form = node("form"),
    go = node("button", "חיפוש");
  if (!v && searchMode === "inside") searchMode = "words";
  go.type = "submit";
  go.className = "primary";
  field.maxLength = 90;
  field.id = "searchField";
  field.className = "grow";
  field.setAttribute("aria-label", "מילים לחיפוש");
  form.className = "row";
  form.append(field, go);
  let all = {
    words: "מילים, בכל הספרייה",
    openings: "דיבור המתחיל",
    inside: insideLabel(),
  };
  let buttons = Object.entries(all).map(([key, label]) => {
    let b = button(label, () => {
      searchMode = key;
      choose();
      field.focus();
    });
    b.dataset.mode = key;
    b.hidden = !label;
    return b;
  });
  const again = () => field.value.trim() && form.requestSubmit();
  const setFind = (more) => {
    prefs.find = { ...prefs.find, ...more };
    save();
    drawWays();
    again();
  };
  let without = lastSearch.without || "",
    scope = lastSearch.within || null,
    author = scope?.author != null ? scope : null,
    mine = chosenScope(),
    picking = null;
  if (scope?.chosen) scope = mine;
  const settled = settleChosen().then(() => {
    mine = chosenScope();
    if (scope?.chosen) scope = mine;
    if (ways.isConnected && !picking) drawWays();
  });
  function tick(key, label, title, on, change) {
    let l = node("label"),
      box = node("input");
    box.type = "checkbox";
    box.dataset.key = key;
    box.checked = on;
    box.onchange = () => change(box.checked);
    l.title = title;
    l.append(box, label);
    return l;
  }
  function drawWays() {
    const way = findWay(),
      first = node("div", "", "row"),
      second = node("div", "", "row"),
      how = node("select"),
      bar = node("input");
    how.dataset.key = "how";
    how.setAttribute("aria-label", "איך המילים עומדות בשורה");
    for (const [k, t] of Object.entries(WAYS)) how.add(new Option("המילים " + t, k));
    how.value = way;
    how.onchange = () => setFind({ how: how.value });
    first.append(how);
    if (way === "near") {
      const gap = node("input"),
        l = node("label");
      Object.assign(gap, { type: "number", min: 0, max: 50, value: findGap() });
      gap.dataset.key = "gap";
      gap.setAttribute("aria-label", "כמה מילים לכל היותר בין מילה למילה");
      gap.onchange = () => setFind({ gap: Number(gap.value) });
      l.append("עד", gap, "מילים ביניהן");
      first.append(
        l,
        tick("ordered", "לפי הסדר", "המילה הראשונה שנכתבה באה ראשונה גם בשורה", !!prefs.find.ordered, (on) =>
          setFind({ ordered: on }),
        ),
      );
    }
    second.append(
      tick("prefix", "גם עם אותיות שימוש", "שולחן, וגם בשולחן, והשולחן", !!prefs.find.prefix, (on) =>
        setFind({ prefix: on }),
      ),
      tick("spelling", "כתיב מלא וחסר", "שולחן, וגם שלחן", !!prefs.find.spelling, (on) =>
        setFind({ spelling: on }),
      ),
    );
    bar.dataset.key = "without";
    bar.maxLength = 90;
    bar.value = without;
    bar.placeholder = "בלי המילים…";
    bar.title = "שורה שיש בה אחת מהמילים האלה לא תוצג. אפשר גם לכתוב מינוס לפני מילה בשדה החיפוש";
    bar.setAttribute("aria-label", "מילים שלא יופיעו בשורה");
    bar.oninput = () => (without = bar.value);
    bar.onkeydown = (e) => {
      if (e.key !== "Enter") return;
      e.preventDefault();
      form.requestSubmit();
    };
    second.append(bar);
    ways.replaceChildren(first, second);
    ways.append(chosenRow());
    if (picking) ways.append(picking);
    for (const place of [scope?.ids ? scope : openScope(), author])
      if (place) ways.append(
        tick(
          place.books ? "author" : "within",
          scopeName(place),
          place.books
            ? "החיפוש נעשה רק בספרים של המחבר הזה"
            : "החיפוש נעשה רק בקטעי המפרשים המקושרים לשורות של המקור הזה",
          scope === place,
          (on) => {
            scope = on ? place : null;
            drawWays();
            again();
          },
        ),
      );
  }
  // Only in the books and the categories that the reader chooses.
  function chosenRow() {
    const row = node("div", "", "row chosenRow"),
      more = button(
        mine ? "שינוי הבחירה" : "חיפוש בספרים מסוימים…",
        () => {
          picking = picking
            ? null
            : scopePicker(
                () => {
                  mine = chosenScope();
                  scope = mine;
                  ways.querySelector(".chosenRow")?.replaceWith(chosenRow());
                },
                () => {
                  picking = null;
                  drawWays();
                  field.focus();
                  again();
                },
              );
          drawWays();
          picking?.querySelector("input").focus();
        },
        "shelf",
        "בחירת ספרים או קטגוריות שלמות, שרק בהם ייעשה החיפוש",
      );
    more.dataset.key = "choose";
    more.setAttribute("aria-expanded", String(!!picking));
    if (mine)
      row.append(
        tick("chosen", scopeName(mine), "החיפוש נעשה רק בספרים ובקטגוריות שבחרת. הבחירה נשמרת גם לחיפוש הבא", !!scope?.chosen, (on) => {
          scope = on ? mine : null;
          drawWays();
          again();
        }),
      );
    row.append(more);
    return row;
  }
  // Searches which were kept, and those of late, while nothing is typed.
  function drawKept() {
    const run = (s) => {
      field.value = s.q;
      without = s.without || "";
      setFind({
        how: s.how,
        gap: s.gap,
        ordered: !!s.ordered,
        prefix: !!s.prefix,
        spelling: !!s.spelling,
      });
    };
    kept.replaceChildren();
    for (const [title, list, drop] of [
      ["חיפושים שמורים", prefs.searches, true],
      ["חיפושים אחרונים", prefs.keep ? prefs.looked : [], false],
    ]) {
      if (!list.length) continue;
      const box = node("div", "", "places");
      for (const s of list) {
        const b = button(searchName(s), () => run(s), drop ? "star" : "clock");
        if (!drop) {
          box.append(b);
          continue;
        }
        const x = button(
          "",
          () => {
            prefs.searches = prefs.searches.filter((o) => searchKey(o) !== searchKey(s));
            save();
            drawKept();
          },
          "x",
          "הסרת החיפוש השמור " + s.q,
        );
        x.className = "dropSearch";
        const pair = node("span", "", "savedSearch");
        pair.append(b, x);
        box.append(pair);
      }
      if (!drop)
        box.append(
          button("ניקוי", () => {
            prefs.looked = [];
            save();
            drawKept();
          }),
        );
      kept.append(node("h4", title), box);
    }
    kept.hidden = searchMode !== "words" || !!field.value.trim();
  }
  field.oninput = drawKept;
  function choose() {
    for (let b of buttons)
      b.classList.toggle("chosen", b.dataset.mode === searchMode);
    field.placeholder = {
      words: "למשל חתיכה הראויה להתכבד",
      openings: "תחילת הדיבור, למשל אילימא שליש",
      inside: "מילים רצופות, ללא ניקוד",
    }[searchMode];
    ways.hidden = searchMode !== "words";
    list.replaceChildren();
    drawKept();
  }
  if (panel === id("panel")) dialog.classList.toggle("withPreview", prefs.preview);
  modes.append(...buttons, searchPlaceSelect(() => {
    if (field.value.trim() && lastSearch.q !== field.value) lastSearch = { q: field.value, without, within: scope };
  }));
  panel.append(modes, form, ways, kept, list);
  const apart = searchPlace() === "pane" && panel !== id("panel");
  useFound(apart ? panel : null, apart ? list : null);
  drawWays();
  // The other books of whoever wrote the open source.
  if (!author && v?.bid > 0) {
    const alive = () => ways.isConnected && !author;
    (async () => {
      const one = (await call("about", { bid: v.bid })).authors?.[0];
      if (!one || one[2] < 2 || !alive()) return;
      const r = await call("author", { id: one[0] });
      if (r.error || !alive()) return;
      author = authorScope(one[0], one[1], r.books);
      drawWays();
    })();
  }
  choose();
  if (!quiet) field.focus();
  const words = async (at, top) => {
    if (scope?.chosen) await settled;
    foundOff = false;
    return findWords(
      apart ? foundBody : panel,
      list,
      {
        q: field.value,
        without: without.trim(),
        how: findWay(),
        gap: findGap(),
        ordered: !!prefs.find.ordered,
        prefix: !!prefs.find.prefix,
        spelling: !!prefs.find.spelling,
        within: scope,
      },
      at,
      top,
      setFind,
    );
  };
  form.onsubmit = async (e) => {
    e.preventDefault();
    drawKept();
    if (searchMode === "words") return words();
    foundOff = false;
    let alive = guard(panel);
    list.textContent = "מחפש…";
    let r = await call(searchMode, {
      q: field.value,
      bid: current()?.bid ?? null,
    });
    if (!alive()) return;
    list.replaceChildren();
    if (r.error || !r.items.length) {
      list.append(node("p", r.error || "לא נמצאו תוצאות."));
      return;
    }
    list.append(
      node(
        "small",
        r.more ? "מוצגות 300 התוצאות הראשונות" : r.items.length + " תוצאות",
      ),
    );
    for (let item of r.items) {
      let b = button("", (e) => openPlace(item.q, e));
      b.className = "entry result";
      b.append(node("small", item.ref), node("span", visibleText(item.text)));
      list.append(b);
    }
  };
  // Coming back to the search shows the results that were left.
  if (searchMode === "words" && lastSearch.q) {
    field.value = lastSearch.q;
    drawKept();
    if (!quiet) field.select();
    words(lastSearch.node, lastSearch.top);
  }
}
async function findWords(panel, list, asked, at = null, top = 0, setFind) {
  const guardView = guard(panel),
    dbVersion = libraryGeneration;
  const text = asked.q;
  let alive = () => guardView() && dbVersion === libraryGeneration,
    ask = { ...asked, node: at, ownWithoutIndex: prefs.ownSearch !== false };
  const into = (n) => findWords(panel, list, asked, n, 0, setFind);
  list.textContent = !asked.within
    ? "מחפש בכל הספרייה…"
    : asked.within.chosen
      ? "מחפש בספרים שנבחרו…"
      : asked.within.books
      ? "מחפש בספרי המחבר…"
      : "מחפש במפרשים…";
  hidePreview();
  let r = await call("words", ask);
  if (!alive()) return;
  let wider = false;
  if (!r.error && !r.total && at == null && !(ask.prefix && ask.spelling)) {
    ask = { ...ask, prefix: true, spelling: true };
    r = await call("words", ask);
    if (!alive()) return;
    wider = r.total > 0;
  }
  list.replaceChildren();
  if (r.error) {
    list.append(node("p", r.error));
    if (r.error.includes("אינדקס"))
      list.append(
        button("בחירת תיקיית האינדקס", async () => {
          let x = await call("wordsPlace");
          if (x.error) notice(x.error);
          else if (x.ok) into(null);
        }),
      );
    return;
  }
  lastSearch = { q: text, without: asked.without, within: asked.within, node: at, top: 0 };
  const plainAsk = Object.fromEntries(
    ["q", "without", "how", "gap", "ordered", "prefix", "spelling"].map((k) => [k, asked[k]]),
  );
  if (r.total && prefs.keep && at == null) {
    prefs.looked = [
      plainAsk,
      ...prefs.looked.filter((s) => s.q !== text || s.without !== asked.without),
    ].slice(0, 12);
    save();
  }
  const number = (n) => n.toLocaleString("he-IL");
  list.append(
    node(
      "small",
      (r.total ? number(r.total) + " שורות" : "לא נמצאו תוצאות") +
        (asked.within ? scopeName(asked.within).replace("רק", "") : "") +
        (wider ? " · בכתיב מלא וחסר ועם אותיות שימוש" : "") +
        (r.absent && asked.within?.chosen
          ? " · " + number(r.absent) + " מהספרים שנבחרו עדיין אינם באינדקס"
          : "") +
        (r.absent && !asked.within
          ? " · " + number(r.absent) + " ספרים עדיין אינם באינדקס"
          : "") +
        (r.unread && (!asked.within || asked.within.chosen)
          ? " · " + number(r.unread) + " ספרים אישיים שאין אפשרות לקרוא את תוכנם"
          : "") +
        (r.noText && !asked.within
          ? " · " + number(r.noText) + " קובצי PDF סרוקים, ללא טקסט"
          : ""),
    ),
  );
  // Without the index of Otzaria only the user's own books were searched.
  if (r.ownOnly)
    list.append(
      node(
        "p",
        "החיפוש נעשה בספרים האישיים בלבד, כי לא נמצא אינדקס החיפוש של אוצריא. לחיפוש בכל הספרייה יש לבנות אותו בהגדרות של אוצריא.",
        "ownOnly",
      ),
    );
  if (!r.total && /\S\s+[^\s-]/.test(text.trim()) && asked.how !== "line")
    list.append(
      button(
        asked.how === "near" ? "חיפוש בכל מקום באותה שורה" : "חיפוש כמילים קרובות",
        () => setFind({ how: asked.how === "near" ? "line" : "near" }),
        "search",
      ),
    );
  const found = { items: [], ask, next: null, total: r.total };
  if (r.total) {
    const kept = () => prefs.searches.some((s) => searchKey(s) === searchKey(plainAsk)),
      star = button("", () => {
        prefs.searches = kept()
          ? prefs.searches.filter((s) => searchKey(s) !== searchKey(plainAsk))
          : [plainAsk, ...prefs.searches].slice(0, 60);
        save();
        name();
      }, "star"),
      tools = node("div", "", "row foundTools"),
      name = () => {
        star.lastChild.textContent = kept() ? "החיפוש שמור" : "שמירת החיפוש";
        star.setAttribute("aria-pressed", String(kept()));
      };
    star.append(node("span"));
    name();
    tools.append(
      star,
      button("העתקת הרשימה", () => copyText(
        found.items
          .map((x) =>
            x.ref + "\n" + (x.locked ? "(העתקת הטקסט הוגבלה בידי בעלי הזכויות)" : x.parts.map((p) => p[0]).join("")),
          )
          .join("\n\n"),
      ), "copy", "העתקת התוצאות המוצגות, כל אחת עם מראה המקום שלה"),
    );
    list.append(tools);
  }
  let places = node("div", "", "places");
  if (at != null) {
    places.append(button("כל הספרייה", () => into(null)));
    for (let [n, title] of r.path) {
      let b = button(title, () => into(n));
      b.classList.toggle("chosen", n === at);
      places.append(b);
    }
    if (r.parts.length) places.append(node("span", "›"));
  }
  const chips = r.parts.map(([n, title, count]) => {
    let b = button(title, () => into(n));
    b.append(node("small", number(count)));
    return b;
  });
  places.append(...chips.slice(0, 24));
  if (chips.length > 24) {
    let rest = button("עוד " + (chips.length - 24), () =>
      rest.replaceWith(...chips.slice(24)),
    );
    places.append(rest);
  }
  if (chips.length || at != null) list.append(places);
  function add(r, from = 0) {
    keepFound(found, r, from);
    for (const [k, item] of r.items.entries()) {
      const i = from + k;
      let b = button("", (e) => {
        lastSearch.top = scrollerOf(list.parentElement).scrollTop;
        openFound(found, i, e);
      });
      b.className = "entry result";
      let line = node("span");
      for (let [text, hit] of item.parts)
        line.append(hit ? node("mark", text) : text);
      b.append(node("small", item.ref), line);
      if (item.aside)
        b.append(
          node(
            "small",
            "ההתאמה לא אומתה בגוף השורה · ייתכן שנמצאה בהערה או בנוסח קודם",
          ),
        );
      previewable(b, item, wordsOf(item), (e) => openPlace(item.q, e));
      list.append(b);
    }
    if (r.next == null) return;
    let more = button("תוצאות נוספות", async () => {
      more.disabled = true;
      let next = await call("words", { ...ask, from: r.next });
      if (!alive()) return;
      more.remove();
      if (next.error) list.append(node("p", next.error));
      else add(next, r.next);
    });
    list.append(more);
  }
  add(r);
  if (top) {
    placeFound();
    scrollerOf(list.parentElement).scrollTop = top;
  }
}
// A result which is open: its words are marked in the text, and a small bar
// leads to the next one without going back to the list.
let walk = null,
  walking = false,
  walkTurn = 0;
const walkBar = node("div");
walkBar.id = "walk";
walkBar.hidden = true;
walkBar.setAttribute("role", "toolbar");
walkBar.setAttribute("aria-label", "מעבר בין תוצאות החיפוש");
document.body.append(walkBar);
// The list and the bar may each ask for the same page of results.
function keepFound(found, r, from) {
  r.items.forEach((item, k) => (found.items[from + k] = item));
  if (from + r.items.length >= found.items.length) found.next = r.next;
}
async function openFound(found, i, e) {
  const turn = ++walkTurn;
  walking = false;
  walkBar.querySelectorAll("button").forEach((b) => (b.disabled = true));
  const version = libraryGeneration;
  while (i >= found.items.length && found.next != null) {
    const from = found.next,
      r = await call("words", { ...found.ask, from });
    if (turn !== walkTurn || version !== libraryGeneration) return;
    if (r.error) {
      notice(r.error);
      return drawWalk();
    }
    keepFound(found, r, from);
  }
  const item = found.items[i];
  if (!item) return drawWalk();
  walking = true;
  // From the bar the next one takes the place of the one before it.
  const at = e ? -1 : tabs.findIndex((t) => t.data.q === walk?.q && !t.pinned);
  if (at >= 0) {
    if (at !== active) show(at);
    await openRef(besideFound(item.q));
  } else await openPlace(item.q, e);
  if (turn !== walkTurn) return;
  walking = false;
  walk = {
    found,
    i,
    q: current()?.q,
    lid: item.lid,
    bid: item.bid,
    words: wordsOf(item),
  };
  paintFound();
  drawWalk();
}
const wordsOf = (item) =>
  new Set(
    item.parts
      .filter((p) => p[1])
      .flatMap((p) => p[0].split(/[\s־]+/))
      .map(sameLetters)
      .filter(Boolean),
  );
const sameLetters = (s) =>
  s
    .replace(/[^\p{L}\p{N}]/gu, "")
    .toLowerCase()
    .replace(/[ךםןףץ]/g, (c) => "כמנפצ"["ךםןףץ".indexOf(c)]);
function closeWalk() {
  walk = null;
  walking = false;
  walkTurn++;
  drawWalk();
  paintFound();
}
function drawWalk() {
  // It belongs to the result, and waits while another source is open.
  walkBar.hidden = !walk || !prefs.walk || current()?.q !== walk.q;
  walkBar.replaceChildren();
  if (walkBar.hidden) return;
  const { found, i } = walk,
    step = (n) => () => openFound(found, i + n),
    back = button("", step(-1), "right", "הקודמת (Shift+F3)"),
    on = button("", step(1), "left", "הבאה (F3)");
  back.disabled = !i;
  on.disabled = i + 1 >= found.total;
  walkBar.append(
    back,
    node("span", (found.noun || "תוצאה") + " " + (i + 1).toLocaleString("he-IL") + " מתוך " + found.total.toLocaleString("he-IL")),
    on,
    button(found.back ? "למקור" : "לרשימה", () => {
      if (found.back) return found.back();
      searchMode = "words";
      openSearch();
    }, found.back ? "undo" : "search"),
    button("", closeWalk, "x", "סגירה, והסרת הסימון מהמילים"),
  );
}
function paintFound() {
  if (!window.Highlight || !CSS.highlights) return;
  const marks = new Highlight();
  if (walk?.lid != null)
    for (const p of document.querySelectorAll('[data-lid="' + walk.lid + '"]')) {
      if (Number(p.dataset.bid) !== walk.bid || p.closest("dialog")) continue;
      const text = bodyText(p);
      for (const m of text.matchAll(/[^\s־]+/g)) {
        if (!walk.words.has(sameLetters(m[0]))) continue;
        const r = rangeIn(p, m.index, m.index + m[0].length);
        if (r) marks.add(r);
      }
    }
  CSS.highlights.set("found", marks);
}
