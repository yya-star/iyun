use crate::direct::{FIRST, LAST};
use crate::parser::*;
use regex::Regex;
use rusqlite::{Connection, OpenFlags, OptionalExtension};
use std::{path::Path, sync::LazyLock};
pub type Result<T> = std::result::Result<T, Box<dyn std::error::Error>>;
pub struct Library {
    pub(crate) shelf: crate::shelf::Shelf,
    pub(crate) bases: crate::beside::Bases,
    pub(crate) tocs: std::cell::RefCell<HashMap<i64, std::rc::Rc<Vec<crate::shelf::Toc>>>>,
    tur_titles: Vec<(i64, String)>,
    tur_cache: std::cell::RefCell<HashMap<(i64, String), crate::tur::Chapters>>,
    pub(crate) c: Connection,
    combined_tur: Option<(i64, crate::tur::Chapters)>,
    dict: Vec<u8>,
    split: bool,
    index: bool,
    pub(crate) toc: bool,
    pub books: Vec<Book>,
    /// Where the text is, when these are books of the user's own.
    pub(crate) files: Option<crate::own::Files>,
}
fn key(k: &str) -> i64 {
    k.bytes().fold(0xcbf29ce484222325u64, |a, b| {
        (a ^ b as u64).wrapping_mul(1099511628211)
    }) as i64
}
pub(crate) fn clean(s: &str) -> String {
    static TAG: LazyLock<Regex> = LazyLock::new(|| Regex::new("(?i)<[^>]*>").unwrap());
    let s = TAG.replace_all(s, |c: &regex::Captures| {
        if c[0].starts_with("<br") || c[0].starts_with("</p") {
            "\n"
        } else {
            ""
        }
    });
    html_escape::decode_html_entities(s.trim()).into_owned()
}
impl Library {
    pub fn tur_report(&self) -> Result<String> {
        let mut stmt=self.c.prepare("select title from book where title in ('טור','הטור') or title like 'טור %' or title like 'טור,%' or title like 'ארבע%טורים%' or title like 'הטור %' limit 20")?;
        let titles = stmt
            .query_map([], |row| row.get::<_, String>(0))?
            .collect::<rusqlite::Result<Vec<_>>>()?;
        let mut report = vec![format!(
            "כותרות במאגר · {}",
            if titles.is_empty() {
                "לא נמצאו כותרות מוכרות".into()
            } else {
                titles.join(" | ")
            }
        )];
        for b in self.books.iter().filter(|b| b.kind == 'U') {
            let status = match b.id {
                None => "לא זוהה".to_string(),
                Some(id) => {
                    if let Some((_, map)) = self.combined_tur.as_ref().filter(|v| v.0 == id) {
                        format!(
                            "ספר מאוחד · {} סימנים",
                            map.keys().filter(|k| k.0 == b.title).count()
                        )
                    } else {
                        "ספר נפרד".into()
                    }
                }
            };
            report.push(format!("{} · {}", b.title, status));
        }
        Ok(report.join("\n"))
    }

