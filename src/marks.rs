// Which commentator a mark in the text belongs to. The text itself only
// carries a foreign name and a letter. The library also records, for most
// marks, the exact comment it stands for, and where sources are quoted.
use crate::{
    db::{params, Library},
    parser::{display, norm, num},
    shelf::Place,
};
use serde_json::{json, Value};
use std::{collections::HashMap, error::Error, sync::LazyLock};
type Result<T> = std::result::Result<T, Box<dyn Error>>;
pub struct Commentator {
    who: &'static str,
    pub name: &'static str,
    short: &'static str,
    title: String,
    colour: &'static str,
    shape: &'static str,
}
pub static COMMENTATORS: LazyLock<Vec<Commentator>> = LazyLock::new(|| {
    include_str!("commentators.txt")
        .lines()
        .filter(|l| !l.starts_with('#') && !l.is_empty())
        .map(|l| {
            let f = l.split('|').collect::<Vec<_>>();
            Commentator {
                who: f[0],
                name: f[1],
                short: f[2],
                title: if f[3] == "-" {
                    String::new()
                } else {
                    norm(f[3])
                },
                colour: f[4],
                shape: f[5],
            }
        })
        .collect()
});
/// What the interface needs to draw each commentator in its own way.
pub fn table() -> Value {
    COMMENTATORS
        .iter()
        .map(|c| json!([c.name, c.short, c.colour, c.shape]))
        .collect()
}
fn by_name(who: &str) -> Option<&'static Commentator> {
    let bare = |s: &str| {
        s.chars()
            .filter(|c| c.is_alphanumeric())
            .flat_map(char::to_lowercase)
            .collect::<String>()
    };
    let key = bare(who);
    if key.is_empty() {
        return None;
    }
    COMMENTATORS
        .iter()
        .find(|c| !c.who.ends_with('*') && bare(c.who) == key)
        .or_else(|| {
            COMMENTATORS.iter().find(|c| {
                c.who
                    .strip_suffix('*')
                    .is_some_and(|start| key.starts_with(&bare(start)))
            })
        })
        .or_else(|| {
            // Some names were cut at the first space.
            let mut same = COMMENTATORS.iter().filter(|c| {
                c.who
                    .strip_prefix(who)
                    .is_some_and(|rest| rest.starts_with(' '))
            });
            same.next().filter(|_| same.next().is_none())
        })
}
fn by_title(title: &str) -> Option<&'static Commentator> {
    let t = norm(title);
    COMMENTATORS
        .iter()
        .filter(|c| {
            !c.title.is_empty()
                && t.strip_prefix(c.title.as_str())
                    .is_some_and(|rest| rest.is_empty() || rest.starts_with(' '))
        })
        .max_by_key(|c| c.title.len())
}
struct Exact {
    at: usize,
    label: String,
    bid: i64,
    title: String,
    comments: bool,
}
fn letter(c: u16) -> bool {
    (0x591..=0x5ea).contains(&c) && c != 0x5be && c != 0x5c0 && c != 0x5c3
}
/// A mark stands between words. Positions can be off by a letter or two
/// where the library keeps a line break that is shown differently.
fn between(text: &[u16], at: usize) -> usize {
    let free = |i: usize| {
        i <= text.len() && (i == 0 || i == text.len() || !letter(text[i - 1]) || !letter(text[i]))
    };
    let at = at.min(text.len());
    [0i64, -1, 1, -2, 2, -3, 3]
        .iter()
        .map(|d| at as i64 + d)
        .find(|&i| i >= 0 && free(i as usize))
        .map_or(at, |i| i as usize)
}
/// The words of a quoted source, or nothing if they cannot be placed.
fn words(text: &[u16], from: usize, to: usize) -> Option<(usize, usize)> {
    if to <= from || to - from > 200 {
        return None;
    }
    let solid = |c: u16| letter(c) || c == b'(' as u16 || c == b'[' as u16;
    [0i64, -1, 1, -2, 2, -3, 3].iter().find_map(|d| {
        let (a, b) = (from as i64 + d, to as i64 + d);
        if a < 0 || b as usize > text.len() {
            return None;
        }
        let (a, b) = (a as usize, b as usize);
        (solid(text[a])
            && (a == 0 || !letter(text[a - 1]))
            && (b == text.len() || !letter(text[b]) || !letter(text[b - 1])))
        .then_some((a, b))
    })
}
impl Library {
    pub fn annotate(
        &self,
        bid: i64,
        ids: &[i64],
        lines: &[String],
        markers: &mut [Vec<Value>],
    ) -> Result<()> {
        for m in markers.iter_mut().flatten() {
            if let Some(c) = by_name(m["who"].as_str().unwrap_or_default()) {
                m["name"] = json!(c.name)
            }
        }
        if !self.supports("select linkId,side,charStart,charEnd,label from link_anchor")
            || !self.supports("select id,name from connection_type")
        {
            return Ok(());
        }
        let place: HashMap<i64, usize> = ids.iter().enumerate().map(|(i, id)| (*id, i)).collect();
        let (mut exact, mut cited) = (HashMap::<usize, Vec<Exact>>::new(), vec![]);
        let base = if self.supports("select bookId,baseBookId from book_base_text") {
            "exists(select 1 from book_base_text x where x.bookId=k.id and x.baseBookId=?)"
        } else {
            "0*?"
        };
        for chunk in ids.chunks(350) {
            for (side, a, b) in [
                (0, "sourceLineId", "targetLineId"),
                (1, "targetLineId", "sourceLineId"),
            ] {
                let mut st = self.c.prepare(&format!("select l.{a},c.charStart,c.label,k.id,k.title,{base} from link l join link_anchor c on c.linkId=l.id and c.side={side} join line t on t.id=l.{b} join book k on k.id=t.bookId where l.{a} in ({}) and l.connectionTypeId in (select id from connection_type where upper(name) in ('COMMENTARY','SUPER_COMMENTARY')) and c.label<>'' order by c.charStart,k.id,t.lineIndex",params(chunk.len())))?;
                let mut rows = st.query(rusqlite::params_from_iter(
                    std::iter::once(&bid).chain(chunk),
                ))?;
                while let Some(r) = rows.next()? {
                    let other: i64 = r.get(3)?;
                    let at = r.get::<_, i64>(1)?;
                    if other == bid || at < 0 || self.reserved(other) {
                        continue;
                    }
                    let e = Exact {
                        at: at as usize,
                        label: r.get(2)?,
                        bid: other,
                        title: r.get(4)?,
                        comments: r.get(5)?,
                    };
                    let list = exact.entry(place[&r.get::<_, i64>(0)?]).or_default();
                    // One comment can cover several lines of its book.
                    if !list
                        .iter()
                        .any(|x| x.at == e.at && x.bid == e.bid && x.label == e.label)
                    {
                        list.push(e)
                    }
                }
            }
            let mut st = self.c.prepare(&format!("select l.sourceLineId,c.charStart,c.charEnd,k.id,k.title,t.lineIndex from link l join link_anchor c on c.linkId=l.id and c.side=0 join line t on t.id=l.targetLineId join book k on k.id=t.bookId where l.sourceLineId in ({}) and l.connectionTypeId in (select id from connection_type where upper(name)='LINKER') and c.charEnd>c.charStart order by l.sourceLineId,c.charStart,c.charEnd desc,t.lineIndex",params(chunk.len())))?;
            let mut rows = st.query(rusqlite::params_from_iter(chunk))?;
            while let Some(r) = rows.next()? {
                let (from, to): (i64, i64) = (r.get(1)?, r.get(2)?);
                if from < 0 || self.reserved(r.get(3)?) {
                    continue;
                }
                cited.push((
                    place[&r.get::<_, i64>(0)?],
                    from as usize,
                    to as usize,
                    Place::key(&r.get::<_, String>(4)?, r.get(5)?),
                ));
            }
        }
        for (i, list) in exact {
            let text = lines[i].encode_utf16().collect::<Vec<_>>();
            join(&text, list, &mut markers[i]);
        }
        let mut last = (usize::MAX, 0);
        for (i, from, to, q) in cited {
            let text = lines[i].encode_utf16().collect::<Vec<_>>();
            let Some((a, b)) = words(&text, from, to) else {
                continue;
            };
            if last.0 == i && a < last.1 {
                continue;
            }
            last = (i, b);
            markers[i].push(json!({"at":a,"end":b,"cite":q,"label":"","who":""}));
        }
        for m in markers {
            m.sort_by_key(|v| v["at"].as_u64().unwrap_or(0));
            for v in m {
                v["label"] = json!(tidy(v["label"].as_str().unwrap_or_default()))
            }
        }
        Ok(())
    }
}
/// Tell each mark which book it opens, and add marks that the text lacks.
fn join(text: &[u16], list: Vec<Exact>, marks: &mut Vec<Value>) {
    let count = |label: &str| num(&norm(label));
    let mut used = vec![false; list.len()];
    let near = |m: &Value, e: &Exact| m["at"].as_u64().unwrap_or(0).abs_diff(e.at as u64);
    let give = |m: &mut Value, e: &Exact| {
        m["book"] = json!(e.bid);
        m["src"] = json!(e.at);
        // In the Tur the text has a bare dot, and the letter is kept apart.
        let bare = |s: &str| !s.chars().any(char::is_alphanumeric);
        if bare(m["label"].as_str().unwrap_or_default()) && !bare(&e.label) {
            m["label"] = json!(e.label);
            m["number"] = json!(count(&e.label));
        }
        if m.get("name").is_none() {
            m["name"] = json!(name_of(&e.title))
        }
    };
    // First by name, then by standing in the same spot with the same letter.
    for known in [true, false] {
        for m in marks.iter_mut() {
            let who = m["who"].as_str().unwrap_or_default();
            if who.is_empty() || m.get("book").is_some() {
                continue;
            }
            let person = by_name(who).filter(|c| !c.title.is_empty());
            if known != person.is_some() {
                continue;
            }
            let n = m["number"].as_u64().map(|n| n as u32);
            let found = list
                .iter()
                .enumerate()
                .filter(|(i, e)| {
                    !used[*i]
                        && match person {
                            Some(c) => by_title(&e.title).is_some_and(|x| x.name == c.name),
                            None => near(m, e) <= 2,
                        }
                        && (count(&e.label) == n || near(m, e) <= 2 && n.is_none())
                })
                .min_by_key(|(_, e)| near(m, e));
            if let Some((i, e)) = found {
                used[i] = true;
                give(m, e)
            }
        }
    }
    for (e, _) in list
        .iter()
        .zip(&used)
        .filter(|(e, used)| !**used && e.comments)
    {
        let twin = marks.iter().any(|m| {
            m["book"] == e.bid && (near(m, e) <= 2 || m["src"] == e.at) && m["label"] == *e.label
        });
        if !twin && e.label.chars().count() < 12 {
            let mut m = json!({"at":between(text,e.at),"who":"","label":e.label,"order":null,"number":count(&e.label)});
            give(&mut m, e);
            marks.push(m)
        }
    }
}
/// The library writes some numbers with gershayim and some without.
fn tidy(label: &str) -> String {
    // Each commentator has brackets of its own, so the stored ones are dropped.
    let label = match label.trim_matches(|c| "()[]{} ".contains(c)) {
        "" if !label.is_empty() => "•",
        bare => bare,
    };
    let letters = |s: &str| s.chars().all(|c| ('א'..='ת').contains(&c));
    match num(&norm(label)) {
        Some(n) if label.chars().count() > 1 && letters(label) && norm(&display(n)) == label => {
            display(n)
        }
        _ => label.to_string(),
    }
}
fn name_of(title: &str) -> String {
    by_title(title).map_or_else(
        || {
            title
                .split(" על ")
                .next()
                .unwrap_or(title)
                .trim()
                .to_string()
        },
        |c| c.name.to_string(),
    )
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn every_commentator_looks_different() {
        for (i, a) in COMMENTATORS.iter().enumerate() {
            assert!(!a.name.is_empty() && !a.short.is_empty());
            assert!(a.colour.parse::<u8>().unwrap() < 9);
            // Those printed around the same text never share a look.
            for b in &COMMENTATORS[i + 1..] {
                let page = |c: &Commentator| {
                    [
                        "שפתי כהן|טורי זהב|באר הגולה|ביאור הגר״א|באר היטב|פתחי תשובה|כרתי|פלתי|נקודות הכסף|תורת השלמים|חוות דעת, חידושים|חוות דעת, ביאורים|יד אברהם",
                        "משנה ברורה|מגן אברהם|טורי זהב|באר הגולה|באר היטב|שערי תשובה|אשל אברהם|ביאור הלכה|חק יעקב|עטרת זקנים|כף החיים",
                        "שפתי כהן|מאירת עיניים|קצות החושן|נתיבות המשפט, חידושים|נתיבות המשפט, ביאורים|אורים|תומים|באר היטב|פתחי תשובה|ביאור הגר״א|באר הגולה",
                        "בית שמואל|חלקת מחוקק|טורי זהב|באר הגולה|ביאור הגר״א|באר היטב|פתחי תשובה|בית מאיר",
                        "בית יוסף|ב״ח|פרישה|דרישה|דרכי משה|הגהות",
                    ]
                    .iter()
                    .map(|l| l.split('|').any(|n| n == c.name))
                    .collect::<Vec<_>>()
                };
                if a.name != b.name && page(a).iter().zip(page(b)).any(|(x, y)| *x && y) {
                    assert_ne!(
                        (a.colour, a.shape),
                        (b.colour, b.shape),
                        "{} {}",
                        a.name,
                        b.name
                    )
                }
            }
        }
        assert_eq!(by_name("Beit_Yosef").unwrap().name, "בית יוסף");
        assert_eq!(by_name("Mishneh Torah, Sabbath").unwrap().name, "רמב״ם");
        assert_eq!(
            by_title("נתיבות המשפט, ביאורים על שולחן ערוך חושן משפט")
                .unwrap()
                .name,
            "נתיבות המשפט, ביאורים"
        );
        assert_eq!(by_name("Mishnah").unwrap().name, "משנה ברורה");
        assert_eq!(by_name("rashi").unwrap().name, "רש״י");
        assert_eq!(by_name("Siftei  Kohen").unwrap().name, "שפתי כהן");
        assert!(by_name("Beit").is_none() && by_name("").is_none());
        assert_eq!(by_title("ב\"ח").unwrap().name, "ב״ח");
        assert!(by_title("כרתיון").is_none());
        assert_eq!(name_of("ספר פלוני על ברכות"), "ספר פלוני");
    }
    #[test]
    fn places_in_a_line() {
        let t = |s: &str| s.encode_utf16().collect::<Vec<_>>();
        let s = t("אמר (נדרים נד:) שם");
        assert_eq!(words(&s, 6, 15), Some((5, 14)));
        assert_eq!(words(&s, 5, 14), Some((5, 14)));
        assert_eq!(words(&s, 5, 5), None);
        assert_eq!(words(&s, 50, 60), None);
        for (from, to) in [
            ("יא", "י״א"),
            ("א", "א"),
            ("*", "*"),
            ("(°)", "°"),
            ("()", "•"),
            ("", ""),
            ("קטז", "קט״ז"),
            ("א׳", "א׳"),
        ] {
            assert_eq!(tidy(from), to)
        }
        assert_eq!(between(&s, 2), 3);
        assert_eq!(between(&s, 4), 4);
        assert_eq!(between(&s, 99), s.len());
    }
}
