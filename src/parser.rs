use regex::Regex;
use std::sync::LazyLock;

pub fn norm(s: &str) -> String {
    let t:String=s.chars().filter(|c| !matches!(c,'\u{591}'..='\u{5bd}'|'\u{5bf}'..='\u{5c7}'|'\u{200b}'..='\u{200f}'|'\u{202a}'..='\u{202e}'|'״'|'׳'|'’'|'“'|'”'|'"'|'\'' )).map(|c| match c{'ך'=>'כ','ן'=>'נ','ם'=>'מ','ץ'=>'צ','ף'=>'פ','־'|','|'('|')'|'['|']'|'/'=>' ',_=>c}).collect();
    t.split_whitespace().collect::<Vec<_>>().join(" ")
}
pub fn heb(mut n: u32) -> String {
    let mut out = String::new();
    for (i, c) in "תשרקצפעסנמלכיטחזוהדגבא".chars().enumerate() {
        let v = [
            400, 300, 200, 100, 90, 80, 70, 60, 50, 40, 30, 20, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1,
        ][i];
        if n == 15 || n == 16 {
            out.push_str(if n == 15 { "טו" } else { "טז" });
            break;
        }
        while n >= v {
            out.push(c);
            n -= v
        }
    }
    out
}
pub fn num(s: &str) -> Option<u32> {
    if let Ok(n) = s.parse::<u32>() {
        return (1..=2000).contains(&n).then_some(n);
    }
    let mut n = 0;
    for c in s.chars() {
        let i = "אבגדהוזחטיכלמנסעפצקרשת".chars().position(|v| v == c)?;
        n += if i < 9 {
            i + 1
        } else if i < 18 {
            (i - 8) * 10
        } else {
            (i - 17) * 100
        };
    }
    (n > 0
        && n <= 2000
        && (heb(n as u32) == s || matches!(s, "יה" | "יו") || customary(n as u32, s)))
    .then_some(n as u32)
}
/// Some numbers are written by custom in another order, so that they do not
/// spell a word of ill omen: ער and not רע, שדמ and not שמד. Only these
/// numbers are taken in another order, so that a plain word is not a number.
fn customary(n: u32, s: &str) -> bool {
    let sorted = |s: &str| {
        let mut v: Vec<char> = s.chars().collect();
        v.sort_unstable();
        v
    };
    matches!(n % 400, 270 | 272 | 275 | 298 | 304 | 344) && sorted(&heb(n)) == sorted(s)
}
#[derive(Clone, Debug)]
pub struct Book {
    pub kind: char,
    pub title: String,
    pub id: Option<i64>,
    pub aliases: Vec<String>,
}
#[derive(Clone, Debug)]
pub struct Hit {
    pub book: Book,
    pub a: u32,
    pub b: Option<u32>,
}
impl Hit {
    pub fn label(&self) -> String {
        let (x, y) = match self.book.kind {
            'B' => ("דף", "עמוד"),
            'S' | 'U' => ("סימן", "סעיף"),
            'R' => ("פרק", "הלכה"),
            _ => ("פרק", "פסוק"),
        };
        format!(
            "{} · {} {}{}",
            self.book.title,
            x,
            display(self.a),
            self.b
                .map(|b| format!(" {} {}", y, display(b)))
                .unwrap_or_default()
        )
    }
}
pub fn catalog(titles: &[(i64, String)]) -> Vec<Book> {
    let mut all = vec![];
    for row in include_str!("books.txt").lines() {
        let mut w = row.split('|');
        let kind = w.next().unwrap().chars().next().unwrap();
        let names: Vec<_> = w.collect();
        let title = if kind == 'S' {
            format!("שולחן ערוך, {}", names[0])
        } else {
            names[0].to_string()
        };
        let prefixes: &[&str] = match kind {
            'S' | 'U' => &["", "שוע ", "שלחן ערוך ", "שולחן ערוך "],
            'B' => &["", "מסכת ", "בבלי ", "גמרא ", "גמ ", "תלמוד בבלי "],
            _ => &["", "ספר ", "תנך "],
        };
        let mut aliases = vec![];
        for p in prefixes {
            for n in &names {
                aliases.push(norm(&format!("{p}{n}")))
            }
        }
        let canonical = norm(&title);
        let id = titles
            .iter()
            .find(|(_, t)| *t == canonical)
            .or_else(|| titles.iter().find(|(_, t)| aliases.contains(t)))
            .map(|r| r.0);
        all.push(Book {
            kind,
            title,
            id,
            aliases,
        });
    }
    for b in all.clone().iter().filter(|b| b.kind == 'S') {
        let part = b.title.split(", ").last().unwrap();
        let mut aliases = vec![];
        for alias in &b.aliases {
            if alias.starts_with("שוע ")
                || alias.starts_with("שולחנ ")
                || alias.starts_with("שלחנ ")
            {
                continue;
            }
            for prefix in ["טור", "הטור", "ארבעה טורים", "טור על"] {
                aliases.push(norm(&format!("{prefix} {alias}")))
            }
        }
        let title = format!("טור, {part}");
        let id = titles
            .iter()
            .find(|(_, t)| aliases.contains(t))
            .map(|r| r.0);
        all.push(Book {
            kind: 'U',
            title,
            id,
            aliases,
        });
    }
    for (id, t) in titles {
        for p in ["משנה תורה הלכות ", "רמבמ הלכות "] {
            if let Some(name) = t.strip_prefix(p) {
                let aliases = [
                    "רמבמ ",
                    "רמבמ הלכות ",
                    "רמבמ הל ",
                    "משנה תורה הלכות ",
                    "משנה תורה ",
                ]
                .map(|s| format!("{s}{name}"))
                .to_vec();
                all.push(Book {
                    kind: 'R',
                    title: format!("רמב״ם הלכות {name}"),
                    id: Some(*id),
                    aliases,
                });
                break;
            }
        }
    }
    all
}
static SEP: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"([א-ת])([0-9])|([0-9])([א-תab])").unwrap());
pub fn address(kind: char, s: &str) -> Option<(u32, Option<u32>)> {
    let mut t = s.trim().to_owned();
    if kind != 'B' && (t.starts_with([':', '.']) || t.ends_with(':') || t.contains("::")) {
        return None;
    }
    if kind == 'B' {
        if t.ends_with(':') {
            t.pop();
            t.push_str(" ב")
        } else if t.ends_with('.') {
            t.pop();
            t.push_str(" א")
        }
    } else {
        t = t.replace([':', '.'], " ")
    }
    let mut v = t.split_whitespace().collect::<Vec<_>>();
    let (first, second) = match kind {
        'S' | 'U' => ("סימנ", "סעיפ"),
        'B' => ("דפ", "עמוד"),
        'R' => ("פרק", "הלכה"),
        _ => ("פרק", "פסוק"),
    };
    if v.first() == Some(&first)
        || (matches!(kind, 'S' | 'U') && v.first() == Some(&"סי") && v.len() > 1)
    {
        v.remove(0);
    }
    let a = num(v.first()?)?;
    if v.get(1) == Some(&second) {
        v.remove(1);
        if v.len() < 2 {
            return None;
        }
    }
    let b = match &v[..] {
        [_] => {
            if kind == 'B' {
                Some(1)
            } else {
                None
            }
        }
        [_, x] => Some(if kind == 'B' {
            match *x {
                "א" | "עא" | "a" | "1" => 1,
                "ב" | "עב" | "b" | "2" => 2,
                _ => return None,
            }
        } else {
            num(x)?
        }),
        _ => return None,
    };
    Some((a, b))
}
pub fn parse(books: &[Book], q: &str) -> Vec<Hit> {
    // Keep marked abbreviations distinct from ordinary Hebrew numerals.
    static ABBR: LazyLock<Regex> =
        LazyLock::new(|| Regex::new(r#"(^|\s)([פהס])["״]([א-ת])($|\s)"#).unwrap());
    let mut expanded = q.to_owned();
    for _ in 0..2 {
        expanded = ABBR
            .replace_all(&expanded, |c: &regex::Captures| {
                let word = match &c[2] {
                    "פ" if q.contains("רמב") || q.contains("משנה תורה") => "פרק",
                    "ה" if q.contains("רמב") || q.contains("משנה תורה") => "הלכה",
                    _ => return c[0].to_string(),
                };
                format!("{}{} {}{}", &c[1], word, &c[3], &c[4])
            })
            .into_owned();
    }
    let n = norm(&expanded);
    let n = SEP.replace_all(&n, "$1$3 $2$4");
    let n = SEP.replace_all(&n, "$1$3 $2$4");
    let mut best = 0;
    let mut hits = vec![];
    for book in books {
        for alias in &book.aliases {
            if let Some(rest) = n.strip_prefix(alias) {
                let spaced = rest.starts_with(' ');
                if !spaced && !(book.kind == 'S' && alias.chars().count() >= 3) {
                    continue;
                }
                let score = alias.len() + if spaced { 1000 } else { 0 };
                if score < best {
                    continue;
                }
                if let Some((a, b)) = address(book.kind, rest) {
                    if score > best {
                        hits.clear();
                        best = score
                    }
                    hits.push(Hit {
                        book: book.clone(),
                        a,
                        b,
                    });
                    break;
                }
            }
        }
    }
    if hits.is_empty() {
        return crate::rambam::parse(books, q);
    }
    hits
}
fn near(a: &str, b: &str) -> bool {
    let x: Vec<_> = a.chars().collect();
    let y: Vec<_> = b.chars().collect();
    if x.len() < 4 || x.len().abs_diff(y.len()) > 1 {
        return false;
    }
    let i = x.iter().zip(&y).take_while(|(a, b)| a == b).count();
    if i == x.len().min(y.len()) {
        return true;
    }
    match x.len().cmp(&y.len()) {
        std::cmp::Ordering::Equal => {
            x[i + 1..] == y[i + 1..]
                || (i + 1 < x.len()
                    && x[i] == y[i + 1]
                    && x[i + 1] == y[i]
                    && x[i + 2..] == y[i + 2..])
        }
        std::cmp::Ordering::Less => x[i..] == y[i + 1..],
        _ => x[i + 1..] == y[i..],
    }
}
pub fn suggestions(books: &[Book], q: &str) -> Vec<String> {
    let t = norm(q);
    let converted = keyboard(q);
    if converted != q && resolve(books, &converted).is_ok() {
        return vec![converted];
    }
    let mut out = vec![];
    if t.is_empty() {
        return out;
    }
    for book in books {
        if book.aliases.iter().any(|s| s.starts_with(&t)) {
            out.push(format!("{} ", book.title));
        } else if let Some((a, r)) = t.split_once(' ') {
            if book.aliases.iter().any(|s| near(a, s)) && address(book.kind, r).is_some() {
                out.push(format!("{} {}", book.title, r))
            }
        }
        if out.len() == 6 {
            break;
        }
    }
    for t in crate::rambam::suggest(books, q) {
        if out.len() < 6 && !out.contains(&t) {
            out.push(t)
        }
    }
    out
}

// A range is always inside one numbered section. Validate both endpoints
// before fetching any text so a partial answer cannot look complete.
pub fn resolve(books: &[Book], q: &str) -> Result<Vec<Hit>, String> {
    let mut raw = q.replace(['–', '־', '—'], "-");
    // A hyphen inside the name of a book, as in אבן־העזר, is not a range.
    while let Some((l, _)) = raw.split_once('-') {
        if !parse(books, l).is_empty() {
            break;
        }
        raw = raw.replacen('-', " ", 1);
    }
    let (start, end) = match raw.split_once('-') {
        Some((l, r)) => (l, Some(r)),
        None => (raw.as_str(), None),
    };
    let mut hits = parse(books, start);
    if hits.is_empty() {
        return Err("לא זוהה מראה מקום. נסה שם ספר ומספר, למשל יו״ד קי ג".into());
    }
    if hits.len() != 1 {
        return Err("נמצאו כמה התאמות. כתוב את שם הספר המלא".into());
    }
    if let Some(s) = end {
        let h = hits[0].clone();
        let first =
            h.b.ok_or("כדי לפתוח טווח יש לציין שתי יחידות באותו פרק או סימן")?;
        let last = num(&norm(s)).ok_or("המספר האחרון בטווח אינו ברור")?;
        if h.book.kind == 'B' || last < first || last - first >= 40 {
            return Err("אפשר לפתוח עד 40 יחידות רצופות באותו פרק או סימן".into());
        }
        for i in first + 1..=last {
            hits.push(Hit {
                b: Some(i),
                ..h.clone()
            })
        }
    }
    Ok(hits)
}
pub fn display(n: u32) -> String {
    let mut s = heb(n);
    if s.chars().count() == 1 {
        s.push('׳')
    } else if let Some(c) = s.pop() {
        s.push('״');
        s.push(c)
    }
    s
}
pub fn caption(hits: &[Hit]) -> String {
    let mut title = hits[0].label();
    if hits.len() > 1 {
        title.push('–');
        title.push_str(&display(hits.last().unwrap().b.unwrap()))
    }
    title
}
pub fn keyboard(q: &str) -> String {
    let keys = "ertyuiopasdfghjkl;zxcvbnm,";
    let letters = "קראטוןםפשדגכעיחלךףזסבהנמצת";
    q.to_ascii_lowercase()
        .chars()
        .map(|c| {
            keys.chars()
                .position(|x| x == c)
                .and_then(|i| letters.chars().nth(i))
                .unwrap_or(c)
        })
        .collect()
}