    pub fn open(path: &Path) -> Result<Self> {
        // A database kept with a write-ahead log gets two files beside it from
        // whoever opens it, even only to read. Such a one is opened so that
        // nothing is written in the folder of Otzaria.
        let mut head = [0u8; 20];
        let logged = std::fs::File::open(path)
            .and_then(|mut f| std::io::Read::read_exact(&mut f, &mut head))
            .is_ok_and(|_| head[18] == 2 || head[19] == 2);
        let c = if logged {
            crate::own::peek(path)?
        } else {
            Connection::open_with_flags(path, OpenFlags::SQLITE_OPEN_READ_ONLY)?
        };
        c.execute_batch("pragma query_only=on; pragma trusted_schema=off;")?;
        let has = |name: &str| {
            c.query_row(
                "SELECT EXISTS(SELECT 1 FROM sqlite_master WHERE name=? COLLATE NOCASE)",
                [name],
                |r| r.get::<_, bool>(0),
            )
        };
        let split = has("line_content")?;
        let index = has("line_ref")?;
        let toc = has("tocEntry")? && has("tocText")?;
        let dict = if has("zstd_dict")? {
            c.query_row("select dict from zstd_dict limit 1", [], |r| r.get(0))
                .optional()?
                .unwrap_or_default()
        } else {
            vec![]
        };
        c.prepare("select id,bookId,lineIndex from line limit 0")?;
        let sort = if c.prepare("select isBaseBook from book").is_ok() {
            "isBaseBook desc,id"
        } else {
            "id"
        };
        let mut stmt = c.prepare(&format!(
            "select id,title from book where title is not null order by {sort}"
        ))?;
        let titles = stmt
            .query_map([], |r| Ok((r.get(0)?, r.get::<_, String>(1)?)))?
            .collect::<rusqlite::Result<Vec<_>>>()?;
        drop(stmt);
        let mut books = catalog(
            &titles
                .iter()
                .map(|(id, t)| (*id, norm(t)))
                .collect::<Vec<_>>(),
        );
        for b in &mut books {
            if let Some((_, t)) = titles.iter().find(|r| Some(r.0) == b.id) {
                b.title = t.clone()
            }
        }
        let mut combined_tur = None;
        if books.iter().any(|b| b.kind == 'U' && b.id.is_none()) {
            for (id, _) in titles.iter().filter(|(_, t)| crate::tur::combined(t)) {
                let map = crate::tur::index(&c, *id, &books, toc)?;
                if map.is_empty() {
                    continue;
                }
                for book in books.iter_mut().filter(|b| b.kind == 'U' && b.id.is_none()) {
                    if map.keys().any(|(p, _)| p == &book.title) {
                        book.id = Some(*id)
                    }
                }
                combined_tur = Some((*id, map));
                break;
            }
        }
        if books.iter().all(|b| b.id.is_none()) {
            return Err("לא נמצאו ספרים מוכרים במסד שנבחר".into());
        }
        let mut lib = Self {
            shelf: Default::default(),
            bases: Default::default(),
            tocs: Default::default(),
            tur_titles: titles
                .iter()
                .filter(|&(_, title)| {
                    let t = norm(title);
                    [
                        "בית ",
                        "בי ",
                        "בח ",
                        "הבית ",
                        "הבח ",
                        "דרכי ",
                        "דמ ",
                        "פרישה",
                        "דרישה",
                        "הפרישה",
                        "הדרישה",
                    ]
                    .iter()
                    .any(|p| t.starts_with(p))
                        || matches!(t.as_str(), "בח" | "בי" | "הבח" | "דמ")
                })
                .cloned()
                .collect(),
            tur_cache: Default::default(),
            combined_tur,
            c,
            dict,
            split,
            index,
            toc,
            books,
            files: None,
        };
        lib.load_shelf(&titles);
        lib.load_bases();
        Ok(lib)
    }
    /// A library without any of the fixed books.
    pub(crate) fn bare(c: Connection, files: crate::own::Files) -> Self {
        Self {
            shelf: Default::default(),
            bases: Default::default(),
            tocs: Default::default(),
            tur_titles: vec![],
            tur_cache: Default::default(),
            combined_tur: None,
            c,
            dict: vec![],
            split: false,
            index: false,
            toc: true,
            books: vec![],
            files: Some(files),
        }
    }
    fn bounds(&self, h: &Hit, id: i64) -> Result<Option<(i64, i64)>> {
        if !self.toc {
            return Ok(None);
        }
        let mut st=self.c.prepare("select l.lineIndex,t.text from tocEntry e join tocText t on t.id=e.textId join line l on l.id=e.lineId where e.bookId=? order by l.lineIndex")?;
        let mut rows = st.query([id])?;
        let mut start = None;
        let prefix = match h.book.kind {
            'S' | 'U' => "סימנ ",
            'B' => "דפ ",
            _ => "פרק ",
        };
        while let Some(row) = rows.next()? {
            let i = row.get(0)?;
            let text = norm(&clean(&row.get::<_, String>(1)?));
            let Some(rest) = text.strip_prefix(prefix) else {
                continue;
            };
            // The next heading of this kind ends the section, also when its
            // number is written in a way that is not read here.
            if let Some(a) = start {
                if i > a {
                    return Ok(Some((a, i)));
                }
            }
            let Some(n) = rest
                .split_whitespace()
                .next()
                .and_then(|s| num(s.trim_end_matches(['.', ':', '-'])))
            else {
                continue;
            };
            let matches = if h.book.kind == 'B' {
                let mut words = rest.split_whitespace();
                let d = words.next().unwrap();
                let side = if d.ends_with(':') {
                    Some(2)
                } else if d.ends_with('.') {
                    Some(1)
                } else {
                    match words.next() {
                        Some("עא" | "א") => Some(1),
                        Some("עב" | "ב") => Some(2),
                        _ => None,
                    }
                };
                side == h.b
            } else {
                true
            };
            if n == h.a && matches {
                start = Some(i)
            }
        }
        Ok(start.map(|i| (i, i64::MAX)))
    }
    fn exact(&self, id: i64, a: u32, b: u32) -> Result<Option<i64>> {
        if !self.index {
            return Ok(None);
        }
        let k = format!("{} {}", heb(a), heb(b));
        Ok(self.c.query_row("select lineIndex from line_ref where bookId=? and refKeyHash=? order by lineIndex limit 1",(id,key(&k)),|r|r.get(0)).optional()?)
    }
    fn by_ref(&self, h: &Hit, id: i64) -> Result<Option<(i64, i64)>> {
        if self.c.prepare("select heRef from line").is_err() {
            return Ok(None);
        }
        let mut stmt=self.c.prepare("select lineIndex,heRef from line where bookId=? and heRef is not null order by lineIndex")?;
        let mut rows = stmt.query([id])?;
        let mut start = None;
        let title = norm(&h.book.title);
        while let Some(r) = rows.next()? {
            let i = r.get(0)?;
            let t = norm(&r.get::<_, String>(1)?);
            let Some(s) = t.strip_prefix(&title).and_then(|v| v.strip_prefix(' ')) else {
                continue;
            };
            let addr = if h.book.kind == 'B' {
                let s = s.strip_prefix("דפ ").unwrap_or(s);
                if let Some(pos) = s.find([':', '.']) {
                    address('B', &s[..=pos])
                } else {
                    address('B', s)
                }
            } else {
                address(h.book.kind, s)
            };
            if let Some((a, b)) = addr {
                if a == h.a && (h.b.is_none() || h.b == b) {
                    start.get_or_insert(i);
                } else if let Some(lo) = start {
                    return Ok(Some((lo, i)));
                }
            } else if let Some(lo) = start {
                return Ok(Some((lo, i)));
            }
        }
        Ok(start.map(|lo| (lo, i64::MAX)))
    }
    pub fn read(
        &self,
        h: &Hit,
        ids: &mut Vec<i64>,
        markers: &mut Vec<Vec<Value>>,
    ) -> Result<Vec<String>> {
        let id = h.book.id.ok_or(if h.book.kind=='U'{"לא אותר חלק הטור המבוקש. נבדקו כותרות נפרדות וספר טור מאוחד לפי תוכן העניינים ומראי המקום."}else{"הספר זוהה אך לא נמצא במאגר הנבחר"})?;
        let bounds = if let Some((_, chapters)) = self
            .combined_tur
            .as_ref()
            .filter(|(k, _)| id == *k && h.book.kind == 'U')
        {
            Some(
                *chapters
                    .get(&(h.book.title.clone(), h.a))
                    .ok_or("הסימן לא נמצא בחלק הזה של הטור המאוחד")?,
            )
        } else {
            self.bounds(h, id)?
        };
        let span = if let Some(b) = h.b.filter(|_| h.book.kind != 'B') {
            let li = self.exact(id, h.a, b)?;
            if let (Some(i), Some((lo, hi))) = (li, bounds) {
                if !(lo..hi).contains(&i) {
                    return Err("סתירה בין האינדקס לתוכן העניינים".into());
                }
            }
            li.map(|i| (i, i + 1))
        } else {
            bounds
        };
        let (lo, hi) = match span {
            Some(v) => v,
            None => self
                .by_ref(h, id)?
                .ok_or("המקום המדויק לא נמצא במאגר. בדוק את המספרים ואת שם הספר")?,
        };
        self.read_span(id, lo, hi, ids, markers)
    }
    pub fn read_span(
        &self,
        id: i64,
        lo: i64,
        hi: i64,
        ids: &mut Vec<i64>,
        markers: &mut Vec<Vec<Value>>,
    ) -> Result<Vec<String>> {
        self.permitted(id)?;
        self.fill(id)?;
        let first = ids.len();
        let sql = if self.split {
            "select cast(c.content as blob),l.id from line l left join line_content c on l.id=c.id"
        } else {
            "select cast(l.content as blob),l.id from line l"
        };
        let mut st=self.c.prepare(&format!("{sql} where l.bookId=? and l.lineIndex>=? and l.lineIndex<? order by l.lineIndex limit 2001"))?;
        let mut rows = st.query((id, lo, hi))?;
        let mut out = vec![];
        let mut decoder = zstd::bulk::Decompressor::with_dictionary(&self.dict)?;
        let mut total = 0;
        let mut rows_read = 0;
        while let Some(r) = rows.next()? {
            // Empty lines count too: what is shown is never a part that looks whole.
            rows_read += 1;
            if rows_read > 2000 {
                return Err("קטע ארוך מדי. נא לציין מקור ממוקד יותר".into());
            }
            let Some(raw) = r.get::<_, Option<Vec<u8>>>(0)? else {
                continue;
            };
            let bytes = if raw.starts_with(&[40, 181, 47, 253]) {
                decoder.decompress(&raw, 4 << 20)?
            } else {
                raw
            };
            total += bytes.len();
            if total > 16 << 20 || out.len() >= 2000 {
                return Err("קטע ארוך מדי. נא לציין מקור ממוקד יותר".into());
            }
            let (s, m) = crate::anchors::decode(std::str::from_utf8(&bytes)?);
            if !s.is_empty() {
                ids.push(r.get(1)?);
                markers.push(m);
                out.push(s)
            }
        }
        if out.is_empty() {
            return Err("אין טקסט זמין במקום שנבחר".into());
        }
        self.add_notes(&ids[first..], &mut markers[first..])?;
        self.annotate(id, &ids[first..], &out, &mut markers[first..])?;
        Ok(out)
    }
    fn unpack(&self, raw: Vec<u8>, d: &mut zstd::bulk::Decompressor) -> Result<Vec<u8>> {
        Ok(if raw.starts_with(&[40, 181, 47, 253]) {
            d.decompress(&raw, 4 << 20)?
        } else {
            raw
        })
    }
    /// Footnotes are stored beside the text. Show them as markers in place.
    fn add_notes(&self, ids: &[i64], markers: &mut [Vec<Value>]) -> Result<()> {
        if !self.supports("select lineId,noteIndex,charPos,body from line_note") {
            return Ok(());
        }
        let mut d = zstd::bulk::Decompressor::with_dictionary(&self.dict)?;
        for (chunk, marks) in ids.chunks(350).zip(markers.chunks_mut(350)) {
            let mut st = self.c.prepare(&format!("select lineId,charPos,cast(body as blob) from line_note where lineId in ({}) order by lineId,noteIndex",params(chunk.len())))?;
            let mut rows = st.query(rusqlite::params_from_iter(chunk))?;
            while let Some(r) = rows.next()? {
                let id: i64 = r.get(0)?;
                let Some(i) = chunk.iter().position(|x| *x == id) else {
                    continue;
                };
                let body = self.unpack(r.get(2)?, &mut d)?;
                let (text, _) = crate::anchors::decode(std::str::from_utf8(&body)?);
                if !text.is_empty() {
                    marks[i].push(
                        json!({"at":r.get::<_,i64>(1)?.max(0),"note":text,"label":"הערה","who":""}),
                    );
                }
            }
            for m in marks {
                m.sort_by_key(|v| v["at"].as_i64().unwrap_or(0));
            }
        }
        Ok(())
    }
    /// Visit every line of a book in order until the callback returns false.
    pub fn scan(
        &self,
        bid: i64,
        visit: impl FnMut(i64, Option<String>, String) -> bool,
    ) -> Result<()> {
        self.scan_from(bid, 0, visit)
    }
    pub fn scan_from(
        &self,
        bid: i64,
        from: i64,
        mut visit: impl FnMut(i64, Option<String>, String) -> bool,
    ) -> Result<()> {
        self.fill(bid)?;
        let table = if self.split { "line_content" } else { "line" };
        let href = if self.supports("select heRef from line") {
            "l.heRef"
        } else {
            "NULL"
        };
        let mut d = zstd::bulk::Decompressor::with_dictionary(&self.dict)?;
        let mut st = self.c.prepare(&format!("select l.lineIndex,{href},cast(c.content as blob) from line l join {table} c on c.id=l.id where l.bookId=? and l.lineIndex>=? order by l.lineIndex"))?;
        let mut rows = st.query([bid, from])?;
        while let Some(r) = rows.next()? {
            let Some(raw) = r.get::<_, Option<Vec<u8>>>(2)? else {
                continue;
            };
            let bytes = self.unpack(raw, &mut d)?;
            if !visit(r.get(0)?, r.get(1)?, clean(std::str::from_utf8(&bytes)?)) {
                break;
            }
        }
        Ok(())
    }
}

