
// Colours. A theme is a small table, and everything on the page is drawn from
// it. The names light, cream and dark are those of earlier versions.
const THEMES = {
  light: ["בהיר", "#f6f7f9 #ffffff #eef2f7 #dbe1e8 #193653 #52677f #145fa2 #a06a22 #132f4c"],
  cream: ["קלף", "#eee7d9 #fffbef #f5efde #dbceba #392f22 #6d5b49 #795221 #a06a22 #4a3622"],
  print: ["דפוס ישן", "#e7e4dc #fdfcf8 #f0ede5 #cfc9bc #141414 #57534b #8f1d22 #a3232a #f6f3ec"],
  olive: ["עלה זית", "#e3e9da #f8faf2 #e9efe0 #cbd5be #26331f #536349 #3b672b #857022 #34482b"],
  sky: ["תכלת", "#dbe8f1 #f6fbff #e3f0f8 #bfd5e4 #12304a #45617a #08608c #8f6a1f #0c5a83"],
  wine: ["ענבים", "#efe4e8 #fffafb #f6ebef #e0cad2 #3b1a28 #71505c #8a2350 #a0692a #561a33"],
  stone: ["אבן ירושלמית", "#e7dac5 #fbf4e6 #f1e5cf #d6c3a4 #40301e #6b563e #93461a #a85c22 #dcc49d"],
  silver: ["כסף", "#e9eaec #f8f8f9 #eceef0 #d1d4d8 #23262b #585d66 #3a4d70 #6d7480 #fbfbfc"],
  dark: ["לילה כחול", "#101b2a #18293d #25364c #354458 #e4edf9 #b1c3da #91c6ff #e3b972 #0e1a29"],
  black: ["שחור", "#000000 #050505 #1b1b1b #303030 #e4e4e4 #a8a8a8 #8ab8ff #d8a657 #000000"],
  candle: ["אור הנר", "#17100a #20170e #322414 #4a3823 #f3dfbd #c5aa83 #ffb968 #f0a640 #120b05"],
  forest: ["יער", "#0d1813 #14241c #1f352a #2f4939 #dcecdf #a3c0ad #86d7a3 #d6b968 #0a130e"],
  garnet: ["רימון", "#190d12 #26141b #391f29 #502f3b #f5dfe4 #cfa7b2 #ff9db3 #e6b06a #14080d"],
  coal: ["פחם", "#1b1c1e #26282b #33363a #43474c #e5e6e8 #b0b5bc #9cc3e6 #d3b06e #151617"],
  window: ["חלון קלאסי", "#f0f0f0 #ffffff #e6e6e6 #b4b4b4 #000000 #474747 #006400 #1c62b0 #f0f0f0"],
  royal: ["כחול וזהב", "#efe4c6 #fbf6e8 #f5ecd3 #dcc88f #2a1a08 #5a4520 #1a4a6e #9a6b12 #123a54"],
  mist: ["אפור וזהב", "#e7e8ea #ffffff #f0f0f2 #d9dadd #1d1d1f #55575e #7c5c0c #b8901c #e7e8ea"],
  sharp: ["ניגודיות גבוהה", "#000000 #000000 #262626 #ffffff #ffffff #f2f2f2 #ffe600 #ffe600 #000000"],
};
const themeKeys = "bg paper soft line ink muted accent gold head".split(" "),
  grainy = ["cream", "print", "stone"];
function rgb(c) {
  const n = parseInt(c.slice(1), 16);
  return [n >> 16, (n >> 8) & 255, n & 255];
}
function blend(a, b, part) {
  const [x, y] = [rgb(a), rgb(b)];
  return (
    "#" +
    x
      .map((n, i) => Math.round(n + (y[i] - n) * part).toString(16).padStart(2, "0"))
      .join("")
  );
}
function light(c) {
  const [r, g, b] = rgb(c).map((n) =>
    n / 255 <= 0.03928 ? n / 255 / 12.92 : ((n / 255 + 0.055) / 1.055) ** 2.4,
  );
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(a, b) {
  const [x, y] = [light(a), light(b)].sort((m, n) => n - m);
  return (x + 0.05) / (y + 0.05);
}
// Move a colour towards the ink until it can be read on this ground.
function legible(c, ground, ink, least = 4.5) {
  let out = c;
  for (let i = 1; i <= 20 && contrast(out, ground) < least; i++)
    out = blend(c, ink, i / 20);
  return out;
}
function hex(c, other) {
  return /^#[0-9a-f]{6}$/i.test(c || "") ? c : other;
}
function themeOf(name) {
  let v;
  if (name === "own") {
    const paper = hex(prefs.own?.paper, "#fbf7ee"),
      dim = light(paper) < 0.18,
      edge = dim ? "#ffffff" : "#000000",
      ink = legible(hex(prefs.own?.ink, "#2b2b2b"), paper, edge, 7),
      accent = legible(hex(prefs.own?.accent, "#7a3e12"), paper, ink);
    const bg = blend(paper, dim ? "#000000" : ink, dim ? 0.35 : 0.09);
    v = {
      bg,
      paper,
      soft: blend(paper, ink, 0.07),
      line: blend(paper, ink, 0.2),
      ink,
      muted: legible(legible(blend(ink, paper, 0.32), paper, ink), bg, ink),
      accent: legible(accent, bg, ink),
      gold: accent,
      head: blend(dim ? paper : accent, "#000000", 0.5),
    };
  } else {
    const list = (THEMES[name] || THEMES.light)[1].split(" ");
    v = Object.fromEntries(themeKeys.map((k, i) => [k, list[i]]));
  }
  v.tone = light(v.paper) < 0.18 ? "dark" : "light";
  v.headInk = light(v.head) > 0.35 ? v.ink : "#f2f5fa";
  v.logo = legible(v.gold, v.head, v.headInk, 4);
  v.press = v.tone === "dark" ? blend(v.accent, v.paper, 0.62) : v.accent;
  if (name === "sharp") v.press = v.accent;
  v.pressInk = contrast("#ffffff", v.press) >= 4.5 ? "#ffffff" : "#101010";
  return v;
}
function nightNow(now = new Date()) {
  if (prefs.auto === "windows")
    return matchMedia("(prefers-color-scheme: dark)").matches;
  if (prefs.auto !== "hours") return false;
  const at = now.getHours() * 60 + now.getMinutes(),
    [from, to] = [prefs.nightFrom, prefs.nightTo].map((t) => {
      const [h, m] = String(t).split(":").map(Number);
      return (h || 0) * 60 + (m || 0);
    });
  return from <= to ? at >= from && at < to : at >= from || at < to;
}
function themeName() {
  const name = nightNow() ? prefs.night : prefs.theme;
  return name === "own" || THEMES[name] ? name : "light";
}
function applyTheme() {
  const name = themeName(),
    v = themeOf(name),
    s = document.body.style;
  for (const k of [...themeKeys, "headInk", "logo", "press", "pressInk"])
    s.setProperty("--" + k, v[k]);
  Object.assign(document.body.dataset, {
    theme: name,
    tone: v.tone,
    frame: prefs.frame,
    width: prefs.width,
  });
  const has = (c, on) => document.body.classList.toggle(c, !!on);
  has("grain", prefs.texture && grainy.includes(name));
  has("still", !prefs.motion);
  has("noDaily", !prefs.daily);
  has("noExamples", !prefs.examples);
  has("noArt", !prefs.art);
  has("noStatus", !prefs.status);
  s.setProperty("--glossFont", prefs.glossFont || prefs.font);
  applyShell();
  for (const [name_] of TOOLS)
    id(name_)?.classList.toggle("off", prefs.tools.includes(name_));
  for (const b of document.querySelectorAll(".rail [data-view]"))
    b.classList.toggle("off", prefs.tools.includes("rail-" + b.dataset.view));
  id("railNote")?.classList.toggle("off", prefs.tools.includes("rail-note"));
  id("railSettings")?.classList.toggle("off", prefs.tools.includes("rail-settings"));
}
setInterval(() => {
  if (prefs.auto !== "off" && document.body.dataset.theme !== themeName()) apply();
}, 30000);
matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => {
  if (prefs.auto === "windows") apply();
});

