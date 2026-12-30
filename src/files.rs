// The text of a book kept in a file of the user's own, as lines.
//
// Only what is needed for study is taken: the words, the headings and the
// footnotes. Nothing in a file is ever run, followed or fetched.
use crate::db::Result;
use regex::Regex;
use std::{collections::HashMap, path::Path, sync::LazyLock};

const BIG: u64 = 64 << 20;
/// A small packed file can unpack into lines without end. No book has so many.
const MOST_ROWS: usize = 1 << 20;
fn room(rows: &[Row]) -> Result<()> {
    if rows.len() > MOST_ROWS {
        return Err("בקובץ יש יותר מדי שורות".into());
    }
    Ok(())
}
/// Files which can be read here, by their extension.
const READ: &[&str] = &[
    "txt", "text", "md", "markdown", "docx", "docm", "dotx", "dotm", "odt", "epub", "html", "htm",
    "xhtml",
];
/// Files whose text can be had only from what Otzaria has already converted.
const CACHED: &[&str] = &["doc", "dot", "wbk", "rtf", "xml"];
#[derive(Debug, PartialEq)]
pub enum Kind {
    Read,
    Cached,
    Pdf,
}
pub fn kind(ext: &str) -> Option<Kind> {
    match ext {
        "pdf" => Some(Kind::Pdf),
        e if READ.contains(&e) => Some(Kind::Read),
        e if CACHED.contains(&e) => Some(Kind::Cached),
        _ => None,
    }
}
pub fn extension(p: &Path) -> String {
    p.extension()
        .map(|e| e.to_string_lossy().to_lowercase())
        .unwrap_or_default()
}
#[derive(Debug, Default, PartialEq, Clone)]
pub struct Row {
    /// As in the library: text with its characters escaped as in HTML.
    pub html: String,
    /// The level of a heading, or none.
    pub level: Option<u8>,
    /// Footnotes, by their place in the line in UTF-16 units.
    pub notes: Vec<(usize, String)>,
}
pub fn read(path: &Path) -> Result<Vec<Row>> {
    if std::fs::metadata(path)?.len() > BIG {
        return Err("הקובץ גדול מדי. עיון קוראת קבצים עד 64MB".into());
    }
    let bytes = std::fs::read(path)?;
    parse(&extension(path), &bytes)
}
pub fn parse(ext: &str, bytes: &[u8]) -> Result<Vec<Row>> {
    let rows = match ext {
        "txt" | "text" => text(&unicode(bytes)?),
        "md" | "markdown" => markdown(&unicode(bytes)?),
        "html" | "htm" | "xhtml" => html(&unicode(bytes)?),
        "docx" | "docm" | "dotx" | "dotm" => word(&Zip::open(bytes)?)?,
        "odt" => open_document(&Zip::open(bytes)?)?,
        "epub" => epub(&Zip::open(bytes)?)?,
        _ => return Err("סוג הקובץ אינו נתמך".into()),
    };
    if rows.iter().all(|r| r.html.trim().is_empty()) {
        return Err("אין טקסט בקובץ הזה".into());
    }
    Ok(rows)
}