use serde_json::{json, Value};
use std::collections::{BTreeMap, BTreeSet, HashMap};
pub struct Linked {
    pub src: i64,
    pub bid: i64,
    pub title: String,
    pub index: i64,
    pub id: i64,
    pub collective: String,
    pub kind: i64,
    pub weak: bool,
    pub end: Option<i64>,
    pub href: Option<String>,
}
impl Library {
    pub(crate) fn collective(&self) -> &'static str {
        if self.supports("select collectiveTitleHe from book") {
            "(select collectiveTitleHe from book z where z.id=t.bookId)"
        } else {
            "NULL"
        }
    }
    /// Last line of a passage that a link points to, when it covers several.
    pub(crate) fn range_end(&self, side: i64) -> String {
        if self.supports("select linkId,side,endLineIndex from link_range") {
            format!(
                "(select r.endLineIndex from link_range r where r.linkId=l.id and r.side={side})"
            )
        } else {
            "NULL".into()
        }
    }
    pub(crate) fn following(&self, bid: i64, from: i64, to: i64) -> Result<Vec<(i64, i64)>> {
        let mut st = self.c.prepare_cached("select lineIndex,id from line where bookId=? and lineIndex>? and lineIndex<=? order by lineIndex limit 400")?;
        let rows = st.query_map((bid, from, to), |r| Ok((r.get(0)?, r.get(1)?)))?;
        Ok(rows.collect::<rusqlite::Result<_>>()?)
    }
    /// Every link of the given kinds that touches these lines, in either
    /// direction, including lines in the middle of a linked passage.
    pub fn linked_rows(&self, bid: i64, ids: &[i64], types: &[i64]) -> Result<Vec<Linked>> {
        let mut out = vec![];
        let mut unique = ids.to_owned();
        unique.sort_unstable();
        unique.dedup();
        if types.is_empty() {
            return Ok(out);
        }
        let covered = self.supports("select lineId,linkId,side from link_coverage");
        let hidden = self.supports("select linkId,side from link_suppressed_side");
        let href = if self.supports("select heRef from line") {
            "t.heRef"
        } else {
            "NULL"
        };
        let collective = self.collective();
        for chunk in unique.chunks(350) {
            for (side, a, b) in [
                (0, "sourceLineId", "targetLineId"),
                (1, "targetLineId", "sourceLineId"),
            ] {
                let end = self.range_end(1 - side);
                let weak = if hidden {
                    format!("exists(select 1 from link_suppressed_side x where x.linkId=l.id and x.side={side})")
                } else {
                    "0".into()
                };
                let mut from = vec![(format!("l.{a}"), "link l".to_string())];
                if covered {
                    from.push((
                        "v.lineId".into(),
                        format!("link_coverage v join link l on l.id=v.linkId and v.side={side}"),
                    ));
                }
                for (key, tables) in from {
                    // Join the actual lines to validate both book ids rather
                    // than relying on the denormalized fields.
                    let sql = format!(
                        "select {key},t.bookId,b.title,t.lineIndex,t.id,{collective},l.connectionTypeId,{weak},{end},{href} from {tables}
 join line s on s.id={key} join line t on t.id=l.{b} join book b on b.id=t.bookId
 where s.bookId=? and s.bookId<>t.bookId and {key} in ({}) and l.connectionTypeId in ({})",
                        params(chunk.len()),
                        params(types.len())
                    );
                    let mut st = self.c.prepare(&sql)?;
                    let mut rows = st.query(rusqlite::params_from_iter(
                        std::iter::once(&bid).chain(chunk).chain(types),
                    ))?;
                    while let Some(r) = rows.next()? {
                        if self.reserved(r.get(1)?) {
                            continue;
                        }
                        out.push(Linked {
                            src: r.get(0)?,
                            bid: r.get(1)?,
                            title: r.get(2)?,
                            index: r.get(3)?,
                            id: r.get(4)?,
                            collective: r.get::<_, Option<String>>(5)?.unwrap_or_default(),
                            kind: r.get(6)?,
                            weak: r.get(7)?,
                            end: r.get(8)?,
                            href: r.get(9)?,
                        });
                        if out.len() > 60000 {
                            return Err("יותר מדי קישורים. פתח טווח קצר יותר".into());
                        }
                    }
                }
            }
        }
        Ok(out)
    }
}
type Marks = BTreeMap<u32, BTreeSet<(i64, i64, Option<i64>)>>;
#[derive(Default)]
struct Commentary {
    collective: String,
    name: String,
    // Preserve each source association, even when several lines share one gloss.
    entries: BTreeMap<(i64, i64), BTreeSet<i64>>,
}
impl Library {
    /// The seif of each line, by the reference stored with it.
    pub fn seif_numbers(&self, bid: i64, siman: u32, ids: &[i64]) -> Result<Vec<Option<u32>>> {
        let mut out = vec![None; ids.len()];
        if !self.supports("select heRef from line") {
            return Ok(out);
        }
        let title = norm(self.title(bid).unwrap_or_default());
        let mut st = self
            .c
            .prepare_cached("select heRef from line where id=? and heRef is not null")?;
        for (i, id) in ids.iter().enumerate() {
            let Some(r) = st.query_row([id], |r| r.get::<_, String>(0)).optional()? else {
                continue;
            };
            let r = norm(&r);
            if let Some((a, b)) = r.strip_prefix(&title).and_then(|s| address('S', s)) {
                if a == siman {
                    out[i] = b
                }
            }
        }
        Ok(out)
    }
    pub(crate) fn supports(&self, sql: &str) -> bool {
        self.c.prepare(sql).is_ok()
    }
    /// The commentaries on the lines of a source, as the reader asks for them.
    pub fn links_of(&self, msg: &Value) -> Result<Value> {
        let bid = msg["bid"].as_i64().ok_or("חסר מזהה ספר")?;
        let ids = crate::some_lines(msg)?;
        if let (Some(title), Some(n)) = (msg["tur"].as_str(), msg["siman"].as_u64()) {
            let b = self
                .books
                .iter()
                .find(|b| b.kind == 'U' && b.id == Some(bid) && b.title == title)
                .ok_or("חלק הטור אינו מזוהה")?;
            return self.tur_groups(b, n as u32, &ids, None);
        }
        self.links(bid, &ids)
    }
    pub fn links(&self, bid: i64, ids: &[i64]) -> Result<Value> {
        if !self.supports("select sourceLineId,targetLineId,connectionTypeId from link")
            || !self.supports("select id,name from connection_type")
        {
            return Err("המאגר אינו כולל טבלאות קישורים וסוגי פירוש במבנה הנתמך".into());
        }
        let types:Vec<i64>=self.c.prepare("select id from connection_type where upper(name) in ('COMMENTARY','SUPER_COMMENTARY','TARGUM')")?.query_map([],|r|r.get(0))?.collect::<rusqlite::Result<_>>()?;
        if types.is_empty() {
            return Err("לא נמצאו סוגי קשר המוגדרים כפירוש במאגר".into());
        }
        let mut defaults = HashMap::<i64, i64>::new();
        if self.supports("select bookId,commentatorBookId,position from default_commentator") {
            let mut st=self.c.prepare("select commentatorBookId,coalesce(position,9999) from default_commentator where bookId=?")?;
            for r in st.query_map([bid], |r| Ok((r.get(0)?, r.get(1)?)))? {
                let (k, v) = r?;
                defaults.insert(k, v);
            }
        }
        if self.supports("select bookId,targumBookId,position from default_targum") {
            let mut st = self.c.prepare(
                "select targumBookId,coalesce(position,99) from default_targum where bookId=?",
            )?;
            for r in st.query_map([bid], |r| Ok((r.get(0)?, r.get::<_, i64>(1)?)))? {
                let (k, v) = r?;
                defaults.entry(k).or_insert(10_000 + v);
            }
        }
        let mut groups = BTreeMap::<i64, Commentary>::new();
        let mut total = 0;
        for row in self.linked_rows(bid, ids, &types)? {
            let g = groups.entry(row.bid).or_default();
            if g.name.is_empty() {
                g.name = row.title;
                g.collective = row.collective;
            }
            let mut lines = vec![(row.index, row.id)];
            if let Some(end) = row.end {
                lines.extend(self.following(row.bid, row.index, end)?)
            }
            for line in lines {
                let src = g.entries.entry(line).or_default();
                // A link that Otzaria hides is only a loose association with
                // the page. Keep the text, but never tie it to a line.
                if !row.weak {
                    src.insert(row.src);
                }
                total += 1;
            }
            if total > 60000 {
                return Err("יותר מדי קישורים. פתח טווח קצר יותר".into());
            }
        }
        let mut sorted = groups.into_iter().collect::<Vec<_>>();
        sorted.sort_by_key(|(id, g)| {
            (
                defaults.get(id).copied().unwrap_or(i64::MAX),
                g.name.clone(),
            )
        });
        let books:Vec<_>=sorted.into_iter().map(|(id,g)|{
 let entries=g.entries.into_iter().map(|((_,key),src)|json!({"id":key,"src":src})).collect::<Vec<_>>();
 json!({"id":id,"title":g.name,"collective":g.collective,"preferred":defaults.contains_key(&id),"entries":entries})
 }).collect();
        Ok(json!({"groups":books}))
    }
    pub fn texts(&self, bid: i64, ids: &[i64]) -> Result<Value> {
        self.permitted(bid)?;
        self.fill(bid)?;
        let table = if self.split { "line_content" } else { "line" };
        let href = if self.supports("select heRef from line") {
            "l.heRef"
        } else {
            "NULL"
        };
        let (mut keys, mut labels, mut lines, mut marks, mut openings) =
            (vec![], vec![], vec![], vec![], vec![]);
        let mut total = 0;
        let mut decoder = zstd::bulk::Decompressor::with_dictionary(&self.dict)?;
        for chunk in ids.chunks(350) {
            let sql=format!("select l.id,{href},cast(c.content as blob) from line l join {table} c on c.id=l.id where l.bookId=? and l.id in ({}) order by l.lineIndex",params(chunk.len()));
            let mut st = self.c.prepare(&sql)?;
            let mut rows = st.query(rusqlite::params_from_iter(
                std::iter::once(&bid).chain(chunk),
            ))?;
            while let Some(r) = rows.next()? {
                let Some(raw) = r.get::<_, Option<Vec<u8>>>(2)? else {
                    continue;
                };
                let bytes = if raw.starts_with(&[40, 181, 47, 253]) {
                    decoder.decompress(&raw, 4 << 20)?
                } else {
                    raw
                };
                total += bytes.len();
                if total > 8 << 20 {
                    return Err("הפירוש ארוך מדי. בחר קטע קצר יותר".into());
                }
                let html = std::str::from_utf8(&bytes)?;
                let (text, m) = crate::anchors::decode(html);
                if !text.is_empty() {
                    openings.push(crate::anchors::bold_opening(html));
                    keys.push(r.get::<_, i64>(0)?);
                    labels.push(r.get::<_, Option<String>>(1)?);
                    lines.push(text);
                    marks.push(m)
                }
            }
        }
        self.add_notes(&keys, &mut marks)?;
        self.annotate(bid, &keys, &lines, &mut marks)?;
        let out = (keys.iter().zip(labels).zip(lines).zip(marks).zip(openings))
            .map(|((((id, label), text), m), opening)| json!({"id":id,"label":label,"text":text,"markers":m,"opening":opening}))
            .collect::<Vec<_>>();
        let (credit, locked) = self.credit(bid);
        Ok(json!({"items":out,"credit":credit,"locked":locked}))
    }
}
pub(crate) fn params(n: usize) -> String {
    vec!["?"; n].join(",")
}

