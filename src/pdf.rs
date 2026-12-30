// The text of a PDF file of the user's own, page by page, for searching.
//
// The text is put together from the places of the letters on the page, not
// from the order in which the file draws them, so that it comes out the same
// whichever way a program wrote the Hebrew. Many programs keep Hebrew in the
// order of the eye, from left to right; such lines are turned back to the
// order of reading. Vowels and cantillation are left out, since they do not
// come out of PDF files reliably, and the search does not need them.
//
// A damaged or hostile file can make the PDF library run without end or use up
// its stack, which no Rust code can catch. So the text is taken out in another
// run of this program (`iyun --pdf-text FILE`), which is stopped after a time.
use crate::db::Result;
use pdf_extract::{output_doc_page, Document, MediaBox, OutputDev, OutputError, Transform};
use std::{
    panic::{catch_unwind, AssertUnwindSafe},
    path::Path,
    time::{Duration, Instant},
};

/// How long the text of one file may take.
const PATIENCE: Duration = Duration::from_secs(40);
/// Files above this size are not read, as with the other files of the user.
const BIG: u64 = 64 << 20;

struct Glyph {
    x: f64,
    y: f64,
    width: f64,
    size: f64,
    text: String,
}
#[derive(Default)]
struct Glyphs(Vec<Glyph>);
impl OutputDev for Glyphs {
    fn begin_page(
        &mut self,
        _: u32,
        _: &MediaBox,
        _: Option<(f64, f64, f64, f64)>,
    ) -> std::result::Result<(), OutputError> {
        Ok(())
    }
    fn end_page(&mut self) -> std::result::Result<(), OutputError> {
        Ok(())
    }
    fn output_character(
        &mut self,
        trm: &Transform,
        width: f64,
        _: f64,
        font_size: f64,
        ch: &str,
    ) -> std::result::Result<(), OutputError> {
        let text: String = ch
            .chars()
            .filter(|c| !is_mark(*c) && *c != '\0' && *c != '\u{FFFD}')
            .collect();
        if text.is_empty() {
            return Ok(());
        }
        let size = font_size * (trm.m11 * trm.m22 - trm.m12 * trm.m21).abs().sqrt();
        let size = if size.is_finite() && size > 0.01 {
            size
        } else {
            1.0
        };
        self.0.push(Glyph {
            x: trm.m31,
            y: trm.m32,
            width: width * size,
            size,
            text,
        });
        Ok(())
    }
    fn begin_word(&mut self) -> std::result::Result<(), OutputError> {
        Ok(())
    }
    fn end_word(&mut self) -> std::result::Result<(), OutputError> {
        Ok(())
    }
    fn end_line(&mut self) -> std::result::Result<(), OutputError> {
        Ok(())
    }
}

/// Vowels and cantillation, but not maqaf, paseq, sof pasuq or nun hafukha.
fn is_mark(c: char) -> bool {
    ('\u{0591}'..='\u{05C7}').contains(&c)
        && !matches!(c, '\u{05BE}' | '\u{05C0}' | '\u{05C3}' | '\u{05C6}')
}
fn is_hebrew(c: char) -> bool {
    ('\u{05D0}'..='\u{05EA}').contains(&c) || ('\u{FB1D}'..='\u{FB4F}').contains(&c)
}

/// The letters of a page as lines, from the top of the page down.
fn lines(mut glyphs: Vec<Glyph>) -> Vec<String> {
    glyphs.retain(|g| g.x.is_finite() && g.y.is_finite());
    // In PDF the height grows upwards.
    glyphs.sort_by(|a, b| b.y.total_cmp(&a.y));
    let mut rows: Vec<Vec<Glyph>> = vec![];
    for g in glyphs {
        match rows.last_mut() {
            Some(row) if (row[0].y - g.y).abs() < 0.5 * row[0].size.max(g.size) => row.push(g),
            _ => rows.push(vec![g]),
        }
    }
    rows.into_iter()
        .map(|mut row| {
            row.sort_by(|a, b| a.x.total_cmp(&b.x));
            let mut s = String::new();
            let mut end = f64::NEG_INFINITY;
            for g in row {
                let gap = g.x > end + 0.15 * g.size;
                if (gap || g.text.trim().is_empty()) && !s.is_empty() && !s.ends_with(' ') {
                    s.push(' ')
                }
                if !g.text.trim().is_empty() {
                    s.push_str(&g.text)
                }
                end = end.max(g.x + g.width);
            }
            s.trim().to_string()
        })
        .filter(|s| !s.is_empty())
        .collect()
}

