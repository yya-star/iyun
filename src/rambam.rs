// The books of the Rambam by the names people use: with or without
// "רמב״ם" and "הלכות", in full or short spelling, or by one part of a
// double name. It is asked only when nothing else was recognized, so a
// tractate, a book of Tanach or a part of the Shulchan Aruch comes first.
use crate::parser::*;
use regex::Regex;
use std::sync::LazyLock;

const SHORT: &[(&str, &str)] = &[
    ("קש", "קריאת שמע"),
    ("עז", "עבודה זרה"),
    ("עכומ", "עבודה זרה"),
    ("עבודת כוכבים", "עבודה זרה"),
    ("תת", "תלמוד תורה"),
    ("יסוהת", "יסודי התורה"),
    ("סתמ", "תפילין"),
    ("נשיאת כפים", "תפילה"),
    ("יוט", "שביתת יום טוב"),
    ("יום טוב", "שביתת יום טוב"),
    ("שביתת יוט", "שביתת יום טוב"),
    ("חומ", "חמץ"),
    ("מאכא", "מאכלות אסורות"),
    ("מאכלות", "מאכלות אסורות"),
    ("איסוב", "איסורי ביאה"),
    ("קרבנ פסח", "קרבן פסח"),
    ("ביהב", "בית הבחירה"),
    ("מעהק", "מעשה הקרבנות"),
    ("פסוהמ", "פסולי המוקדשין"),
    ("כלי מקדש", "כלי המקדש"),
    ("מטמאי משכב", "מטמאי משכב ומושב"),
    ("אבות הטומאה", "שאר אבות הטומאות"),
    ("אבות הטומאות", "שאר אבות הטומאות"),
    ("אבלות", "אבל"),
];
// Names which mean a tractate of the Mishnah when they stand alone.
const MISHNAH: &str = "פאה דמאי כלאים שביעית תרומות מעשרות|מעשר שני|חלה ערלה ביכורים שקלים עדיות אבות מדות קינים כלים אהלות נגעים פרה טהרות מקואות נדה מכשירין זבים|טבול יום|ידים עוקצין";

fn fold(s: &str) -> String {
    let mut out = String::new();
    for c in norm(s).chars() {
        if !(matches!(c, 'ו' | 'י') && out.ends_with(c)) {
            out.push(c)
        }
    }
    out
}
// The letters that every spelling has in common.
fn bones(s: &str) -> String {
    fold(s)
        .split(' ')
        .map(|w| {
            let w = w
                .strip_suffix("ינ")
                .map_or(w.to_string(), |w| format!("{w}ימ"));
            w.char_indices()
                .filter(|(i, c)| *i == 0 || !matches!(c, 'ו' | 'י'))
                .map(|(_, c)| c)
                .collect::<String>()
        })
        .collect::<Vec<_>>()
        .join(" ")
}
fn short_of(full: &str) -> Vec<String> {
    let full = fold(full);
    let mut all = vec![full.clone()];
    // Every part of a double name is a name of its own.
    all.extend(full.split(" ו").map(str::to_string));
    let mine: Vec<_> = SHORT
        .iter()
        .filter(|(_, f)| all.contains(&fold(f)))
        .map(|(s, _)| fold(s))
        .collect();
    all.extend(mine);
    all
}
// The library names the book in its own way.
fn name_of(b: &Book) -> String {
    let t = norm(&b.title);
    ["רמבמ הלכות ", "משנה תורה הלכות "]
        .iter()
        .find_map(|p| t.strip_prefix(p))
        .unwrap_or(&t)
        .to_string()
}
// Cut what only says that a book of the Rambam is meant.
fn bare(s: &str) -> (&str, bool) {
    let mut t = s;
    let mut said = false;
    for group in [
        &["רמבמ ", "ברמבמ ", "משנה תורה ", "היד החזקה "][..],
        &["הלכות ", "הלכ ", "הל ", "בהלכות "][..],
    ] {
        if let Some(r) = group.iter().find_map(|p| t.strip_prefix(p)) {
            t = r;
            said = true;
        }
    }
    (t, said)
}
fn taken(books: &[Book], lead: &str, same: fn(&str) -> String) -> bool {
    let lead = same(lead);
    let more = format!("{lead} ");
    books
        .iter()
        .filter(|b| b.kind != 'R')
        .flat_map(|b| &b.aliases)
        .any(|a| {
            let a = same(a);
            a == lead || a.starts_with(&more)
        })
        || MISHNAH
            .split('|')
            .flat_map(|p| {
                if p.contains("שני") || p.contains("יום") {
                    vec![p]
                } else {
                    p.split(' ').collect()
                }
            })
            .any(|a| same(a) == lead)
}
pub fn parse(books: &[Book], q: &str) -> Vec<Hit> {
    static MARK: LazyLock<Regex> = LazyLock::new(|| {
        Regex::new(r#"([\s,])([פה])(?:["״]([א-ת])|([א-ת])["״]([א-ת]))([\s,.]|$)"#).unwrap()
    });
    if !books.iter().any(|b| b.kind == 'R') {
        return vec![];
    }
    let mut s = q.to_string();
    for _ in 0..2 {
        s = MARK
            .replace_all(&s, |c: &regex::Captures| {
                let part = |i| c.get(i).map_or("", |m| m.as_str());
                let word = if &c[2] == "פ" { "פרק" } else { "הלכה" };
                format!("{}{word} {}{}{}{}", &c[1], part(3), part(4), part(5), &c[6])
            })
            .into_owned();
    }
    let n = norm(&s);
    let (t, said) = bare(&n);
    let words: Vec<_> = t.split(' ').collect();
    // The longest name that leaves an address after it.
    for k in (1..words.len()).rev() {
        let rest = words[k..]
            .iter()
            .map(|w| if *w == "הל" { "הלכה" } else { w })
            .collect::<Vec<_>>()
            .join(" ");
        let Some((a, b)) = address('R', &rest) else {
            continue;
        };
        let lead = words[..k].join(" ");
        for same in [fold as fn(&str) -> String, bones] {
            let want = same(&lead);
            if want.chars().count() < 2 || (!said && taken(books, &lead, same)) {
                continue;
            }
            let found: Vec<_> = books
                .iter()
                .filter(|x| x.kind == 'R' && short_of(&name_of(x)).iter().any(|n| same(n) == want))
                .collect();
            if let [book] = found[..] {
                return vec![Hit {
                    book: book.clone(),
                    a,
                    b,
                }];
            }
        }
    }
    vec![]
}
pub fn suggest(books: &[Book], q: &str) -> Vec<String> {
    let n = norm(q);
    let (t, _) = bare(&n);
    let want = bones(t);
    if want.chars().count() < 2 {
        return vec![];
    }
    let near = fold(t);
    let mut found: Vec<_> = books
        .iter()
        .filter(|b| b.kind == 'R')
        .filter_map(|b| {
            let names = short_of(&name_of(b));
            let close = names.iter().any(|x| x.starts_with(&near));
            (close || names.iter().any(|x| bones(x).starts_with(&want)))
                .then(|| (!close, format!("{} ", b.title)))
        })
        .collect();
    // The spelling that was typed comes before one that only resembles it.
    found.sort_by_key(|x| x.0);
    found.into_iter().map(|x| x.1).collect()
}