impl Library {
    fn ref_tree(&self, b: &Book, id: i64) -> Result<Vec<Value>> {
        if !self.supports("select heRef from line") {
            return Ok(vec![]);
        }
        let mut st = self.c.prepare(
            "select heRef from line where bookId=? and heRef is not null order by lineIndex",
        )?;
        let mut rows = st.query([id])?;
        let prefix = norm(&b.title) + " ";
        let mut seen = BTreeSet::new();
        let mut out = vec![];
        while let Some(row) = rows.next()? {
            let text = norm(&row.get::<_, String>(0)?);
            let Some(rest) = text.strip_prefix(&prefix) else {
                continue;
            };
            let rest = if b.kind == 'B' {
                rest.find([':', '.']).map(|p| &rest[..=p]).unwrap_or(rest)
            } else {
                rest
            };
            let Some((n, second)) = address(b.kind, rest) else {
                continue;
            };
            let side = if b.kind == 'B' {
                if second == Some(2) {
                    ":"
                } else {
                    "."
                }
            } else {
                ""
            };
            if seen.insert((n, side)) {
                let unit = match b.kind {
                    'B' => "דף",
                    'S' | 'U' => "סימן",
                    _ => "פרק",
                };
                out.push(json!([
                    format!("{unit} {}{side}", display(n)),
                    format!("{} {n}{side}", b.title)
                ]))
            }
        }
        Ok(out)
    }
    pub fn contents(&self, b: &Book) -> Result<Vec<Value>> {
        let Some(id) = b.id else { return Ok(vec![]) };
        if let Some((_, chapters)) = self
            .combined_tur
            .as_ref()
            .filter(|(k, _)| id == *k && b.kind == 'U')
        {
            return Ok(chapters
                .keys()
                .filter(|(part, _)| *part == b.title)
                .map(|(_, n)| {
                    json!([
                        format!("סימן {}", display(*n)),
                        format!("{} {}", b.title, n)
                    ])
                })
                .collect());
        }
        if !self.toc {
            return self.ref_tree(b, id);
        }
        let mut st=self.c.prepare("select t.text from tocEntry e join tocText t on t.id=e.textId join line l on l.id=e.lineId where e.bookId=? order by l.lineIndex")?;
        let mut rows = st.query([id])?;
        let mut seen = BTreeSet::new();
        let mut out = vec![];
        let prefix = match b.kind {
            'S' | 'U' => "סימנ ",
            'B' => "דפ ",
            _ => "פרק ",
        };
        while let Some(row) = rows.next()? {
            let title = clean(&row.get::<_, String>(0)?);
            let text = norm(&title);
            let Some(rest) = text.strip_prefix(prefix) else {
                continue;
            };
            let word = rest.split_whitespace().next().unwrap_or_default();
            let Some(n) = num(word.trim_end_matches([':', '.', '-'])) else {
                continue;
            };
            let side = if b.kind == 'B' {
                if word.ends_with(':') || matches!(rest.split_whitespace().nth(1), Some("עב" | "ב"))
                {
                    ":"
                } else {
                    "."
                }
            } else {
                ""
            };
            if seen.insert((n, side)) {
                out.push(json!([title, format!("{} {}{}", b.title, n, side)]))
            }
        }
        if out.is_empty() {
            return self.ref_tree(b, id);
        }
        Ok(out)
    }

