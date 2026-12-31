
// The work desk: the window as a tool for long hours. Each of its parts is a
// switch of its own, and the dress "שולחן עבודה" turns them all on over the
// classic window. Nothing is taken away: every button runs the same action.
//   hueIcons       the tools are told apart by colour and shape
//   workStart      the window opens at work: the place field stays in the top
//                  bar, and where the home page stood there are two plain lists
//   denseLists     the tree of books and the side lists as close rows
//   plainControls  buttons, fields and the settings as Windows draws them
//   deskGround     a grey desk behind the pages
function atDesk() {
  return !!prefs.workStart;
}
// Filled pictures in a few colours, each on a 24 by 24 field. A dark edge
// keeps them sharp at 20 pixels, on a light ground and on a dark one.
const HUE = {
  edge: "#27313d",
  paper: "#ffffff",
  blue: "#2f72c4",
  sky: "#cfe4fb",
  green: "#2f9a44",
  red: "#cc3a2f",
  yellow: "#f6c62e",
  orange: "#e8862a",
  brown: "#8b5a2b",
  grey: "#8a95a3",
  violet: "#7a4fb0",
};
const hueShape = (d, fill, extra = "") =>
  `<path d="${d}" fill="${fill}" stroke="${HUE.edge}" stroke-width="1" stroke-linejoin="round"${extra}/>`;
const hueLine = (d, colour = HUE.edge, width = 1.6) =>
  `<path d="${d}" fill="none" stroke="${colour}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"/>`;
const hueLens = (x, y, r) =>
  hueLine(`M${x + r * 0.7} ${y + r * 0.7}L${x + r * 0.7 + 4.6} ${y + r * 0.7 + 4.6}`, HUE.brown, 3) +
  `<circle cx="${x}" cy="${y}" r="${r}" fill="${HUE.sky}" stroke="${HUE.edge}" stroke-width="1.5"/>`;
