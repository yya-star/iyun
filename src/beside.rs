// Commentaries shown beside the book they were written on, and stepping from
// place to place by the order of the lines rather than by arithmetic.
use crate::db::{Library, Result};
use crate::parser::*;
use crate::shelf::Place;
use serde_json::{json, Value};
use std::collections::{BTreeMap, BTreeSet, HashMap};

/// Opens a book by itself, even when it can stand beside its base text.
pub const ALONE: &str = "ספר::";

// Customary short names, for the collective name stored in the library.
const SHORT: &[(&str, &str)] = &[
    ("תוס", "תוספות"),
    ("תוספ", "תוספות"),
    ("פרשי", "רש״י"),
    ("מהרשא", "חידושי הלכות"),
    ("מהרשא אגדות", "חידושי אגדות"),
    ("חדא מהרשא", "חידושי אגדות"),
    ("פני", "פני יהושע"),
    ("פנ", "פני יהושע"),
    ("שיטמק", "שיטה מקובצת"),
    ("שטמק", "שיטה מקובצת"),
    ("רח", "רבינו חננאל"),
    ("רעא", "חידושי רבי עקיבא איגר"),
    ("רבי עקיבא איגר", "חידושי רבי עקיבא איגר"),
    ("חתמ סופר", "חידושי חתם סופר"),
    ("חתס", "חידושי חתם סופר"),
    ("רמבנ", "חידושי רמב״ן"),
    ("תוספות ריד", "תוספות רי״ד"),
    ("כסמ", "כסף משנה"),
    ("ממ", "מגיד משנה"),
    ("המגיד", "מגיד משנה"),
    ("לחמ", "לחם משנה"),
    ("מלמ", "משנה למלך"),
    ("ראבד", "השגות הראב״ד"),
    ("אוש", "אור שמח"),
    ("ראבע", "אבן עזרא"),
    ("אבע", "אבן עזרא"),
    ("אוהח", "אור החיים"),
    ("אוהח הק", "אור החיים"),
    ("אונקלוס", "תרגום אונקלוס"),
    ("תרגומ", "תרגום אונקלוס"),
    ("מצוד", "מצודת דוד"),
    ("מצודות", "מצודת דוד"),
    ("פמג", "פרי מגדים"),
];