// Buttons which may be put away. Their actions stay in Ctrl+K and in the keys.
const TOOLS = [
  ["library", "עץ ספרים"],
  ["searchAll", "חיפוש"],
  ["shelfMenu", "ספרייה"],
  ["tabMenu", "לשוניות"],
  ["viewMenu", "תצוגה"],
  ["stars", "שמורים"],
  ["connect", "מצב המאגר"],
  ["comments", "מפרשים"],
  ["relatedBtn", "הפניות"],
  ["note", "הערה (עיפרון)"],
  ["markers", "ציונים"],
  ["points", "ניקוד"],
  ["find", "חיפוש בטקסט"],
  ["copy", "העתקה"],
  ["bookmark", "שמירת מקור"],
  ["type", "מראה (אא)"],
  ["full", "מצב קריאה"],
];
// Only fonts which are really installed are offered.
const FONTS = [
  ["David", "דוד"],
  ["FrankRuehl", "פרנק־ריהל"],
  ["Frank Ruhl Libre", "פרנק־רוהל"],
  ["Narkisim", "נרקיסים"],
  ["Hadassah Friedlaender", "הדסה"],
  ["Guttman Vilna", "וילנא"],
  ["Guttman Frank", "גוטמן פרנק"],
  ["Guttman Drogolin", "דרוגולין"],
  ["Noto Rashi Hebrew", "כתב רש״י"],
  ["Guttman Rashi", "כתב רש״י · גוטמן"],
  ["Noto Serif Hebrew", "Noto Serif"],
  ["Miriam", "מרים"],
  ["Gisha", "גישה"],
  ["Times New Roman", "Times New Roman"],
  ["Arial", "Arial"],
  ["Segoe UI", "Segoe UI"],
];
let fontsHere;
function fonts() {
  if (fontsHere) return fontsHere;
  const c = document.createElement("canvas").getContext("2d"),
    size = (f) => {
      c.font = "72px " + f;
      return c.measureText("אבגדהוזחטיכלמנסעפצקרשת").width;
    };
  const plain = ["monospace", "serif", "sans-serif"].map((f) => [f, size(f)]);
  fontsHere = FONTS.filter(([f]) =>
    plain.some(([p, w]) => Math.abs(size('"' + f + '",' + p) - w) > 0.01),
  );
  if (!fontsHere.length) fontsHere = [["Arial", "Arial"]];
  return fontsHere;
}