/// The pages of a PDF file: each page under the heading of its number, so that
/// a line found in it is named by its page.
pub fn pages(pages: &[String]) -> Vec<Row> {
    let mut rows = vec![];
    for (i, page) in pages.iter().enumerate() {
        rows.push(Row {
            html: format!("עמוד {}", i + 1),
            level: Some(1),
            ..Default::default()
        });
        rows.extend(page.lines().filter(|l| !l.trim().is_empty()).map(|l| Row {
            html: escape(l.trim()),
            ..Default::default()
        }));
    }
    rows
}
/// Text in any of the encodings which are common for Hebrew files.
fn unicode(b: &[u8]) -> Result<String> {
    let wide = |b: &[u8], little: bool| {
        let units = b
            .as_chunks::<2>()
            .0
            .iter()
            .map(|c| {
                if little {
                    u16::from_le_bytes([c[0], c[1]])
                } else {
                    u16::from_be_bytes([c[0], c[1]])
                }
            })
            .collect::<Vec<_>>();
        String::from_utf16_lossy(&units)
    };
    Ok(match b {
        [0xEF, 0xBB, 0xBF, rest @ ..] => String::from_utf8_lossy(rest).into_owned(),
        [0xFF, 0xFE, rest @ ..] => wide(rest, true),
        [0xFE, 0xFF, rest @ ..] => wide(rest, false),
        // A program or an archive under the name of a text.
        _ if b.starts_with(b"PK\x03\x04") || b.iter().take(4096).any(|c| *c == 0) => {
            return Err("זה אינו קובץ טקסט".into())
        }
        _ => match std::str::from_utf8(b) {
            Ok(s) => s.to_string(),
            Err(_) => b.iter().map(|c| hebrew(*c)).collect(),
        },
    })
}
/// One byte of Windows-1255.
fn hebrew(c: u8) -> char {
    const HIGH: [u16; 32] = [
        0x20AC, 0xFFFD, 0x201A, 0x0192, 0x201E, 0x2026, 0x2020, 0x2021, 0x02C6, 0x2030, 0xFFFD,
        0x2039, 0xFFFD, 0xFFFD, 0xFFFD, 0xFFFD, 0xFFFD, 0x2018, 0x2019, 0x201C, 0x201D, 0x2022,
        0x2013, 0x2014, 0x02DC, 0x2122, 0xFFFD, 0x203A, 0xFFFD, 0xFFFD, 0xFFFD, 0xFFFD,
    ];
    let n = match c {
        0x80..=0x9F => HIGH[c as usize - 0x80] as u32,
        0xA4 => 0x20AA,
        0xAA => 0xD7,
        0xBA => 0xF7,
        0xC0..=0xD3 => 0x05B0 + (c as u32 - 0xC0),
        0xD4..=0xD8 => 0x05F0 + (c as u32 - 0xD4),
        0xE0..=0xFA => 0x05D0 + (c as u32 - 0xE0),
        0xFD => 0x200E,
        0xFE => 0x200F,
        0xD9..=0xDF | 0xFB | 0xFC | 0xFF => 0xFFFD,
        _ => c as u32,
    };
    char::from_u32(n).unwrap_or('\u{FFFD}')
}
fn escape(s: &str) -> String {
    html_escape::encode_text(s).into_owned()
}

static HEADING: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"(?is)^\s*<h([1-6])(?:\s[^>]*)?>(.*)$").unwrap());
static HASHES: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"^\s*(#{1,6})\s+(.+?)\s*$").unwrap());
/// Otzaria's own kind of text: a line for each paragraph, with light HTML.
/// The lines are numbered here just as there.
fn text(s: &str) -> Vec<Row> {
    s.split('\n')
        .map(|l| {
            let l = l.trim_end_matches('\r');
            if let Some(c) = HASHES.captures(l) {
                return Row {
                    html: c[2].to_string(),
                    level: Some(c[1].len() as u8),
                    ..Default::default()
                };
            }
            let level = HEADING.captures(l).and_then(|c| {
                let open = &l[..l.find('>').unwrap_or(0)];
                (!open.contains("data-toc=\"none\"")).then(|| c[1].parse().unwrap())
            });
            Row {
                html: l.to_string(),
                level,
                ..Default::default()
            }
        })
        .collect()
}
fn markdown(s: &str) -> Vec<Row> {
    let mut rows = text(s);
    for r in &mut rows {
        r.html = r.html.replace("**", "").replace("__", "")
    }
    rows
}

