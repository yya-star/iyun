// The second number in a commentator query belongs to the commentary,
// never to the base text.
use crate::parser::*;
use regex::Regex;
use std::sync::LazyLock;

pub struct Direct {
    pub base: Hit,
    pub names: Vec<&'static str>,
    pub section: String,
    pub n: u32,
}
/// Stand for the first and last number in a siman, before they are known.
pub const FIRST: u32 = 0;
pub const LAST: u32 = u32::MAX;
const NAMES: &[&[&str]] = &[
    &["ש״ך", "שפתי כהן", "השך", "השפתי כהן"],
    &["ט״ז", "טורי זהב", "הטז"],
    &["מג״א", "מגן אברהם", "מא"],
    &["משנ״ב", "משנה ברורה", "מב"],
    &["באה״ט", "באר היטב", "בהט"],
    &["פת״ש", "פתחי תשובה", "פת"],
    &["סמ״ע", "מאירת עיניים", "מאירת עינים", "ספר מאירת עינים"],
    &["קצוה״ח", "קצות החושן", "קצות"],
    &["ב״ש", "בית שמואל"],
    &["ח״מ", "חלקת מחוקק"],
    &["גר״א", "ביאור הגר״א", "הגרא"],
    &["כה״ח", "כף החיים"],
    &["שע״ת", "שערי תשובה"],
    &["באה״ג", "באר הגולה"],
    &["פר״ח", "פרי חדש"],
    &["נקה״כ", "נקודות הכסף"],
    &["דרכ״ת", "דרכי תשובה"],
    &["שעה״צ", "שער הציון"],
];
pub fn only_part(name: &str) -> Option<&'static str> {
    match name {
        "משנ״ב" | "מג״א" | "שעה״צ" | "שע״ת" => Some("אורח חיים"),
        "ב״ש" | "ח״מ" => Some("אבן העזר"),
        "סמ״ע" | "קצוה״ח" => Some("חושן משפט"),
        _ => None,
    }
}
pub fn part(book: &Book) -> String {
    let name = norm(&book.title);
    for row in include_str!("books.txt").lines().take(4) {
        let mut cols = row.split('|').skip(1);
        let title = cols.next().unwrap();
        if std::iter::once(title)
            .chain(cols)
            .any(|n| book.aliases.contains(&norm(n)) || name.ends_with(&norm(n)))
        {
            return title.into();
        }
    }
    book.title.clone()
}
pub fn recognize(books: &[Book], q: &str) -> Option<Direct> {
    static SC: LazyLock<Regex> =
        LazyLock::new(|| Regex::new(r"(?:^|\s)(?:סעיפ קטנ|סעק|סק)(?:\s+|$)").unwrap());
    let raw = norm(q).replace([':', '.'], " ");
    static COMPACT: LazyLock<Regex> = LazyLock::new(|| Regex::new(r" סק([א-ת0-9]+)$").unwrap());
    let raw = COMPACT.replace(&raw, " סק $1");
    let edge = match raw.rsplit(' ').next() {
        Some("ראשונ") => Some(FIRST),
        Some("אחרונ") => Some(LAST),
        _ => None,
    };
    let raw = match (edge, raw.rsplit_once(' ')) {
        (Some(_), Some((rest, _))) => format!("{rest} 1"),
        _ => raw.into_owned(),
    };
    for names in NAMES {
        for name in *names {
            let alias = norm(name);
            let rest = if let Some(t) = raw.strip_prefix(&format!("{alias} ")) {
                t.to_string()
            } else if let Some((a, b)) = raw.split_once(&format!(" {alias} ")) {
                format!("{a} {b}")
            } else {
                continue;
            };
            let rest = rest.strip_prefix("על ").unwrap_or(&rest);
            let cleaned = SC.replace(rest, " ");
            let mut hits = parse(books, &cleaned);
            // A commentary written on one part only does not need its name.
            if hits.is_empty() {
                if let Some(part) = only_part(names[0]) {
                    hits = parse(books, &format!("{part} {}", cleaned.trim()));
                }
            }
            if hits.len() != 1 || hits[0].book.kind != 'S' {
                continue;
            }
            let mut base = hits.remove(0);
            if let Some(n) = base.b.take() {
                return Some(Direct {
                    section: part(&base.book),
                    base,
                    n: edge.unwrap_or(n),
                    names: names.to_vec(),
                });
            }
        }
    }
    None
}
impl Direct {
    pub fn label(&self) -> String {
        self.named(self.n)
    }
    pub fn named(&self, n: u32) -> String {
        format!(
            "{} · {} סימן {} ס״ק {}",
            self.names[0],
            self.section,
            display(self.base.a),
            match n {
                FIRST => "ראשון".into(),
                LAST => "אחרון".into(),
                n => display(n),
            }
        )
    }
    pub fn query(&self, siman: u32, n: u32) -> String {
        let n = match n {
            FIRST => "ראשון".into(),
            LAST => "אחרון".into(),
            n => n.to_string(),
        };
        format!("{} {} {siman} {n}", self.names[0], self.section)
    }
}
pub fn complete(q: &str) -> Vec<String> {
    let t = norm(q);
    if t.is_empty() {
        return vec![];
    }
    for names in NAMES {
        if names.iter().any(|n| norm(n) == t) {
            if only_part(names[0]).is_some() {
                return vec![format!("{} ", names[0])];
            }
            return ["יורה דעה", "אורח חיים", "חושן משפט", "אבן העזר"]
                .iter()
                .map(|p| format!("{} {p} ", names[0]))
                .collect();
        }
    }
    vec![]
}
pub fn is_name(s: &str) -> bool {
    NAMES.iter().any(|names| names.iter().any(|a| norm(a) == s))
}
