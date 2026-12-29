
// The Hebrew date and the weekly portion, reckoned here and not fetched.
// Days are counted from the first of January of the year one.
const dayOf = (d) => Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5) + 719163;
const isLeap = (y) => (7 * y + 1) % 19 < 7;
function newYearRaw(y) {
  const months = Math.floor((235 * y - 234) / 19),
    parts = 12084 + 13753 * months,
    day = months * 29 + Math.floor(parts / 25920);
  return (3 * (day + 1)) % 7 < 3 ? day + 1 : day;
}
// The first of Tishrei, after the postponements which keep years to their lengths.
function newYear(y) {
  const [a, b, c] = [y - 1, y, y + 1].map(newYearRaw);
  return b + (c - b === 356 ? 2 : b - a === 382 ? 1 : 0) - 1373427;
}
const TISHREI = ["תשרי", "חשוון", "כסלו", "טבת", "שבט", "אדר", "ניסן", "אייר", "סיוון", "תמוז", "אב", "אלול"];
function monthsOf(y) {
  const length = newYear(y + 1) - newYear(y),
    last = length % 10; // 3 short, 4 regular, 5 full
  const days = [30, last === 5 ? 30 : 29, last === 3 ? 29 : 30, 29, 30, 29, 30, 29, 30, 29, 30, 29],
    names = [...TISHREI];
  if (isLeap(y)) {
    names.splice(5, 1, "אדר א׳", "אדר ב׳");
    days.splice(5, 1, 30, 29);
  }
  return names.map((name, i) => [name, days[i]]);
}
function hebrewDate(n) {
  let y = Math.floor((n + 1373427) / 365.2468) + 1;
  while (newYear(y) > n) y--;
  while (newYear(y + 1) <= n) y++;
  let left = n - newYear(y);
  for (const [month, days] of monthsOf(y)) {
    if (left < days) return { year: y, month, day: left + 1 };
    left -= days;
  }
}
function dayIn(y, month, day) {
  let n = newYear(y);
  for (const [name, days] of monthsOf(y)) {
    if (name === month) return n + day - 1;
    n += days;
  }
}
const PORTIONS =
  "בראשית|נח|לך לך|וירא|חיי שרה|תולדות|ויצא|וישלח|וישב|מקץ|ויגש|ויחי|שמות|וארא|בא|בשלח|יתרו|משפטים|תרומה|תצוה|כי תשא|ויקהל|פקודי|ויקרא|צו|שמיני|תזריע|מצורע|אחרי מות|קדושים|אמור|בהר|בחוקתי|במדבר|נשא|בהעלותך|שלח|קרח|חקת|בלק|פנחס|מטות|מסעי|דברים|ואתחנן|עקב|ראה|שופטים|כי תצא|כי תבוא|נצבים|וילך|האזינו|וזאת הברכה".split("|");
// Every Shabbat of a Hebrew year with its portions, by number. A Shabbat of a
// festival has none. Portions are joined only where the weeks are too few.
function portionsOf(y, abroad) {
  const out = new Map(),
    start = newYear(y),
    end = newYear(y + 1),
    late = abroad ? 1 : 0,
    pesach = dayIn(y, "ניסן", 15),
    shavuot = dayIn(y, "סיוון", 6),
    av = dayIn(y, "אב", 9),
    onShabbat = (n) => n % 7 === 6,
    festive = (n) =>
      n < start + 2 ||
      n === start + 9 ||
      (n >= start + 14 && n <= start + 21 + late) ||
      (n >= pesach && n <= pesach + 6 + late) ||
      (n >= shavuot && n <= shavuot + late),
    weeks = (from, to) => {
      const list = [];
      for (let n = from; n < to; n++) if (onShabbat(n) && !festive(n)) list.push(n);
      return list;
    };
  // Before Sukkot the end of the Torah, which last year may have begun.
  const early = weeks(start, start + 14);
  if (early.length === 2) out.set(early[0], [51]);
  out.set(early.at(-1), [52]);
  const split = [1, 2].includes(end % 7);
  let next = 0;
  const lay = (list, goal, joins) => {
    let short = goal - next + 1 - list.length;
    const joined = new Set();
    for (const j of joins) if (short > 0 && j >= next && j < goal) (joined.add(j), short--);
    for (const n of list) {
      out.set(n, joined.has(next) ? [next, next + 1] : [next]);
      next += joined.has(next) ? 2 : 1;
    }
    return short;
  };
  const leap = isLeap(y);
  const before = weeks(start + 22 + late, pesach);
  const a = lay(before, leap ? before.length - 1 : 24, leap ? [] : [21]);
  const b = lay(weeks(pesach, shavuot), 33, [26, 28, 31]);
  const c = lay(weeks(shavuot, av + 1), 43, [41, 38]);
  const d = lay(weeks(av + 1, end), split ? 50 : 51, split ? [] : [50]);
  out.ok = [a, b, c, d].every((s) => s <= 0) && next === (split ? 51 : 52);
  return out;
}
// The portion read on the coming Shabbat, or on the first one which has any.
function portionNow(date, abroad) {
  const today = dayOf(date),
    h = hebrewDate(today);
  for (let n = today, k = 0; k < 40; n++, k++) {
    if (n % 7 !== 6) continue;
    const found = portionsOf(hebrewDate(n).year, abroad).get(n);
    if (!found) continue;
    // Between Yom Kippur and Simchat Torah the last portion is learned.
    if (found[0] === 0 && h.month === "תשרי" && h.day <= 22 + (abroad ? 1 : 0))
      return { names: ["וזאת הברכה"], year: h.year, shabbat: null, today };
    return { names: found.map((i) => PORTIONS[i]), year: hebrewDate(n).year, shabbat: n, today, later: k > 6 };
  }
}
