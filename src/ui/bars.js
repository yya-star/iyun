// The top bar of the classic interface and the two side strips, as the reader
// sets them: which buttons show, in what order, which commands are added, and
// at which side each pane stands. Settings: כפתורים. With nothing set they look
// as they always did. A button that is put away keeps its key and its place
// in Ctrl+K.
const SPLIT = "|";
// The command that each button of the bar runs, so it is not offered twice.
const BAR_COMMAND = {
  tree: "tree",
  words: "openSearch",
  saved: "saved",
  prev: "prev",
  next: "next",
  comments: "togglePane",
  links: "openRelated",
  legend: "legend",
  write: "editNote",
  notes: "allNotes",
  find: "find",
  copy: "copy",
  print: "pageSetup",
  keep: "bookmark",
  points: "togglePoints",
  full: "full",
  look: "openLook",
};
// A short name for each button, shown beside its icon (setting barNames).
const BAR_SHORT = {
  tree: "ספרים",
  words: "חיפוש",
  saved: "שמורים",
  prev: "הקודם",
  next: "הבא",
  back: "חזרה",
  on: "קדימה",
  comments: "מפרשים",
  links: "הפניות",
  legend: "מקרא",
  pair: "השוואה",
  write: "הערה",
  notes: "הערות",
  find: "חיפוש בדף",
  copy: "העתקה",
  print: "הדפסה",
  keep: "שמירה",
  points: "ניקוד",
  bigger: "הגדלה",
  smaller: "הקטנה",
  full: "קריאה",
  look: "מראה",
};
const barDefault = () => BAR.map((t) => (t ? t[0] : SPLIT));
const barCommand = (k) => k.startsWith("cmd:") && COMMANDS.find((c) => "cmd:" + c.id === k);
function barOrder() {
  if (!Array.isArray(prefs.barOrder)) return barDefault();
  const known = barDefault().filter((k) => k !== SPLIT),
    list = prefs.barOrder.filter((k) => k === SPLIT || known.includes(k) || barCommand(k));
  // A button that a later version adds comes at the end.
  for (const k of known) if (!list.includes(k)) list.push(k);
  return list.filter((k, i) => k === SPLIT || list.indexOf(k) === i);
}
function barLabel(k) {
  if (k === SPLIT) return "קו מפריד";
  const c = barCommand(k);
  if (c) return c.label;
  const t = BAR.find((t) => t?.[0] === k);
  return (t?.[2] || "").replace(/ \(.*\)$/, "") || BAR_SHORT[k] || k;
}
function commandButton(name) {
  const c = COMMANDS.find((c) => c.id === name),
    b = button("", () => runCommand(name), null, c.label + (c.keys ? " (" + c.keys + ")" : ""));
  b.append(node("span", c.label, "barName"));
  b.classList.add("barWord");
  b.setAttribute("aria-label", c.label);
  b.dataset.bar = "cmd:" + name;
  b.dataset.command = name;
  return b;
}
// Puts the buttons of the bar in the order that was chosen.
let barDone = "";
function arrangeBar() {
  const bar = id("bar"),
    key = JSON.stringify(barOrder());
  if (!bar || key === barDone) return;
  barDone = key;
  for (const s of bar.querySelectorAll(":scope > i.split")) s.remove();
  const had = new Map([...bar.querySelectorAll(":scope > button")].map((b) => [b.dataset.bar, b]));
  for (const k of barOrder()) {
    if (k === SPLIT) {
      bar.append(node("i", "", "split"));
      continue;
    }
    const b = had.get(k) || commandButton(barCommand(k).id);
    had.delete(k);
    if (!b.querySelector(".barName")) b.append(node("span", BAR_SHORT[k] || barLabel(k), "barName"));
    bar.append(b);
  }
  for (const b of had.values()) b.remove();
  if (id("barFont")) bar.append(node("i", "", "split"), id("barFont"), id("barSize"));
}
// Which panes stand in each strip, in their order.
const RAIL_DEFAULT = { right: [...sides.right.list], left: [...sides.left.list] };
function railLists() {
  const all = Object.keys(views),
    out = { right: [], left: [] },
    placed = (v) => out.right.includes(v) || out.left.includes(v),
    want = prefs.railSides || {};
  for (const s of ["right", "left"])
    for (const v of Array.isArray(want[s]) ? want[s] : [])
      if (all.includes(v) && !placed(v)) out[s].push(v);
  for (const s of ["right", "left"])
    for (const v of RAIL_DEFAULT[s]) if (!placed(v)) out[s].push(v);
  return out;
}
let railsDone = "";
function arrangeRails() {
  const lists = railLists(),
    key = JSON.stringify(lists);
  if (key === railsDone) return;
  railsDone = key;
  for (const [el, name] of [
    ["railR", "right"],
    ["railL", "left"],
  ]) {
    sides[name].list = lists[name];
    // The commentators keep the top of the left strip.
    let last = name === "left" ? id("railComments") : null;
    for (const v of lists[name]) {
      const b = document.querySelector(`.rail [data-view="${v}"]`);
      if (!b) continue;
      if (last) last.after(b);
      else id(el).prepend(b);
      last = b;
    }
  }
  // A pane that moved to the other side is closed, not left at the old one.
  for (const name of ["right", "left"])
    if (prefs[name] && !sides[name].list.includes(prefs[name])) prefs[name] = null;
}
function barsChanged(draw) {
  arrangeBar();
  arrangeRails();
  apply();
  placeSides();
  drawShell();
  save();
  draw?.();
}
const moved = (list, i, d) => {
  const out = [...list];
  [out[i], out[i + d]] = [out[i + d], out[i]];
  return out;
};
function orderButtons(i, length, go) {
  const up = button("↑", () => go(i, -1), null, "מוקדם יותר"),
    down = button("↓", () => go(i, 1), null, "מאוחר יותר");
  up.disabled = i === 0;
  down.disabled = i === length - 1;
  up.className = down.className = "barMove";
  return [up, down];
}
function shownSwitch(key, label, draw) {
  const box = node("input");
  box.type = "checkbox";
  box.className = "switch";
  box.setAttribute("role", "switch");
  box.setAttribute("aria-label", "הצגת " + label);
  box.checked = !prefs.tools.includes(key);
  box.onchange = () => {
    prefs.tools = prefs.tools.filter((t) => t !== key);
    if (!box.checked) prefs.tools.push(key);
    barsChanged(draw);
  };
  return box;
}
// The bar of the classic interface, button by button.
function barEditor(draw) {
  const box = node("div", "", "barEditor"),
    order = barOrder(),
    setOrder = (list) => {
      prefs.barOrder = list;
      barsChanged(draw);
    };
  order.forEach((k, i) => {
    const row = node("div", "", "barRow");
    row.dataset.item = k;
    row.append(node("span", barLabel(k), "barItem"));
    if (k === SPLIT || barCommand(k))
      row.append(button("הסרה", () => setOrder(order.filter((_, j) => j !== i)), null, "הסרה מהסרגל"));
    else row.append(shownSwitch("bar-" + k, barLabel(k), draw));
    row.append(...orderButtons(i, order.length, (i, d) => setOrder(moved(order, i, d))));
    box.append(row);
  });
  const pick = node("select"),
    have = new Set([...order.map((k) => barCommand(k)?.id), ...Object.values(BAR_COMMAND)]);
  pick.className = "barAdd";
  pick.setAttribute("aria-label", "פקודה להוספה לסרגל");
  pick.add(new Option("קו מפריד", SPLIT));
  for (const c of COMMANDS) if (!have.has(c.id)) pick.add(new Option(c.label, "cmd:" + c.id));
  const add = node("div", "", "barRow");
  add.append(pick, button("הוספה לסרגל", () => setOrder([...order, pick.value])));
  box.append(add);
  return box;
}
// The two strips, pane by pane: shown or not, which side, and the order.
function railEditor(draw) {
  const box = node("div", "", "barEditor"),
    lists = railLists(),
    setLists = (l) => {
      prefs.railSides = l;
      barsChanged(draw);
    };
  const note = node("div", "", "barRow");
  note.dataset.item = "note";
  note.append(node("span", "הערה על הקטע הנוכחי (בראש הסרגל השמאלי)", "barItem"), shownSwitch("rail-note", "הערה על הקטע הנוכחי", draw));
  const all = node("div", "", "barRow");
  all.dataset.item = "settings";
  all.append(node("span", "כל ההגדרות (בתחתית הסרגל הימני)", "barItem"), shownSwitch("rail-settings", "כל ההגדרות", draw));
  for (const side of ["right", "left"]) {
    box.append(node("strong", side === "right" ? "הסרגל הימני" : "הסרגל השמאלי", "railSide"));
    if (side === "left") box.append(note);
    lists[side].forEach((v, i) => {
      if (v === "tabs" && tabsAt() !== "side") return;
      const row = node("div", "", "barRow"),
        where = node("select");
      row.dataset.item = v;
      where.className = "railPlace";
      where.setAttribute("aria-label", "הצד של " + views[v][0]);
      where.add(new Option("מימין", "right"));
      where.add(new Option("משמאל", "left"));
      where.value = side;
      where.onchange = () => {
        const l = structuredClone(lists),
          other = where.value;
        l[side] = l[side].filter((x) => x !== v);
        l[other].push(v);
        setLists(l);
      };
      row.append(
        node("span", views[v][0], "barItem"),
        shownSwitch("rail-" + v, views[v][0], draw),
        where,
        ...orderButtons(i, lists[side].length, (i, d) => setLists({ ...lists, [side]: moved(lists[side], i, d) })),
      );
      box.append(row);
    });
    if (side === "right") box.append(all);
  }
  return box;
}