static TAG: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(
        r#"(?s)<!--.*?-->|<\?.*?\?>|<!\[CDATA\[.*?\]\]>|<[!/A-Za-z](?:[^>"']|"[^"]*"|'[^']*')*>"#,
    )
    .unwrap()
});
/// One tag or the text before it. The name is in small letters, and begins
/// with a slash when the tag closes.
struct Piece<'a> {
    text: &'a str,
    name: String,
    raw: &'a str,
    alone: bool,
}
fn pieces(s: &str) -> impl Iterator<Item = Piece<'_>> {
    let mut at = 0;
    let mut tags = TAG.find_iter(s);
    let mut done = false;
    std::iter::from_fn(move || {
        if done {
            return None;
        }
        Some(match tags.next() {
            Some(t) => {
                let text = &s[at..t.start()];
                at = t.end();
                let raw = t.as_str();
                let name = raw
                    .trim_start_matches('<')
                    .split(|c: char| c.is_whitespace() || c == '>')
                    .next()
                    .unwrap_or("")
                    .to_ascii_lowercase();
                let name = if name.starts_with('/') {
                    name
                } else {
                    name.trim_end_matches('/').to_string()
                };
                Piece {
                    text,
                    name,
                    raw,
                    alone: raw.ends_with("/>"),
                }
            }
            None => {
                done = true;
                Piece {
                    text: &s[at..],
                    name: String::new(),
                    raw: "",
                    alone: true,
                }
            }
        })
    })
}
/// The value of an attribute, with its characters as they are meant.
fn attribute(raw: &str, name: &str) -> Option<String> {
    let mut from = 0;
    while let Some(p) = raw[from..].find(name) {
        let at = from + p;
        from = at + name.len();
        if !raw[..at].ends_with(|c: char| c.is_whitespace()) {
            continue;
        }
        let rest = raw[from..].trim_start();
        let Some(rest) = rest.strip_prefix('=').map(str::trim_start) else {
            continue;
        };
        let q = rest.chars().next()?;
        let value = if q == '"' || q == '\'' {
            rest[1..].split(q).next()?
        } else {
            rest.split(|c: char| c.is_whitespace() || c == '>').next()?
        };
        return Some(html_escape::decode_html_entities(value).into_owned());
    }
    None
}
fn html(s: &str) -> Vec<Row> {
    let mut rows = vec![];
    let mut now = Row::default();
    let mut skip: Option<String> = None;
    let flush = |now: &mut Row, rows: &mut Vec<Row>| {
        let r = std::mem::take(now);
        let html = r.html.split_whitespace().collect::<Vec<_>>().join(" ");
        if !html.is_empty() {
            rows.push(Row { html, ..r })
        }
    };
    for p in pieces(s) {
        if let Some(end) = &skip {
            if p.name == *end {
                skip = None
            }
            continue;
        }
        now.html.push_str(p.text);
        let bare = p.name.trim_start_matches('/');
        match bare {
            "script" | "style" | "head" | "svg" | "nav" if !p.name.starts_with('/') && !p.alone => {
                skip = Some(format!("/{bare}"))
            }
            "h1" | "h2" | "h3" | "h4" | "h5" | "h6" => {
                flush(&mut now, &mut rows);
                if !p.name.starts_with('/') {
                    now.level = bare[1..].parse().ok()
                }
            }
            "br" if now.level.is_some() => now.html.push(' '),
            "p" | "div" | "br" | "li" | "tr" | "ul" | "ol" | "table" | "section" | "article"
            | "blockquote" | "hr" | "body" | "dt" | "dd" | "aside" | "header" | "footer"
            | "main" | "title" => {
                let level = now.level;
                flush(&mut now, &mut rows);
                now.level = level;
            }
            "td" | "th" => now.html.push(' '),
            _ => (),
        }
    }
    flush(&mut now, &mut rows);
    rows
}

