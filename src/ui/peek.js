// A source quoted in the text opens beside what is being read.
// Resting on a mark shows how the comment opens, without leaving the line.
const tip = id("tip"),
  peeked = new Map();
let libraryGeneration = 0,
  peekTimer,
  peekToken = 0;
function hidePeek() {
  clearTimeout(peekTimer);
  peekToken++;
  tip.hidden = true;
}
function peekable(b, bid, lid, m) {
  const title = b.title;
  b.onpointerenter = () => {
    hidePeek();
    const on = prefs.peek && !dialog.open;
    b.title = on ? "" : title;
    if (on) peekTimer = setTimeout(() => peek(b, bid, lid, m, title), 320);
  };
  b.onpointerleave = hidePeek;
}
async function peek(b, bid, lid, m, title) {
  const generation = libraryGeneration,
    token = ++peekToken,
    key = [bid, lid, m.book, m.raw, m.label].join();
  if (!peeked.has(key)) {
    const hit = await call("cue", {
      bid,
      lid,
      at: m.raw,
      number: m.number ?? null,
      book: m.book,
    });
    if (generation !== libraryGeneration || token !== peekToken) return;
    const g = hit.groups?.find((g) => g.id === m.book),
      r = g && (await call("texts", { bid: g.id, ids: g.ids.slice(0, 4) }));
    if (
      !r ||
      r.error ||
      generation !== libraryGeneration ||
      token !== peekToken
    )
      return;
    if (peeked.size > 300) peeked.clear();
    peeked.set(key, r.items.map((i) => i.text).join(" "));
  }
  if (token !== peekToken || !b.isConnected || dialog.open) return;
  const text = visibleText(peeked.get(key));
  if (!text) return;
  const end =
    text.length > 420
      ? text.lastIndexOf(" ", 420) > 0
        ? text.lastIndexOf(" ", 420)
        : 420
      : text.length;
  tip.replaceChildren(
    node("strong", title),
    node("p", text.slice(0, end) + (end < text.length ? " …" : "")),
  );
  tip.hidden = false;
  const r = b.getBoundingClientRect(),
    below = r.bottom + 8 + tip.offsetHeight < innerHeight;
  tip.style.left =
    Math.max(
      8,
      Math.min(innerWidth - tip.offsetWidth - 8, r.right - tip.offsetWidth),
    ) + "px";
  tip.style.top =
    Math.max(8, below ? r.bottom + 8 : r.top - tip.offsetHeight - 8) + "px";
}
window.addEventListener("scroll", hidePeek, true);
document.addEventListener("pointerdown", hidePeek, true);
document.addEventListener("keydown", hidePeek, true);
let citeToken = 0;
async function citePopup(m, words) {
  const token = ++citeToken;
  modal(words);
  panel.textContent = "פותח את המקור…";
  const alive = () => dialog.open && token === citeToken;
  const r = await call("open", { q: m.cite, context: {} });
  if (!alive()) return;
  if (r.error) {
    panel.textContent = r.error;
    return;
  }
  id("title").textContent = r.label;
  const tools = node("div", "", "row"),
    text = node("div", "", "quoted"),
    at = r.focus ?? 0,
    from = r.lines.length > 60 ? Math.max(0, at - 15) : 0;
  tools.append(
    button(
      "פתיחה בלשונית",
      () => {
        dialog.close();
        openRef(m.cite, true);
      },
      "plus",
    ),
    button(
      "",
      () => copyText(r.label + "\n\n" + copyWords(r.lines.join("\n\n"), r), r.locked),
      "copy",
      "העתקה עם מראה מקום",
    ),
  );
  r.lines.slice(from, from + 60).forEach((line, i) => {
    let p = node("p", visibleText(line));
    p.classList.toggle("here", from + i === at && r.lines.length > 1 && at > 0);
    text.append(p);
  });
  text.classList.toggle("locked", !!r.locked);
  panel.replaceChildren(tools, text);
  if (r.credit) panel.append(node("small", r.credit, "credit"));
  if (r.lines.length > 60)
    panel.append(node("small", "מוצג חלק מהקטע. לשאר יש לפתוח בלשונית."));
  text.querySelector(".here")?.scrollIntoView({ block: "center" });
}
dialog.addEventListener("close", () => citeToken++);
function shortTitle(t) {
  return t.split(/ על |, /)[0];
}
function textNodes(p) {
  let walker = document.createTreeWalker(p, NodeFilter.SHOW_TEXT),
    nodes = [],
    n,
    total = 0;
  while ((n = walker.nextNode())) {
    nodes.push({ n, start: total });
    total += n.length;
  }
  return nodes;
}
function addAnchors(p, text, markers, bid, lid) {
  p.dataset.bid = bid;
  p.dataset.lid = lid;
  paintSoon();
  // Seif positions stay in place even when the visible markers are hidden.
  markers = markers?.filter((m) => !hides(m));
  if (!markers?.length) return;
  // Offsets count the stored text. Without its vowels the line is shorter.
  const shown = new Map();
  let lastPos = 0,
    at = 0;
  for (let n of [
    ...new Set(markers.flatMap((m) => [m.at, m.end ?? m.at])),
  ].sort((a, b) => a - b)) {
    at += visibleText(text.slice(lastPos, n)).length;
    lastPos = n;
    shown.set(n, at);
  }
  for (let m of markers.filter((m) => m.cite)) {
    const from = shown.get(m.at),
      to = shown.get(m.end);
    // A search result may stand inside the quoted words.
    for (let { n, start } of textNodes(p)) {
      const a = Math.max(from, start) - start,
        b = Math.min(to, start + n.length) - start;
      if (a >= b) continue;
      let part = n.splitText(a);
      part.splitText(b - a);
      let link = node("span", "", "cite");
      link.setAttribute("role", "link");
      link.title = "הצגת המקור";
      link.onclick = (e) => {
        if (!window.getSelection().isCollapsed) return;
        e.stopPropagation();
        if (e.ctrlKey) openRef(m.cite, true);
        else citePopup(m, visibleText(text.slice(m.at, m.end)));
      };
      part.replaceWith(link);
      link.append(part);
    }
  }
  // Insert from right to left in logical string order, preserving the search
  // highlights. Keep marker labels out of textContent and copied body text.
  const nodes = textNodes(p);
  const points = markers
    .filter((m) => !m.cite)
    .map((m) => ({ ...m, at: shown.get(m.at), raw: m.src ?? m.at }));
  for (let m of points.reverse()) {
    let b;
    if (m.seif) {
      b = node("span", "", "seifPoint");
      b.dataset.seif = m.seif;
    } else if (m.note) {
      b = button(
        "",
        (e) => {
          e.preventDefault();
          e.stopPropagation();
          modal("הערת שוליים");
          panel.append(node("p", visibleText(m.note), "noteBody"));
        },
        null,
        visibleText(m.note).slice(0, 300),
      );
      b.className = "cue footnote";
      b.dataset.label = "*";
      b.setAttribute("aria-label", "הערת שוליים");
    } else b = cueButton(bid, lid, m);
    let target = nodes.findLast((t) => t.start <= m.at);
    if (!target) {
      p.prepend(b);
      continue;
    }
    let tail = target.n.splitText(
      Math.min(target.n.length, m.at - target.start),
    );
    tail.before(b);
  }
}
function cueButton(bid, lid, m) {
  let b = button(
    "",
    (e) => {
      e.preventDefault();
      e.stopPropagation();
      linkedPopup(bid, lid, m);
    },
    null,
    nameOf(m) + " · " + m.label,
  );
  dress(b, nameOf(m), m.label);
  b.setAttribute("aria-label", b.title);
  if (m.book) peekable(b, bid, lid, m);
  return b;
}
async function appendLineLinks(v, root, owner = v) {
  if (!v) return;
  let elements = [...root.children];
  try {
    let list = await groups(v);
    if (owner !== current() || prefs.markers !== "linked") return;
    let targets = new Map();
    for (let g of list)
      for (let entry of g.entries)
        for (let lid of entry.src) {
          if (!targets.has(lid)) targets.set(lid, new Set());
          targets.get(lid).add(g.id);
        }
    elements.forEach((p, i) => {
      const count = targets.get(v.ids[i])?.size;
      if (!count || !p.isConnected) return;
      let b = button(
        "",
        (e) => {
          e.stopPropagation();
          linkedPopup(v.bid, v.ids[i], null);
        },
        null,
        "מפרשים מקושרים לשורה זו",
      );
      b.className = "cue endCue";
      b.dataset.label = "↗ " + count;
      b.setAttribute("aria-label", b.title);
      p.append(b);
    });
  } catch (e) {
    if (current() === v) info(e.message, true);
  }
}
let popupGeneration = 0;
async function linkedPopup(bid, lid, m) {
  const seq = ++popupGeneration;
  modal(m ? nameOf(m) + " · " + m.label : "מפרשים לשורה זו");
  let alive = () => dialog.open && popupGeneration === seq;
  panel.textContent = "בודק קישורים לשורה…";
  if (m?.number || m?.book) {
    // The library records which comment each letter stands for.
    let hit = await call("cue", {
      bid,
      lid,
      at: m.raw,
      number: m.number ?? null,
      book: m.book ?? null,
    });
    if (!alive()) return;
    let exact = (hit.groups || []).filter((g) =>
      m.book != null ? m.book === g.id : sameBook(g, m),
    );
    if (exact.length) {
      panel.replaceChildren();
      for (let g of exact) {
        let r = await call("texts", { bid: g.id, ids: g.ids });
        if (!alive()) return;
        if (r.error || !r.items.length) continue;
        let head = node("div", "", "row"),
          card = node("div", "", "linkedItem exact");
        head.append(
          node("strong", r.items[0].label || g.title, "grow"),
          button(
            "",
            () =>
              copyText(
                (r.items[0].label || g.title) +
                  "\n" +
                  r.items.map((x) => x.text).join("\n"),
                r.locked,
              ),
            "copy",
            "העתקה",
          ),
          openAsMain(g, r.items[0].id, "פתיחה כספר"),
        );
        card.append(head);
        for (let item of r.items) {
          let p = node("p", visibleText(item.text));
          p.classList.toggle("locked", !!r.locked);
          withOpening(p, item, () => addAnchors(p, item.text, item.markers, g.id, item.id));
          card.append(p);
        }
        if (r.credit) card.append(node("small", r.credit, "credit"));
        panel.append(card);
      }
      if (panel.children.length) {
        panel.append(
          button("כל הקישורים לשורה", () => linkedPopup(bid, lid, null)),
        );
        return;
      }
    }
  }
  let res = await call("links", { bid, ids: [lid] });
  if (!alive()) return;
  if (res.error) {
    panel.textContent = res.error;
    return;
  }
  let all = (res.groups || [])
      .map((g) => ({ ...g, entries: g.entries.filter((e) => e.src.length) }))
      .filter((g) => g.entries.length),
    matched = m
      ? all.filter((g) => (m.book != null ? m.book === g.id : sameBook(g, m)))
      : all;
  panel.replaceChildren();
  if (!matched.length) {
    panel.append(
      node(
        "p",
        m
          ? "הסימן קיים בטקסט, אך לא נמצא קישור מתאים למפרש בשורה זו."
          : "לא נמצאו פירושים מקושרים לשורה.",
      ),
    );
    if (all.length)
      panel.append(
        button("כל הקישורים לשורה", () => linkedPopup(bid, lid, null)),
      );
    return;
  }
  if (m && matched.length > 1)
    panel.append(
      node("small", "נמצאו כמה ספרים מתאימים. בחר את המהדורה הרצויה."),
    );
  for (let g of matched) {
    let block = node("details", "", "linkedBook"),
      summary = node("summary", g.title + " · " + g.entries.length);
    block.append(summary);
    panel.append(block);
    block.ontoggle = async () => {
      if (!block.open || block.dataset.loaded) return;
      block.dataset.loaded = "1";
      let status = node("small", "טוען את הקטעים המקושרים…");
      block.append(status);
      let r = await call("texts", {
        bid: g.id,
        ids: g.entries.map((e) => e.id),
      });
      if (!alive()) return;
      if (r.error || !r.items.length) {
        status.textContent = r.error || "חסר טקסט לפירוש במאגר";
        return;
      }
      let items = r.items,
        exact = [];
      if (m && m.number && (!m.order || m.number === m.order)) {
        exact = items.filter((item) => {
          let a = commentNumber(item, g);
          return a === m.number;
        });
      }
      let unique = exact.length === 1;
      status.textContent = !m
        ? "קישורים לשורת המקור"
        : unique
          ? "התאמה לפי השורה והמספר"
          : items.length === 1
            ? "קישור יחיד לשורה · המספר לא אומת"
            : "מספר הסימן אינו חד־משמעי. מוצגים כל הקטעים המקושרים לשורה.";
      if (unique) items = [exact[0], ...items.filter((x) => x !== exact[0])];
      for (let item of items) {
        let card = node(
          "div",
          "",
          unique && item === exact[0] ? "linkedItem exact" : "linkedItem",
        );
        let head = node("div", "", "row");
        head.append(
          node("small", item.label || g.title, "grow"),
          button(
            "",
            () =>
              copyText((item.label || g.title) + "\n" + item.text, r.locked),
            "copy",
            "העתקה",
          ),
          openAsMain(g, item.id, "פתיחה כספר"),
        );
        let body = node("p", visibleText(item.text));
        body.classList.toggle("locked", !!r.locked);
        withOpening(body, item);
        card.append(head, body);
        block.append(card);
      }
    };
    block.open = matched.length === 1;
  }
}
dialog.addEventListener("close", () => popupGeneration++);
function commentNumber(item, g) {
  let s = item.label || "";
  if (!s.startsWith(g.title)) return null;
  const rest = fold(s.slice(g.title.length))
    .replace(/[,.:]/g, " ")
    .trim()
    .split(/\s+/)
    .filter((x) => !["סימן", "סעיף", "קטן", "סק", "אות"].includes(x));
  if (rest.length !== 2) return null;
  if (
    !["S", "U"].includes(current()?.kind) ||
    refNumber(rest[0]) !== current().siman
  )
    return null;
  return refNumber(rest[1]);
}
function refNumber(n) {
  if (/^\d+$/.test(n)) return Number(n);
  if (!/^[אבגדהוזחטיכלמנסעפצקרשת]+$/.test(n)) return null;
  let i = 0;
  for (let c of n)
    i += [
      1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100, 200,
      300, 400,
    ]["אבגדהוזחטיכלמנסעפצקרשת".indexOf(c)];
  return i;
}