const HUES = {
  // Three books on a shelf.
  tree:
    hueShape("M2.5 4.5H7V20H2.5Z", HUE.red) +
    hueShape("M7.500 7H12V20H7.500Z", HUE.green) +
    hueShape("M13.300 7.300L17.300 6.100L21.400 19L17.400 20.200Z", HUE.blue) +
    hueLine("M3.800 8H5.800M8.800 10.500H10.800", "#ffffff", 1.2) +
    hueLine("M1.500 21H22.500", HUE.brown, 1.8),
  words: hueLens(10, 10, 6.500),
  // A clock, for what was open before.
  history:
    `<circle cx="12" cy="12" r="9" fill="${HUE.paper}" stroke="${HUE.violet}" stroke-width="2.4"/>` +
    hueLine("M12 6.500V12L15.800 14.300", HUE.edge, 1.8),
  // Whole arrows from passage to passage, bent ones for the way back.
  prev: hueShape("M3 9.200H12.500V4.500L21 12L12.500 19.500V14.800H3Z", HUE.blue),
  next: hueShape("M21 9.200H11.500V4.500L3 12L11.500 19.500V14.800H21Z", HUE.blue),
  back:
    hueLine("M5 19.500V16A5.500 5.500 0 0 1 10.500 10.500H16", HUE.edge, 4.4) +
    hueLine("M5 19.500V16A5.500 5.500 0 0 1 10.500 10.500H16", HUE.green, 2.6) +
    hueShape("M15 5L22 10.500L15 16Z", HUE.green),
  on:
    hueLine("M19 19.500V16A5.500 5.500 0 0 0 13.500 10.500H8", HUE.edge, 4.4) +
    hueLine("M19 19.500V16A5.500 5.500 0 0 0 13.500 10.500H8", HUE.green, 2.6) +
    hueShape("M9 5L2 10.500L9 16Z", HUE.green),
  // An open book in a blue binding.
  comments:
    hueShape("M1.500 6.500H22.500V19.500H1.500Z", HUE.blue) +
    hueShape("M3.500 5.200Q8 4 12 6.200V18.500Q8 16.600 3.500 17.600Z", HUE.paper) +
    hueShape("M20.500 5.200Q16 4 12 6.200V18.500Q16 16.600 20.500 17.600Z", HUE.paper) +
    hueLine("M5.500 8.500Q8 8.200 10 9.200M5.500 11.500Q8 11.200 10 12.200M14 9.200Q16 8.200 18.500 8.500M14 12.200Q16 11.200 18.500 11.500", HUE.grey, 1),
  // Two rings of a chain.
  links:
    hueLine("M10 14a4 4 0 0 0 6 0l3-3a4 4 0 0 0-6-6l-1 1", HUE.edge, 4.4) +
    hueLine("M14 10a4 4 0 0 0-6 0l-3 3a4 4 0 0 0 6 6l1-1", HUE.edge, 4.4) +
    hueLine("M10 14a4 4 0 0 0 6 0l3-3a4 4 0 0 0-6-6l-1 1", HUE.green, 2.6) +
    hueLine("M14 10a4 4 0 0 0-6 0l-3 3a4 4 0 0 0 6 6l1-1", HUE.orange, 2.6),
  // Marks of two commentators, each with its line.
  legend:
    hueShape("M3 4H9V10H3Z", HUE.red) +
    `<circle cx="6" cy="17" r="3.200" fill="${HUE.blue}" stroke="${HUE.edge}"/>` +
    hueLine("M12.500 7H21M12.500 17H21", HUE.edge, 2),
  // Two pages side by side.
  pair:
    hueShape("M2.500 4H10.500V20H2.500Z", HUE.paper) +
    hueShape("M13.500 4H21.500V20H13.500Z", HUE.sky) +
    hueLine("M4.500 8H8.500M4.500 11.500H8.500M4.500 15H7.500", HUE.grey, 1.2) +
    hueLine("M15.500 8H19.500M15.500 11.500H19.500M15.500 15H18.500", HUE.blue, 1.2),
  // A pencil.
  write:
    hueShape("M7.500 20.300L3.200 20.800L3.700 16.500Z", "#f1d9b3") +
    hueShape("M3.700 16.500L14.500 5.700L18.300 9.500L7.500 20.300Z", HUE.yellow) +
    hueShape("M14.500 5.700L16.700 3.500Q17.700 2.500 18.700 3.500L20.500 5.300Q21.500 6.300 20.500 7.300L18.300 9.500Z", "#e8788a"),
  // A note with a folded corner.
  notes:
    hueShape("M4 3H20V14.500L14.500 21H4Z", "#ffe98a") +
    hueShape("M14.500 21V14.500H20Z", HUE.yellow) +
    hueLine("M7 8H17M7 11.500H14", HUE.brown, 1.4),
  // A page under a lens.
  find:
    hueShape("M3 2.500H14V19.500H3Z", HUE.paper) +
    hueLine("M5.500 6H11.500M5.500 9H11.500M5.500 12H8.500", HUE.grey, 1.2) +
    hueLens(14.500, 14, 4.200),
  copy: hueShape("M3.500 3H14V15.500H3.500Z", HUE.paper) + hueShape("M9.500 8.500H20.500V21H9.500Z", HUE.sky) + hueLine("M12 12.500H18M12 15.500H18", HUE.blue, 1.2),
  print:
    hueShape("M7 2.500H17V9H7Z", HUE.paper) +
    hueShape("M2.500 8.500H21.500V17H2.500Z", HUE.grey) +
    hueShape("M6.500 13.500H17.500V21.500H6.500Z", HUE.paper) +
    hueLine("M9 16.500H15M9 19H13", HUE.grey, 1.1) +
    `<circle cx="18.500" cy="11" r="1.100" fill="${HUE.green}"/>`,
  // A ribbon between the pages.
  keep: hueShape("M6 2.500H18V21.500L12 17L6 21.500Z", HUE.red),
  bigger: hueLens(10, 10, 6.500) + hueLine("M10 7V13M7 10H13", HUE.green, 2.2),
  smaller: hueLens(10, 10, 6.500) + hueLine("M7 10H13", HUE.red, 2.2),
  // A page that fills the screen.
  full:
    hueShape("M2.500 3.500H21.500V17H2.500Z", HUE.edge) +
    hueShape("M4.500 5.500H19.500V15H4.500Z", HUE.sky) +
    hueLine("M8 21H16M12 17V21", HUE.edge, 2) +
    hueLine("M7 8H17M7 10.500H17M7 13H13", HUE.blue, 1.1),
  look:
    hueShape("M12 3a9 9 0 1 0 0 18c2 0 2-2 1-3s0-3 2-3h3a3 3 0 0 0 3-3c0-5-4-9-9-9Z", "#f1d9b3") +
    `<circle cx="7.300" cy="11.500" r="1.700" fill="${HUE.red}"/><circle cx="10.300" cy="7.300" r="1.700" fill="${HUE.yellow}"/><circle cx="15.300" cy="7.800" r="1.700" fill="${HUE.green}"/><circle cx="8.500" cy="16" r="1.700" fill="${HUE.blue}"/>`,
  // A marker over a marked line.
  ink:
    hueLine("M3 20.500H13", HUE.yellow, 4) +
    hueShape("M9 15.500L11 12L18.500 4.500L21.500 7.500L14 15L10.500 17Z", HUE.green) +
    hueShape("M9 15.500L10.500 17L8 18Z", HUE.edge),
  tabs: hueShape("M2.500 6H10V9.500H21.500V20H2.500Z", HUE.paper) + hueShape("M11.500 6H18.500V9.500H11.500Z", HUE.sky),
  gear:
    `<circle cx="12" cy="12" r="7.500" fill="none" stroke="${HUE.edge}" stroke-width="5.400" stroke-dasharray="3.400 2.490"/>` +
    `<circle cx="12" cy="12" r="7.500" fill="none" stroke="${HUE.grey}" stroke-width="3.400" stroke-dasharray="3.400 2.490"/>` +
    `<circle cx="12" cy="12" r="5.400" fill="${HUE.grey}" stroke="${HUE.edge}"/><circle cx="12" cy="12" r="2.200" fill="${HUE.paper}" stroke="${HUE.edge}"/>`,
  book: hueShape("M5 3H19V21H5Z", HUE.blue) + hueShape("M5 3H8.500V21H5Z", "#1d4f91") + hueLine("M11 7.500H16.500", "#ffffff", 1.4),
  folder: hueShape("M2.500 6H9.500L11.500 8.500H21.500V19.500H2.500Z", HUE.yellow),
};
// Which picture each button of the tool bar and of the strips wears.
const HUE_OF_VIEW = {
  books: "tree",
  search: "words",
  saved: "keep",
  ink: "ink",
  tabs: "tabs",
  related: "links",
  legend: "legend",
  notes: "notes",
  look: "look",
};
const HUE_OF_ID = {
  railComments: "comments",
  railNote: "write",
  railSettings: "gear",
  library: "tree",
  stars: "keep",
  recent: "history",
  settings: "gear",
  find: "find",
  copy: "copy",
  bookmark: "keep",
  full: "full",
};
function hueIcon(name) {
  const i = document.createElement("i");
  i.className = "hue";
  i.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true">' + HUES[name] + "</svg>";
  return i;
}
// Every button keeps its line icon. The picture stands beside it, and the
// dress says which of the two shows, so going to another dress loses nothing.
function hueButtons() {
  const wear = (b, name) => {
    if (!HUES[name] || b.querySelector(":scope > .hue") || !b.querySelector(":scope > i[data-i]")) return;
    b.querySelector(":scope > i[data-i]").after(hueIcon(name));
  };
  for (const b of document.querySelectorAll("#bar button[data-bar]"))
    wear(b, b.dataset.bar === "saved" ? "history" : b.dataset.bar);
  for (const b of document.querySelectorAll(".rail button[data-view]")) wear(b, HUE_OF_VIEW[b.dataset.view]);
  for (const [name, hue] of Object.entries(HUE_OF_ID)) if (id(name)) wear(id(name), hue);
}
// What stands in the window when no source is open: two lists, and no more.
function deskList(title, items, none) {
  const box = node("div", "", "deskList");
  box.append(node("h3", title));
  if (!items.length) box.append(node("p", none, "deskNone"));
  for (const item of items) {
    const b = button(item.label, (e) => openPlace(item.q, e));
    b.prepend(hueIcon("book"));
    b.title = item.q || item.label;
    box.append(b);
  }
  return box;
}
function drawDeskStart() {
  let box = id("deskStart");
  if (!atDesk()) return box?.remove();
  if (!box) {
    box = node("div");
    box.id = "deskStart";
    id("session").after(box);
  }
  box.replaceChildren(
    deskList("נפתחו לאחרונה", prefs.history.slice(0, 16), "עוד לא נפתח מקור"),
    deskList("מקורות שמורים", prefs.saved.slice(0, 16), "אין מקורות שמורים"),
  );
}
function dressDesk() {
  for (const k of PARTS) document.body.classList.toggle(k, !!prefs[k]);
  if (prefs.hueIcons) hueButtons();
  drawDeskStart();
  dock();
}
// The switches of the parts, under the choice of the dress.
function partRows(draw) {
  return [
    node("h4", "חלקי הסגנון"),
    node("small", "כל חלק פועל בכל סגנון. הסגנון ״שולחן עבודה״ מדליק את כולם, וכל סגנון זוכר את שלו."),
    ...PARTS.map((k) => optionRow(option(k), draw)),
  ];
}
