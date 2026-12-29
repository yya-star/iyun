// A single Tur volume can contain all four sections. Never look up a
// siman by number alone across such a volume.
use crate::{db::Result, parser::*};
use rusqlite::Connection;
use std::collections::BTreeMap;
pub type Chapters = BTreeMap<(String, u32), (i64, i64)>;
pub fn combined(s: &str) -> bool {
    matches!(
        norm(s).as_str(),
        "טור" | "הטור" | "ארבעה טורימ" | "ארבע טורימ" | "ארבעה טורימ הטור"
    )
}
fn part_ref<'a>(text: &'a str, books: &[Book]) -> Option<(String, &'a str)> {
    let mut s = text;
    for prefix in ["ארבעה טורימ ", "ארבע טורימ ", "הטור ", "טור "] {
        if let Some(rem) = text.strip_prefix(prefix) {
            s = rem;
            break;
        }
    }
    s = s.strip_prefix("חלק ").unwrap_or(s);
    for b in books.iter().filter(|b| b.kind == 'U') {
        for a in &b.aliases {
            let Some(part) = a.strip_prefix("טור ") else {
                continue;
            };
            if let Some(rest) = s.strip_prefix(part) {
                if rest.is_empty() || rest.starts_with(' ') {
                    return Some((b.title.clone(), rest.trim()));
                }
            }
        }
    }
    None
}
fn siman(rest: &str) -> Option<u32> {
    let s = rest
        .strip_prefix("סימנ ")
        .or_else(|| rest.strip_prefix("סי "))
        .unwrap_or(rest);
    num(s.split([' ', '.', ':', '-']).next()?)
}
pub fn index(c: &Connection, id: i64, books: &[Book], toc: bool) -> Result<Chapters> {
    chapter_index(c, id, books, toc, "", None)
}
pub fn chapter_index(
    c: &Connection,
    id: i64,
    books: &[Book],
    toc: bool,
    prefix: &str,
    part: Option<&str>,
) -> Result<Chapters> {
    let mut out = Chapters::new();
    if toc {
        let mut st=c.prepare("select l.lineIndex,t.text from tocEntry e join tocText t on t.id=e.textId join line l on l.id=e.lineId where e.bookId=? order by l.lineIndex,e.level").or_else(|_|c.prepare("select l.lineIndex,t.text from tocEntry e join tocText t on t.id=e.textId join line l on l.id=e.lineId where e.bookId=? order by l.lineIndex"))?;
        let mut rows = st.query([id])?;
        let mut current = part.map(str::to_owned);
        let mut prev = None;
        while let Some(r) = rows.next()? {
            let i: i64 = r.get(0)?;
            let t = norm(&crate::db::clean(&r.get::<_, String>(1)?));
            let t = t.strip_prefix(prefix).unwrap_or(&t).trim();
            let n = if let Some((p, rest)) = part_ref(t, books) {
                current = Some(p);
                siman(rest)
            } else if t.starts_with("סימנ ") {
                siman(t)
            } else {
                continue;
            };
            if let Some((k, start)) = prev.take() {
                if i > start {
                    out.insert(k, (start, i));
                } else {
                    prev = Some((k, start))
                }
            }
            if let (Some(part), Some(n)) = (&current, n) {
                prev = Some(((part.clone(), n), i))
            }
        }
        if let Some((k, start)) = prev {
            out.insert(k, (start, i64::MAX));
        }
    }
    if let Ok(mut st) = c.prepare(
        "select lineIndex,heRef from line where bookId=? and heRef is not null order by lineIndex",
    ) {
        let mut rows = st.query([id])?;
        let mut spans = Chapters::new();
        // Exact references can be sparse. Check both boundaries before
        // shortening a range whose next heading is known.
        let mut evidence = BTreeMap::new();
        while let Some(r) = rows.next()? {
            let i: i64 = r.get(0)?;
            let t = norm(&r.get::<_, String>(1)?);
            if let Some((part, n)) = chapter_ref(&t, books, prefix, part) {
                evidence.insert(i, (part.clone(), n));
                spans.entry((part, n)).or_insert((i, i + 1)).1 = i + 1;
            }
        }
        for (key, span) in spans {
            let mut chosen = span;
            if let Some(&(lo, hi)) = out.get(&key) {
                if lo <= span.0 && span.1 <= hi && evidence.range(lo..hi).all(|(_, k)| k == &key) {
                    chosen = (lo, hi);
                }
            }
            out.insert(key, chosen);
        }
        // Never read across a contradictory reference to another part.
        out.retain(|key, (lo, hi)| {
            if let Some((&i, _)) = evidence.range(*lo..*hi).find(|(_, k)| *k != key) {
                *hi = i;
            }
            *hi > *lo
        });
    }
    Ok(out)
}