    // Prefer a part-qualified title. A bare name is only useful when it is
    // unambiguous and belongs to this section.
    fn find_commentary(&self, d: &crate::direct::Direct) -> Result<(i64, String)> {
        let part = norm(&d.section);
        let mut matches = vec![];
        let mut keys = vec![];
        for name in &d.names {
            let name = norm(name);
            for suffix in [
                "על שולחן ערוך",
                "על שלחן ערוך",
                "על שוע",
                "שולחן ערוך",
                "על",
                "",
            ] {
                keys.push(norm(&format!("{name} {suffix} {part}")));
            }
        }
        let mut st = self
            .c
            .prepare("select id,title from book where title is not null")?;
        let mut rows = st.query([])?;
        while let Some(row) = rows.next()? {
            let title: String = row.get(1)?;
            let t = norm(&title);
            let score = if keys.contains(&t) {
                2
            } else if d.names.iter().any(|n| norm(n) == t)
                && match d.names[0] {
                    "משנ״ב" | "מג״א" | "שעה״צ" | "שע״ת" => part == "אורח חיימ",
                    "ב״ש" | "ח״מ" => part == "אבנ העזר",
                    "סמ״ע" | "קצוה״ח" => part == "חושנ משפט",
                    _ => false,
                }
            {
                1
            } else {
                continue;
            };
            matches.push((score, row.get::<_, i64>(0)?, title));
        }
        matches.sort_by_key(|m| std::cmp::Reverse(m.0));
        let Some((score, id, title)) = matches.first() else {
            return Err(
                format!("לא נמצאה מהדורה מזוהה של {} בחלק {}", d.names[0], d.section).into(),
            );
        };
        if matches.get(1).is_some_and(|m| m.0 == *score) {
            return Err("נמצאו כמה מהדורות מתאימות. לא נבחרה מהדורה אוטומטית".into());
        }
        Ok((*id, title.clone()))
    }