/// The files of a ZIP archive which is held in memory.
struct Zip<'a> {
    data: &'a [u8],
    /// Name, method, packed size, place of the local header, full size.
    list: HashMap<String, (u16, usize, usize, usize)>,
}
impl<'a> Zip<'a> {
    fn open(data: &'a [u8]) -> Result<Self> {
        let bad = "הקובץ פגום, או שאינו מהסוג שסיומתו מציינת";
        let two = |i: usize| -> Option<usize> {
            Some(u16::from_le_bytes(data.get(i..i + 2)?.try_into().ok()?) as usize)
        };
        let four = |i: usize| -> Option<usize> {
            Some(u32::from_le_bytes(data.get(i..i + 4)?.try_into().ok()?) as usize)
        };
        let from = data.len().saturating_sub(22 + 0xFFFF);
        let end = data[from..]
            .windows(4)
            .rposition(|w| w == b"PK\x05\x06")
            .ok_or(bad)?
            + from;
        let mut list = HashMap::new();
        let (count, mut at) = (two(end + 10).ok_or(bad)?, four(end + 16).ok_or(bad)?);
        for _ in 0..count {
            if data.get(at..at + 4) != Some(b"PK\x01\x02") {
                return Err(bad.into());
            }
            let n = |i, wide| if wide { four(at + i) } else { two(at + i) }.ok_or(bad);
            let (method, packed, full) = (n(10, false)? as u16, n(20, true)?, n(24, true)?);
            let (name, extra, note, place) =
                (n(28, false)?, n(30, false)?, n(32, false)?, n(42, true)?);
            let text = data.get(at + 46..at + 46 + name).ok_or(bad)?;
            list.insert(
                String::from_utf8_lossy(text).into_owned(),
                (method, packed, place, full),
            );
            at += 46 + name + extra + note;
        }
        Ok(Self { data, list })
    }
    fn get(&self, name: &str) -> Option<String> {
        let &(method, packed, at, full) = self.list.get(name)?;
        if full as u64 > BIG {
            return None;
        }
        let two = |i: usize| {
            Some(u16::from_le_bytes(
                self.data.get(i..i + 2)?.try_into().ok()?,
            ))
        };
        let from = at + 30 + two(at + 26)? as usize + two(at + 28)? as usize;
        let raw = self.data.get(from..from.checked_add(packed)?)?;
        let bytes = match method {
            0 => raw.to_vec(),
            8 => miniz_oxide::inflate::decompress_to_vec_with_limit(raw, BIG as usize).ok()?,
            _ => return None,
        };
        unicode(&bytes).ok()
    }
}

