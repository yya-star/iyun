// Where the search in the library stands: in its side pane, in a window that
// opens over the page, or in the middle, in place of the text (setting
// searchPlace). In the middle the open source waits behind it as it was, and
// comes back when a result is opened or the search is closed.
const SEARCH_PLACES = {
  side: "בסרגל הצד",
  pane: "בסרגל הצד, והתוצאות בחלונית המפרשים",
  dialog: "בחלונית נפתחת",
  main: "באזור העיון",
};
// These work beside the search, and do not send it away.
const BESIDE_SEARCH = ["openSearch", "tree", "saved", "allNotes", "openLook", "settings", "guide"];
const searchPlace = () => (SEARCH_PLACES[prefs.searchPlace] ? prefs.searchPlace : "side");
// The words are typed in the side pane.
const searchAtSide = () => ["side", "pane"].includes(searchPlace());
const searchPage = node("div"),
  searchBody = node("div", "", "sideBody");
searchPage.id = "searchPage";
searchPage.hidden = true;
searchPage.setAttribute("role", "region");
searchPage.setAttribute("aria-label", "חיפוש בספרייה");
{
  const head = node("div", "", "row sideHead");
  head.append(node("strong", "חיפוש בספרייה", "grow"), button("", () => closeSearchPage(), "x", "סגירה וחזרה לעיון (Esc)"));
  searchPage.append(head, searchBody);
  $("main").after(searchPage);
}
const searchPageOpen = () => !searchPage.hidden;
function coverPage(on) {
  searchPage.hidden = !on;
  id("search").inert = on && !current();
  document.body.classList.toggle("searching", on);
  // What is behind is neither pressed nor reached by the keyboard.
  for (const name of ["reader", "landing", "hero"]) id(name).inert = on;
}
function openSearchPage() {
  if (dialog.open) dialog.close();
  document.body.classList.remove("focus");
  coverPage(true);
  placeSides();
  sideTurn.set(searchBody, (sideTurn.get(searchBody) || 0) + 1);
  searchPage.classList.toggle("withPreview", !!prefs.preview);
  searchBody.replaceChildren();
  searchBody.scrollTop = 0;
  return searchBody;
}
function closeSearchPage() {
  if (!searchPageOpen()) return false;
  if (searchPage.contains(document.activeElement)) document.activeElement.blur();
  if (lastSearch.q && searchBody.scrollTop) lastSearch.top = searchBody.scrollTop;
  sideTurn.set(searchBody, (sideTurn.get(searchBody) || 0) + 1);
  coverPage(false);
  searchBody.replaceChildren();
  hidePreview();
  placeSides();
  return true;
}
// It fills what the header, the tabs and the side panes leave.
function placeSearchPage() {
  if (!searchPageOpen()) return;
  const bar = id("tabs"),
    head = $("header").getBoundingClientRect().bottom,
    row = bar.hidden || getComputedStyle(bar).position === "fixed" ? 0 : bar.getBoundingClientRect().bottom;
  searchPage.style.top = Math.max(0, head, row) + "px";
}
// The place was changed: what is open closes at the old one.
function leaveSearch() {
  closeSearchPage();
  useFound(null, null);
  if (!searchAtSide() && viewing("search")) closeSide(sideOf("search"));
}
// The results in the place of the commentaries (searchPlace "pane"): the words
// stay in the side pane, and the list stands beside the source and stays there
// while its results are opened one after the other. The commentaries wait
// behind it. Where they have no place beside the text (no source, a narrow
// window, the comparison of the Tur) the list goes back under the words.
const foundPane = node("aside"),
  foundBody = node("div", "", "sideBody");
let foundList = null,
  foundHome = null,
  foundOff = false;
