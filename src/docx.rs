// A small Word document, right to left, with headings and running text.
use serde_json::Value;

fn crc(data: &[u8]) -> u32 {
    let mut c = !0u32;
    for b in data {
        c ^= *b as u32;
        for _ in 0..8 {
            c = (c >> 1) ^ (0xedb8_8320 & (c & 1).wrapping_neg())
        }
    }
    !c
}
/// A zip archive without compression, which is all that Word asks for.
fn zip(files: &[(&str, Vec<u8>)]) -> Vec<u8> {
    let (mut out, mut list) = (vec![], vec![]);
    // 1 January 2026, so that the same page always makes the same file.
    let (time, date) = (0u16, ((2026 - 1980) << 9 | 1 << 5 | 1) as u16);
    for (name, data) in files {
        let at = out.len() as u32;
        let mut head = vec![];
        for n in [20u16, 0x800, 0, time, date] {
            head.extend(n.to_le_bytes())
        }
        for n in [crc(data), data.len() as u32, data.len() as u32] {
            head.extend(n.to_le_bytes())
        }
        head.extend((name.len() as u16).to_le_bytes());
        head.extend(0u16.to_le_bytes());
        out.extend(b"PK\x03\x04");
        out.extend(&head);
        out.extend(name.as_bytes());
        out.extend(data);
        list.extend(b"PK\x01\x02\x14\x00");
        list.extend(&head);
        list.extend([0; 10]);
        list.extend(at.to_le_bytes());
        list.extend(name.as_bytes());
    }
    let at = out.len() as u32;
    out.extend(&list);
    out.extend(b"PK\x05\x06\0\0\0\0");
    out.extend((files.len() as u16).to_le_bytes());
    out.extend((files.len() as u16).to_le_bytes());
    out.extend((list.len() as u32).to_le_bytes());
    out.extend(at.to_le_bytes());
    out.extend([0; 2]);
    out
}
fn escape(s: &str) -> String {
    s.chars()
        // Characters which XML does not allow would make Word refuse the file.
        .filter(|c| !c.is_control() && !matches!(c, '\u{fffe}' | '\u{ffff}'))
        .map(|c| match c {
            '&' => "&amp;".into(),
            '<' => "&lt;".into(),
            '>' => "&gt;".into(),
            '"' => "&quot;".into(),
            c => c.to_string(),
        })
        .collect()
}
fn run(text: &str, look: &str) -> String {
    let body = text
        .split('\n')
        .map(|l| format!("<w:t xml:space=\"preserve\">{}</w:t>", escape(l)))
        .collect::<Vec<_>>()
        .join("<w:br/>");
    format!("<w:r><w:rPr>{look}<w:rtl/></w:rPr>{body}</w:r>")
}
/// The look of words in a note, by its letters: b, i, h (a marker) and u. In
/// the order that the format asks for.
fn look(letters: &str) -> String {
    [
        ('b', "<w:b/><w:bCs/>"),
        ('i', "<w:i/><w:iCs/>"),
        ('h', "<w:highlight w:val=\"yellow\"/>"),
        ('u', "<w:u w:val=\"single\"/>"),
    ]
    .iter()
    .filter(|(c, _)| letters.contains(*c))
    .map(|(_, x)| *x)
    .collect()
}
/// The lists of the document, each with the kind of each of its levels:
/// a (letters), 1 (digits) or b (dots).
#[derive(Default)]
struct Lists {
    all: Vec<[char; 9]>,
    /// The list of the note that is being written, and which list of the
    /// document each of its levels is now in.
    id: Option<i64>,
    open: [Option<usize>; 9],
}
impl Lists {
    /// The number of the list in the document and the level, for one line.
    fn place(&mut self, list: &Value) -> (usize, usize) {
        let id = list["id"].as_i64();
        let depth = list["depth"].as_u64().unwrap_or(0).min(8) as usize;
        let kind = list["kind"]
            .as_str()
            .and_then(|s| s.chars().next())
            .unwrap_or('b');
        if self.id != id || id.is_none() {
            self.id = id;
            self.open = [None; 9];
        }
        // Back to a level that was skipped on the way in: a word processor would
        // count it as begun already, so it is a list of its own.
        let skipped = self.open[depth + 1..].iter().any(Option::is_some);
        self.open[depth + 1..].fill(None);
        let fits = |all: &[[char; 9]], at: usize| [' ', kind].contains(&all[at][depth]);
        // The list that this level is in, or the one it stands in. A line of
        // another kind begins a list of its own.
        let near = match self.open[depth] {
            Some(at) => Some(at).filter(|at| self.all[*at][depth] == kind),
            None if skipped => None,
            None => self.open[..depth].iter().rev().flatten().next().copied(),
        };
        let at = near.filter(|at| fits(&self.all, *at)).unwrap_or_else(|| {
            self.all.push([' '; 9]);
            self.all.len() - 1
        });
        self.all[at][depth] = kind;
        self.open[depth] = Some(at);
        (at + 1, depth)
    }
    fn part(&self, top: &str, main: &str) -> String {
        let mut kinds = String::new();
        let mut uses = String::new();
        for (i, levels) in self.all.iter().enumerate() {
            let n = i + 1;
            kinds += &format!("<w:abstractNum w:abstractNumId=\"{n}\"><w:multiLevelType w:val=\"hybridMultilevel\"/>");
            for (d, kind) in levels.iter().enumerate() {
                let (format, text) = match (kind, d % 2) {
                    ('b', _) => ("bullet", "•".to_string()),
                    ('1', _) | (' ', 1) => ("decimal", format!("%{}.", d + 1)),
                    _ => ("hebrew1", format!("%{}.", d + 1)),
                };
                kinds += &format!("<w:lvl w:ilvl=\"{d}\"><w:start w:val=\"1\"/><w:numFmt w:val=\"{format}\"/><w:lvlText w:val=\"{text}\"/><w:lvlJc w:val=\"left\"/><w:pPr><w:ind w:left=\"{}\" w:hanging=\"360\"/></w:pPr></w:lvl>", 720 * (d + 1));
            }
            kinds += "</w:abstractNum>";
            uses += &format!("<w:num w:numId=\"{n}\"><w:abstractNumId w:val=\"{n}\"/></w:num>");
        }
        format!("{top}<w:numbering {main}>{kinds}{uses}</w:numbering>")
    }
}
/// `items` is a list of {style, text, lead}. The lead is set in bold. A line of
/// a note may also have `runs`, its words with their look, and `list`, its
/// place in a list: the letters of a list are then counted by Word itself.
pub fn build(items: &[Value], font: &str, size: u32, justify: bool) -> Vec<u8> {
    let mut body = String::new();
    let mut lists = Lists::default();
    for i in items {
        let style = match i["style"].as_str() {
            Some("title") => "Title",
            Some("head") => "Heading1",
            Some("part") => "Heading2",
            Some("sub") => "Heading3",
            Some("small") => "Small",
            _ => "Normal",
        };
        let lead = i["lead"].as_str().filter(|s| !s.is_empty());
        let place = i["list"].is_object().then(|| lists.place(&i["list"]));
        let words = match i["runs"].as_array() {
            Some(runs) => runs
                .iter()
                .map(|r| {
                    run(
                        r[0].as_str().unwrap_or_default(),
                        &look(r[1].as_str().unwrap_or_default()),
                    )
                })
                .collect(),
            None => run(i["text"].as_str().unwrap_or_default(), ""),
        };
        body += &format!(
            "<w:p><w:pPr><w:pStyle w:val=\"{style}\"/>{}</w:pPr>{}{words}</w:p>",
            place.map_or(String::new(), |(n, d)| format!(
                "<w:numPr><w:ilvl w:val=\"{d}\"/><w:numId w:val=\"{n}\"/></w:numPr>"
            )),
            lead.map_or(String::new(), |s| run(
                &format!("{s} "),
                "<w:rStyle w:val=\"Lead\"/><w:b/><w:bCs/>"
            )),
        );
    }
    let font = escape(font);
    let main = "xmlns:w=\"http://schemas.openxmlformats.org/wordprocessingml/2006/main\"";
    let top = "<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?>";
    let half = size.clamp(8, 40) * 2;
    let style = |id: &str, name: &str, extra: &str, by: u32, bold: &str| {
        format!("<w:style w:type=\"paragraph\" w:styleId=\"{id}\"><w:name w:val=\"{name}\"/><w:basedOn w:val=\"Normal\"/><w:next w:val=\"Normal\"/><w:qFormat/><w:pPr>{extra}</w:pPr><w:rPr>{bold}<w:sz w:val=\"{by}\"/><w:szCs w:val=\"{by}\"/></w:rPr></w:style>")
    };
    // The quoted words have a style of their own, so that Word can change
    // the look of all of them together.
    let lead = "<w:style w:type=\"character\" w:customStyle=\"1\" w:styleId=\"Lead\"><w:name w:val=\"מילות המקור\"/><w:qFormat/><w:rPr><w:b/><w:bCs/></w:rPr></w:style>";
    let both = if justify {
        "<w:jc w:val=\"both\"/>"
    } else {
        ""
    };
    let bold = "<w:b/><w:bCs/>";
    let styles = format!(
        "{top}<w:styles {main}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii=\"{font}\" w:hAnsi=\"{font}\" w:cs=\"{font}\"/><w:sz w:val=\"{half}\"/><w:szCs w:val=\"{half}\"/><w:lang w:val=\"he-IL\" w:bidi=\"he-IL\"/></w:rPr></w:rPrDefault></w:docDefaults><w:style w:type=\"paragraph\" w:default=\"1\" w:styleId=\"Normal\"><w:name w:val=\"Normal\"/><w:qFormat/><w:pPr><w:bidi/><w:spacing w:after=\"80\" w:line=\"276\" w:lineRule=\"auto\"/>{both}</w:pPr></w:style>{}{}{}{}{}{lead}</w:styles>",
        style("Title", "Title", "<w:keepNext/><w:spacing w:after=\"200\"/><w:jc w:val=\"center\"/>", half + 12, bold),
        style("Heading1", "heading 1", "<w:keepNext/><w:spacing w:before=\"280\" w:after=\"100\"/><w:outlineLvl w:val=\"0\"/>", half + 4, bold),
        style("Heading2", "heading 2", "<w:keepNext/><w:spacing w:before=\"140\" w:after=\"40\"/><w:outlineLvl w:val=\"1\"/>", half, bold),
        style("Heading3", "heading 3", "<w:keepNext/><w:spacing w:before=\"100\" w:after=\"20\"/><w:outlineLvl w:val=\"2\"/>", half - 2, bold),
        style("Small", "Small", "<w:spacing w:before=\"60\"/>", half - 6, "")
    );
    let document = format!("{top}<w:document {main}><w:body>{body}<w:sectPr><w:pgSz w:w=\"11906\" w:h=\"16838\"/><w:pgMar w:top=\"1134\" w:right=\"1134\" w:bottom=\"1134\" w:left=\"1134\" w:header=\"567\" w:footer=\"567\" w:gutter=\"0\"/><w:bidi/></w:sectPr></w:body></w:document>");
    let types = format!("{top}<Types xmlns=\"http://schemas.openxmlformats.org/package/2006/content-types\"><Default Extension=\"rels\" ContentType=\"application/vnd.openxmlformats-package.relationships+xml\"/><Default Extension=\"xml\" ContentType=\"application/xml\"/><Override PartName=\"/word/document.xml\" ContentType=\"application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml\"/><Override PartName=\"/word/styles.xml\" ContentType=\"application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml\"/>{}</Types>", if lists.all.is_empty() { "" } else { "<Override PartName=\"/word/numbering.xml\" ContentType=\"application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml\"/>" });
    let rel = |to: &[(&str, &str)]| {
        let all = to
            .iter()
            .enumerate()
            .map(|(i, (kind, to))| format!("<Relationship Id=\"rId{}\" Type=\"http://schemas.openxmlformats.org/officeDocument/2006/relationships/{kind}\" Target=\"{to}\"/>", i + 1))
            .collect::<String>();
        format!("{top}<Relationships xmlns=\"http://schemas.openxmlformats.org/package/2006/relationships\">{all}</Relationships>")
    };
    let mut near = vec![("styles", "styles.xml")];
    if !lists.all.is_empty() {
        near.push(("numbering", "numbering.xml"));
    }
    let mut files = vec![
        ("[Content_Types].xml", types.into_bytes()),
        (
            "_rels/.rels",
            rel(&[("officeDocument", "word/document.xml")]).into_bytes(),
        ),
        ("word/document.xml", document.into_bytes()),
        ("word/_rels/document.xml.rels", rel(&near).into_bytes()),
        ("word/styles.xml", styles.into_bytes()),
    ];
    if !lists.all.is_empty() {
        files.push(("word/numbering.xml", lists.part(top, main).into_bytes()));
    }
    zip(&files)
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn archive() {
        assert_eq!(crc(b"123456789"), 0xcbf4_3926);
        let items = [serde_json::json!({"style":"title","text":"א < ב\u{1} & ג"})];
        let b = build(&items, "David", 12, false);
        let text = String::from_utf8_lossy(&b);
        assert!(b.starts_with(b"PK\x03\x04") && text.contains("א &lt; ב &amp; ג"));
        assert_eq!(text.matches("word/styles.xml").count(), 3);
        assert!(!text.contains("numbering"));
    }
    /// The words of a note keep their look, and its lists are lists of Word,
    /// numbered in letters. Two lists are each counted from the beginning.
    #[test]
    fn look_and_lists() {
        let line = |id: i64, kind: &str, depth: i64, text: &str| serde_json::json!({"style":"","text":format!("א. {text}"),"runs":[[text,"bu"]],"list":{"id":id,"kind":kind,"depth":depth,"mark":"א."}});
        let items = [
            serde_json::json!({"style":"title","text":"שם"}),
            line(1, "a", 0, "ראשון"),
            line(1, "1", 1, "בתוכו"),
            line(1, "a", 0, "שני"),
            serde_json::json!({"style":"","text":"רגיל","runs":[["רגיל",""],["מסומן","h"]]}),
            line(2, "a", 0, "מחדש"),
        ];
        let b = build(&items, "David", 12, false);
        // For looking at the file in a word processor.
        if let Some(path) = std::env::var_os("IYUN_DOCX") {
            std::fs::write(path, &b).unwrap();
        }
        let text = String::from_utf8_lossy(&b);
        // Lists of two kinds inside one list, one after the other and in turn.
        let numbers = |kinds: &[(&str, i64)]| {
            let mut lists = Lists::default();
            kinds
                .iter()
                .map(|(kind, depth)| lists.place(&line(1, kind, *depth, "")["list"]).0)
                .collect::<Vec<_>>()
        };
        let two = [("a", 0), ("1", 1), ("a", 0), ("b", 1), ("a", 0), ("1", 1)];
        assert_eq!(numbers(&two), [1, 1, 1, 2, 1, 1]);
        let turn = [("a", 0), ("1", 0), ("a", 0)];
        assert_eq!(numbers(&turn), [1, 2, 3]);
        assert_eq!(numbers(&[("a", 0), ("a", 2), ("1", 1)]), [1, 1, 2]);
        assert_eq!(text.matches("word/numbering.xml").count(), 3);
        assert_eq!(text.matches("<w:abstractNum ").count(), 2);
        assert_eq!(text.matches("<w:numId w:val=\"1\"/>").count(), 3);
        assert_eq!(text.matches("<w:numId w:val=\"2\"/>").count(), 1);
        assert!(text
            .contains("<w:lvl w:ilvl=\"0\"><w:start w:val=\"1\"/><w:numFmt w:val=\"hebrew1\"/>"));
        assert!(text.contains("<w:b/><w:bCs/><w:u w:val=\"single\"/><w:rtl/></w:rPr><w:t xml:space=\"preserve\">ראשון</w:t>"));
        assert!(text.contains("<w:highlight w:val=\"yellow\"/>") && !text.contains("א. ראשון"));
    }
}
