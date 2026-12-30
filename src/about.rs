// What stands around a source: who wrote the book, where it is on the shelf,
// the lines next to a result, a heading by its words, and the weekly portion.
use crate::db::{Library, Result};
use crate::parser::norm;
use serde_json::{json, Value};
use std::collections::HashMap;

/// Letters alone, as names are compared: without quotes, points and brackets.
fn bare(s: &str) -> String {
    norm(s).replace(['.', ':', ';', '-', '–'], " ")
}
impl Library {
    fn line_index(&self, bid: i64, lid: i64) -> Result<i64> {
        self.fill(bid)?;
        Ok(self.c.query_row(
            "select lineIndex from line where id=? and bookId=?",
            [lid, bid],
            |r| r.get(0),
        )?)
    }
    /// A few lines before a line and after it.
    pub fn around(&self, bid: i64, lid: i64, more: i64) -> Result<Value> {
        self.permitted(bid)?;
        let line = self.line_index(bid, lid)?;
        let more = more.clamp(0, 12);
        let mut st = self.c.prepare(
            "select id from line where bookId=? and lineIndex between ? and ? order by lineIndex",
        )?;
        let ids = st
            .query_map([bid, line - more, line + more], |r| r.get(0))?
            .collect::<rusqlite::Result<Vec<i64>>>()?;
        let mut v = self.texts(bid, &ids)?;
        v["title"] = json!(self.title(bid));
        v["q"] = json!(self.key(bid, self.title(bid).unwrap_or_default(), line));
        Ok(v)
    }
    /// The way to a line: the shelves, the book and the headings above it.
    pub fn trail(&self, bid: i64, lid: i64) -> Result<Value> {
        let line = self.line_index(bid, lid)?;
        let title = self.title(bid).ok_or("הספר אינו במאגר")?;
        let mut cats = vec![];
        let mut up: Option<i64> =
            self.c
                .query_row("select categoryId from book where id=?", [bid], |r| {
                    r.get(0)
                })?;
        // The depth is bounded in case the shelves lead round in a circle.
        while let Some(id) = up.filter(|_| cats.len() < 20) {
            let (name, parent): (String, Option<i64>) = self.c.query_row(
                "select title,parentId from category where id=?",
                [id],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )?;
            cats.insert(0, json!([id, name, parent]));
            up = parent;
        }
        let mut above: Option<i64> = None;
        let mut heads = vec![];
        for e in self.headings_over(bid, line)? {
            if norm(e.text()) != norm(title) && !e.text().trim().is_empty() {
                heads.push(json!([
                    e.id(),
                    e.text(),
                    self.key(bid, title, e.idx),
                    above
                ]));
            }
            // Headings directly under the title are listed without a parent.
            above = (norm(e.text()) != norm(title)).then_some(e.id());
        }
        Ok(json!({"cats":cats,"book":[bid,title],"heads":heads}))
    }
    /// Headings of one book by some of their words.
    pub fn find_heading(&self, bid: i64, q: &str) -> Result<Value> {
        self.permitted(bid)?;
        let title = self.title(bid).ok_or("הספר אינו במאגר")?;
        let want = bare(q);
        let want = want.split_whitespace().collect::<Vec<_>>();
        if want.is_empty() {
            return Ok(json!({"rows":[],"more":false}));
        }
        // A number is a word of its own: קי is not a part of קיא.
        let number = |w: &str| crate::parser::num(w).is_some_and(|n| crate::parser::heb(n) == w);
        let hit = |text: &str, over: &str| {
            let (text, over) = (bare(text), bare(over));
            let has = |s: &str, w: &str| {
                if number(w) {
                    s.split_whitespace().any(|x| x == w)
                } else {
                    s.contains(w)
                }
            };
            want.iter().any(|w| has(&text, w))
                && want.iter().all(|w| has(&text, w) || has(&over, w))
        };
        let mut rows: Vec<(i64, String, String)> = vec![];
        let mut chain: Vec<(i64, String)> = vec![];
        for e in self.toc_of(bid)?.iter() {
            while chain.last().is_some_and(|k| k.0 >= e.level()) {
                chain.pop();
            }
            let over = chain
                .iter()
                .map(|k| k.1.as_str())
                .filter(|t| norm(t) != norm(title))
                .collect::<Vec<_>>()
                .join(" › ");
            if norm(e.text()) != norm(title) && hit(e.text(), &over) {
                rows.push((e.idx, e.text().to_string(), over))
            }
            chain.push((e.level(), e.text().to_string()));
        }
        // Other divisions of the same book, as the names of the halachot.
        if let Ok(mut st) = self.c.prepare(
            "select l.lineIndex,t.text,coalesce(s.heTitle,'') from alt_toc_structure s
             join alt_toc_entry e on e.structureId=s.id join tocText t on t.id=e.textId
             join line l on l.id=e.lineId where s.bookId=? order by l.lineIndex",
        ) {
            let list = st.query_map([bid], |r| {
                Ok((
                    r.get::<_, i64>(0)?,
                    r.get::<_, String>(1)?,
                    r.get::<_, String>(2)?,
                ))
            })?;
            for r in list {
                let (line, text, kind) = r?;
                let text = crate::db::clean(&text);
                if hit(&text, "") && !rows.iter().any(|x| x.0 == line && x.1 == text) {
                    rows.push((line, text, kind))
                }
            }
        }
        rows.sort_by_key(|r| r.0);
        let more = rows.len() > 200;
        let rows = rows
            .iter()
            .take(200)
            .map(|(line, text, over)| json!([text, over, self.key(bid, title, *line)]))
            .collect::<Vec<_>>();
        Ok(json!({"rows":rows,"more":more}))
    }
    fn names_of(&self, sql: &str, bid: i64) -> Vec<String> {
        self.c
            .prepare(sql)
            .and_then(|mut st| {
                st.query_map([bid], |r| r.get::<_, String>(0))?
                    .collect::<rusqlite::Result<Vec<_>>>()
            })
            .unwrap_or_default()
    }
    /// What the library tells of a book, and of the other books of its author.
    pub fn about(&self, bid: i64) -> Result<Value> {
        let title = self.title(bid).ok_or("הספר אינו במאגר")?;
        let text: Option<String> = ["heDesc", "heShortDesc"].iter().find_map(|k| {
            self.c
                .query_row(&format!("select {k} from book where id=?"), [bid], |r| {
                    r.get::<_, Option<String>>(0)
                })
                .ok()
                .flatten()
                .map(|s| crate::db::clean(&s))
                .filter(|s| !s.trim().is_empty())
        });
        let mut authors = vec![];
        if let Ok(mut st) = self.c.prepare(
            "select a.id,a.name,(select count(*) from book_author c where c.authorId=a.id)
             from book_author b join author a on a.id=b.authorId where b.bookId=? order by a.name",
        ) {
            for r in st.query_map([bid], |r| {
                Ok(json!([
                    r.get::<_, i64>(0)?,
                    r.get::<_, String>(1)?,
                    r.get::<_, i64>(2)?
                ]))
            })? {
                authors.push(r?)
            }
        }
        let age = self.names_of("select g.name from book_generation b join generation g on g.id=b.generationId where b.bookId=?", bid);
        let place = self.names_of("select p.name from book_pub_place b join pub_place p on p.id=b.pubPlaceId where b.bookId=?", bid);
        let date = self.names_of("select p.date from book_pub_date b join pub_date p on p.id=b.pubDateId where b.bookId=?", bid);
        Ok(
            json!({"title":title,"text":text,"authors":authors,"age":age,"place":place,"date":date,"credit":self.credit(bid).0}),
        )
    }
    /// The books of one author, in the order of their names.
    pub fn author(&self, id: i64) -> Result<Value> {
        let name: String = self
            .c
            .query_row("select name from author where id=?", [id], |r| r.get(0))?;
        let mut st = self.c.prepare(
            "select k.id,k.title from book_author b join book k on k.id=b.bookId where b.authorId=? order by k.title",
        )?;
        let books = st
            .query_map([id], |r| {
                Ok(json!([r.get::<_, i64>(0)?, r.get::<_, String>(1)?]))
            })?
            .collect::<rusqlite::Result<Vec<_>>>()?;
        Ok(json!({"id":id,"name":name,"books":books}))
    }
    /// Authors by some words of their names.
    pub fn authors(&self, q: &str) -> Result<Value> {
        let want = bare(q);
        let want = want.split_whitespace().collect::<Vec<_>>();
        if want.iter().map(|w| w.chars().count()).sum::<usize>() < 2 {
            return Ok(json!({"authors":[]}));
        }
        let Ok(mut st) = self.c.prepare(
            "select a.id,a.name,count(*) n from author a join book_author b on b.authorId=a.id group by a.id order by n desc,a.name",
        ) else {
            return Ok(json!({"authors":[]}));
        };
        let mut out = vec![];
        for r in st.query_map([], |r| {
            Ok((
                r.get::<_, i64>(0)?,
                r.get::<_, String>(1)?,
                r.get::<_, i64>(2)?,
            ))
        })? {
            let (id, name, n) = r?;
            let plain = bare(&name);
            // Each word opens a word of the name, with or without ה or ר.
            let fits = |w: &&str| {
                plain.split_whitespace().any(|x| {
                    x.starts_with(*w) || x.strip_prefix('ה').is_some_and(|x| x.starts_with(*w))
                })
            };
            if want.iter().all(fits) {
                out.push(json!([id, name, n]));
                if out.len() == 20 {
                    break;
                }
            }
        }
        Ok(json!({"authors":out}))
    }
    /// One aliyah of a weekly portion, each verse with its Targum. The seventh
    /// ends where the next portion begins.
    pub fn aliyah(&self, portion: &str, which: usize) -> Result<Value> {
        let missing = "אין במאגר הנבחר חלוקה לפרשות ולעליות";
        let mut st = self.c.prepare(
            "select b.id,b.title,e.id,l.lineIndex from alt_toc_structure s join book b on b.id=s.bookId
             join alt_toc_entry e on e.structureId=s.id join tocText t on t.id=e.textId
             join line l on l.id=e.lineId
             where b.title in ('בראשית','שמות','ויקרא','במדבר','דברים') and s.key='Parasha' and e.level=0 and t.text=?",
        ).map_err(|_| missing)?;
        let (bid, title, entry, start): (i64, String, i64, i64) = st
            .query_row([portion], |r| {
                Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?))
            })
            .map_err(|_| missing)?;
        // All the beginnings of this book, of portions and of their parts.
        let mut st = self.c.prepare(
            "select e.level,l.lineIndex,coalesce(e.parentId,0) from alt_toc_structure s join alt_toc_entry e on e.structureId=s.id
             join line l on l.id=e.lineId where s.bookId=? and s.key='Parasha' order by l.lineIndex,e.level",
        )?;
        let marks = st
            .query_map([bid], |r| {
                Ok((
                    r.get::<_, i64>(0)?,
                    r.get::<_, i64>(1)?,
                    r.get::<_, i64>(2)?,
                ))
            })?
            .collect::<rusqlite::Result<Vec<_>>>()?;
        let end = marks
            .iter()
            .filter(|m| m.0 == 0 && m.1 > start)
            .map(|m| m.1)
            .min();
        let last: i64 = self.c.query_row(
            "select max(lineIndex)+1 from line where bookId=?",
            [bid],
            |r| r.get(0),
        )?;
        let end = end.unwrap_or(last);
        let parts = marks
            .iter()
            .filter(|m| m.0 == 1 && m.2 == entry)
            .map(|m| m.1)
            .collect::<Vec<_>>();
        if parts.is_empty() || which == 0 || which > parts.len() {
            return Err(missing.into());
        }
        let (lo, hi) = (parts[which - 1], parts.get(which).copied().unwrap_or(end));
        let (mut ids, mut marks) = (vec![], vec![]);
        let text = self.read_span(bid, lo, hi, &mut ids, &mut marks)?;
        let onkelos = format!("תרגום אונקלוס על {title}");
        let mut other = HashMap::new();
        if let Some((tid, _, _)) = self.shelf.titles.iter().find(|t| t.1 == onkelos) {
            self.scan(*tid, |_, href, text| {
                if let Some(r) = href {
                    other.insert(r, text);
                }
                true
            })?;
        }
        let mut st = self.c.prepare("select heRef from line where id=?")?;
        let mut verses = vec![];
        for (id, line) in ids.iter().zip(text) {
            // Headings of chapters have no reference of their own.
            let Some(href) = st.query_row([id], |r| r.get::<_, Option<String>>(0))? else {
                continue;
            };
            let targum = other.get(&format!("תרגום אונקלוס על {href}"));
            verses.push(json!({"id":id,"ref":href,"text":line,"targum":targum}));
        }
        Ok(
            json!({"title":title,"bid":bid,"parts":parts.len(),"q":self.key(bid,&title,lo),"verses":verses}),
        )
    }
}
