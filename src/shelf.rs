// Everything outside the fixed catalogue: opening any book in the library,
// browsing it, cross references, exact markers and searching inside a book.
use crate::db::{clean, Library, Result};
use crate::parser::*;
use serde_json::{json, Value};
use std::collections::{BTreeMap, BTreeSet, HashMap};

pub const PLACE: &str = "מקור::";
// Longest whole section shown at once before a smaller heading is preferred.
const SECTION: i64 = 120;
const CHUNK: i64 = 200;
/// Newest database layout this version was checked against.
pub const SCHEMA: i64 = 7;

/// Not a failure but a question: several names to choose from.
#[derive(Debug)]
pub struct Choices {
    pub message: String,
    pub list: Vec<String>,
}
impl std::fmt::Display for Choices {
    fn fmt(&self, f: &mut std::fmt::Formatter) -> std::fmt::Result {
        f.write_str(&self.message)
    }
}
impl std::error::Error for Choices {}
/// Steps between two names. Letters which sound alike, or a vav or yod left
/// out, count for less than a different letter. None when above `most`.
fn distance(a: &[char], name: &str, most: u32) -> Option<u32> {
    let b = name.chars().collect::<Vec<_>>();
    if a.len().abs_diff(b.len()) as u32 > most {
        return None;
    }
    let light = |c: char| 1 + !matches!(c, 'ו' | 'י' | 'ה' | ' ') as u32;
    let swap = |x: char, y: char| match (x, y) {
        _ if x == y => 0,
        ('ט', 'ת') | ('ת', 'ט') | ('כ', 'ק') | ('ק', 'כ') | ('כ', 'ח') | ('ח', 'כ') => {
            1
        }
        ('ס', 'ש') | ('ש', 'ס') | ('א', 'ע') | ('ע', 'א') | ('ו', 'ב') | ('ב', 'ו') => {
            1
        }
        ('א', 'ה') | ('ה', 'א') | ('ו', 'י') | ('י', 'ו') => 1,
        _ => 2,
    };
    let mut before: Vec<u32> = vec![];
    let mut row = vec![0];
    for c in &b {
        row.push(row.last().unwrap() + light(*c))
    }
    for i in 0..a.len() {
        let mut new = vec![row[0] + light(a[i])];
        for j in 0..b.len() {
            let mut v = (row[j] + swap(a[i], b[j]))
                .min(row[j + 1] + light(a[i]))
                .min(new[j] + light(b[j]));
            if i > 0 && j > 0 && a[i] == b[j - 1] && a[i - 1] == b[j] {
                v = v.min(before[j - 1] + 1)
            }
            new.push(v)
        }
        if new.iter().min().is_some_and(|m| *m > most) {
            return None;
        }
        before = std::mem::replace(&mut row, new);
    }
    row.last().copied().filter(|d| *d <= most)
}
#[derive(Default)]
pub struct Shelf {
    pub titles: Vec<(i64, String, String)>,
    pub(crate) names: HashMap<String, Vec<i64>>,
    by_id: HashMap<i64, String>,
    /// Books whose name another book has too. A place in one of them is told
    /// by the number of the book and not by its name alone.
    twins: std::collections::HashSet<i64>,
    /// Books whose owners allowed them inside Otzaria only.
    reserved: BTreeSet<i64>,
}
#[derive(Clone)]
pub struct Toc {
    id: i64,
    level: i64,
    pub idx: i64,
    pub text: String,
}
impl Toc {
    pub(crate) fn id(&self) -> i64 {
        self.id
    }
    pub(crate) fn level(&self) -> i64 {
        self.level
    }
    pub(crate) fn text(&self) -> &str {
        &self.text
    }
}
#[derive(Debug)]
pub struct Place {
    pub bid: i64,
    pub title: String,
    pub lo: i64,
    pub hi: i64,
    pub label: String,
    pub whole: bool,
    /// How many parts of the reference were asked for.
    pub depth: usize,
}
impl Place {
    pub fn key(title: &str, line: i64) -> String {
        format!("{PLACE}{title}::{line}")
    }
    /// What a key holds after its prefix: the number of the book when it was
    /// written there, the name of the book, and the line.
    pub fn parts(rest: &str) -> Option<(Option<i64>, &str, &str)> {
        let (head, line) = rest.rsplit_once("::")?;
        let numbered = head.strip_prefix('#').and_then(|r| {
            let (id, title) = r.split_once('#')?;
            Some((Some(id.parse().ok()?), title))
        });
        let (id, title) = numbered.unwrap_or((None, head));
        Some((id, title, line))
    }
}
fn simple(s: &str) -> String {
    norm(s)
        .split_whitespace()
        .filter(|w| !matches!(*w, "על" | "-" | "–" | "·"))
        .collect::<Vec<_>>()
        .join(" ")
}
/// Reduce an address to bare numbers and part names, so that a typed
/// reference, a heRef and a heading can be compared token by token.
///
/// Without its quotes the side of a daf looks like the numbers 71 and 72, so
/// `sides` says whether to read it as a side.
fn canonical(words: &[&str], sides: bool) -> Vec<String> {
    let mut out: Vec<String> = vec![];
    for w in words {
        let w = w.trim_matches(['-', '–', ',', ';']);
        match w {
            "" | "סימנ" | "סי" | "סעיפ" | "סע" | "קטנ" | "סק" | "פרק" | "דפ" | "הלכה" | "משנה"
            | "פסוק" | "עמוד" | "אות" | "חלק" => continue,
            "עא" | "עב" if sides => {
                if let Some(last) = out.last_mut().filter(|t| !t.ends_with([':', '.'])) {
                    last.push(if w == "עא" { '.' } else { ':' });
                    continue;
                }
            }
            _ => (),
        }
        let part: &[&str] = match w {
            "יוד" | "יורד" => &["יורה", "דעה"],
            "אוח" => &["אורח", "חיימ"],
            "אהע" | "אבהע" => &["אבנ", "העזר"],
            "חומ" => &["חושנ", "משפט"],
            _ => &[],
        };
        if !part.is_empty() && out.is_empty() {
            out.extend(part.iter().map(|s| s.to_string()));
            continue;
        }
        let bare = w.trim_end_matches([':', '.']);
        let tail = &w[bare.len()..];
        match bare.parse::<u32>() {
            Ok(n) if (1..=2000).contains(&n) => out.push(format!("{}{tail}", heb(n))),
            _ => out.push(w.to_string()),
        }
    }
    out
}
// "כג" is accepted for the first side of a daf, as elsewhere in the app.
fn same(found: &str, asked: &str) -> bool {
    found == asked || found.strip_suffix('.') == Some(asked)
}
fn words(q: &str) -> Vec<String> {
    let mut out = vec![];
    for w in simple(q).split_whitespace() {
        let core = w.trim_end_matches([':', '.']);
        let tail = &w[core.len()..];
        let mut parts = core.split([':', '.']).filter(|s| !s.is_empty()).peekable();
        while let Some(p) = parts.next() {
            out.push(if parts.peek().is_none() {
                format!("{p}{tail}")
            } else {
                p.to_string()
            });
        }
    }
    out
}
impl Library {
    pub(crate) fn load_shelf(&mut self, titles: &[(i64, String)]) {
        let mut shelf = Shelf::default();
        let mut add = |name: String, id: i64| {
            if !name.is_empty() {
                let ids = shelf.names.entry(name).or_default();
                if !ids.contains(&id) {
                    ids.push(id)
                }
            }
        };
        for (id, title) in titles {
            let key = simple(title);
            if let Some(rest) = key.strip_prefix("תלמוד ירושלמי ") {
                add(format!("ירושלמי {rest}"), *id)
            }
            add(key, *id);
        }
        if let Ok(mut st) = self.c.prepare("select bookId,term from book_acronym") {
            if let Ok(rows) = st.query_map([], |r| Ok((r.get(0)?, r.get::<_, String>(1)?))) {
                for (id, term) in rows.flatten() {
                    add(simple(&term), id)
                }
            }
        }
        shelf.titles = titles
            .iter()
            .map(|(id, t)| (*id, t.clone(), simple(t)))
            .collect();
        if let Ok(mut st) = self.c.prepare("select b.bookId from book_banner b join banner n on n.id=b.bannerId where n.text like '%בתוכנת אוצריא בלבד%'") {
            if let Ok(rows) = st.query_map([], |r| r.get::<_, i64>(0)) {
                shelf.reserved = rows.flatten().collect();
            }
        }
        shelf.by_id = titles.iter().cloned().collect();
        let mut first: HashMap<&str, i64> = HashMap::new();
        for (id, title) in titles {
            if let Some(other) = first.insert(title.as_str(), *id) {
                shelf.twins.extend([other, *id]);
            }
        }
        self.shelf = shelf;
    }
    pub fn title(&self, id: i64) -> Option<&str> {
        self.shelf.by_id.get(&id).map(String::as_str)
    }
    pub fn reserved(&self, bid: i64) -> bool {
        self.shelf.reserved.contains(&bid)
    }
    /// Refuse a text which its owners released for Otzaria alone.
    pub(crate) fn permitted(&self, bid: i64) -> Result<()> {
        if self.reserved(bid) {
            return Err(
                "בעלי הזכויות התירו את הספר הזה בתוכנת אוצריא בלבד. אפשר ללמוד בו שם".into(),
            );
        }
        Ok(())
    }
    pub fn schema_warning(&self) -> Option<String> {
        let v: String = self
            .c
            .query_row(
                "select value from schema_meta where key='db_schema_version'",
                [],
                |r| r.get(0),
            )
            .ok()?;
        let v = v.parse::<i64>().ok()?;
        (v > SCHEMA).then(|| {
            format!("המאגר במבנה חדש ({v}). הגרסה הזו נבדקה עד מבנה {SCHEMA}, וייתכן שחלק מהקישורים לא יוצגו")
        })
    }
    pub(crate) fn toc_of(&self, bid: i64) -> Result<std::rc::Rc<Vec<Toc>>> {
        self.fill(bid)?;
        if let Some(t) = self.tocs.borrow().get(&bid) {
            return Ok(t.clone());
        }
        let mut out = vec![];
        if self.toc {
            if let Ok(mut st) = self.c.prepare("select e.id,e.level,l.lineIndex,t.text from tocEntry e join tocText t on t.id=e.textId join line l on l.id=e.lineId where e.bookId=? order by l.lineIndex,e.level,e.id") {
                let rows = st.query_map([bid], |r| {
                    Ok(Toc {
                        id: r.get(0)?,
                        level: r.get(1)?,
                        idx: r.get(2)?,
                        text: r.get(3)?,
                    })
                })?;
                for r in rows {
                    let mut t = r?;
                    t.text = clean(&t.text);
                    out.push(t)
                }
            }
        }
        let out = std::rc::Rc::new(out);
        let mut cache = self.tocs.borrow_mut();
        if cache.len() > 40 {
            cache.clear()
        }
        cache.insert(bid, out.clone());
        Ok(out)
    }
    fn last_line(&self, bid: i64) -> Result<i64> {
        self.fill(bid)?;
        Ok(self
            .c
            .query_row(
                "select max(lineIndex) from line where bookId=?",
                [bid],
                |r| r.get::<_, Option<i64>>(0),
            )?
            .ok_or("אין טקסט בספר הזה")?)
    }
    /// The largest heading of a readable size which contains this line.
    pub fn section(&self, bid: i64, line: i64) -> Result<Place> {
        let title = self.title(bid).ok_or("הספר אינו במאגר")?.to_string();
        let end = self.last_line(bid)? + 1;
        if !(0..end).contains(&line) {
            return Err("המקום אינו קיים בספר הזה".into());
        }
        let toc = self.toc_of(bid)?;
        let mut chain: Vec<usize> = vec![];
        for (i, e) in toc.iter().enumerate().take_while(|(_, e)| e.idx <= line) {
            while chain.last().is_some_and(|&k| toc[k].level >= e.level) {
                chain.pop();
            }
            chain.push(i);
        }
        let stop = |i: usize| {
            toc[i + 1..]
                .iter()
                .find(|e| e.level <= toc[i].level)
                .map_or(end, |e| e.idx)
        };
        let mut depth = chain.len();
        let (mut lo, mut hi) = (0, end);
        if let Some(k) = chain.iter().position(|&i| stop(i) - toc[i].idx <= SECTION) {
            depth = k + 1;
            lo = toc[chain[k]].idx;
            hi = stop(chain[k]);
        } else {
            // Only this heading's own lines, up to whatever heading follows.
            if let Some(&i) = chain.last() {
                lo = toc[i].idx
            }
            hi = toc.iter().find(|e| e.idx > line).map_or(hi, |e| e.idx);
        }
        let mut names = chain[..depth]
            .iter()
            .map(|&i| toc[i].text.clone())
            .filter(|t| !t.is_empty() && norm(t) != norm(&title))
            .collect::<Vec<_>>();
        if hi - lo > CHUNK {
            lo += (line - lo) / CHUNK * CHUNK;
            hi = hi.min(lo + CHUNK);
            names.push(format!("שורות {}–{}", lo + 1, hi));
        } else if names.is_empty() && (lo > 0 || hi < end) {
            names.push(format!("שורות {}–{}", lo + 1, hi));
        }
        let label = if names.is_empty() {
            title.clone()
        } else {
            format!("{title} · {}", names.join(", "))
        };
        Ok(Place {
            bid,
            title,
            lo,
            hi,
            label,
            whole: true,
            depth: 0,
        })
    }
    /// The first section with real content, past a bare title or author line.
    fn opening(&self, bid: i64) -> Result<Place> {
        let mut p = self.section(bid, 0)?;
        for _ in 0..3 {
            if p.hi - p.lo > 3 {
                break;
            }
            match self.section(bid, p.hi) {
                Ok(next) => p = next,
                Err(_) => break,
            }
        }
        Ok(p)
    }
    /// The neighbouring reference at the same depth, as a query.
    pub fn beside(&self, p: &Place, forward: bool) -> Option<String> {
        let (sign, order, from) = if forward {
            (">=", "", p.hi)
        } else {
            ("<", "desc", p.lo)
        };
        let raw: String = self
            .c
            .query_row(
                &format!("select heRef from line where bookId=? and lineIndex{sign}? and heRef is not null order by lineIndex {order} limit 1"),
                [p.bid, from],
                |r| r.get(0),
            )
            .ok()?;
        let parts = raw
            .strip_prefix(&p.title)?
            .split(',')
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .take(p.depth)
            .collect::<Vec<_>>();
        (parts.len() == p.depth).then(|| format!("{} {}", p.title, parts.join(" ")))
    }
    pub fn line_id(&self, bid: i64, line: i64) -> Option<i64> {
        self.c
            .query_row(
                "select id from line where bookId=? and lineIndex=?",
                [bid, line],
                |r| r.get(0),
            )
            .ok()
    }
    fn at_address(&self, bid: i64, list: &[&str]) -> Result<Option<Place>> {
        let number = canonical(list, false);
        if number.is_empty() {
            return Ok(None);
        }
        let side = canonical(list, true);
        match self.by_tokens(bid, &number)? {
            None if side != number => self.by_tokens(bid, &side),
            found => Ok(found),
        }
    }
    fn by_tokens(&self, bid: i64, asked: &[String]) -> Result<Option<Place>> {
        self.fill(bid)?;
        let title = self.title(bid).unwrap_or_default().to_string();
        if self.supports("select heRef from line") {
            let prefix = norm(&title);
            let mut st = self.c.prepare("select lineIndex,heRef from line where bookId=? and heRef is not null order by lineIndex")?;
            let mut rows = st.query([bid])?;
            let mut span: Option<(i64, i64, String)> = None;
            while let Some(r) = rows.next()? {
                let i: i64 = r.get(0)?;
                let raw: String = r.get(1)?;
                let text = norm(&raw);
                let hit = text.strip_prefix(&prefix).is_some_and(|rest| {
                    let found = canonical(&rest.split_whitespace().collect::<Vec<_>>(), false);
                    found.len() >= asked.len() && found.iter().zip(asked).all(|(a, b)| same(a, b))
                });
                match (&mut span, hit) {
                    (Some(s), true) => s.1 = i + 1,
                    (None, true) => span = Some((i, i + 1, raw)),
                    (Some(_), false) => break,
                    _ => (),
                }
            }
            if let Some((lo, hi, raw)) = span {
                // Name the place by as much of the reference as was asked for.
                let mut parts = vec![];
                let mut count = 0;
                let rest = raw.strip_prefix(&title).unwrap_or(&raw);
                for p in rest.split(',').map(str::trim).filter(|p| !p.is_empty()) {
                    if count >= asked.len() {
                        break;
                    }
                    count += p.split_whitespace().count();
                    parts.push(p);
                }
                return Ok(Some(Place {
                    label: format!("{title} · {}", parts.join(", ")),
                    bid,
                    title,
                    lo,
                    hi: hi.min(lo + 1500),
                    whole: false,
                    depth: parts.len(),
                }));
            }
        }
        let toc = self.toc_of(bid)?;
        fn walk(toc: &[Toc], from: usize, to: usize, asked: &[String]) -> Option<usize> {
            for k in from..to {
                let n = norm(&toc[k].text);
                let list = n.split_whitespace().collect::<Vec<_>>();
                let found = canonical(&list, list.contains(&"דפ"));
                if found.is_empty() {
                    continue;
                }
                // A numbered heading may carry a description after its number.
                let numbered = list.first().is_some_and(|w| {
                    matches!(*w, "סימנ" | "פרק" | "דפ" | "סעיפ" | "הלכה" | "משנה" | "אות")
                });
                let len = if numbered { 1 } else { found.len() };
                if len > asked.len()
                    || !found[..len]
                        .iter()
                        .zip(asked)
                        .all(|(a, b)| same(a, b) || same(a.trim_end_matches([':', '.']), b))
                {
                    continue;
                }
                if len == asked.len() {
                    return Some(k);
                }
                let end = toc[k + 1..to]
                    .iter()
                    .position(|e| e.level <= toc[k].level)
                    .map_or(to, |p| k + 1 + p);
                if let Some(x) = walk(toc, k + 1, end, &asked[len..]) {
                    return Some(x);
                }
            }
            None
        }
        let Some(k) = walk(&toc, 0, toc.len(), asked) else {
            return Ok(None);
        };
        self.section(bid, toc[k].idx).map(Some)
    }
    /// The key of a line of a book. The name of the book is enough, as it
    /// always was, unless another book has the same name.
    pub(crate) fn key(&self, bid: i64, title: &str, line: i64) -> String {
        if self.shelf.twins.contains(&bid) {
            format!("{PLACE}#{bid}#{title}::{line}")
        } else {
            Place::key(title, line)
        }
    }
    /// Find a place in any book. None means that no book name was recognised.
    pub fn locate(&self, q: &str, most: usize) -> Result<Option<Place>> {
        if let Some(rest) = q.strip_prefix(PLACE) {
            let (numbered, title, line) = Place::parts(rest).ok_or("הפניה לא תקינה")?;
            // A number that no longer names this book gives way to the name.
            let id = match numbered.filter(|id| self.title(*id) == Some(title)) {
                Some(id) => id,
                None => {
                    self.shelf
                        .titles
                        .iter()
                        .find(|b| b.1 == title)
                        .ok_or("הספר אינו במאגר המחובר")?
                        .0
                }
            };
            return self.section(id, line.parse()?).map(Some);
        }
        // A commentary named in short, on one of the fixed books.
        if let Some((id, rest)) = self.named(q) {
            let list = words(&rest);
            let list = list.iter().map(String::as_str).collect::<Vec<_>>();
            let rest = canonical(&list, true);
            if rest.is_empty() {
                return self.opening(id).map(Some);
            }
            if let Some(p) = self.at_address(id, &list)? {
                return Ok(Some(p));
            }
            if rest
                .iter()
                .all(|w| num(w.trim_end_matches([':', '.'])).is_some())
            {
                return Err(format!(
                    "אין במאגר {} על המקום הזה",
                    self.title(id).unwrap_or_default()
                )
                .into());
            }
        }
        let list = words(q);
        let mut missing = None;
        let mut partial = false;
        for cut in (1..=list.len()).rev() {
            let Some(ids) = self.shelf.names.get(&list[..cut].join(" ")) else {
                continue;
            };
            if ids.len() > most {
                continue;
            }
            let rest = list[cut..].iter().map(String::as_str).collect::<Vec<_>>();
            let exact = list[..cut].join(" ");
            let mut found = vec![];
            for &id in ids {
                let p = if rest.is_empty() {
                    Some(self.opening(id)?)
                } else {
                    self.at_address(id, &rest)?
                };
                found.extend(p);
            }
            if found.len() > 1 {
                let named = found
                    .iter()
                    .position(|p| simple(&p.title) == exact)
                    .filter(|&i| !found[i + 1..].iter().any(|p| simple(&p.title) == exact));
                if let Some(i) = named {
                    return Ok(Some(found.swap_remove(i)));
                }
                let tail = rest.join(" ");
                // Books of one name are offered each by its own place.
                let mut list = found
                    .iter()
                    .map(|p| {
                        if self.shelf.twins.contains(&p.bid) {
                            self.key(p.bid, &p.title, p.lo)
                        } else {
                            format!("{} {tail}", p.title).trim().to_string()
                        }
                    })
                    .collect::<Vec<_>>();
                list.sort_by_key(|s| s.chars().count());
                return Err(Box::new(Choices {
                    message: "השם מתאים לכמה ספרים. במה לבחור?".into(),
                    list,
                }));
            }
            if let Some(p) = found.pop() {
                return Ok(Some(p));
            }
            // Words left over may belong to the name rather than to the place.
            partial |= missing.is_none()
                && rest
                    .iter()
                    .any(|w| num(w.trim_end_matches([':', '.'])).is_none());
            missing.get_or_insert_with(|| {
                format!(
                    "{} נמצא במאגר, אך המקום המבוקש לא נמצא בו",
                    self.title(ids[0]).unwrap_or_default()
                )
            });
        }
        if let Some(c) = (partial && most > 8).then(|| self.guess(q)).flatten() {
            return Err(Box::new(c));
        }
        missing.map_or(Ok(None), |m| Err(m.into()))
    }
    /// Names close to what was typed, for a slip of the keyboard or spelling.
    /// Only places which exist are offered, and nothing opens by itself.
    pub fn guess(&self, q: &str) -> Option<Choices> {
        let list = words(q);
        let mut whole = self.partly_named(&list);
        // "The novellae of the Rashba" may be on the shelf as "Rashba on ...".
        if let (true, Some((first, rest))) = (whole.is_empty(), list.split_first()) {
            let mut rest = rest.to_vec();
            if matches!(first.as_str(), "חידושי" | "ספר" | "פירוש" | "שות") && !rest.is_empty()
            {
                whole = self.partly_named(&rest);
                if let (true, Some(name)) = (whole.is_empty(), rest[0].strip_prefix('ה')) {
                    rest[0] = name.to_string();
                    whole = self.partly_named(&rest);
                }
            }
        }
        if !whole.is_empty() {
            return Some(Choices {
                message: "השם מתאים לכמה ספרים. במה לבחור?".into(),
                list: whole,
            });
        }
        // How far the name is, how much of it was typed, its place, and the book.
        type Near = (u32, std::cmp::Reverse<usize>, usize, String, Option<i64>);
        let mut near: Vec<Near> = vec![];
        for cut in 1..=list.len().min(6) {
            let asked = list[..cut].join(" ").chars().collect::<Vec<_>>();
            let most = match asked.len() {
                0..=2 => continue,
                3 => 1,
                4..=6 => 2,
                _ => 3,
            };
            let mut add = |name: &str, title: &str, id: Option<i64>| {
                if let Some(d) = distance(&asked, name, most) {
                    near.push((
                        d,
                        std::cmp::Reverse(cut),
                        title.chars().count(),
                        title.into(),
                        id,
                    ))
                }
            };
            for b in &self.books {
                for a in b.aliases.iter().filter(|a| a.chars().count() > 2) {
                    add(a, &b.title, None)
                }
            }
            for (name, ids) in &self.shelf.names {
                for id in ids.iter().take(3) {
                    add(
                        name,
                        self.shelf.by_id.get(id).map_or("", String::as_str),
                        Some(*id),
                    )
                }
            }
        }
        near.sort();
        let mut out: Vec<String> = vec![];
        for (_, cut, _, title, id) in near.into_iter().take(60) {
            let rest = list[cut.0..].iter().map(String::as_str).collect::<Vec<_>>();
            let full = format!("{title} {}", rest.join(" ")).trim().to_string();
            if out.contains(&full) {
                continue;
            }
            let there = resolve(&self.books, &full).is_ok()
                || id.is_some_and(|id| {
                    rest.is_empty() || matches!(self.at_address(id, &rest), Ok(Some(_)))
                });
            if there {
                out.push(full)
            }
            if out.len() == 7 {
                break;
            }
        }
        (!out.is_empty()).then(|| Choices {
            message: "לא נמצא שם כזה. האם הכוונה לאחד מאלה?".into(),
            list: out,
        })
    }
    /// Books whose title holds the words typed, when they are not a full name.
    fn partly_named(&self, list: &[String]) -> Vec<String> {
        for cut in (1..=list.len()).rev() {
            let part = list[..cut].join(" ");
            if part.chars().count() < 4 {
                break;
            }
            let rest = list[cut..].iter().map(String::as_str).collect::<Vec<_>>();
            let spaced = format!(" {part} ");
            let mut found = self
                .shelf
                .titles
                .iter()
                .filter_map(|(id, title, key)| {
                    let at = format!(" {key} ").find(&spaced)?;
                    Some((at > 0, title.chars().count(), title, *id))
                })
                .collect::<Vec<_>>();
            found.sort();
            let out = found
                .into_iter()
                .take(if rest.is_empty() { 40 } else { 15 })
                .filter(|b| rest.is_empty() || matches!(self.at_address(b.3, &rest), Ok(Some(_))))
                .map(|b| format!("{} {}", b.2, rest.join(" ")).trim().to_string())
                .collect::<Vec<_>>();
            if !out.is_empty() {
                return out;
            }
        }
        vec![]
    }
    /// One line by its place in a book: its reference and its text.
    pub fn line_at(&self, bid: i64, line: i64) -> Result<(Option<String>, String)> {
        let mut out = (None, String::new());
        self.scan_from(bid, line, |_, href, text| {
            out = (href, text);
            false
        })?;
        Ok(out)
    }
    /// How to name one line, and how to open it again.
    pub fn reference(&self, bid: i64, lid: i64) -> Result<Value> {
        self.permitted(bid)?;
        self.fill(bid)?;
        let title = self.title(bid).ok_or("הספר אינו במאגר")?;
        let line: i64 = self.c.query_row(
            "select lineIndex from line where id=? and bookId=?",
            [lid, bid],
            |r| r.get(0),
        )?;
        let (href, _) = self.line_at(bid, line)?;
        let label = match href.filter(|r| !r.trim().is_empty()) {
            Some(r) => r,
            None => self.section(bid, line)?.label,
        };
        Ok(json!({"q":self.key(bid,title,line),"label":label}))
    }
    pub fn complete_title(&self, q: &str, limit: usize) -> Vec<String> {
        let t = simple(q);
        if t.chars().count() < 2 {
            return vec![];
        }
        let mut out = vec![];
        for (_, title, key) in &self.shelf.titles {
            if key.starts_with(&t) && !out.contains(&format!("{title} ")) {
                out.push(format!("{title} "))
            }
        }
        out.sort_by_key(|s| s.chars().count());
        out.truncate(limit);
        out
    }
    pub fn search_titles(&self, q: &str) -> Value {
        let t = simple(q);
        let mut hits = BTreeMap::new();
        if !t.is_empty() {
            for (id, title, key) in &self.shelf.titles {
                if let Some(p) = key.find(&t) {
                    hits.insert(*id, (p.min(1), key.len(), title));
                }
            }
            for id in self.shelf.names.get(&t).into_iter().flatten() {
                if let Some(title) = self.shelf.titles.iter().find(|b| b.0 == *id) {
                    hits.insert(*id, (0, 0, &title.1));
                }
            }
        }
        let mut list = hits.into_iter().map(|(id, v)| (v, id)).collect::<Vec<_>>();
        list.sort();
        json!({"books":list.iter().take(60).map(|((_,_,t),id)|json!([id,t])).collect::<Vec<_>>(),"total":list.len()})
    }
    pub fn browse(&self, cat: Option<i64>) -> Result<Value> {
        let order = if self.supports("select orderIndex from category") {
            "orderIndex,id"
        } else {
            "id"
        };
        let mut st = self.c.prepare(&format!(
            "select id,title from category where parentId is ? order by {order}"
        ))?;
        let cats = st
            .query_map([cat], |r| {
                Ok(json!([r.get::<_, i64>(0)?, r.get::<_, String>(1)?]))
            })?
            .collect::<rusqlite::Result<Vec<_>>>()?;
        let order = if self.supports("select orderIndex from book") {
            "orderIndex,title"
        } else {
            "title"
        };
        let mut st = self.c.prepare(&format!(
            "select id,title from book where categoryId is ? and title is not null order by {order}"
        ))?;
        let books = st
            .query_map([cat], |r| {
                Ok(json!([r.get::<_, i64>(0)?, r.get::<_, String>(1)?]))
            })?
            .collect::<rusqlite::Result<Vec<_>>>()?;
        Ok(json!({"cats":cats,"books":books}))
    }
    /// Every book of a category and of the categories in it.
    pub(crate) fn books_under(&self, cat: i64) -> Result<Vec<i64>> {
        let mut st = self.c.prepare(
            "with recursive under(id) as (select ?1 union select c.id from category c join under u on c.parentId=u.id)
             select b.id from book b join under u on b.categoryId=u.id",
        )?;
        let ids = st
            .query_map([cat], |r| r.get(0))?
            .collect::<rusqlite::Result<_>>()?;
        Ok(ids)
    }
    /// Where a chosen book or category stands now. A new release of the
    /// library may number them anew, so that the title decides; None when it
    /// is not there, or when a few have this title and none has the number.
    pub(crate) fn still(&self, cat: bool, id: i64, title: &str) -> Result<Option<i64>> {
        let table = if cat { "category" } else { "book" };
        let mut st = self
            .c
            .prepare(&format!("select id from {table} where title=?"))?;
        let ids = st
            .query_map([title], |r| r.get(0))?
            .collect::<rusqlite::Result<Vec<i64>>>()?;
        Ok(match ids[..] {
            _ if ids.contains(&id) => Some(id),
            [one] => Some(one),
            _ => None,
        })
    }
    /// The headings above one line, from the outermost inwards.
    pub(crate) fn headings_over(&self, bid: i64, line: i64) -> Result<Vec<Toc>> {
        let mut chain: Vec<Toc> = vec![];
        for e in self.toc_of(bid)?.iter() {
            if e.idx > line {
                break;
            }
            while chain.last().is_some_and(|k| k.level >= e.level) {
                chain.pop();
            }
            chain.push(e.clone());
        }
        Ok(chain)
    }
    pub fn chain(&self, bid: i64, lid: i64) -> Result<Value> {
        self.fill(bid)?;
        let line: i64 = self.c.query_row(
            "select lineIndex from line where id=? and bookId=?",
            [lid, bid],
            |r| r.get(0),
        )?;
        let chain = self.headings_over(bid, line)?;
        Ok(json!({"keys":chain.iter().map(|e|e.id).collect::<Vec<_>>()}))
    }
    /// The book, the headings above a line, and its own number when the
    /// library numbers the lines as seifim, verses or halachot.
    pub fn place(
        &self,
        lid: i64,
        unit: impl Fn(i64, &str) -> Option<&'static str>,
    ) -> Result<Value> {
        self.fill_line(lid)?;
        let (bid, line): (i64, i64) =
            self.c
                .query_row("select bookId,lineIndex from line where id=?", [lid], |r| {
                    Ok((r.get(0)?, r.get(1)?))
                })?;
        self.permitted(bid)?;
        let title = self.title(bid).ok_or("הספר אינו במאגר")?;
        let heads = self
            .headings_over(bid, line)?
            .into_iter()
            .map(|e| e.text.trim().to_string())
            .filter(|t| !t.is_empty() && norm(t) != norm(title))
            .collect::<Vec<_>>();
        let (href, text) = self.line_at(bid, line)?;
        let href = href.unwrap_or_default();
        let parts = href
            .strip_prefix(title)
            .unwrap_or("")
            .split(',')
            .map(str::trim)
            .filter(|p| !p.is_empty())
            .collect::<Vec<_>>();
        // The number is trusted only when all that is before it is the same
        // place that the headings tell of.
        let agree = !heads.is_empty()
            && parts.len() == heads.len() + 1
            && heads
                .iter()
                .zip(&parts)
                .all(|(h, p)| h == p || h.ends_with(&format!(" {p}")));
        let own = if agree { unit(bid, title) } else { None }
            .map(|u| format!("{u} {}", parts[heads.len()]));
        Ok(json!({"bid":bid,"book":title,"heads":heads,"own":own,"line":line,"text":text}))
    }
    /// Children of one heading. Each row is [entry, text, query, has children].
    pub fn headings(&self, bid: i64, parent: Option<i64>) -> Result<Value> {
        let title = self.title(bid).ok_or("הספר אינו במאגר")?;
        let toc = self.toc_of(bid)?;
        let start = match parent {
            Some(id) => toc.iter().position(|e| e.id == id).ok_or("כותרת חסרה")? + 1,
            None => 0,
        };
        let above = if start > 0 { toc[start - 1].level } else { -1 };
        let span = toc[start..]
            .iter()
            .position(|e| e.level <= above)
            .map_or(toc.len(), |p| start + p);
        let mut part = &toc[start..span];
        // The title itself is usually the only top heading. Go one level in.
        if parent.is_none() && part.first().is_some_and(|e| norm(&e.text) == norm(title)) {
            let top = part[0].level;
            if !part[1..].iter().any(|e| e.level <= top) {
                part = &part[1..]
            }
        }
        let level = part.iter().map(|e| e.level).min().unwrap_or(0);
        let rows = part
            .iter()
            .enumerate()
            .filter(|(_, e)| e.level == level)
            .take(3000)
            .map(|(i, e)| {
                let deeper = part.get(i + 1).is_some_and(|n| n.level > level);
                json!([e.id, e.text, self.key(bid, title, e.idx), deeper])
            })
            .collect::<Vec<_>>();
        Ok(json!({"rows":rows,"start":self.key(bid, title, 0)}))
    }
    /// Copyright and source credit stored with the book, and whether the
    /// library restricts copying from it.
    pub fn credit(&self, bid: i64) -> (Option<String>, bool) {
        let text = self
            .c
            .query_row(
                "select n.text from book_banner b join banner n on n.id=b.bannerId where b.bookId=?",
                [bid],
                |r| r.get::<_, String>(0),
            )
            .ok()
            .map(|s| {
                static LINK: std::sync::LazyLock<regex::Regex> = std::sync::LazyLock::new(|| {
                    regex::Regex::new(r"\[([^\]]*)\]\([^\s)]*(?:\([^)]*\)[^\s)]*)*\)").unwrap()
                });
                // Only the credit itself. Invitations to edit a web page need a link.
                s.lines()
                    .filter(|l| !l.contains("ללחוץ"))
                    .map(|l| clean(&LINK.replace_all(l, "$1")))
                    .filter(|l| !l.is_empty())
                    .collect::<Vec<_>>()
                    .join(" · ")
            })
            .filter(|s| !s.trim().is_empty());
        let locked = self
            .c
            .query_row(
                "select 1 from book_protection where bookId=?",
                [bid],
                |_| Ok(()),
            )
            .is_ok();
        (text, locked)
    }
    /// References that are not commentary, grouped by their kind.
    pub fn related(&self, bid: i64, ids: &[i64]) -> Result<Value> {
        const KINDS: &[(&str, &[&str])] = &[
            ("עין משפט", &["EIN_MISHPAT"]),
            ("מסורת הש״ס", &["MESORAT_HASHAS"]),
            ("משנה בתלמוד", &["MISHNAH_IN_TALMUD"]),
            ("ספרי המצוות", &["SIFREI_MITZVOT"]),
            ("מדרש", &["MIDRASH"]),
            ("ציטוטים", &["QUOTATION"]),
            ("הפניות", &["REFERENCE", "SOURCE", "LAW"]),
            (
                "מקורות קרובים",
                &["RELATED", "ALLUSION", "LITURGY", "EXPLICATION"],
            ),
            ("קשרים נוספים", &["OTHER"]),
            ("אזכורים שזוהו אוטומטית", &["LINKER"]),
        ];
        let mut names = HashMap::<i64, usize>::new();
        let mut st = self
            .c
            .prepare("select id,upper(name) from connection_type")?;
        for r in st.query_map([], |r| Ok((r.get::<_, i64>(0)?, r.get::<_, String>(1)?)))? {
            let (id, name) = r?;
            if let Some(k) = KINDS.iter().position(|k| k.1.contains(&name.as_str())) {
                names.insert(id, k);
            }
        }
        let mut found =
            BTreeMap::<(usize, i64, i64), (i64, String, Option<String>, BTreeSet<i64>)>::new();
        for row in self.linked_rows(bid, ids, &names.keys().copied().collect::<Vec<_>>())? {
            if row.weak {
                continue;
            }
            let key = (names[&row.kind], row.bid, row.index);
            found
                .entry(key)
                .or_insert((row.id, row.title, row.href, BTreeSet::new()))
                .3
                .insert(row.src);
        }
        // The same line is often linked twice. Keep its most specific kind.
        let mut seen = BTreeSet::new();
        let mut groups: Vec<Vec<Value>> = vec![vec![]; KINDS.len()];
        let mut more = false;
        for ((k, bid, index), (id, title, href, src)) in found {
            if !seen.insert(id) {
                continue;
            }
            if groups[k].len() >= 400 {
                more = true;
                continue;
            }
            groups[k].push(json!({"id":id,"bid":bid,"title":title,"ref":href,"src":src,"q":self.key(bid,&title,index)}));
        }
        let out = groups
            .into_iter()
            .zip(KINDS)
            .filter(|(g, _)| !g.is_empty())
            .map(|(items, k)| json!({"name":k.0,"items":items}))
            .collect::<Vec<_>>();
        Ok(json!({"kinds":out,"more":more}))
    }
    /// The comments attached to one marker, by its position in the line.
    pub fn cue(
        &self,
        bid: i64,
        lid: i64,
        at: i64,
        number: Option<u32>,
        book: Option<i64>,
    ) -> Result<Value> {
        if !self.supports("select linkId,side,charStart,label from link_anchor") {
            return Ok(json!({"groups":[]}));
        }
        let mut groups = BTreeMap::<i64, (String, String, BTreeSet<(i64, i64)>)>::new();
        for (side, a, b) in [
            (0, "sourceLineId", "targetLineId"),
            (1, "targetLineId", "sourceLineId"),
        ] {
            let end = self.range_end(1 - side);
            let mut st = self.c.prepare(&format!(
                "select a.charStart,a.label,t.bookId,k.title,t.lineIndex,t.id,{end},{} from link l join link_anchor a on a.linkId=l.id and a.side={side} join line s on s.id=l.{a} join line t on t.id=l.{b} join book k on k.id=t.bookId where l.{a}=? and s.bookId=? and t.bookId<>s.bookId",
                self.collective()
            ))?;
            let mut rows = st.query([lid, bid])?;
            while let Some(r) = rows.next()? {
                let label: Option<String> = r.get(1)?;
                let key: i64 = r.get(2)?;
                let off = (r.get::<_, i64>(0)? - at).abs();
                let same = match book {
                    Some(b) => b == key && off == 0,
                    None => {
                        off <= 2 && number.is_some() && label.and_then(|s| num(&norm(&s))) == number
                    }
                };
                if !same || self.reserved(key) {
                    continue;
                }
                let (index, id): (i64, i64) = (r.get(4)?, r.get(5)?);
                let g = groups.entry(key).or_insert((
                    r.get(3)?,
                    r.get::<_, Option<String>>(7)?.unwrap_or_default(),
                    BTreeSet::new(),
                ));
                g.2.insert((index, id));
                if let Some(end) = r.get::<_, Option<i64>>(6)? {
                    g.2.extend(self.following(key, index, end)?)
                }
            }
        }
        let out = groups
            .into_iter()
            .map(|(id, (title, collective, lines))| json!({"id":id,"title":title,"collective":collective,"ids":lines.iter().map(|l|l.1).collect::<Vec<_>>()}))
            .collect::<Vec<_>>();
        Ok(json!({"groups":out}))
    }
    /// Every mark in these lines, with the comments it stands for.
    pub fn pins(&self, bid: i64, ids: &[i64], books: &[i64]) -> Result<Value> {
        let mut out = vec![];
        if !self.supports("select linkId,side,charStart,label from link_anchor") {
            return Ok(json!({"pins":out}));
        }
        for (side, a, b) in [
            (0, "sourceLineId", "targetLineId"),
            (1, "targetLineId", "sourceLineId"),
        ] {
            let end = self.range_end(1 - side);
            let mut st = self.c.prepare(&format!(
                "select a.charStart,t.bookId,t.lineIndex,t.id,{end} from link l join link_anchor a on a.linkId=l.id and a.side={side} join line s on s.id=l.{a} join line t on t.id=l.{b} where l.{a}=? and s.bookId=? and t.bookId<>s.bookId order by a.charStart,t.lineIndex"
            ))?;
            for lid in ids {
                let mut rows = st.query([*lid, bid])?;
                while let Some(r) = rows.next()? {
                    let key: i64 = r.get(1)?;
                    if !books.contains(&key) || self.reserved(key) {
                        continue;
                    }
                    let (index, id): (i64, i64) = (r.get(2)?, r.get(3)?);
                    let mut lines = BTreeSet::from([(index, id)]);
                    if let Some(end) = r.get::<_, Option<i64>>(4)? {
                        lines.extend(self.following(key, index, end)?);
                    }
                    let at: i64 = r.get(0)?;
                    out.push(json!({"lid":lid,"at":at,"book":key,"ids":lines.iter().map(|l|l.1).collect::<Vec<_>>()}));
                }
            }
        }
        Ok(json!({"pins":out}))
    }
    /// Opening words of comments, across the whole library.
    pub fn openings(&self, q: &str, bid: Option<i64>) -> Result<Value> {
        let t = plain(q);
        if t.chars().count() < 3 {
            return Err("יש להקליד לפחות שלוש אותיות מתחילת הדיבור".into());
        }
        if !self.supports("select bookId,dhText,lineIndex,dhDisplay from line_dh") {
            return Err("במאגר הזה אין מפתח של דיבורי המתחיל".into());
        }
        let near = if bid.is_some() && self.supports("select bookId,baseBookId from book_base_text")
        {
            "exists(select 1 from book_base_text x where x.bookId=d.bookId and x.baseBookId=?3)"
        } else {
            "?3 is null and 0"
        };
        let closed: String = self
            .shelf
            .reserved
            .iter()
            .map(|id| format!(" and d.bookId<>{id}"))
            .collect();
        let mut st = self.c.prepare(&format!(
            "select b.title,d.lineIndex,d.dhDisplay,{near} n,(select heRef from line l where l.bookId=d.bookId and l.lineIndex=d.lineIndex),d.bookId from line_dh d join book b on b.id=d.bookId where d.dhText>=?1 and d.dhText<?2{closed} order by n desc,length(d.dhText),b.title limit 301"
        ))?;
        let mut items = st
            .query_map((&t, format!("{t}\u{5ff}"), bid), |r| {
                let title: String = r.get(0)?;
                Ok(json!({"q":self.key(r.get(5)?,&title,r.get(1)?),"line":r.get::<_,i64>(1)?,"text":r.get::<_,String>(2)?,"near":r.get::<_,bool>(3)?,"ref":r.get::<_,Option<String>>(4)?.unwrap_or(title)}))
            })?
            .collect::<rusqlite::Result<Vec<_>>>()?;
        let more = items.len() > 300;
        items.truncate(300);
        Ok(json!({"items":items,"more":more}))
    }
    /// Search one whole book, ignoring vowels, cantillation and punctuation.
    pub fn inside(&self, bid: i64, q: &str) -> Result<Value> {
        self.permitted(bid)?;
        let t = plain(q);
        if t.chars().count() < 2 {
            return Err("יש להקליד לפחות שתי אותיות".into());
        }
        let title = self.title(bid).ok_or("הספר אינו במאגר")?.to_string();
        let mut items = vec![];
        let mut more = false;
        self.scan(bid, |index, href, text| {
            let flat = plain(&text);
            let Some(p) = flat.find(&t) else { return true };
            if items.len() >= 300 {
                more = true;
                return false;
            }
            let from = flat[..p]
                .char_indices()
                .rev()
                .take(45)
                .last()
                .map_or(p, |c| c.0);
            let from = flat[..from].rfind(' ').map_or(0, |i| i + 1);
            let to = flat[p..]
                .char_indices()
                .nth(110)
                .map_or(flat.len(), |c| p + c.0);
            items.push(json!({"q":self.key(bid,&title,index),"line":index,"ref":href.unwrap_or_else(||format!("{title}, שורה {}",index+1)),"text":flat[from..to].trim()}));
            true
        })?;
        Ok(json!({"items":items,"more":more,"title":title}))
    }
}
/// Letters, digits and single spaces, with final letters kept as written.
pub fn plain(s: &str) -> String {
    let t: String = s
        .chars()
        .filter(|c| !matches!(c, '\u{591}'..='\u{5bd}' | '\u{5bf}'..='\u{5c7}' | '״' | '׳' | '"' | '\'' | '’' | '”' | '“'))
        .map(|c| if c.is_alphanumeric() { c } else { ' ' })
        .collect();
    t.split_whitespace().collect::<Vec<_>>().join(" ")
}