    /// Headings such as "סעיף קטן כג" inside one siman. This is the book's own
    /// numbering, so nothing has to be inferred from line order. A number
    /// that appears twice has no span.
    fn numbered(&self, id: i64, lo: i64, hi: i64) -> Result<BTreeMap<u32, Option<(i64, i64)>>> {
        let toc = self.toc_of(id)?;
        let mut out = BTreeMap::new();
        for (k, e) in toc.iter().enumerate() {
            if e.idx < lo || e.idx >= hi {
                continue;
            }
            let t = norm(&e.text);
            let found = ["סעיפ קטנ ", "סק "]
                .iter()
                .find_map(|p| t.strip_prefix(p))
                .and_then(|r| num(r.split([' ', ':', '.']).next()?));
            if let Some(n) = found {
                let end = toc[k + 1..]
                    .iter()
                    .find(|x| x.idx > e.idx)
                    .map_or(i64::MAX, |x| x.idx);
                out.entry(n)
                    .and_modify(|v| *v = None)
                    .or_insert(Some((e.idx, end.min(hi))));
            }
        }
        Ok(out)
    }
    /// The lines of one numbered span, without the heading itself.
    fn under(&self, id: i64, from: i64, to: i64) -> Result<Vec<i64>> {
        let toc = self.toc_of(id)?;
        let heading = toc
            .iter()
            .filter(|e| e.idx == from)
            .map(|e| norm(&e.text))
            .collect::<Vec<_>>();
        let mut st = self.c.prepare("select id from line where bookId=? and lineIndex>=? and lineIndex<? order by lineIndex limit 400")?;
        let ids = st
            .query_map((id, from, to), |r| r.get(0))?
            .collect::<rusqlite::Result<Vec<i64>>>()?;
        let items = self.texts(id, &ids)?;
        Ok(items["items"]
            .as_array()
            .into_iter()
            .flatten()
            .filter(|i| !heading.contains(&norm(i["text"].as_str().unwrap_or(""))))
            .filter_map(|i| i["id"].as_i64())
            .collect())
    }
    /// Comments by the number their marker carries in the base text, as
    /// (line index, line id, last line index).
    fn marked(&self, id: i64, base: &[i64]) -> Result<Marks> {
        let mut found = Marks::new();
        if !self.supports("select linkId,side,charStart,label from link_anchor") {
            return Ok(found);
        }
        for chunk in base.chunks(350) {
            for (side, a, b) in [
                (0, "sourceLineId", "targetLineId"),
                (1, "targetLineId", "sourceLineId"),
            ] {
                let mut st = self.c.prepare(&format!("select a.label,t.lineIndex,t.id,{} from link l join link_anchor a on a.linkId=l.id and a.side={side} join line t on t.id=l.{b} where t.bookId=? and l.{a} in ({})",self.range_end(1-side),params(chunk.len())))?;
                let mut rows = st.query(rusqlite::params_from_iter(
                    std::iter::once(&id).chain(chunk),
                ))?;
                while let Some(r) = rows.next()? {
                    let label: Option<String> = r.get(0)?;
                    if let Some(n) = label.and_then(|s| num(&norm(&s))) {
                        found
                            .entry(n)
                            .or_default()
                            .insert((r.get(1)?, r.get(2)?, r.get(3)?));
                    }
                }
            }
        }
        Ok(found)
    }
    fn one_mark(&self, id: i64, marks: &Marks, n: u32) -> Result<Option<Vec<i64>>> {
        let Some(found) = marks.get(&n) else {
            return Ok(None);
        };
        let starts = found.iter().map(|f| f.1).collect::<BTreeSet<_>>();
        if starts.len() != 1 {
            return Ok(None);
        }
        let (index, line, _) = *found.first().unwrap();
        let mut out = vec![line];
        if let Some(end) = found.iter().filter_map(|f| f.2).max() {
            out.extend(self.following(id, index, end)?.into_iter().map(|l| l.1))
        }
        Ok(Some(out))
    }