// The Tur and its commentaries are addressed by part and siman.
pub const NAMES: &[&[&str]] = &[
    &["בית יוסף", "ב״י", "הבית יוסף", "בית יוסף על הטור"],
    &["ב״ח", "בית חדש", "הב״ח", "בית חדש על הטור"],
    &["דרכי משה", "ד״מ", "דרכי משה הקצר"],
    &["פרישה", "הפרישה"],
    &["דרישה", "הדרישה"],
];
pub fn commentator(s: &str) -> Option<&'static str> {
    NAMES
        .iter()
        .find(|names| names.iter().any(|x| norm(x) == s))
        .map(|names| names[0])
}
pub fn recognize(books: &[Book], q: &str) -> Option<(&'static str, Hit)> {
    let s = norm(q);
    for names in NAMES {
        for alias in *names {
            let Some(rest) = s.strip_prefix(&(norm(alias) + " ")) else {
                continue;
            };
            let rest = rest.strip_prefix("על ").unwrap_or(rest);
            let rest = rest
                .strip_prefix("הטור ")
                .or_else(|| rest.strip_prefix("טור "))
                .unwrap_or(rest);
            let mut hits = parse(books, &format!("טור {rest}"));
            if hits.len() == 1 && hits[0].book.kind == 'U' && hits[0].b.is_none() {
                return Some((names[0], hits.remove(0)));
            }
        }
    }
    None
}
/// Positions of the Shulchan Arukh seifim marked inside the Tur's text, as
/// (UTF-16 offset, seif). One mark may cover several seifim.
pub fn seifim(text: &str) -> Vec<(usize, u32)> {
    static MARK: std::sync::LazyLock<regex::Regex> = std::sync::LazyLock::new(|| {
        regex::Regex::new(r"\[סעיפ?ים? ([א-ת, \-–]+)\]|\[סעיף ([א-ת]+)\]").unwrap()
    });
    let mut out = vec![];
    for m in MARK.captures_iter(text) {
        let at = text[..m.get(0).unwrap().start()].encode_utf16().count();
        let list = m.get(1).or_else(|| m.get(2)).unwrap().as_str();
        if let Some((a, b)) = list.split_once(['-', '–']) {
            if let (Some(a), Some(b)) = (num(&norm(a)), num(&norm(b))) {
                out.extend((a..=b.min(a + 100)).map(|n| (at, n)));
                continue;
            }
        }
        out.extend(
            list.split(',')
                .filter_map(|s| num(&norm(s)))
                .map(|n| (at, n)),
        );
    }
    out
}
pub fn title_match(title: &str, book: &Book) -> Option<(&'static str, bool)> {
    let t = norm(title);
    for names in NAMES {
        for alias in *names {
            let name = norm(alias);
            if t == name {
                return Some((names[0], false));
            }
            if let Some(rest) = t.strip_prefix(&(name + " ")) {
                let rest = rest.strip_prefix("על ").unwrap_or(rest);
                if matches!(rest, "טור" | "הטור" | "ארבעה טורימ") {
                    return Some((names[0], false));
                }
                if let Some((_, tail)) = part_ref(rest, std::slice::from_ref(book)) {
                    if tail.is_empty() {
                        return Some((names[0], true));
                    }
                }
            }
        }
    }
    None
}
fn chapter_ref(t: &str, books: &[Book], prefix: &str, part: Option<&str>) -> Option<(String, u32)> {
    let rest = t.strip_prefix(prefix).unwrap_or(t).trim();
    if let Some((name, addr)) = part_ref(rest, books) {
        return Some((name, siman(addr)?));
    }
    if let Some((name, addr)) = part_ref(t, books) {
        return Some((name, siman(addr)?));
    }
    Some((part?.into(), siman(rest)?))
}