foundPane.id = "foundPane";
foundPane.hidden = true;
foundPane.setAttribute("aria-label", "תוצאות החיפוש");
{
  const head = node("div", "", "row");
  head.append(node("h3", "תוצאות החיפוש", "grow"), button("", () => closeFound(), "x", "סגירה וחזרה למפרשים (F7)"));
  foundPane.append(head, foundBody);
  id("spread").append(foundPane);
}
const foundWatch = new MutationObserver(() => placeFound());
function useFound(home, list) {
  foundWatch.disconnect();
  foundHome = home;
  foundList = list;
  foundOff = false;
  foundBody.replaceChildren();
  if (list) foundWatch.observe(list, { childList: true });
  placeFound();
}
function placeFound() {
  const v = current(),
    was = !foundPane.hidden,
    fits =
      !!foundList?.childNodes.length &&
      searchPlace() === "pane" &&
      railsOn() &&
      innerWidth >= 850 &&
      !!v &&
      v.pairMode !== "cross",
    on = fits && !foundOff;
  if (on && foundList.parentElement !== foundBody) foundBody.replaceChildren(foundList);
  if (!fits && foundList?.parentElement === foundBody && foundHome?.querySelector("#searchField")) foundHome.append(foundList);
  foundPane.hidden = !on;
  document.body.classList.toggle("foundOpen", on);
  if (on) {
    splitWidth(v, layout(v).width || 46);
    document.body.classList.add("side", "withPane");
  } else if (was) {
    if (v?.expanded) positionPane(v);
    else if (!v?.pairMode) document.body.classList.remove("side", "withPane");
  }
}
// Beside the results there is room for one text. A commentary opens there as a
// book, since next to its source it would be hidden behind them.
const besideFound = (q) => (foundPane.hidden ? q : q.replace(/^מקור::/, "ספר::"));
// Whether the list was there to be closed.
function closeFound() {
  if (foundPane.hidden) return false;
  if (foundPane.contains(document.activeElement)) document.activeElement.blur();
  if (lastSearch.q) lastSearch.top = foundBody.scrollTop;
  foundOff = true;
  hidePreview();
  placeFound();
  return true;
}
// The choice of the place, inside the search itself.
function searchPlaceSelect(moved) {
  const c = node("select");
  c.dataset.key = "searchPlace";
  c.className = "searchPlace";
  c.title = "איפה להציג את החיפוש ואת התוצאות";
  c.setAttribute("aria-label", c.title);
  for (const [k, t] of Object.entries(SEARCH_PLACES)) c.add(new Option("החיפוש " + t, k));
  c.value = searchPlace();
  c.onchange = () => {
    prefs.searchPlace = c.value;
    save();
    moved();
    if (dialog.open) dialog.close();
    leaveSearch();
    openSearch();
  };
  return c;
}
// A press on a button that works on the source shows the source.
document.addEventListener(
  "click",
  (e) => {
    if (!searchPageOpen()) return;
    const b = e.target.closest?.("#bar [data-bar], #railComments, #railNote");
    if (b && !["tree", "words", "saved", "look", "notes"].includes(b.dataset.bar)) closeSearchPage();
  },
  true,
);