/// A paragraph while it is being read.
#[derive(Default)]
struct Draft {
    /// The characters themselves, before they are escaped.
    text: String,
    level: Option<u8>,
    notes: Vec<(usize, String)>,
}
impl Draft {
    fn done(self) -> Row {
        let lead = self.text.len() - self.text.trim_start().len();
        let lead = self.text[..lead].encode_utf16().count();
        Row {
            html: escape(self.text.trim()).replace('\n', "<br>"),
            level: self.level.filter(|_| !self.text.trim().is_empty()),
            notes: self
                .notes
                .into_iter()
                .map(|(n, t)| (n.saturating_sub(lead), t))
                .collect(),
        }
    }
}
/// The heading styles of a Word document, by their identity.
fn styles(xml: &str) -> HashMap<String, u8> {
    let mut out = HashMap::new();
    let mut id = None;
    for p in pieces(xml) {
        match p.name.as_str() {
            "w:style" => id = attribute(p.raw, "w:styleId"),
            "/w:style" => id = None,
            "w:name" => {
                let name = attribute(p.raw, "w:val").unwrap_or_default().to_lowercase();
                let n = ["heading ", "כותרת "]
                    .iter()
                    .find_map(|s| name.strip_prefix(s))
                    .and_then(|n| n.trim().parse::<u8>().ok());
                if let (Some(id), Some(n @ 1..=6)) = (&id, n) {
                    out.insert(id.clone(), n);
                }
            }
            "w:outlinelvl" => {
                let n = attribute(p.raw, "w:val").and_then(|n| n.parse::<u8>().ok());
                if let (Some(id), Some(n @ 0..=5)) = (&id, n) {
                    out.entry(id.clone()).or_insert(n + 1);
                }
            }
            _ => (),
        }
    }
    out
}
/// The notes of a Word document, each as one text.
fn footnotes(xml: &str) -> HashMap<String, String> {
    let mut out = HashMap::new();
    let (mut id, mut text, mut on) = (None, String::new(), false);
    for p in pieces(xml) {
        if on {
            text.push_str(&html_escape::decode_html_entities(p.text))
        }
        on = p.name == "w:t" && !p.alone;
        match p.name.as_str() {
            "w:footnote" | "w:endnote" => {
                id = attribute(p.raw, "w:id");
                text.clear()
            }
            "/w:p" | "w:tab" | "w:br" => text.push(' '),
            "/w:footnote" | "/w:endnote" => {
                let t = text.split_whitespace().collect::<Vec<_>>().join(" ");
                if let (Some(id), false) = (id.take(), t.is_empty()) {
                    out.insert(id, t);
                }
            }
            _ => (),
        }
    }
    out
}
fn word(z: &Zip) -> Result<Vec<Row>> {
    let xml = z
        .get("word/document.xml")
        .ok_or("לא נמצא טקסט במסמך. ייתכן שהוא מוגן בסיסמה")?;
    let styles = styles(&z.get("word/styles.xml").unwrap_or_default());
    let foot = footnotes(&z.get("word/footnotes.xml").unwrap_or_default());
    let end = footnotes(&z.get("word/endnotes.xml").unwrap_or_default());
    let mut rows = vec![];
    // A text box is a paragraph inside another one.
    let mut open: Vec<Draft> = vec![];
    let (mut on, mut skip) = (false, false);
    for p in pieces(&xml) {
        let name = p.name.as_str();
        // The same text again, for programs of old.
        if skip {
            skip = name != "/mc:fallback";
            on = false;
            continue;
        }
        if name == "mc:fallback" && !p.alone {
            skip = true
        }
        if let (true, Some(d)) = (on, open.last_mut()) {
            d.text.push_str(&html_escape::decode_html_entities(p.text))
        }
        on = name == "w:t" && !p.alone;
        if name == "w:p" {
            room(&rows)?;
            if p.alone {
                rows.push(Row::default())
            } else {
                open.push(Draft::default())
            }
            continue;
        }
        let Some(d) = open.last_mut() else { continue };
        match name {
            "/w:p" => rows.push(open.pop().unwrap().done()),
            "w:pstyle" => {
                let s = attribute(p.raw, "w:val").unwrap_or_default();
                d.level = d.level.or(styles.get(&s).copied())
            }
            "w:outlinelvl" => {
                let n = attribute(p.raw, "w:val").and_then(|n| n.parse::<u8>().ok());
                if let Some(n) = n {
                    d.level = (n < 6).then_some(n + 1)
                }
            }
            // The place of a tab stop is told by the same name.
            "w:tab" if attribute(p.raw, "w:pos").is_none() => d.text.push(' '),
            "w:br" | "w:cr" => {
                let page = attribute(p.raw, "w:type").is_some();
                d.text.push(if page { ' ' } else { '\n' })
            }
            "w:nobreakhyphen" => d.text.push('-'),
            "w:footnotereference" | "w:endnotereference" => {
                let list = if name == "w:footnotereference" {
                    &foot
                } else {
                    &end
                };
                let note = attribute(p.raw, "w:id").and_then(|id| list.get(&id));
                if let Some(t) = note {
                    d.notes.push((d.text.encode_utf16().count(), escape(t)))
                }
            }
            _ => (),
        }
    }
    Ok(rows)
}
fn open_document(z: &Zip) -> Result<Vec<Row>> {
    let xml = z.get("content.xml").ok_or("לא נמצא טקסט במסמך")?;
    let mut rows = vec![];
    let mut open: Vec<Draft> = vec![];
    let mut note: Option<(usize, String)> = None;
    let mut skip: Option<&str> = None;
    for p in pieces(&xml) {
        let name = p.name.as_str();
        if let Some(end) = skip {
            if name == end {
                skip = None
            }
            continue;
        }
        let t = html_escape::decode_html_entities(p.text);
        if let Some(n) = &mut note {
            n.1.push_str(&t)
        } else if let Some(d) = open.last_mut() {
            d.text.push_str(&t)
        }
        match name {
            "text:note-citation" => skip = Some("/text:note-citation"),
            "office:annotation" if !p.alone => skip = Some("/office:annotation"),
            "text:note" => {
                let at = open.last().map_or(0, |d| d.text.encode_utf16().count());
                note = Some((at, String::new()))
            }
            "/text:note" => {
                if let (Some((at, t)), Some(d)) = (note.take(), open.last_mut()) {
                    let t = t.split_whitespace().collect::<Vec<_>>().join(" ");
                    d.notes.push((at, escape(&t)))
                }
            }
            _ if note.is_some() => {
                if name == "/text:p" {
                    note.as_mut().unwrap().1.push(' ')
                }
            }
            "text:p" | "text:h" if !p.alone => open.push(Draft {
                level: (name == "text:h").then(|| {
                    attribute(p.raw, "text:outline-level")
                        .and_then(|n| n.parse().ok())
                        .unwrap_or(1u8)
                        .clamp(1, 6)
                }),
                ..Default::default()
            }),
            "/text:p" | "/text:h" => rows.extend(open.pop().map(Draft::done)),
            "text:s" | "text:tab" => {
                if let Some(d) = open.last_mut() {
                    d.text.push(' ')
                }
            }
            "text:line-break" => {
                if let Some(d) = open.last_mut() {
                    d.text.push('\n')
                }
            }
            _ => (),
        }
    }
    Ok(rows)
}
fn epub(z: &Zip) -> Result<Vec<Row>> {
    let bad = "לא נמצא סדר הפרקים בקובץ";
    let list = z.get("META-INF/container.xml").ok_or(bad)?;
    let place = pieces(&list)
        .find(|p| p.name == "rootfile")
        .and_then(|p| attribute(p.raw, "full-path"))
        .ok_or(bad)?;
    let root = place.rfind('/').map_or("", |i| &place[..=i]).to_string();
    let book = z.get(&place).ok_or(bad)?;
    let mut parts = HashMap::new();
    let mut rows = vec![];
    // Each part is read once, however many times the order names it.
    let mut read = std::collections::HashSet::new();
    for p in pieces(&book) {
        match p.name.rsplit(':').next().unwrap_or("") {
            "item" => {
                if let (Some(id), Some(at)) = (attribute(p.raw, "id"), attribute(p.raw, "href")) {
                    parts.insert(id, format!("{root}{}", percent(&at)));
                }
            }
            "itemref" => {
                let Some(id) = attribute(p.raw, "idref") else {
                    continue;
                };
                if !read.insert(id.clone()) {
                    continue;
                }
                let part = parts.get(&id).and_then(|at| z.get(at));
                rows.extend(html(&part.unwrap_or_default()));
                room(&rows)?;
            }
            _ => (),
        }
    }
    Ok(rows)
}
fn percent(s: &str) -> String {
    let b = s.as_bytes();
    let mut out = vec![];
    let mut i = 0;
    while i < b.len() {
        let two = s.get(i + 1..i + 3).filter(|_| b[i] == b'%');
        match two.and_then(|h| u8::from_str_radix(h, 16).ok()) {
            Some(c) => {
                out.push(c);
                i += 3
            }
            None => {
                out.push(b[i]);
                i += 1
            }
        }
    }
    String::from_utf8_lossy(&out).into_owned()
}

