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
fn run(text: &str, bold: bool) -> String {
    let look = if bold {
        "<w:rStyle w:val=\"Lead\"/><w:b/><w:bCs/>"
    } else {
        ""
    };
    let body = text
        .split('\n')
        .map(|l| format!("<w:t xml:space=\"preserve\">{}</w:t>", escape(l)))
        .collect::<Vec<_>>()
        .join("<w:br/>");
    format!("<w:r><w:rPr>{look}<w:rtl/></w:rPr>{body}</w:r>")
}
/// `items` is a list of {style, text, lead}. The lead is set in bold.
pub fn build(items: &[Value], font: &str, size: u32, justify: bool) -> Vec<u8> {
    let mut body = String::new();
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
        body += &format!(
            "<w:p><w:pPr><w:pStyle w:val=\"{style}\"/></w:pPr>{}{}</w:p>",
            lead.map_or(String::new(), |s| run(&format!("{s} "), true)),
            run(i["text"].as_str().unwrap_or_default(), false)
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
    let types = format!("{top}<Types xmlns=\"http://schemas.openxmlformats.org/package/2006/content-types\"><Default Extension=\"rels\" ContentType=\"application/vnd.openxmlformats-package.relationships+xml\"/><Default Extension=\"xml\" ContentType=\"application/xml\"/><Override PartName=\"/word/document.xml\" ContentType=\"application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml\"/><Override PartName=\"/word/styles.xml\" ContentType=\"application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml\"/></Types>");
    let rel = |kind: &str, to: &str| {
        format!("{top}<Relationships xmlns=\"http://schemas.openxmlformats.org/package/2006/relationships\"><Relationship Id=\"rId1\" Type=\"http://schemas.openxmlformats.org/officeDocument/2006/relationships/{kind}\" Target=\"{to}\"/></Relationships>")
    };
    zip(&[
        ("[Content_Types].xml", types.into_bytes()),
        (
            "_rels/.rels",
            rel("officeDocument", "word/document.xml").into_bytes(),
        ),
        ("word/document.xml", document.into_bytes()),
        (
            "word/_rels/document.xml.rels",
            rel("styles", "styles.xml").into_bytes(),
        ),
        ("word/styles.xml", styles.into_bytes()),
    ])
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
    }
}
