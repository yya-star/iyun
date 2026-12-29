// Normalize citation syntax before resolving. Relative references are
// expanded into standalone queries so history remains valid in other tabs.
use crate::direct;
use crate::parser::*;
use regex::Regex;
use serde_json::Value;
use std::sync::LazyLock;

fn tag(q: &str) -> Option<String> {
    let (key, addr) = q.strip_prefix("מקום::")?.split_once("::")?;
    let name = include_str!("place_ids.txt")
        .lines()
        .filter_map(|line| line.split_once('|'))
        .find(|v| v.0 == key)?
        .1;
    let addr = addr.replace('_', ":");
    if let Some((start, end)) = addr.split_once("..") {
        let (a, x) = start.split_once(':')?;
        let (b, y) = end.split_once(':')?;
        if a != b {
            return None;
        }
        return Some(format!("{name} {a} {x}-{y}"));
    }
    Some(format!("{name} {addr}"))
}
pub fn expand(raw: &str, ctx: &Value) -> String {
    if let Some(t) = tag(raw) {
        return t;
    }
    static SHORT: LazyLock<Regex> = LazyLock::new(|| Regex::new(r#"\sס[״"]([א-ת])$"#).unwrap());
    static LEAD: LazyLock<Regex> = LazyLock::new(|| {
        Regex::new(r"^(?:כמבואר|כמובא|ראה|עיין|עיינו|ועיין|עי[׳']|ע[״\x22]ע)\s+").unwrap()
    });
    let mut s = LEAD.replace(raw, "").replace(" · ", " ");
    for p in [
        "ביו",
        "בשו",
        "במסכת ",
        "בבבא ",
        "בגמ",
        "בטור ",
        "ברמב",
        "באו״ח",
        "בחו״מ",
        "בש״ך",
    ] {
        if s.starts_with(p) {
            s = s['ב'.len_utf8()..].to_string();
            break;
        }
    }
    let mut n = norm(&s);
    if (n.contains("יוד ")
        || n.contains("יורה דעה ")
        || n.contains("שוע ")
        || n.contains("אוח ")
        || n.contains("חומ ")
        || n.contains("אהע "))
        && n.split_whitespace().count() >= 3
        && !n.contains("סעיפ ")
        && !n.contains("סק ")
        && !n.split_whitespace().next().is_some_and(direct::is_name)
    {
        let head = s.rsplit_once(' ').map(|x| norm(x.0)).unwrap_or_default();
        if head.split_whitespace().last().and_then(num).is_some() {
            s = SHORT.replace(&s, " סעיף $1").into_owned()
        }
    }
    for (a, b) in [
        (" בסעיף ", " סעיף "),
        (" בסימן ", " סימן "),
        (" סעי׳ ", " סעיף "),
        (" סע׳ ", " סעיף "),
        (" סעיפים ", " סעיף "),
        (" בדף ", " דף "),
        (" עמ׳ ", " עמוד "),
        (" עמוד ב׳", " עמוד ב"),
    ] {
        s = s.replace(a, b)
    }
    let Some(book) = ctx["book"].as_str() else {
        return s;
    };
    let Some(unit) = ctx["siman"].as_u64() else {
        return s;
    };
    let kind = ctx["kind"].as_str().unwrap_or("");
    n = norm(&s);
    let words = n.split_whitespace().collect::<Vec<_>>();
    if words.is_empty() {
        return s;
    }
    let leading = words[0];
    if matches!(
        (kind, leading),
        ("S", "סעיפ" | "סעי" | "סע" | "בסעיפ") | ("T", "פסוק") | ("R", "הלכה")
    ) && words.len() >= 2
    {
        return format!(
            "{book} {unit} {}",
            s.split_whitespace().skip(1).collect::<Vec<_>>().join(" ")
        );
    }
    if matches!(
        (kind, leading),
        ("S" | "U", "סימנ" | "סי") | ("B", "דפ") | ("T" | "R", "פרק")
    ) {
        return format!("{book} {s}");
    }
    if kind == "B" && matches!(n.as_str(), "עא" | "עב" | "עמוד א" | "עמוד ב") {
        return format!("{book} {unit} {s}");
    }
    if kind == "S" {
        if let Some((name, num)) = n.split_once(" סק ") {
            if !name.is_empty()
                && !name.contains("יוד")
                && ctx["part"].is_string()
                && direct::is_name(name)
            {
                return format!("{name} {} {unit} {num}", ctx["part"].as_str().unwrap());
            }
        }
        if leading == "סק" && words.len() == 2 {
            if let Some(name) = ctx["directName"].as_str() {
                return format!(
                    "{name} {} {unit} {}",
                    ctx["part"].as_str().unwrap_or(""),
                    words[1]
                );
            }
        }
    }
    s
}