// Every setting stands here once. From this table come the settings screen,
// the pane beside the text and the list of actions.
const after = {
  columns: () => setColumns(),
  repaint: () => repaint(),
  sides: () => restoreSides(),
  tabs: () => moveTabs(),
  bars: () => drawShell(),
  searchPlace: () => leaveSearch(),
  pane: () => current()?.groups && drawPane(current()),
  paint: () => {
    repaint();
    paintSoon();
  },
  history: () => {
    if (!prefs.keep) prefs.last = null;
    remember();
  },
  status: () => drawStatus(),
  walk: () => drawWalk(),
  trail: () => drawTrail(),
  week: () => drawToday(),
  dress: () => {
    latest();
    placeSides();
    drawShell();
  },
};
const pick_ = (o) => () => Object.entries(o);
const OPTIONS = [
  // key, tab, label, hint, choices or range, more
  ["frame", "look", "מסגרת הדף", "קו עדין, מסגרת כפולה כבספרים, או דף בלי מסגרת", pick_({ line: "קו עדין", double: "מסגרת כפולה", none: "ללא" }), { isNew: 1 }],
  ["texture", "look", "מרקם נייר", "גרעיניות עדינה בערכות קלף, דפוס ישן ואבן ירושלמית", null, { isNew: 1 }],
  ["motion", "look", "מעברים חלקים", "חלוניות ותפריטים נפתחים בתנועה קצרה", null, { isNew: 1 }],
  ["hueIcons", "look", "סמלים בצבע", "לכל כלי צבע וצורה משלו, בסרגל העליון ובסרגלי הצד", null, { after: "dress", part: 1 }],
  ["workStart", "look", "פתיחה ישר לעבודה", "שדה מראה המקום קבוע בסרגל העליון, ובמקום דף הבית שתי רשימות: נפתחו לאחרונה ושמורים", null, { after: "dress", part: 1 }],
  ["denseLists", "look", "רשימות צפופות", "עץ הספרים והרשימות שבצד בשורות צמודות, בלי מסגרת לכל שורה", null, { after: "dress", part: 1 }],
  ["plainControls", "look", "פקדים רגילים", "כפתורים, שדות וחלון ההגדרות בפינות ישרות, כמו בתוכנות Windows", null, { after: "dress", part: 1 }],
  ["deskGround", "look", "משטח עבודה אפור", "רקע כהה יותר מאחורי הדפים, כדי שיבלטו", null, { after: "dress", part: 1 }],
  ["auto", "look", "מעבר אוטומטי ליום וללילה", "החלפה בין ערכת היום לערכת הלילה", pick_({ off: "כבוי", windows: "לפי Windows", hours: "לפי שעות" }), { isNew: 1, redraw: 1 }],
  ["font", "text", "גופן המקור", "", () => fonts()],
  ["glossFont", "text", "גופן המפרשים", "למשל כתב רש״י", () => [["", "כמו המקור"], ...fonts()], { isNew: 1 }],
  ["size", "text", "גודל האותיות", "Ctrl עם + או −", [15, 48, 1]],
  ["relative", "text", "גודל המפרשים באחוזים", "ביחס לאותיות המקור", [70, 130, 1]],
  ["space", "text", "גובה השורה", "", [1.2, 2.5, 0.05]],
  ["width", "text", "רוחב הטקסט", "שורות קצרות נוחות יותר לקריאה רצופה", pick_({ auto: "לפי החלון", medium: "בינוני", narrow: "צר" }), { isNew: 1 }],
  ["align", "text", "יישור", "", pick_({ start: "לימין", justify: "לשני הצדדים" })],
  ["density", "text", "צפיפות המסך", "", pick_({ compact: "קומפקטית", dense: "צפופה", roomy: "מרווחת" })],
  ["marks", "text", "ניקוד וטעמים", "F6 מחליף", () => Object.entries(markLabels), { after: "repaint" }],
  ["flow", "text", "טקסט רציף", "בלי מעבר פסקה בין שורות המאגר"],
  ["numbers", "text", "מספור שורות המקור", ""],
  ["linkMarks", "marks", "סימון שורות שיש עליהן פירוש", "נקודה ליד השורה כשחלונית המפרשים פתוחה, ובטקסט רציף קו מנוקד מתחתיה"],
  ["emptyComments", "marks", "מפרשים בלי פירוש על הקטע", "מפרש שאין לו פירוש על הקטע או על השורה שנבחרה", pick_({ end: "בסוף הרשימה", hide: "מוסתרים", keep: "במקומם" }), { after: "pane" }],
  ["multiComments", "marks", "לחיצה על מפרש מוסיפה אותו לנבחרים", "כך מוצגים כמה מפרשים יחד, כמו ש״ך וט״ז. גם בלי ההגדרה: Ctrl עם לחיצה"],
  ["oneScroll", "marks", "כל המפרשים בגלילה אחת", "המפרשים זה אחר זה ברצף אחד, בלי גלילה נפרדת לכל מפרש", null, { after: "repaint" }],
  ["followWords", "marks", "מילה ליד סמל הסנכרון", "״מסונכרן״, ״נעול״ או ״ידני״ ליד הסמל שבראש כל מפרש. בלעדיה רק הסמל"],
  ["quietGlosses", "marks", "תצוגה נקייה של המפרשים", "מראה המקום, המספר, ״שורה״ וכפתור ההעתקה מופיעים רק כשהעכבר על הפירוש", null, { after: "repaint" }],
  ["headCopy", "marks", "העתקה ליד שם המפרש", "כפתור ההעתקה עומד בכותרת המפרש, ליד סמל הספר, ומעתיק את מה שמוצג ממנו עם מראה המקום. בלעדיו ההעתקה רק ליד כל פירוש", null, { after: "repaint" }],
  ["openingBold", "marks", "הדגשת דיבור המתחיל", "המילים הראשונות של כל פירוש באותיות גדולות ומודגשות. כל עוד לא שינית, פועל יחד עם שני הטורים", null, { after: "repaint", now: () => boldOpenings() }],
  ["openingMarks", "marks", "סימון דיבור המתחיל בתוך המקור", "קו כחול מתחת למילים שהפירושים המוצגים עוסקים בהן, ולחיצה עליהן מביאה את הפירוש. כל עוד לא שינית, פועל יחד עם שני הטורים", null, { after: "repaint", now: () => markedOpenings() }],
  ["names", "marks", "שם המפרש ליד כל ציון", "למשל ש״ך א", null, { after: "repaint" }],
  ["cites", "marks", "מראי מקומות לחיצים", "לחיצה על מראה מקום בתוך הטקסט פותחת אותו", null, { after: "repaint" }],
  ["peek", "marks", "הצצה בריחוף", "ריחוף על ציון מציג את תחילת הפירוש"],
  ["sync", "marks", "הדגשת שורות קשורות", "ריחוף על שורה מדגיש את הפירושים שלה"],
  ["autoFollow", "marks", "סנכרון גלילת מפרשים", "גלילת המקור מעבירה כל מפרש שאינו נעול לקטע המקושר"],
  ["seif", "marks", "מעבר לסעיף המקביל", "בהשוואת טור ושו״ע, לחיצה מעבירה גם את הצד השני"],
  ["acts", "work", "סרגל פעולות על מילים מסומנות", "הדגשה, העתקה, חיפוש, הערה ופתיחה", null, { isNew: 1 }],
  ["rightMenu", "work", "תפריט בלחיצה ימנית על הטקסט", "העתקה, חיפוש, הדגשה, הערה, מפרשים על השורה ופתיחה בלשונית. בכיבוי לחיצה ימנית פותחת את סרגל הפעולות, כמו קודם"],
  ["words", "work", "בחירה בעכבר של מילים שלמות", "גרירה שנגמרת באמצע מילה בוחרת את כולה"],
  ["noteInk", "work", "סימון מקומות שיש עליהם הערה", "קו מתחת למילים ועיפרון בסוף השורה", null, { after: "paint", isNew: 1 }],
  ["arrows", "work", "חצים עוברים בין קטעים", "אחרי לחיצה על שורה או על פירוש. בכיבוי החצים גוללים", null, { isNew: 1 }],
  ["clickComments", "work", "לחיצה על קטע מציגה את המפרשים שלו", "בכיבוי הלחיצה אינה פותחת את המפרשים ואינה מסננת אותם. הם נפתחים בלחיצה ימנית ← ״מפרשים על השורה הזאת״, ב־F7 ובכפתור", null, { after: "repaint" }],
  ["copyPlain", "work", "העתקה מגמרא בלי סימני שאלה וקריאה", "סימן שאלה, סימן קריאה והקו שבין חלקי המשפט יורדים מהטקסט המועתק. פסיקים, נקודות ומירכאות נשארים, ומה שמוצג אינו משתנה"],
  ["wheelNext", "work", "גלילה בסוף הקטע עוברת לדף הבא", "המשך גלילה בעכבר בסוף הדף או הפרק פותח את הבא, ובראשו את הקודם"],
  ["preview", "work", "תצוגה מקדימה לתוצאות חיפוש", "ריחוף על תוצאה מציג את השורות שסביבה, לפני הפתיחה"],
  ["searchPlace", "work", "מקום החיפוש ותוצאותיו", "בסרגל הצד לצד הטקסט, בסרגל עם התוצאות במקום המפרשים, בחלונית שנפתחת מעל הדף, או באזור העיון עצמו, שחוזר בפתיחת תוצאה או ב־Esc", pick_(SEARCH_PLACES), { after: "searchPlace" }],
  ["walk", "work", "מעבר בין תוצאות חיפוש בזמן הקריאה", "פס קטן עם התוצאה הבאה והקודמת. גם F3 ו־Shift+F3", null, { after: "walk", isNew: 1 }],
  ["trail", "screen", "נתיב מעל המקור", "המדף, הספר והסימן. כל שלב פותח רשימה של השכנים שלו", null, { after: "trail" }],
  ["trailHover", "screen", "הרשימות שבנתיב נפתחות בריחוף", "כמו תפריט של Windows XP: העכבר על שלב פותח את הרשימה, ועל מדף ברשימה את מה שבתוכו, זה לצד זה. בכיבוי הן נפתחות בלחיצה"],
  ["week", "screen", "התאריך ופרשת השבוע בדף הבית", "עם שניים מקרא ואחד תרגום לכל יום, וסימון מה נלמד", null, { after: "week" }],
  ["abroad", "screen", "סדר הפרשיות", "", pick_({ no: "ארץ ישראל", yes: "חוץ לארץ" }), { after: "week" }],
  ["columns", "screen", "מקור ומפרשים בשני טורים", "המקור מימין וכל המפרשים משמאל, כל טור בגלילה משלו. ההדגשה של דיבור המתחיל והסימון שלו במקור הם מתגים נפרדים, בציונים וקישורים", null, { after: "columns" }],
  ["barNames", "tools", "שמות ליד הסמלים בסרגל העליון", "בממשק הקלאסי. כך קל יותר למצוא כל כפתור", null, { after: "bars" }],
  ["tabsAt", "screen", "מקום הלשוניות", "למעלה, למטה, או ברשימה בסרגל הצד שנפתחת בכפתור ״לשוניות״", pick_({ auto: "לפי סגנון הממשק", top: "למעלה", bottom: "למטה", side: "בסרגל הצד" }), { after: "tabs" }],
  ["railNames", "screen", "סרגלי צד עם שמות", "שם קצר מתחת לכל סמל בסרגלי הצד", null, { after: "sides" }],
  ["smallRails", "screen", "סרגלי צד צרים יותר", "סמלים קטנים יותר, ועוד מקום לטקסט. עובד גם עם השמות", null, { after: "sides" }],
  ["rails", "screen", "סרגלי צד", "פס סמלים שפותח חלוניות לצד הטקסט", null, { after: "sides" }],
  ["status", "screen", "שורת מיקום בתחתית", "הסעיף שבו עומדים, מעבר לסעיף אחר וגודל האותיות", null, { after: "status", isNew: 1 }],
  ["daily", "screen", "הדף היומי בדף הבית", "", null, { isNew: 1 }],
  ["examples", "screen", "דוגמאות לחיפוש בדף הבית", "", null, { isNew: 1 }],
  ["art", "screen", "ציור הספר בדף הבית", "", null, { isNew: 1 }],
  ["ready", "start", "סמן מוכן להקלדה בפתיחה", "אפשר להקליד מקור מיד עם פתיחת התוכנה", null, { isNew: 1 }],
  ["place", "start", "זכירת גודל החלון ומקומו", "", null, { isNew: 1 }],
  ["resume", "start", "פתיחת הלשוניות מהפעם הקודמת", ""],
  ["keep", "start", "שמירת היסטוריה במחשב", "", null, { after: "history" }],
  ["noteRoom", "work", "כתיבת חידושים בהערות", "עיצוב ומספור, כתיבה רחבה, מראה מקום וציטוט בלחיצה, ספירת מילים, וטיוטה שנשמרת במחשב תוך כדי כתיבה"],
  ["noteWindow", "work", "הערה נפתחת בחלון כתיבה גדול", "דף לבן על רוב המסך, עם הדגשה, קו תחתון ומספור באותיות. בכיבוי ההערה נפתחת בחלונית, ומשם אפשר לעבור ל״כתיבה רחבה״. פועל כשכתיבת חידושים בהערות פועלת"],
  ["notePaper", "work", "דף לבן לכתיבת הערות", "שדה ההערה לבן כמו נייר, בגופן המקור"],
  ["dailyBackups", "work", "גיבויים יומיים של ההערות", "לפני השינוי הראשון בכל יום. 14 האחרונים נשמרים, ובחלונית ההערות אפשר לראות מה יש בכל אחד ולשחזר"],
  ["pdfText", "start", "חיפוש וקריאה בקובצי PDF", "בקבצים שיש בהם טקסט. בכיבוי הם נפתחים בתוכנה אחרת, כמו קודם"],
  ["ownSearch", "start", "חיפוש בספרים האישיים גם בלי אינדקס", "כשאין אינדקס החיפוש של אוצריא, החיפוש נעשה בספרים האישיים בלבד"],
].map(([key, tab, label, hint, choices, more]) => ({ key, tab, label, hint, choices, ...more }));
const TABS = {
  look: "צבעים ומראה",
  text: "טקסט וגופן",
  marks: "ציונים וקישורים",
  work: "סימון והערות",
  screen: "חלוניות ודף הבית",
  tools: "כפתורים",
  start: "פתיחה ונתונים",
  fresh: "חדש ב־" + VERSION,
};
function setOption(o, value) {
  prefs[o.key] = value;
  if(o.key==="autoFollow") reading.update();
  apply();
  after[o.after]?.();
}
function optionRow(o, redraw) {
  const row = node("label", "", "opt"),
    text = node("span", "", "optText"),
    name = node("strong", o.label);
  text.append(name);
  if (o.hint) text.append(node("small", o.hint));
  row.dataset.key = o.key;
  if (!o.choices) {
    const box = node("input");
    box.type = "checkbox";
    box.className = "switch";
    box.setAttribute("role", "switch");
    box.checked = o.now ? o.now() : !!prefs[o.key];
    box.onchange = () => {
      setOption(o, box.checked);
      // A switch that was never set may follow this one.
      for (const x of OPTIONS)
        if (x.now)
          for (const b of document.querySelectorAll('.opt[data-key="' + x.key + '"] input')) b.checked = x.now();
      save();
    };
    row.append(text, box);
    return row;
  }
  if (Array.isArray(o.choices)) {
    const [min, max, by] = o.choices,
      range = node("input"),
      out = node("b", String(prefs[o.key]));
    Object.assign(range, { type: "range", min, max, step: by });
    range.value = prefs[o.key];
    range.setAttribute("aria-label", o.label);
    range.oninput = () => {
      out.textContent = range.value;
      setOption(o, Number(range.value));
    };
    range.onchange = save;
    row.append(text, range, out);
    return row;
  }
  const c = node("select");
  for (const [k, t] of o.choices()) c.add(new Option(t, k));
  if (![...c.options].some((x) => x.value === prefs[o.key]))
    c.add(new Option(prefs[o.key], prefs[o.key]));
  c.value = prefs[o.key];
  c.onchange = () => {
    setOption(o, c.value);
    save();
    if (o.redraw) redraw?.();
  };
  row.append(text, c);
  return row;
}
function swatches(key, redraw) {
  const box = node("div", "", "swatches");
  for (const name of [...Object.keys(THEMES), "own"]) {
    const v = themeOf(name),
      b = button("", () => {
        prefs[key] = name;
        apply();
        save();
        redraw();
      });
    b.className = "swatch";
    b.dataset.name = name;
    b.setAttribute("aria-pressed", String(prefs[key] === name));
    b.style.cssText = `--s-bg:${v.bg};--s-paper:${v.paper};--s-ink:${v.ink};--s-accent:${v.accent};--s-gold:${v.gold};--s-head:${v.head}`;
    const page = node("span", "", "swatchPage");
    page.append(node("b", "אבג"), node("i"), node("i"));
    b.append(page, node("span", name === "own" ? "ערכה אישית" : THEMES[name][0]));
    box.append(b);
  }
  return box;
}
function themeRows(root, redraw) {
  root.append(node("h4", prefs.auto === "off" ? "ערכת צבעים" : "ערכת היום"), swatches("theme", redraw));
  if (prefs.auto !== "off") {
    root.append(node("h4", "ערכת הלילה"), swatches("night", redraw));
    if (prefs.auto === "hours") {
      const row = node("div", "", "row hours");
      for (const [key, label] of [
        ["nightFrom", "הלילה מתחיל ב־"],
        ["nightTo", "ונגמר ב־"],
      ]) {
        const l = node("label"),
          t = node("input");
        t.type = "time";
        t.value = prefs[key];
        t.onchange = () => {
          if (!t.value) return;
          prefs[key] = t.value;
          apply();
          save();
        };
        l.append(label, t);
        row.append(l);
      }
      root.append(row);
    }
  }
  if (prefs.theme === "own" || (prefs.auto !== "off" && prefs.night === "own")) {
    const row = node("div", "", "row ownColours");
    prefs.own ??= { paper: "#fbf7ee", ink: "#2b2b2b", accent: "#7a3e12" };
    for (const [key, label] of [
      ["paper", "דף"],
      ["ink", "אותיות"],
      ["accent", "הדגשה"],
    ]) {
      const l = node("label"),
        c = node("input");
      c.type = "color";
      c.value = prefs.own[key];
      c.oninput = () => {
        prefs.own[key] = c.value;
        apply();
      };
      c.onchange = () => {
        save();
        redraw();
      };
      l.append(c, label);
      row.append(l);
    }
    root.append(
      row,
      node("small", "אם האותיות אינן ברורות על צבע הדף, עיון מחזקת אותן מעט."),
    );
  }
}
let settingsTab = "look";
const option = (key) => OPTIONS.find((o) => o.key === key);
function settings(tab) {
  if (TABS[tab]) settingsTab = tab;
  modal("הגדרות", true);
  const box = node("div", "", "settings"),
    side = node("div", "", "settingsTabs"),
    main = node("div", "", "settingsMain"),
    find = node("input");
  side.setAttribute("role", "tablist");
  find.placeholder = "חיפוש הגדרה";
  find.setAttribute("aria-label", "חיפוש הגדרה");
  find.maxLength = 60;
  const draw = () => {
    const top = dialog.scrollTop,
      words = fold(find.value).split(/\s+/).filter(Boolean);
    main.replaceChildren();
    for (const b of side.querySelectorAll("button"))
      b.setAttribute("aria-selected", String(!words.length && b.dataset.tab === settingsTab));
    if (words.length) {
      const hit = (...t) => words.every((w) => fold(t.join(" ")).includes(w));
      const list = OPTIONS.filter((o) => hit(o.label, o.hint, TABS[o.tab]));
      main.append(...list.map((o) => optionRow(o, draw)));
      if (hit("סגנון ממשק תצוגה מראה", ...Object.values(SHELLS).map((s) => s.name + " " + s.hint)))
        main.append(node("h4", "סגנון הממשק"), shellPicker(draw));
      if (hit("צבע ערכה נושא מראה כהה בהיר לילה", ...Object.values(THEMES).map((t) => t[0])))
        themeRows(main, draw);
      const tools = TOOLS.filter((t) => hit("כפתור", t[1]));
      if (tools.length) main.append(...tools.map(([k, t]) => toolRow(k, t)));
      if (!main.children.length) main.append(node("p", "לא נמצאה הגדרה כזאת."));
      return;
    }
    if (settingsTab === "look") {
      main.append(node("h4", "סגנון הממשק"), shellPicker(draw), ...partRows(draw));
      themeRows(main, draw);
    }
    if (settingsTab === "tools") {
      main.append(node("small", "כפתור שכיבית נעלם מהמסך. הפעולה עצמה נשארת בקיצורי המקשים וב־Ctrl+K."));
      main.append(node("h4", "סרגל הכלים"), ...TOOLS.map(([k, t]) => toolRow(k, t)));
      main.append(
        node("h4", "הסרגל העליון בממשק הקלאסי"),
        node("small", "אפשר להסתיר כפתור, לשנות את הסדר, ולהוסיף כל פקודה מ־Ctrl+K כפתור עם שם."),
        barEditor(draw),
        node("h4", "סרגלי הצד"),
        node("small", "כל חלונית: אם הסמל שלה מוצג, באיזה צד, ובאיזה סדר."),
        ...["railNames", "smallRails"].map((k) => optionRow(option(k), draw)),
        railEditor(draw),
      );
    }
    if (settingsTab === "fresh")
      main.append(
        node("h4", "בגרסה " + VERSION),
        node("small", "הערה נפתחת בחלון כתיבה גדול, עם הדגשה, קו תחתון ומספור באותיות. בחיפוש בפירושים המוצגים התוצאות מסומנות, ו־Enter עובר לבאה. הקו הכחול שמתחת למילים במקור נדלק ונכבה גם מתפריט ״ציונים״."),
        ...["noteWindow", "trailHover"].map((k) => optionRow(option(k), draw)),
        node("small", "סגנון ממשק רביעי, ״שולחן עבודה״: הקלאסי ככלי עבודה צפוף. כל אחד מחמשת חלקיו הוא מתג שפועל בכל סגנון."),
        ...PARTS.map((k) => optionRow(option(k), draw)),
        node("h4", "מגרסה 2.3"),
        node("small", "הנעץ שעל כל לשונית נועל אותה, ולחיצה נוספת משחררת. ״פתיחה כספר״ מופיעה כבר בתצוגה הראשונה של המפרש."),
        ...["tabsAt", "searchPlace", "wheelNext", "clickComments", "copyPlain"].map((k) => optionRow(option(k), draw)),
        node("h4", "מגרסה 2.2"),
        node("small", "תיקונים בלבד: הערה שנסגרה בלי שמירה אינה דורסת עוד הערה שמורה ומחכה כטיוטה, לשונית מוצמדת נשארת מוצמדת, סימנים בכתיב המקובל כמו ער ושדמ נפתחים, והתוכנה נפתחת גם כשקובץ ההעדפות פגום בחלקו."),
        node("h4", "מגרסה 2.1"),
        node("small", "בחיפוש המילים אפשר לבחור ספרים או קטגוריות שלמות, שרק בהם ייעשה החיפוש. בתחתית הסרגל הימני יש כפתור לכל ההגדרות."),
        ...["openingBold", "openingMarks", "smallRails"].map((k) => optionRow(option(k), draw)),
        node("h4", "מגרסה 2.0"),
        node("small", "כל אחד מאלה אפשר לכבות כאן או בלשונית שלו. סידור הסרגלים נמצא בלשונית ״כפתורים״, והמדריך מפרט כל אחד."),
        ...["columns", "multiComments", "oneScroll", "quietGlosses", "emptyComments", "noteRoom", "notePaper", "dailyBackups", "rightMenu", "ownSearch", "pdfText"].map((k) => optionRow(option(k), draw)),
        node("h4", "מגרסה 1.9"),
        node("h4", "קריאה וחיפוש"),
        optionRow(option("preview"), draw),
        optionRow(option("trail"), draw),
        node("small", "הסימן ״?״ שבסוף הנתיב מספר על הספר ועל המחבר, ומשם אפשר לחפש בכל ספריו. בעץ הספרים אפשר להקליד גם שם של מחבר, ובלשונית ״הספר הפתוח״ יש חיפוש בתוכן העניינים."),
        node("h4", "דף הבית"),
        optionRow(option("week"), draw),
        optionRow(option("abroad"), draw),
        node("h4", "לשוניות ושמורים"),
        node("small", "לחיצה ימנית על לשונית מצמידה אותה, סוגרת או מעבירה לחלון נפרד. לשונית מוצמדת חוזרת בפתיחה הבאה. Ctrl+Shift+T מחזיר לשונית שנסגרה. את המקורות השמורים אפשר לסדר בתיקיות, בגרירה או בכפתור שלידם."),
        node("h4", "מגרסה 1.8"),
        node("small", "בחיפוש אפשר לבחור אם המילים רצופות, קרובות זו לזו או בכל מקום באותה שורה, להוציא מילים מהתוצאות, ולחפש רק במפרשים על המקור הפתוח. הכפתור ״שמירת החיפוש״ שמעל התוצאות שומר אותו לפעם הבאה."),
        optionRow(option("walk"), draw),
        ownRows(),
        node("h4", "סגנון הממשק"),
        shellPicker(draw),
        node("small", "הסגנון הקלאסי הוא ברירת המחדל. כל סגנון זוכר את הצבעים והגופן שלו, והחזרה ל״עיון״ מחזירה את המסך כפי שהיה."),
        optionRow(option("rails"), draw),
        optionRow(option("marks"), draw),
        optionRow(option("autoFollow"), draw),
        node("h4", "מתגים מגרסאות קודמות"),
        optionRow(option("words"), draw),
      );
    main.append(
      ...OPTIONS.filter((o) =>
        settingsTab === "fresh" ? o.isNew && o.key !== "walk" : o.tab === settingsTab && !o.part,
      ).map((o) => optionRow(o, draw)),
    );
    if (settingsTab === "start") main.append(ownRows());
    if (settingsTab !== "fresh")
      main.append(button("איפוס הלשונית הזאת", () => {
        resetOptions(settingsTab);
        draw();
      }));
    if (settingsTab === "start")
      main.append(
        button("איפוס כל ההגדרות", () => {
          Object.keys(TABS).forEach(resetOptions);
          draw();
        }),
        node("small", "עיון " + VERSION + " · הנתונים נשמרים במחשב זה בלבד. האיפוס אינו נוגע בהערות, בהדגשות ובמקורות השמורים."),
      );
    dialog.scrollTop = top;
  };
  for (const [key, label] of Object.entries(TABS)) {
    const b = button(label, () => {
      settingsTab = key;
      find.value = "";
      draw();
      dialog.scrollTop = 0;
    });
    b.dataset.tab = key;
    b.setAttribute("role", "tab");
    side.append(b);
  }
  side.onkeydown = (e) => {
    const d = { ArrowDown: 1, ArrowUp: -1 }[e.key],
      list = [...side.children],
      i = list.indexOf(document.activeElement);
    if (!d || i < 0) return;
    e.preventDefault();
    const b = list[(i + d + list.length) % list.length];
    b.focus();
    b.click();
  };
  find.oninput = draw;
  const start = node("div", "", "settingsSide");
  start.append(find, side);
  box.append(start, main);
  panel.append(box);
  draw();
}
function toolRow(key, label) {
  const row = node("label", "", "opt"),
    box = node("input"),
    text = node("span", "", "optText");
  text.append(node("strong", label));
  row.dataset.key = "tool-" + key;
  box.type = "checkbox";
  box.className = "switch";
  box.setAttribute("role", "switch");
  box.checked = !prefs.tools.includes(key);
  box.onchange = () => {
    prefs.tools = prefs.tools.filter((t) => t !== key);
    if (!box.checked) prefs.tools.push(key);
    apply();
    save();
  };
  row.append(text, box);
  return row;
}
const firstPrefs = structuredClone(prefs);
function resetOptions(tab) {
  if (tab === "fresh") return;
  // A fresh profile wears the classic dress, and each dress sets some values
  // of its own. The reset goes back to those, as a new profile has them.
  if (tab === "look") {
    for (const k of ["shells", "theme", "night", "nightFrom", "nightTo"])
      prefs[k] = structuredClone(firstPrefs[k]);
    prefs.shell = "classic";
    prefs.theme = SHELLS.classic.set.theme;
  }
  const dress = SHELLS[shellName()].set,
    changed = [];
  for (const o of OPTIONS)
    if (o.tab === tab) {
      prefs[o.key] = o.key in dress ? dress[o.key] : structuredClone(firstPrefs[o.key]);
      if (o.after && !changed.includes(o.after)) changed.push(o.after);
    }
  if (tab === "marks") prefs.hidden = [];
  if (tab === "tools") {
    prefs.tools = [];
    prefs.barOrder = prefs.railSides = null;
    arrangeBar();
    arrangeRails();
  }
  apply();
  repaint();
  if (tab === "screen" || tab === "look") restoreSides();
  // What each setting redraws when it is changed by hand.
  for (const name of changed) after[name]?.();
  drawStatus();
  save();
}
// The same choices beside the text, so that the page is seen as it changes.
function openLook() {
  const root = host("look", "מראה");
  const draw = () => {
    const top = scrollerOf(root).scrollTop;
    root.replaceChildren();
    root.append(node("h4", "סגנון הממשק"), shellPicker(draw));
    themeRows(root, draw);
    root.append(
      optionRow(option("auto"), draw),
      ...["size", "space", "relative", "font", "glossFont", "width", "frame"].map((k) =>
        optionRow(option(k)),
      ),
    );
    root.append(
      button("כל ההגדרות", () => settings(), "tune"),
    );
    scrollerOf(root).scrollTop = top;
  };
  draw();
}