/// A line in the order of the eye, turned to the order of reading. Numbers and
/// Latin words keep their own direction. Brackets are not mirrored: the
/// programs that write PDF keep the bracket of the reading order.
fn to_reading_order(line: &str) -> String {
    let back: Vec<char> = line.chars().rev().collect();
    let latin = |c: char| c.is_ascii_alphanumeric();
    let mut out = String::with_capacity(line.len());
    let mut i = 0;
    while i < back.len() {
        if latin(back[i]) {
            let mut j = i + 1;
            while j < back.len()
                && (latin(back[j])
                    || (matches!(back[j], '.' | ',' | ':' | '-' | '/')
                        && j + 1 < back.len()
                        && latin(back[j + 1])))
            {
                j += 1
            }
            out.extend(back[i..j].iter().rev());
            i = j;
        } else {
            out.push(back[i]);
            i += 1;
        }
    }
    out
}

/// Above zero: the order of the eye; below: the order of reading. Final
/// letters end words in reading order, and begin them in the other.
fn eye_order(text: &str) -> i64 {
    let last = |c: char| matches!(c, 'ך' | 'ם' | 'ן' | 'ף' | 'ץ');
    text.split(|c: char| !is_hebrew(c))
        .filter(|w| w.chars().count() > 1)
        .map(|w| last(w.chars().next().unwrap()) as i64 - last(w.chars().last().unwrap()) as i64)
        .sum()
}

/// The text of each page of a PDF file, in this process. A page that can not
/// be read is left empty; the others are still read.
pub fn pages(bytes: &[u8]) -> Result<Vec<String>> {
    let mut doc = catch_unwind(AssertUnwindSafe(|| Document::load_mem(bytes)))
        .map_err(|_| "קובץ ה־PDF פגום")?
        .map_err(|_| "קובץ ה־PDF פגום")?;
    if doc.is_encrypted() {
        // Most files are locked only against changes, and open without a password.
        catch_unwind(AssertUnwindSafe(|| doc.decrypt("")))
            .map_err(|_| "קובץ ה־PDF פגום")?
            .map_err(|_| "קובץ ה־PDF נעול בסיסמה")?;
    }
    let count = doc.get_pages().len() as u32;
    let raw: Vec<Vec<String>> = (1..=count)
        .map(|page| {
            let mut g = Glyphs::default();
            // What was read before a failure is kept.
            let _ = catch_unwind(AssertUnwindSafe(|| output_doc_page(&doc, &mut g, page)));
            lines(g.0)
        })
        .collect();
    // One program writes the whole file: a page without final letters goes
    // with the file.
    let whole: i64 = raw.iter().map(|l| eye_order(&l.join(" "))).sum();
    Ok(raw
        .into_iter()
        .map(|lines| {
            let here = eye_order(&lines.join(" "));
            let turned = if here != 0 { here > 0 } else { whole > 0 };
            let lines = if turned {
                lines.iter().map(|l| to_reading_order(l)).collect()
            } else {
                lines
            };
            lines.join("\n")
        })
        .collect())
}

/// Whether there is text in the file at all. A scanned book has only pictures.
pub fn has_text(pages: &[String]) -> bool {
    pages
        .iter()
        .any(|p| p.chars().filter(|c| c.is_alphanumeric()).nth(2).is_some())
}

