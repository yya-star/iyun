// The tree is lazy: only an expanded book requests its table of contents.
let catalog = null;
async function openTree() {
  const filter = id("dockFilter"),
    open = node("div", "", "tree"),
    tree = node("div", "", "tree shelves"),
    whole = node("div", "", "tree shelves");
  open.id = "openBook";
  id("dockBody").replaceChildren(open, tree, whole);
  catalog = (await call("catalog")).books;
  if (!tree.isConnected) return;
  function render() {
    tree.replaceChildren();
    let needle = fold(filter.value)
      .replace(/[ךםןףץ]/g, (c) => "כמנפצ"["ךםןףץ".indexOf(c)])
      .replaceAll(",", "");
    for (let [kind, title] of Object.entries(kinds)) {
      let list = catalog.filter(
        ([type, t, names]) =>
          type === kind &&
          (!needle ||
            fold(t).includes(needle) ||
            names.some((n) => n.includes(needle)) ||
            fold(title).includes(needle)),
      );
      if (!list.length) continue;
      let group = node("details"),
        summary = node("summary", title);
      summary.append(node("small", String(list.length)));
      group.append(summary);
      group.open = !!needle;
      for (let [k, t] of list) {
        let book = node("details"),
          name = node(
            "summary",
            t.replace(/^(שולחן ערוך|טור|משנה תורה)[, ]+/, ""),
          );
        book.append(name);
        book.className = "isBook";
        group.append(book);
        book.ontoggle = async () => {
          if (!book.open || book.dataset.loaded) return;
          book.dataset.loaded = "1";
          let f = node("form"),
            input = node("input"),
            go = node("button", "פתיחה");
          input.placeholder =
            k === "B"
              ? "דף ועמוד, למשל כג:"
              : k === "S"
                ? "סימן וסעיף, למשל קי ג"
                : k === "U"
                  ? "סימן"
                  : "פרק ומספר";
          input.maxLength = 40;
          go.type = "submit";
          go.className = "primary";
          f.append(input, go);
          book.append(f);
          function launch(query, e) {
            if (connection.path) openPlace(query, e);
            else fill(query);
          }
          f.onsubmit = (e) => {
            e.preventDefault();
            if (input.value.trim()) launch(t + " " + input.value.trim(), e);
            else fill(t + " ");
          };
          let data = await call("toc", { q: t });
          let rows = node("div", "", "treeRows");
          book.append(rows);
          if (!data.sections?.length) {
            rows.append(
              node("small", "אין כותרות זמינות. אפשר להקליד מספר למעלה."),
            );
            return;
          }
          for (let [label, query] of data.sections)
            rows.append(button(label, (e) => launch(query, e)));
        };
      }
      tree.append(group);
    }
  }
  filter.oninput = () => {
    dockSide();
    render();
    drawLibrary(whole, filter.value);
  };
  filter.oninput();
  followBook();
}
function scrollLinked(v) {
  let p = $("section .targetLine");
  if (p && v.direct) {
    p.scrollIntoView({ block: "center" });
    p.classList.add("flash");
    setTimeout(() => p.classList.remove("flash"), 1700);
  }
  if (v.direct?.focus != null)
    flashIn(id("pairBody"), id("pairBody").children[v.direct.focus]);
}
function hidePair() {
  reading.snapshot();
  let v = current();
  if (!v) return;
  v.pairToken = null;
  v.pendingPair = null;
  v.pairMode = null;
  v.expanded = false;
  resetPane();
  paintSource();
  reading.bases(v);
}
click("pairClose", hidePair);
click("parallelBtn", () => showPair(current(), "cross", true));
click("directBtn", () => showPair(current(), "direct", true));
async function showPair(v, mode, manual = false) {
  reading.snapshot();
  let peer = v.kind === "U" ? "שולחן ערוך" : "טור",
    query = peer + " " + v.part + " " + v.siman;
  const pair = id("parallel"),
    body = id("pairBody"),
    meta = id("pairInfo"),
    tools = id("pairTools");
  const token = Symbol();
  v.pairToken = token;
  let cross = mode === "cross";
  if (cross && !v.cross) {
    v.pendingPair = mode;
    v.pairMode = null;
    info("מחפש את הסימן המקביל…");
    let result = await call("open", { q: query });
    if (current() !== v || token !== v.pairToken) return;
    v.pendingPair = null;
    if (result.error) {
      if (!v.cross && v.pairMode === "cross") v.pairMode = null;
      info(result.error, true);
      return;
    }
    info();
    v.cross = result;
    v.cross.study = v.peerStudy;
  }
  if (cross && v.direct && !v.study) {
    v.study = { title: v.direct.title };
  }
  v.pendingPair = null;
  v.pairMode = mode;
  v.expanded = false;
  v.line = null;
  resetPane();
  paintSource();
  pair.hidden = false;
  document.body.classList.add("side", "withPane");
  splitWidth(v, layout(v).width || 46);
  let data = cross ? v.cross : v.direct;
  id("pairHeading").textContent = data.label;
  meta.replaceChildren();
  body.replaceChildren();
  tools.replaceChildren();
  let lines = cross ? data.lines : data.items.map((x) => x.text);
  paintPair(v);
  body.scrollTop = 0;
  click("pairCopy", () =>
    copyText(data.label + "\n\n" + lines.join("\n\n"), data.locked),
  );
  body.classList.toggle("locked", !!data.locked);
  if (cross) {
    document.body.classList.add("comparing");
    mountStudy(v, $("article"), $("section"));
    mountStudy(data, pair, body);
    body.onclick = (e) => {
      let p = e.target.closest("p");
      if (p && window.getSelection().isCollapsed) {
        const seif = seifAt(data, body, p, e);
        studyFilter(data, [...body.children].indexOf(p));
        followSeif(v, $("section"), seif);
      }
    };
    meta.append(
      node(
        "small",
        prefs.seif ? "לחיצה על סעיף מציגה את מקבילו בצד השני" : "לפי חלק וסימן",
      ),
    );
    tools.append(button("פתיחה בלשונית", () => openRef(query, true), "plus"));
    if (v.direct)
      tools.append(button("חזרה לפירוש", () => showPair(v, "direct")));
  } else {
    meta.append(
      node("small", visibleText(data.title)),
      node(
        "small",
        data.tur || data.beside
          ? data.method
          : (data.inferred
              ? "מספור משוער לפי הסדר בסימן"
              : {
                  heading: "מספר לפי כותרות הספר",
                  marker: "מספר לפי האות שבשולחן ערוך",
                }[data.numbering] || "מספר לפי מראה המקום במאגר") +
              " · " +
              data.method,
        data.inferred ? "inferred" : "",
      ),
      ...(data.credit ? [node("small", data.credit, "credit")] : []),
    );
    if (data.linked.length)
      tools.append(button("לשורה המקושרת", () => scrollLinked(v), "book"));
    if (data.beside)
      tools.append(
        button("פתיחה כספר", () => openRef(data.alone, true), "plus"),
      );
    tools.append(button("לכל המפרשים", () => openPane(v)));
  }
  reading.bases(v);
  if (manual && innerWidth < 850) pair.scrollIntoView({ block: "start" });
}

function clearHighlight() {
  document
    .querySelectorAll(".related")
    .forEach((n) => n.classList.remove("related"));
}
function highlight(side, index) {
  clearHighlight();
  if (!prefs.sync || !current()?.expanded) return;
  if (side === "source") {
    for (let i of index) $("section").children[i]?.classList.add("related");
  } else
    document
      .querySelectorAll('.gloss[data-refs~="' + index + '"]')
      .forEach((n) => n.classList.add("related"));
}