// The line at the bottom: where in the siman the reader stands.
const units = { S: "סעיף", T: "פסוק", R: "הלכה" };
let here_ = 0,
  statusWait = 0;
function unitOf(v, i) {
  if (v.kind === "S") return v.seifs?.[i] ? "סעיף " + hebrew(v.seifs[i]) : null;
  const m = units[v.kind] && /^\(([א-ת]{1,4})\)/.exec(v.lines[i] || "");
  return m ? units[v.kind] + " " + m[1] : null;
}
function drawStatus() {
  const v = current(),
    bar = id("status");
  bar.hidden = !v || !prefs.status;
  if (bar.hidden) return;
  const rows = [...$("section").children],
    inner = $("section").scrollHeight > $("section").clientHeight + 4 &&
      getComputedStyle($("section")).overflowY !== "visible",
    top = inner
      ? $("section").getBoundingClientRect().top
      : $("nav").getBoundingClientRect().bottom,
    bottom = bar.getBoundingClientRect().top;
  let i = rows.findIndex((p) => p.getBoundingClientRect().bottom > top + 30);
  if (i < 0) i = rows.length - 1;
  here_ = i;
  let shown = unitOf(v, i);
  for (let j = i; !shown && j >= 0; j--) shown = unitOf(v, j);
  const text = $("section").getBoundingClientRect(),
    high = inner ? $("section").scrollHeight : text.height,
    past = inner
      ? $("section").scrollTop + $("section").clientHeight
      : bottom - text.top,
    // At the very end the last few points under the text do not count.
    share = Math.max(0, Math.min(1, past / Math.max(1, high))),
    part = share > 0.985 ? 1 : share;
  id("where").textContent =
    (shown || "קטע " + (i + 1) + " מתוך " + rows.length) + " ▴";
  id("whole").textContent = v.sourceLabel || v.label;
  id("done").style.width = Math.round(part * 100) + "%";
  id("percent").textContent = Math.round(part * 100) + "%";
}
function statusSoon() {
  if (statusWait) return;
  statusWait = requestAnimationFrame(() => {
    statusWait = 0;
    drawStatus();
  });
}
document.addEventListener("scroll", statusSoon, true);
window.addEventListener("resize", statusSoon);
new ResizeObserver(statusSoon).observe($("section"));
function partItems() {
  const v = current();
  return !v || $("section").children.length > 400
    ? []
    : v.lines.map((t, i) => {
        if (isHeading(v, i)) return [t.slice(0, 60), () => scrollTo(0, 0)];
        const words = visibleText(t).replace(/^\([א-ת]{1,4}\)\s*/, "");
        return [
          (i === here_ ? "✓ " : "") +
            (unitOf(v, i) || (/^(סימן|פרק|דף) /.test(t) ? t.slice(0, 30) : "קטע " + (i + 1))),
          () => flashLine($("section").children[i]),
          words.slice(0, 38) + (words.length > 38 ? "…" : ""),
        ];
      });
}
dropdown("where", partItems);
function resize_(d) {
  prefs.size = Math.max(15, Math.min(48, Number(prefs.size) + d));
  apply();
  save();
}
click("smaller", () => resize_(-1));
click("bigger", () => resize_(1));
click("statusOff", () => {
  prefs.status = false;
  apply();
  drawStatus();
  save();
  notice("שורת המיקום הוסתרה. אפשר להחזיר אותה בהגדרות ← חלוניות ודף הבית");
});
// The parts of the open passage, to go to one of them, without the status line.
function goToPart() {
  const items = partItems();
  if (!items.length) return notice("אין חלקים לבחירה בקטע הזה");
  modal("מעבר לסעיף בקטע");
  for (const [label, go, hint] of items)
    panel.append(
      button(
        label + (hint ? " · " + hint : ""),
        () => {
          dialog.close();
          go();
        },
        null,
      ),
    );
}
click("flip", () => {
  if (viewing("look") && railsOn()) closeSide(sideOf("look"));
  else openLook();
});