// The books and the whole categories that the reader chose to search in. They
// are kept in prefs.searchIn as {id, title}, with cat for a category.
let chosenSettled = null;
const sameChoice = (a, b) => a.id === b.id && !!a.cat === !!b.cat;
function chosenScope() {
  const here = prefs.searchIn.filter((x) => !x.gone);
  if (!here.length) return null;
  return {
    chosen: true,
    label: here.length === 1 ? here[0].title : here.length + " הפריטים שבחרתי",
    books: here.filter((x) => !x.cat).map((x) => x.id),
    cats: here.filter((x) => x.cat).map((x) => x.id),
  };
}
// Another release of the library may number its books anew.
function settleChosen() {
  if (chosenSettled?.of === libraryGeneration) return chosenSettled.done;
  const of = libraryGeneration,
    done = (async () => {
      if (!prefs.searchIn.length || !connection.path) return;
      const r = await call("chosen", { items: prefs.searchIn });
      if (r.error || of !== libraryGeneration) return;
      if (JSON.stringify(r.items) === JSON.stringify(prefs.searchIn)) return;
      prefs.searchIn = r.items;
      save();
    })();
  chosenSettled = { of, done };
  return done;
}
// Choosing: by name, or category by category as in the tree of the books.
function scopePicker(changed, close) {
  const box = node("div", "", "scopePicker"),
    chips = node("div", "", "places"),
    field = node("input"),
    list = node("div", "", "tree scopeTree"),
    foot = node("div", "", "row");
  let turn = 0;
  const has = (item) => prefs.searchIn.some((x) => sameChoice(x, item));
  // What stands under a chosen category is chosen with it.
  function mark() {
    for (const c of list.querySelectorAll('input[type="checkbox"]')) {
      let up = c.closest("details");
      if (c.item.cat) up = up.parentElement.closest("details");
      let under = false;
      for (; up && !under; up = up.parentElement.closest("details"))
        under = has(up.querySelector("summary > input").item);
      c.checked = under || has(c.item);
      c.disabled = under;
    }
  }
  const put = (items) => {
    prefs.searchIn = items;
    save();
    drawChips();
    mark();
    changed();
  };
  const set = (item, on) =>
    put([...prefs.searchIn.filter((x) => !sameChoice(x, item)), ...(on ? [item] : [])]);
  const check = (item) => {
    const c = node("input");
    c.type = "checkbox";
    c.item = item;
    c.checked = has(item);
    c.setAttribute("aria-label", (item.cat ? "כל הספרים שתחת " : "") + item.title);
    c.onchange = () => set(item, c.checked);
    return c;
  };
  const book = ([key, title, note]) => {
    const l = node("label", "", "scopeBook");
    l.append(check({ id: key, title }), node("span", title));
    if (note) l.append(node("small", note, "bookNote"));
    return l;
  };
  const category = (key, title) => {
    const d = lazyBranch(title, async () => {
      const r = await call("browse", { cat: key });
      if (r.error) return [node("small", r.error)];
      return [...r.cats.map(([k, t]) => category(k, t)), ...r.books.map(book)];
    });
    const load = d.load;
    d.load = () => load().then(mark);
    d.firstChild.prepend(check({ id: key, title, cat: true }));
    return d;
  };
  function drawChips() {
    chips.replaceChildren(
      ...prefs.searchIn.map((item) => {
        const b = button(item.title + (item.gone ? " · אינו במאגר" : ""), () => set(item, false), "x", "הסרת " + item.title);
        b.classList.toggle("goneChoice", !!item.gone);
        return b;
      }),
    );
    if (prefs.searchIn.length > 1)
      chips.append(
        button("ניקוי הכול", () => put([])),
      );
    if (!prefs.searchIn.length) chips.append(node("small", "סימון קטגוריה בוחר את כל הספרים שבה."));
  }
  async function draw() {
    const mine = ++turn,
      text = field.value.trim();
    const r = await call(text ? "titles" : "browse", text ? { q: text } : { cat: null });
    if (mine !== turn || !box.isConnected) return;
    if (r.error) return list.replaceChildren(node("small", r.error));
    list.replaceChildren(
      ...(text ? [] : r.cats.map(([k, t]) => category(k, t))),
      ...r.books.map(book),
    );
    if (text && !r.books.length) list.append(node("small", "אין ספר בשם הזה"));
    else if (text && r.total > r.books.length) list.append(node("small", "ועוד " + (r.total - r.books.length)));
  }
  field.placeholder = "שם ספר";
  field.maxLength = 80;
  field.setAttribute("aria-label", "ספר להוספה לחיפוש");
  field.oninput = draw;
  field.onkeydown = (e) => {
    if (e.key !== "Enter") return;
    e.preventDefault();
    // Enter takes the only book that is left, or goes to the list.
    const boxes = list.querySelectorAll('input[type="checkbox"]');
    if (field.value.trim() && boxes.length === 1) boxes[0].click();
    else boxes[0]?.focus();
  };
  const v = current();
  if (v?.bid)
    foot.append(
      button("הוספת הספר הפתוח", async () => {
        const r = await call("about", { bid: v.bid });
        if (!r.error && r.title && !has({ id: v.bid })) set({ id: v.bid, title: r.title }, true);
      }, "plus"),
    );
  const ready = button("חיפוש בבחירה", close);
  ready.className = "primary";
  foot.append(node("span", "", "grow"), ready);
  box.append(chips, field, list, foot);
  drawChips();
  queueMicrotask(draw);
  return box;
}