    pub fn direct(&self, d: &crate::direct::Direct, base_ids: &[i64]) -> Result<Value> {
        let (id, title) = self.find_commentary(d)?;
        let sim = d.base.a;
        let span = self.bounds(&d.base, id)?;
        let (lo, hi) = span.unwrap_or((i64::MIN, i64::MAX));
        let headings = self.numbered(id, lo, hi)?;
        let headed = !headings.is_empty();
        let mut local = vec![];
        let mut paired = BTreeMap::<u32, Vec<i64>>::new();
        let title_norm = norm(&title);
        let aliases = d.names.iter().map(|s| norm(s)).collect::<Vec<_>>();
        // The numbers in a stored reference, after the name of the book.
        let numbers = |raw: &str| {
            let raw = norm(raw).replace([':', '.'], " ");
            std::iter::once(&title_norm)
                .chain(aliases.iter())
                .find_map(|a| raw.strip_prefix(a).and_then(|r| r.strip_prefix(' ')))?
                .split_whitespace()
                .filter(|v| !matches!(*v, "סימנ" | "סי" | "סעיפ" | "קטנ" | "סק" | "אות" | "פסקה"))
                .map(num)
                .collect::<Option<Vec<_>>>()
        };
        if !headed && self.supports("select heRef from line") {
            let mut st=self.c.prepare("select id,heRef from line where bookId=? and lineIndex>=? and lineIndex<? and heRef is not null order by lineIndex")?;
            let mut rows = st.query((id, lo, hi))?;
            while let Some(row) = rows.next()? {
                let Some(nums) = numbers(&row.get::<_, String>(1)?) else {
                    continue;
                };
                if nums.first() != Some(&sim) {
                    continue;
                }
                let lid: i64 = row.get(0)?;
                match nums.as_slice() {
                    [_, n] => paired.entry(*n).or_default().push(lid),
                    [_, seif, pos] => local.push((*seif, *pos, lid)),
                    _ => (),
                }
            }
        }
        // The letter printed in the base text settles what the numbers mean.
        let marks = if headed || !paired.is_empty() {
            Marks::new()
        } else {
            self.marked(id, base_ids)?
        };
        let pairs = !paired.is_empty();
        let mut known = if headed {
            headings.keys().copied().collect::<BTreeSet<_>>()
        } else if pairs {
            paired.keys().copied().collect()
        } else {
            marks.keys().copied().collect()
        };
        if known.is_empty() {
            // Local numbering restarts in every seif. Count each start once.
            let mut order = local.iter().map(|l| (l.0, l.1)).collect::<Vec<_>>();
            order.dedup();
            known.extend(1..=order.len() as u32);
        }
        let n = match d.n {
            FIRST => *known.first().unwrap_or(&1),
            LAST => *known.last().unwrap_or(&1),
            n => n,
        };
        let mut explicit = match headings.get(&n) {
            Some(Some((from, to))) => self.under(id, *from, *to)?,
            Some(None) => return Err("המספר מופיע יותר מפעם אחת בסימן".into()),
            None => paired.remove(&n).unwrap_or_default(),
        };
        let mut marked = false;
        if explicit.is_empty() && !headed && !pairs {
            if let Some(first) = self.one_mark(id, &marks, n)? {
                let block = local
                    .iter()
                    .filter(|l| l.0 == n)
                    .map(|l| l.2)
                    .collect::<Vec<_>>();
                explicit = if block.contains(&first[0]) {
                    block
                } else {
                    first
                };
                marked = true;
            }
        }
        let has_local = !local.is_empty();
        let mut inferred = false;
        let mut seif = None;
        if explicit.is_empty() && !local.is_empty() && !pairs {
            // Only use an ordinal when the local numbering starts at 1 for each
            // seif and is consecutive. Never count duplicate lines as another note.
            let mut groups: Vec<(u32, u32, Vec<i64>)> = vec![];
            for (s, n, id) in local {
                if let Some(g) = groups.last_mut() {
                    if s == g.0 && n == g.1 {
                        g.2.push(id);
                        continue;
                    }
                    if s < g.0 || n != if s == g.0 { g.1 + 1 } else { 1 } {
                        return Err("המספור המקומי אינו רציף. לא ניתן לזהות ס״ק בביטחון".into());
                    }
                } else if n != 1 {
                    return Err("תחילת המספור חסרה".into());
                }
                groups.push((s, n, vec![id]))
            }
            if let Some((s, _, lines)) = groups.get(n as usize - 1) {
                explicit = lines.clone();
                inferred = true;
                seif = Some(*s)
            }
        }
        if explicit.is_empty() && !pairs && !has_local && self.index {
            let mut st=self.c.prepare("select l.id from line_ref r join line l on r.bookId=l.bookId and r.lineIndex=l.lineIndex where r.bookId=? and r.refKeyHash=? and l.lineIndex>=? and l.lineIndex<? order by l.lineIndex")?;
            let rows = st.query_map(
                (id, key(&format!("{} {}", heb(sim), heb(n))), lo, hi),
                |r| r.get::<_, i64>(0),
            )?;
            explicit = rows.collect::<rusqlite::Result<_>>()?;
        }
        if explicit.is_empty() {
            return Err(
                format!("לא נמצא {}. אפשר לפתוח את הסימן בלי שם המפרש.", d.named(n)).into(),
            );
        }
        let mut items = self.texts(id, &explicit)?;
        if items["items"].as_array().map(Vec::len) != Some(explicit.len()) {
            return Err("תוכן הפירוש חסר במאגר".into());
        }
        // A numbered opening marker can corroborate or contradict an ordinal.
        if inferred {
            let text = items["items"][0]["text"]
                .as_str()
                .unwrap_or_default()
                .trim_start();
            if let Some(t) = text
                .strip_prefix('(')
                .and_then(|s| s.split_once(')'))
                .map(|v| v.0)
            {
                if let Some(marker) = num(&norm(t)) {
                    if marker != n {
                        return Err("המספר שבתחילת הפירוש סותר את הספירה לפי השורות".into());
                    }
                }
            }
        }
        let mut linked = BTreeSet::new();
        let mut per_item = HashMap::<i64, Vec<i64>>::new();
        let mut method = "אין קישור מאומת לסעיף";
        if let Ok(data) = self.links(id, &explicit) {
            for g in data["groups"].as_array().into_iter().flatten() {
                if g["id"].as_i64() != d.base.book.id {
                    continue;
                }
                for e in g["entries"].as_array().into_iter().flatten() {
                    if let Some(i) = e["id"].as_i64().filter(|n| base_ids.contains(n)) {
                        linked.insert(i);
                        for key in e["src"]
                            .as_array()
                            .into_iter()
                            .flatten()
                            .filter_map(Value::as_i64)
                        {
                            per_item.entry(key).or_default().push(i);
                        }
                    }
                }
            }
            if !linked.is_empty() {
                method = "קישור מהמאגר"
            }
        }
        if let Some(s) = seif {
            let mut ids = vec![];
            let mut hit = d.base.clone();
            hit.b = Some(s);
            if self.read(&hit, &mut ids, &mut vec![]).is_ok() {
                ids.retain(|n| base_ids.contains(n));
                if !ids.is_empty() && !linked.is_empty() && !ids.iter().any(|n| linked.contains(n))
                {
                    return Err("קישור הפירוש סותר את מספור הסעיפים במאגר".into());
                }
                if !ids.is_empty() && linked.is_empty() {
                    linked.extend(ids);
                    method = "לפי הסעיף במראה המקום"
                }
            }
        }
        // Section-level evidence is not an item-level link.
        for item in items["items"].as_array_mut().into_iter().flatten() {
            let refs = item["id"].as_i64().and_then(|key| per_item.get(&key));
            item["src"] = refs.map_or_else(|| json!([]), |ids| json!(ids));
        }
        // Past the last number, go on to the next siman the commentary has.
        let across = |forward: bool| -> Option<u32> {
            let (sign, order, from) = if forward {
                (">=", "", hi)
            } else {
                ("<", "desc", lo)
            };
            if span.is_none() {
                return if forward {
                    Some(sim + 1)
                } else {
                    sim.checked_sub(1)
                }
                .filter(|n| *n > 0);
            }
            if from == i64::MAX {
                return None;
            }
            let raw: String = self
                .c
                .query_row(
                    &format!("select heRef from line where bookId=? and lineIndex{sign}? and heRef is not null order by lineIndex {order} limit 1"),
                    [id, from],
                    |r| r.get(0),
                )
                .ok()?;
            numbers(&raw)?.first().copied()
        };
        let next = match known.range(n + 1..).next() {
            Some(n) => d.query(sim, *n),
            None if known.is_empty() => d.query(sim, n + 1),
            None => across(true).map_or(String::new(), |s| d.query(s, FIRST)),
        };
        let prev = match known.range(..n).next_back() {
            Some(n) => d.query(sim, *n),
            None if known.is_empty() && n > 1 => d.query(sim, n - 1),
            None => across(false).map_or(String::new(), |s| d.query(s, LAST)),
        };
        Ok(
            json!({"bid":id,"title":title,"label":d.named(n),"items":items["items"],"credit":items["credit"],"locked":items["locked"],"linked":linked,"method":method,"numbering":if headed {"heading"} else if marked {"marker"} else {"reference"},"inferred":inferred,"n":n,"q":d.query(sim, n),"prev":prev,"next":next}),
        )
    }
}