/// The text of each page of a file, read in another run of this program.
#[cfg(not(test))]
pub fn text_of(path: &Path) -> Result<Vec<String>> {
    use std::{io::Read, process::Stdio};
    if std::fs::metadata(path)?.len() > BIG {
        return Err("הקובץ גדול מדי. עיון קוראת קבצים עד 64MB".into());
    }
    let mut command = std::process::Command::new(std::env::current_exe()?);
    command
        .arg("--pdf-text")
        .arg(path)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::null());
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        // No console window comes up.
        command.creation_flags(0x0800_0000);
    }
    let mut child = command.spawn()?;
    let mut out = child.stdout.take().ok_or("הקובץ לא נקרא")?;
    let reader = std::thread::spawn(move || {
        let mut s = String::new();
        out.read_to_string(&mut s).map(|_| s)
    });
    let start = Instant::now();
    loop {
        if child.try_wait()?.is_some() {
            break;
        }
        if start.elapsed() > PATIENCE {
            let _ = child.kill();
            let _ = child.wait();
            return Err("קריאת קובץ ה־PDF ארכה יותר מדי".into());
        }
        std::thread::sleep(Duration::from_millis(20));
    }
    let text = reader.join().map_err(|_| "הקובץ לא נקרא")??;
    let answer: serde_json::Value = serde_json::from_str(&text).map_err(|_| "קובץ ה־PDF פגום")?;
    if let Some(e) = answer["error"].as_str() {
        return Err(e.into());
    }
    Ok(serde_json::from_value(answer["pages"].clone())?)
}
/// In the tests of the engine there is no program to run, so here.
#[cfg(test)]
pub fn text_of(path: &Path) -> Result<Vec<String>> {
    if std::fs::metadata(path)?.len() > BIG {
        return Err("הקובץ גדול מדי. עיון קוראת קבצים עד 64MB".into());
    }
    pages(&std::fs::read(path)?)
}

/// `iyun --pdf-text FILE`: writes the pages of the file and ends. Returns
/// false when the program was started for something else.
pub fn serve() -> bool {
    let mut args = std::env::args_os().skip(1);
    if args.next().as_deref() != Some(std::ffi::OsStr::new("--pdf-text")) {
        return false;
    }
    let path = args.next().unwrap_or_default();
    // Nothing of a failure is written: the answer goes out as one line.
    std::panic::set_hook(Box::new(|_| {}));
    let work = std::thread::Builder::new()
        .stack_size(64 << 20)
        .spawn(move || -> std::result::Result<Vec<String>, String> {
            let bytes = std::fs::read(path).map_err(|e| e.to_string())?;
            pages(&bytes).map_err(|e| e.to_string())
        })
        .ok()
        .and_then(|t| t.join().ok());
    let answer = match work {
        Some(Ok(pages)) => serde_json::json!({ "pages": pages }),
        Some(Err(e)) => serde_json::json!({ "error": e }),
        None => serde_json::json!({ "error": "קובץ ה־PDF פגום" }),
    };
    println!("{answer}");
    true
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn eye_order_to_reading_order() {
        assert_eq!(to_reading_order("ףוס abc ףדב 12 קרפ"), "פרק 12 בדף abc סוף");
        assert_eq!(to_reading_order("ןאכ 3.5 )אמגוד("), "(דוגמא) 3.5 כאן");
        assert!(eye_order("ץראה תאו םימשה") > 0);
        assert!(eye_order("הארץ ואת השמים") < 0);
    }
    #[test]
    fn broken_files_are_errors() {
        for bytes in [
            &b""[..],
            b"%PDF-1.4\n",
            b"not a pdf at all",
            b"%PDF-1.7\n1 0 obj << /Type /Catalog",
        ] {
            assert!(pages(bytes).is_err() || pages(bytes).unwrap().is_empty());
        }
    }
    #[test]
    fn scanned_has_no_text() {
        assert!(!has_text(&["".into(), " \n ".into(), "12".into()]));
        assert!(has_text(&["".into(), "דין הנאה".into()]));
    }
}