/// Which fixed books each commentary was written on, and the reverse.
#[derive(Default)]
pub struct Bases {
    of: HashMap<i64, Vec<i64>>,
    on: HashMap<i64, Vec<(i64, Vec<String>)>>,
    names: HashMap<i64, String>,
}
pub struct Companion {
    pub base: i64,
    pub line: i64,
    pub name: String,
    pub items: Value,
    /// Base lines of every item, as (line index, line id).
    pub links: Vec<BTreeSet<(i64, i64)>>,
}
impl Library {
    pub(crate) fn load_bases(&mut self) {
        let mut out = Bases::default();
        let fixed = self
            .books
            .iter()
            .filter(|b| b.kind != 'U')
            .filter_map(|b| b.id)
            .collect::<BTreeSet<_>>();
        let name = if self.supports("select collectiveTitleHe from book") {
            "k.collectiveTitleHe"
        } else {
            "NULL"
        };
        if let Ok(mut st) = self.c.prepare(&format!(
            "select x.bookId,x.baseBookId,k.title,{name} from book_base_text x join book k on k.id=x.bookId order by x.bookId"
        )) {
            let rows = st.query_map([], |r| {
                Ok((
                    r.get::<_, i64>(0)?,
                    r.get::<_, i64>(1)?,
                    r.get::<_, String>(2)?,
                    r.get::<_, Option<String>>(3)?,
                ))
            });
            for (id, base, title, collective) in rows.into_iter().flatten().flatten() {
                if !fixed.contains(&base) || id == base {
                    continue;
                }
                let short = title.split(" על ").next().unwrap_or(&title).to_string();
                let mut names = vec![norm(&short)];
                if let Some(c) = &collective {
                    names.push(norm(c));
                }
                out.names
                    .insert(id, collective.filter(|c| !c.is_empty()).unwrap_or(short));
                out.of.entry(id).or_default().push(base);
                // A book with its own page numbers, such as the Rif, is not
                // named "on" its base and is left out of the short names.
                if title.contains(" על ") {
                    out.on.entry(base).or_default().push((id, names));
                }
            }
        }
        self.bases = out;
    }
    /// "תוס ב״ק כג:" as the commentary's id and the rest of the reference.
    pub(crate) fn named(&self, q: &str) -> Option<(i64, String)> {
        let words = q.split_whitespace().collect::<Vec<_>>();
        for k in (1..words.len().min(6)).rev() {
            let typed = norm(&words[..k].join(" "));
            let full = SHORT.iter().filter(|s| s.0 == typed).map(|s| norm(s.1));
            let names = std::iter::once(typed.clone())
                .chain(full)
                .collect::<Vec<_>>();
            let rest = norm(&words[k..].join(" "));
            let rest = rest.strip_prefix("על ").unwrap_or(&rest).to_string();
            let mut best: Option<(usize, i64, String)> = None;
            for book in &self.books {
                let Some(list) = book.id.and_then(|id| self.bases.on.get(&id)) else {
                    continue;
                };
                for text in [rest.clone(), format!("רמבמ {rest}")] {
                    for alias in &book.aliases {
                        let Some(tail) = text.strip_prefix(alias.as_str()) else {
                            continue;
                        };
                        if !(tail.is_empty() || tail.starts_with(' ')) {
                            continue;
                        }
                        if best.as_ref().is_some_and(|b| b.0 >= alias.len()) {
                            continue;
                        }
                        // The typed name wins over what it may abbreviate.
                        let hit = names
                            .iter()
                            .find_map(|n| list.iter().find(|c| c.1.contains(n)));
                        if let Some(c) = hit {
                            best = Some((alias.len(), c.0, tail.trim().to_string()));
                        }
                    }
                }
            }
            // A book of the Rambam may be named here too in any spelling.
            if best.is_none() {
                if let [hit] = &crate::rambam::parse(&self.books, &format!("רמבמ {rest}"))[..] {
                    let list = hit.book.id.and_then(|id| self.bases.on.get(&id));
                    let on = list.and_then(|list| {
                        names
                            .iter()
                            .find_map(|n| list.iter().find(|c| c.1.contains(n)))
                    });
                    if let Some(c) = on {
                        let b = hit.b.map(|b| format!(" {}", heb(b))).unwrap_or_default();
                        best = Some((0, c.0, heb(hit.a) + &b));
                    }
                }
            }
            if let Some((_, id, tail)) = best {
                return Some((id, tail));
            }
        }
        None
    }
    /// Link the lines of a commentary to the book it was written on.
    pub fn companion(&self, p: &Place) -> Result<Option<Companion>> {
        let Some(bases) = self.bases.of.get(&p.bid) else {
            return Ok(None);
        };
        if p.hi - p.lo > 1500 {
            return Ok(None);
        }
        let headings = self
            .toc_of(p.bid)?
            .iter()
            .filter(|e| (p.lo..p.hi).contains(&e.idx))
            .map(|e| (e.idx, norm(&e.text)))
            .collect::<BTreeSet<_>>();
        let mut st = self
            .c
            .prepare("select id,lineIndex from line where bookId=? and lineIndex>=? and lineIndex<? order by lineIndex")?;
        let lines = st
            .query_map((p.bid, p.lo, p.hi), |r| Ok((r.get(0)?, r.get(1)?)))?
            .collect::<rusqlite::Result<Vec<(i64, i64)>>>()?;
        let index = lines.iter().copied().collect::<HashMap<_, _>>();
        let ids = lines.iter().map(|l| l.0).collect::<Vec<_>>();
        let mut kinds = vec![];
        let mut st = self.c.prepare("select id from connection_type where upper(name) in ('COMMENTARY','SUPER_COMMENTARY','TARGUM')")?;
        for r in st.query_map([], |r| r.get::<_, i64>(0))? {
            kinds.push(r?);
        }
        let mut found = HashMap::<i64, BTreeSet<(i64, i64)>>::new();
        let mut order = BTreeMap::<i64, (i64, i64)>::new();
        for row in self.linked_rows(p.bid, &ids, &kinds)? {
            if row.weak || !bases.contains(&row.bid) {
                continue;
            }
            let at = index[&row.src];
            let first = order.entry(at).or_insert((row.bid, row.index));
            if (row.bid, row.index) < *first {
                *first = (row.bid, row.index)
            }
            let set = found.entry(row.src).or_default();
            set.insert((row.index, row.id));
            if let Some(end) = row.end {
                set.extend(self.following(row.bid, row.index, end)?)
            }
        }
        let Some((_, &(base, line))) = order.first_key_value() else {
            return Ok(None);
        };
        let mut data = self.texts(p.bid, &ids)?;
        let mut links = vec![];
        if let Some(items) = data["items"].as_array_mut() {
            items.retain(|i| {
                let at = i["id"].as_i64().and_then(|id| index.get(&id)).copied();
                !at.is_some_and(|at| {
                    headings.contains(&(at, norm(i["text"].as_str().unwrap_or(""))))
                })
            });
            for i in items {
                let set = found
                    .remove(&i["id"].as_i64().unwrap_or(-1))
                    .unwrap_or_default();
                links.push(set);
            }
        }
        Ok(Some(Companion {
            base,
            line,
            name: self.bases.names.get(&p.bid).cloned().unwrap_or_default(),
            items: data,
            links,
        }))
    }
    /// Chapter and verse, daf and side, or siman and seif of a stored
    /// reference in one of the fixed books.
    fn place_of(&self, b: &Book, raw: &str) -> Option<(u32, Option<u32>)> {
        let text = norm(raw);
        let title = if b.kind == 'U' {
            norm(&b.title)
        } else {
            norm(self.title(b.id?)?)
        };
        let mut words = text.strip_prefix(&title)?.split_whitespace();
        let word = words.next()?;
        let a = num(word.trim_end_matches([':', '.']))?;
        let b = if b.kind == 'B' {
            Some(if word.ends_with(':') { 2 } else { 1 })
        } else {
            words.next().and_then(num)
        };
        Some((a, b))
    }
    /// The place after the last of these lines or before the first. None when
    /// the library has no references to go by, and Some(None) at the end.
    pub fn neighbour(
        &self,
        h: &Hit,
        ids: &[i64],
        forward: bool,
    ) -> Option<Option<(u32, Option<u32>)>> {
        let bid = h.book.id?;
        let edge = if forward { ids.last() } else { ids.first() }?;
        let index: i64 = self
            .c
            .query_row("select lineIndex from line where id=?", [edge], |r| {
                r.get(0)
            })
            .ok()?;
        let find = |sign: &str, order: &str, from: i64| {
            self.c
                .query_row(
                    &format!("select heRef from line where bookId=? and lineIndex{sign}? and heRef is not null order by lineIndex {order} limit 1"),
                    [bid, from],
                    |r| r.get::<_, String>(0),
                )
                .ok()
        };
        // Trust the references only if they name the place now open.
        let here = if forward {
            find("<=", "desc", index)
        } else {
            find(">=", "", index)
        };
        let here = self.place_of(&h.book, &here?)?;
        if here.0 != h.a || (h.b.is_some() && here.1 != h.b) {
            return None;
        }
        let next = if forward {
            find(">", "", index)
        } else {
            find("<", "desc", index)
        };
        let Some(next) = next else { return Some(None) };
        let place = self.place_of(&h.book, &next);
        Some(
            place
                .map(|(a, b)| (a, h.b.and(b)))
                .filter(|p| *p != (h.a, h.b)),
        )
    }
    /// A line in one of the fixed books, as the usual reference to its place.
    pub fn native(&self, bid: i64, line: i64) -> Option<String> {
        let raw: String = self
            .c
            .query_row(
                "select heRef from line where bookId=? and lineIndex>=? and heRef is not null order by lineIndex limit 1",
                [bid, line],
                |r| r.get(0),
            )
            .ok()?;
        self.books
            .iter()
            .filter(|b| b.id == Some(bid))
            .find_map(|b| {
                let (a, side) = self.place_of(b, &raw)?;
                let side = match (b.kind, side) {
                    ('B', Some(2)) => ":",
                    ('B', _) => ".",
                    _ => "",
                };
                Some(format!("{} {a}{side}", b.title))
            })
    }
}
impl Companion {
    /// The side pane, once the base text itself is open.
    pub fn pane(self, lib: &Library, p: &Place, open: &[i64], focus: Option<i64>) -> Value {
        let mut data = self.items;
        let mut linked = BTreeSet::new();
        let mut at = None;
        let mut names = HashMap::<i64, Option<String>>::new();
        for (n, (item, set)) in data["items"]
            .as_array_mut()
            .into_iter()
            .flatten()
            .zip(&self.links)
            .enumerate()
        {
            let here = set
                .iter()
                .map(|l| l.1)
                .filter(|id| open.contains(id))
                .collect::<Vec<_>>();
            if focus.is_some() && item["id"].as_i64() == focus {
                at = Some(n);
                linked = here.iter().copied().collect();
            } else if focus.is_none() {
                linked.extend(&here)
            }
            if let (true, Some(first)) = (here.is_empty(), set.first()) {
                item["away"] = json!(names
                    .entry(first.0)
                    .or_insert_with(|| lib.native(self.base, first.0)));
            }
            item["src"] = json!(here);
        }
        // Marking a whole page says nothing. Mark only a short passage.
        if focus.is_none() && linked.len() > 3 {
            linked.clear()
        }
        json!({"beside":true,"name":self.name,"bid":p.bid,"title":p.title,"label":p.label,"items":data["items"],"credit":data["credit"],"locked":data["locked"],"linked":linked,"focus":at,"method":"לפי הקישורים במאגר","alone":format!("{ALONE}{}::{}",p.title,p.lo)})
    }
}
