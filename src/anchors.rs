// Keep annotations outside the book text. Only plain text and metadata
// cross the WebView boundary. Offsets count UTF-16 units, as in DOM Range.
use crate::parser::{display, norm, num};
use regex::Regex;
use serde_json::{json, Value};
use std::sync::LazyLock;
static TAG: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r#"(?is)<!--.*?-->|<(?:[^>"']|"[^"]*"|'[^']*')*>"#).unwrap());
static ATTR: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r#"(?i)\sdata-(commentator|order|label)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))"#)
        .unwrap()
});
/// The opening words of a comment, when the library writes them in bold at its
/// head, as many books do with the dibur hamatchil.
pub fn bold_opening(html: &str) -> Option<String> {
    static BOLD: std::sync::LazyLock<regex::Regex> = std::sync::LazyLock::new(|| {
        regex::Regex::new(
            r"(?is)^\s*(?:<(?:span|p|div)\b[^>]*>\s*)*<(?:b|strong)\b[^>]*>(.*?)</(?:b|strong)\s*>",
        )
        .unwrap()
    });
    let inner = BOLD.captures(html)?.get(1)?.as_str();
    let text = decode(inner).0.trim().to_string();
    let words = text.split_whitespace().count();
    (words > 0 && words <= 15).then_some(text)
}
pub fn decode(html: &str) -> (String, Vec<Value>) {
    if !html.contains('<') {
        return (
            html_escape::decode_html_entities(html.trim()).into_owned(),
            vec![],
        );
    }
    let mut text = String::new();
    let mut anchors = vec![];
    let mut pos = 0;
    let mut units = 0;
    let mut skip = None;
    for tag in TAG.find_iter(html) {
        let raw = tag.as_str();
        let lower = raw.to_ascii_lowercase();
        let name = lower
            .trim_start_matches('<')
            .split([' ', '>', '/', '\t', '\n', '\r'])
            .next()
            .unwrap_or_default();
        if let Some(end) = skip {
            if lower.starts_with(end) {
                skip = None
            }
            pos = tag.end();
            continue;
        }
        let chunk = html_escape::decode_html_entities(&html[pos..tag.start()]);
        units += chunk.encode_utf16().count();
        text.push_str(&chunk);
        pos = tag.end();
        if name == "script" || name == "style" {
            skip = Some(if name == "script" {
                "</script"
            } else {
                "</style"
            });
            continue;
        }
        if name == "br" || lower.starts_with("</p>") {
            text.push('\n');
            units += 1
        }
        if !matches!(name, "i" | "sup" | "span" | "a")
            || !lower.contains("data-commentator")
            || anchors.len() >= 512
        {
            continue;
        }
        let (mut who, mut label, mut order) = (String::new(), String::new(), None);
        for a in ATTR.captures_iter(raw) {
            let val = html_escape::decode_html_entities(
                a.iter().skip(2).flatten().next().unwrap().as_str(),
            )
            .trim()
            .to_owned();
            match a[1].to_ascii_lowercase().as_str() {
                "commentator" => who = val,
                "label" => label = val,
                "order" => {
                    order = val
                        .trim_end_matches('/')
                        .parse::<u32>()
                        .ok()
                        .filter(|&n| n > 0 && n < 10000)
                }
                _ => (),
            }
        }
        if who.is_empty() || who.len() > 300 || label == "♦" || label.len() > 60 {
            continue;
        }
        if label.is_empty() {
            label = order.map(display).unwrap_or_else(|| "•".into())
        }
        let number = num(&norm(&label)).or(order);
        anchors.push(json!({"at":units,"who":who,"label":label,"order":order,"number":number}))
    }
    if skip.is_none() {
        text.push_str(&html_escape::decode_html_entities(&html[pos..]))
    }
    let offset = text[..text.len() - text.trim_start().len()]
        .encode_utf16()
        .count();
    let text = text.trim().to_string();
    let limit = text.encode_utf16().count();
    for a in &mut anchors {
        let i = a["at"].as_u64().unwrap() as usize;
        a["at"] = json!(i.saturating_sub(offset).min(limit))
    }
    (text, anchors)
}

#[cfg(test)]
mod opening_tests {
    use super::bold_opening;
    #[test]
    fn opening_words_in_bold() {
        assert_eq!(
            bold_opening("<b>שלפינהו</b> - דלא סבירא ליה").as_deref(),
            Some("שלפינהו")
        );
        assert_eq!(
            bold_opening(" <span><strong>עיר חדשה</strong> מודדין</span>").as_deref(),
            Some("עיר חדשה")
        );
        assert_eq!(bold_opening("דלא <b>סבירא</b> ליה"), None);
        assert_eq!(bold_opening("בלי הדגשה"), None);
    }
}