#[cfg(test)]
pub mod tests {
    use super::*;
    /// An archive as Word writes it: every file packed.
    pub fn zip(files: &[(&str, &str)]) -> Vec<u8> {
        let (mut out, mut list) = (vec![], vec![]);
        for (name, text) in files {
            let packed = miniz_oxide::deflate::compress_to_vec(text.as_bytes(), 6);
            let at = out.len() as u32;
            let mut sizes = vec![8u8, 0, 0, 0, 0, 0, 0, 0, 0, 0];
            sizes.extend((packed.len() as u32).to_le_bytes());
            sizes.extend((text.len() as u32).to_le_bytes());
            sizes.extend((name.len() as u16).to_le_bytes());
            sizes.extend([0, 0]);
            out.extend(b"PK\x03\x04\x14\0\0\0");
            out.extend(&sizes);
            out.extend(name.as_bytes());
            out.extend(packed);
            list.extend(b"PK\x01\x02\x14\0\x14\0\0\0");
            list.extend(&sizes);
            list.extend([0; 10]);
            list.extend(at.to_le_bytes());
            list.extend(name.as_bytes());
        }
        let (n, at) = (files.len() as u16, out.len() as u32);
        out.extend(&list);
        out.extend(b"PK\x05\x06\0\0\0\0");
        out.extend(n.to_le_bytes());
        out.extend(n.to_le_bytes());
        out.extend((list.len() as u32).to_le_bytes());
        out.extend(at.to_le_bytes());
        out.extend([0, 0]);
        out
    }
    fn plain(rows: &[Row]) -> Vec<(&str, Option<u8>)> {
        rows.iter().map(|r| (r.html.as_str(), r.level)).collect()
    }
    #[test]
    fn plain_text() {
        let want = [
            ("<h1>ספר</h1>", Some(1)),
            ("שורה", None),
            ("פרק א", Some(2)),
        ];
        let s = "<h1>ספר</h1>\r\nשורה\r\n## פרק א";
        assert_eq!(plain(&parse("txt", s.as_bytes()).unwrap()), want);
        let wide = [0xFF, 0xFE]
            .into_iter()
            .chain(s.encode_utf16().flat_map(u16::to_le_bytes))
            .collect::<Vec<_>>();
        assert_eq!(plain(&parse("txt", &wide).unwrap()), want);
        // שלום, with a vowel, in the encoding of Windows.
        let old = [0xF9, 0xCB, 0xEC, 0xE5, 0xED];
        assert_eq!(parse("txt", &old).unwrap()[0].html, "ש\u{5BB}לום");
        assert!(parse("txt", b"PK\x03\x04").is_err());
        assert!(parse("txt", b" \n ").is_err());
    }
    #[test]
    fn word_document() {
        let w = r#"<w:document><w:body><w:p><w:pPr><w:pStyle w:val="a1"/></w:pPr><w:r><w:t>סימן א</w:t></w:r></w:p>
<w:p><w:pPr><w:tabs><w:tab w:val="left" w:pos="9"/></w:tabs></w:pPr><w:r><w:t xml:space="preserve"> אמר </w:t></w:r><w:r><w:t>רבא</w:t><w:footnoteReference w:id="2"/></w:r><w:r><w:br/><w:t>ד&lt;ה</w:t></w:r><w:del><w:r><w:delText>נמחק</w:delText></w:r></w:del></w:p>
<w:p/><mc:AlternateContent><mc:Fallback><w:p><w:r><w:t>כפול</w:t></w:r></w:p></mc:Fallback></mc:AlternateContent></w:body></w:document>"#;
        let st = r#"<w:styles><w:style w:type="paragraph" w:styleId="a1"><w:name w:val="heading 2"/></w:style></w:styles>"#;
        let f = r#"<w:footnotes><w:footnote w:id="2"><w:p><w:r><w:t>הערה כאן</w:t></w:r></w:p></w:footnote></w:footnotes>"#;
        let z = zip(&[
            ("word/document.xml", w),
            ("word/styles.xml", st),
            ("word/footnotes.xml", f),
        ]);
        let rows = parse("docx", &z).unwrap();
        assert_eq!(
            plain(&rows),
            [("סימן א", Some(2)), ("אמר רבא<br>ד&lt;ה", None), ("", None)]
        );
        assert_eq!(rows[1].notes, [(7, "הערה כאן".to_string())]);
        assert!(parse("docx", b"nothing").is_err());
        assert!(parse("docx", &z[..z.len() / 2]).is_err());
    }
    #[test]
    fn pages_and_books() {
        let page = "<html><head><title>x</title></head><body><h2>פרק\n <b>א</b></h2><p>אמר&nbsp;רבא<br/>ועוד</p><script>if(a<b){}</script><p></p></body></html>";
        let want = [
            ("פרק <b>א</b>", Some(2)),
            ("אמר&nbsp;רבא", None),
            ("ועוד", None),
        ]
        .map(|(t, l)| (t.replace("<b>", "").replace("</b>", ""), l));
        let got = parse("html", page.as_bytes()).unwrap();
        assert_eq!(
            got.iter()
                .map(|r| (r.html.clone(), r.level))
                .collect::<Vec<_>>(),
            want
        );
        let z = zip(&[
            (
                "META-INF/container.xml",
                r#"<container><rootfiles><rootfile full-path="O/c.opf"/></rootfiles></container>"#,
            ),
            (
                "O/c.opf",
                r#"<package><manifest><item id="b" href="p%202.xhtml"/><item id="a" href="p1.xhtml"/></manifest><spine><itemref idref="a"/><itemref idref="b"/></spine></package>"#,
            ),
            ("O/p1.xhtml", "<body><p>ראשון</p></body>"),
            ("O/p 2.xhtml", "<body><p>שני</p></body>"),
        ]);
        assert_eq!(
            plain(&parse("epub", &z).unwrap()),
            [("ראשון", None), ("שני", None)]
        );
        let odt = r#"<office:text><text:h text:outline-level="1">שער</text:h><text:p>אמר<text:note><text:note-citation>1</text:note-citation><text:note-body><text:p>כאן</text:p></text:note-body></text:note><text:s/>רבא</text:p></office:text>"#;
        let rows = parse("odt", &zip(&[("content.xml", odt)])).unwrap();
        assert_eq!(plain(&rows), [("שער", Some(1)), ("אמר רבא", None)]);
        assert_eq!(rows[1].notes, [(3, "כאן".to_string())]);
    }
    /// A few thousand bytes must not unpack into lines without end.
    #[test]
    fn small_files_that_unpack_without_end() {
        let again = r#"<itemref idref="a"/>"#.repeat(50);
        let z = zip(&[
            (
                "META-INF/container.xml",
                r#"<container><rootfiles><rootfile full-path="c.opf"/></rootfiles></container>"#,
            ),
            (
                "c.opf",
                &format!(
                    r#"<package><manifest><item id="a" href="p.xhtml"/></manifest><spine>{again}</spine></package>"#
                ),
            ),
            ("p.xhtml", "<body><p>פעם אחת</p></body>"),
        ]);
        assert_eq!(
            plain(&parse("epub", &z).unwrap()),
            [("פעם אחת", None)],
            "a part named many times is read once"
        );
        let empty = "<w:p/>".repeat(MOST_ROWS + 10);
        let doc = format!("<w:document><w:body><w:p><w:r><w:t>טקסט</w:t></w:r></w:p>{empty}</w:body></w:document>");
        let e = parse("docx", &zip(&[("word/document.xml", &doc)]))
            .unwrap_err()
            .to_string();
        assert_eq!(e, "בקובץ יש יותר מדי שורות");
    }
}