impl Library {
    // Supplement actual line links with chapter-level records only when
    // both part and chapter can be established independently of the links.
    pub fn tur_groups(&self, b: &Book, n: u32, ids: &[i64], only: Option<&str>) -> Result<Value> {
        let mut data = self
            .links(b.id.ok_or("חסר מזהה ספר הטור")?, ids)
            .unwrap_or_else(|e| json!({"groups":[],"warning":format!("קישורי השורות לא זמינים. מוצגים פירושים לפי סימן בלבד. {e}")}));
        let groups = data["groups"].as_array_mut().unwrap();
        for (id, title) in &self.tur_titles {
            let id = *id;
            let Some((name, split)) = crate::tur::title_match(title, b) else {
                continue;
            };
            if only.is_some_and(|x| x != name) {
                continue;
            }
            let existing = groups.iter().position(|g| g["id"] == id);
            if let Some(i) = existing {
                groups[i]["turName"] = json!(name);
            }
            let key = (
                id,
                if split {
                    b.title.clone()
                } else {
                    String::new()
                },
            );
            if !self.tur_cache.borrow().contains_key(&key) {
                let map = crate::tur::chapter_index(
                    &self.c,
                    id,
                    &self.books,
                    self.toc,
                    &norm(title),
                    split.then_some(b.title.as_str()),
                )?;
                self.tur_cache.borrow_mut().insert(key.clone(), map);
            }
            let Some(&(lo, hi)) = self.tur_cache.borrow()[&key].get(&(b.title.clone(), n)) else {
                continue;
            };
            let mut st=self.c.prepare("select id from line where bookId=? and lineIndex>=? and lineIndex<? order by lineIndex limit 2001")?;
            let mut entries = vec![];
            for lid in st.query_map((id, lo, hi), |r| r.get::<_, i64>(0))? {
                let lid = lid?;
                let src = existing
                    .and_then(|i| {
                        groups[i]["entries"]
                            .as_array()?
                            .iter()
                            .find(|e| e["id"] == lid)
                    })
                    .map(|e| e["src"].clone())
                    .unwrap_or(json!([]));
                entries.push(json!({"id":lid,"src":src}));
            }
            if entries.is_empty() || entries.len() > 2000 {
                continue;
            }
            let group =
                json!({"id":id,"title":title,"turName":name,"chapter":true,"entries":entries});
            if let Some(i) = existing {
                groups[i] = group
            } else {
                groups.push(group)
            }
        }
        Ok(data)
    }
    pub fn tur_direct(
        &self,
        b: &Book,
        n: u32,
        ids: &[i64],
        name: &str,
        label: &str,
    ) -> Result<Value> {
        let data = self.tur_groups(b, n, ids, Some(name))?;
        let mut matches = data["groups"]
            .as_array()
            .unwrap()
            .iter()
            .filter(|g| {
                g["turName"] == name
                    || crate::tur::commentator(&norm(g["collective"].as_str().unwrap_or("")))
                        == Some(name)
            })
            .collect::<Vec<_>>();
        matches.sort_by_key(|g| {
            (
                !g["chapter"].as_bool().unwrap_or(false),
                !g["preferred"].as_bool().unwrap_or(false),
            )
        });
        let g = matches
            .first()
            .ok_or_else(|| format!("לא נמצא {label} לפי הסימן או קישורי הטור במאגר"))?;
        let bid = g["id"].as_i64().unwrap();
        let entries = g["entries"].as_array().unwrap();
        let keys = entries
            .iter()
            .filter_map(|e| e["id"].as_i64())
            .collect::<Vec<_>>();
        let linked = entries
            .iter()
            .flat_map(|e| e["src"].as_array().unwrap())
            .filter_map(Value::as_i64)
            .collect::<std::collections::BTreeSet<_>>();
        let mut items = self.texts(bid, &keys)?;
        let links: HashMap<_, _> = entries
            .iter()
            .filter_map(|entry| Some((entry["id"].as_i64()?, &entry["src"])))
            .collect();
        for item in items["items"].as_array_mut().into_iter().flatten() {
            item["src"] = item["id"]
                .as_i64()
                .and_then(|key| links.get(&key).copied())
                .cloned()
                .unwrap_or_else(|| json!([]));
        }
        if items["items"].as_array().unwrap().is_empty() {
            return Err("אין תוכן לפירוש המבוקש".into());
        }
        let method = if g["chapter"] == true {
            "לפי חלק וסימן"
        } else {
            "קטעים מקושרים בלבד"
        };
        Ok(
            json!({"tur":true,"title":g["title"],"label":label,"bid":bid,"items":items["items"],"credit":items["credit"],"locked":items["locked"],"method":method,"linked":linked}),
        )
    }
}