// The books of the user's own: how many there are, and where from.
function ownRows() {
  const box = node("div", "", "ownBooks"),
    text = node("small", "בודק…"),
    row = node("div", "", "row");
  const draw = async (more) => {
    const r = await ownPlace(more);
    if (!r) return;
    text.textContent =
      (r.count ? r.count + " ספרים אישיים, והם מופיעים בעץ הספרים ובחיפוש. " : "") +
      "ספר שמוסיפים באוצריא מופיע כאן מעצמו. אפשר גם לבחור תיקייה של קובצי TXT, Word, HTML, EPUB, ODT ו־Markdown, בלי להוסיף אותה באוצריא. הקבצים נקראים ואינם משתנים." +
      (r.folder ? " התיקייה שנבחרה: " + r.folder : "");
    row.replaceChildren(
      button(r.folder ? "תיקייה אחרת" : "בחירת תיקייה", () => draw(), "shelf"),
      ...(r.folder ? [button("הסרת התיקייה מהרשימה", () => draw({ off: true }))] : []),
    );
  };
  box.append(node("h4", "ספרים אישיים"), text, row);
  draw({ ask: true });
  return box;
}

// All the actions in one list, with the settings and the open tabs.
function actions() {
  // The commands, from their list in commands.js.
  const list = commandsNow().map((c) => [c.label, c.run, c.keys]);
  tabs.forEach((t, i) => {
    if (i !== active) list.push(["לשונית: " + t.data.label, () => show(i)]);
  });
  for (const [name, s] of Object.entries(SHELLS))
    list.push(["ממשק: " + s.name, () => chooseShell(name), shellName() === name ? "✓" : ""]);
  for (const name of [...Object.keys(THEMES), "own"])
    list.push([
      "צבע: " + (name === "own" ? "ערכה אישית" : THEMES[name][0]),
      () => {
        if (nightNow()) prefs.night = name;
        else prefs.theme = name;
        apply();
        save();
        if (viewing("look")) openLook();
      },
      themeName() === name ? "✓" : "",
    ]);
  for (const o of OPTIONS)
    list.push(
      o.choices
        ? ["הגדרה: " + o.label, () => settings(o.tab)]
        : [
            (prefs[o.key] ? "כיבוי: " : "הפעלה: ") + o.label,
            () => {
              setOption(o, !prefs[o.key]);
              save();
              notice(o.label + (prefs[o.key] ? " · פועל" : " · כבוי"));
            },
          ],
    );
  return list;
}
function openActions() {
  if (dialog.open) dialog.close();
  hideMenu();
  modal("כל הפעולות");
  const field = node("input"),
    box = node("div", "", "actionList"),
    list = actions();
  let at_ = 0,
    shown = [];
  field.placeholder = "שם פעולה, הגדרה, צבע או מקור";
  field.setAttribute("aria-label", "חיפוש פעולה");
  field.maxLength = 140;
  const run = (a) => {
    dialog.close();
    a[1]();
  };
  const draw = () => {
    const words = fold(field.value).split(/\s+/).filter(Boolean);
    shown = list.filter((a) => words.every((w) => fold(a[0]).includes(w)));
    if (words.length)
      shown = [
        ...shown.slice(0, 40),
        ["פתיחת המקור: " + field.value.trim(), () => openRef(field.value.trim(), !!current())],
      ];
    else shown = shown.slice(0, 26);
    at_ = Math.max(0, Math.min(at_, shown.length - 1));
    box.replaceChildren(
      ...shown.map((a, i) => {
        const b = button(a[0], () => run(a));
        if (a[2]) b.append(node("small", a[2]));
        b.classList.toggle("selected", i === at_);
        return b;
      }),
    );
    box.children[at_]?.scrollIntoView({ block: "nearest" });
  };
  field.oninput = () => {
    at_ = 0;
    draw();
  };
  field.onkeydown = (e) => {
    const d = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (d) {
      e.preventDefault();
      at_ = (at_ + d + shown.length) % shown.length;
      draw();
    } else if (e.key === "Enter" && !e.isComposing) {
      e.preventDefault();
      if (shown[at_]) run(shown[at_]);
    }
  };
  panel.append(field, box);
  draw();
  field.focus();
}

// Said once, on the home page, with the way to switch each thing off.
function drawFresh() {
  const box = id("fresh");
  box.hidden = prefs.seen === VERSION || !connection.path;
  if (box.hidden) return;
  const close = () => {
    prefs.seen = VERSION;
    save();
    box.hidden = true;
  };
  box.replaceChildren(
    node("strong", "חדש בעיון " + VERSION),
    node("span", "חלון כתיבה גדול להערות עם הדגשה, קו ומספור באותיות, תפריטים שנפתחים בריחוף בנתיב שמעל המקור, סימון ומעבר בין תוצאות בחיפוש בפירושים, עין משפט ברשימה נקייה, וסגנון ממשק חדש, ״שולחן עבודה״.", "grow"),
    button("לחיפוש", () => {
      close();
      openSearch();
    }),
    button("מה נוסף ואיך מכבים", () => {
      close();
      settings("fresh");
    }),
    button("", close, "x", "סגירה"),
  );
}
