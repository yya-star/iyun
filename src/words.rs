// Word search across the whole library, through the index Otzaria keeps.
//
// The index is only ever read. It is opened without memory mapping and without
// taking its lock, so that Otzaria stays free to replace its files meanwhile.
// Books are matched by title, since the index numbers them in its own way.
use crate::db::{Library, Result};
use crate::shelf::{plain, Place};
use serde_json::{json, Value};
use std::{
    collections::HashMap,
    fs::File,
    io,
    ops::Range,
    path::{Path, PathBuf},
    rc::Rc,
    sync::Arc,
    time::SystemTime,
};
use tantivy::{
    collector::{Collector, SegmentCollector},
    columnar::Column,
    directory::{error::*, *},
    query::{BooleanQuery, Query, RegexPhraseQuery, RegexQuery},
    schema::Field,
    DocId, HasLen, ReloadPolicy, Score, Searcher, SegmentOrdinal, SegmentReader,
};

#[derive(Clone, Debug)]
struct ReadOnly(PathBuf);
#[derive(Debug)]
struct Part(File, usize);
impl HasLen for Part {
    fn len(&self) -> usize {
        self.1
    }
}
impl FileHandle for Part {
    fn read_bytes(&self, r: Range<usize>) -> io::Result<OwnedBytes> {
        let mut b = vec![0; r.len()];
        let mut n = 0;
        while n < b.len() {
            #[cfg(windows)]
            let k = std::os::windows::fs::FileExt::seek_read(
                &self.0,
                &mut b[n..],
                (r.start + n) as u64,
            )?;
            #[cfg(not(windows))]
            let k =
                std::os::unix::fs::FileExt::read_at(&self.0, &mut b[n..], (r.start + n) as u64)?;
            if k == 0 {
                return Err(io::ErrorKind::UnexpectedEof.into());
            }
            n += k
        }
        Ok(OwnedBytes::new(b))
    }
}
fn refused() -> io::Error {
    io::ErrorKind::PermissionDenied.into()
}
impl Directory for ReadOnly {
    fn get_file_handle(&self, p: &Path) -> std::result::Result<Arc<dyn FileHandle>, OpenReadError> {
        let wrap = |e: io::Error| {
            if e.kind() == io::ErrorKind::NotFound {
                OpenReadError::FileDoesNotExist(p.into())
            } else {
                OpenReadError::wrap_io_error(e, p.into())
            }
        };
        let f = File::open(self.0.join(p)).map_err(wrap)?;
        let len = f.metadata().map_err(wrap)?.len() as usize;
        Ok(Arc::new(Part(f, len)))
    }
    fn exists(&self, p: &Path) -> std::result::Result<bool, OpenReadError> {
        Ok(self.0.join(p).exists())
    }
    fn atomic_read(&self, p: &Path) -> std::result::Result<Vec<u8>, OpenReadError> {
        std::fs::read(self.0.join(p)).map_err(|e| {
            if e.kind() == io::ErrorKind::NotFound {
                OpenReadError::FileDoesNotExist(p.into())
            } else {
                OpenReadError::wrap_io_error(e, p.into())
            }
        })
    }
    fn delete(&self, p: &Path) -> std::result::Result<(), DeleteError> {
        Err(DeleteError::IoError {
            io_error: Arc::new(refused()),
            filepath: p.into(),
        })
    }
    fn open_write(&self, p: &Path) -> std::result::Result<WritePtr, OpenWriteError> {
        Err(OpenWriteError::wrap_io_error(refused(), p.into()))
    }
    fn atomic_write(&self, _: &Path, _: &[u8]) -> io::Result<()> {
        Err(refused())
    }
    fn sync_directory(&self) -> io::Result<()> {
        Ok(())
    }
    fn acquire_lock(&self, _: &Lock) -> std::result::Result<DirectoryLock, LockError> {
        Ok(DirectoryLock::from(Box::new(())))
    }
    fn watch(&self, _: WatchCallback) -> tantivy::Result<WatchHandle> {
        Ok(WatchHandle::empty())
    }
}

/// Letters which attach to the beginning of a word, in the order they join.
const PREFIXES: &[&str] = &[
    "ו", "ה", "ב", "ל", "מ", "ש", "כ", "ד", "וה", "וב", "ול", "ומ", "וש", "וכ", "וד", "שה", "שב",
    "של", "שמ", "שכ", "דה", "דב", "דל", "דמ", "דכ", "מה", "בה", "לה", "כה", "כש", "מש", "לכש",
    "כשה", "מהש", "ושה", "ושב", "ושל", "ושמ", "וכש", "ומה", "ובה", "ולה", "וכה", "ודה", "ודב",
    "ודל", "ודמ", "שבה", "שלה", "שמה", "דבה", "וכשה",
];
#[derive(Clone, Copy, Default, Debug)]
pub struct Loose {
    pub prefix: bool,
    pub spelling: bool,
}
struct Asked {
    word: String,
    start_only: bool,
}
/// A word without final letters, for comparison.
fn fold(w: &str) -> String {
    w.chars()
        .flat_map(char::to_lowercase)
        .map(|c| match c {
            'ך' => 'כ',
            'ם' => 'מ',
            'ן' => 'נ',
            'ף' => 'פ',
            'ץ' => 'צ',
            _ => c,
        })
        .collect()
}
impl Asked {
    /// The words of a query. A maqaf or a comma parts two words, as in a text.
    fn all(q: &str) -> Vec<Self> {
        let mut out = vec![];
        for w in q.split_whitespace() {
            let text = plain(w);
            for x in text.split(' ').filter(|x| !x.is_empty()) {
                out.push(Self {
                    word: fold(x),
                    start_only: false,
                })
            }
            if let (true, false, Some(l)) = (w.ends_with('*'), text.is_empty(), out.last_mut()) {
                l.start_only = true
            }
        }
        out
    }
    fn spelling(&self, loose: Loose) -> bool {
        loose.spelling && self.word.chars().count() > 2
    }
    fn same(&self, found: &str, loose: Loose) -> bool {
        if self.start_only {
            return found.starts_with(&self.word);
        }
        found == self.word || self.spelling(loose) && spelled(found, &self.word)
    }
    fn fits(&self, found: &str, loose: Loose) -> bool {
        self.same(found, loose)
            || loose.prefix
                && PREFIXES.iter().any(|p| {
                    found
                        .strip_prefix(p)
                        .is_some_and(|rest| self.same(rest, loose))
                })
    }
    /// The same rule for the index, where final letters and quotes are kept.
    fn pattern(&self, loose: Loose) -> String {
        let letters = self.word.chars().collect::<Vec<_>>();
        let spelling = self.spelling(loose) && !self.start_only;
        let mut out = String::new();
        if loose.prefix {
            out = format!("({})?", PREFIXES.join("|"));
        }
        for (i, c) in letters.iter().enumerate() {
            let inner = i > 0 && i + 1 < letters.len();
            if spelling && inner && matches!(c, 'ו' | 'י') {
                continue;
            }
            if i > 0 {
                out += if spelling {
                    "[\"']?[וי]{0,2}[\"']?"
                } else {
                    "[\"']?"
                };
            }
            match c {
                'כ' => out += "[כך]",
                'מ' => out += "[מם]",
                'נ' => out += "[נן]",
                'פ' => out += "[פף]",
                'צ' => out += "[צץ]",
                c => out.push(*c),
            }
        }
        out += if self.start_only { ".*" } else { "'?" };
        out
    }
}
/// Equal apart from a vav or yod written, or left out, inside the word.
fn spelled(a: &str, b: &str) -> bool {
    let core = |s: &str| {
        let c = s.chars().collect::<Vec<_>>();
        let n = c.len();
        c.into_iter()
            .enumerate()
            .filter(|(i, c)| *i == 0 || i + 1 == n || !matches!(c, 'ו' | 'י'))
            .map(|x| x.1)
            .collect::<String>()
    };
    core(a) == core(b)
}

/// A category or a book, with the range of books it covers on the shelf.
#[derive(Clone, Debug)]
struct Shelfmark {
    title: String,
    parent: Option<usize>,
    start: u64,
    end: u64,
    book: Option<i64>,
}
const NOWHERE: u32 = u32::MAX;
/// Every hit as one number: the book by its place on the shelf, then the line.
struct Gather {
    books: Arc<Vec<u32>>,
}
struct GatherPart {
    ids: Column<u64>,
    books: Arc<Vec<u32>>,
    out: Vec<u64>,
}
impl Collector for Gather {
    type Fruit = Vec<u64>;
    type Child = GatherPart;
    fn for_segment(&self, _: SegmentOrdinal, r: &SegmentReader) -> tantivy::Result<GatherPart> {
        Ok(GatherPart {
            ids: r.fast_fields().u64("id")?,
            books: self.books.clone(),
            out: vec![],
        })
    }
    fn requires_scoring(&self) -> bool {
        false
    }
    fn merge_fruits(&self, parts: Vec<Vec<u64>>) -> tantivy::Result<Vec<u64>> {
        let mut all = Vec::with_capacity(parts.iter().map(Vec::len).sum());
        for part in parts {
            all.extend(part)
        }
        all.sort_unstable();
        // A long line is kept in several pieces, all under one number.
        all.dedup();
        Ok(all)
    }
}
impl SegmentCollector for GatherPart {
    type Fruit = Vec<u64>;
    fn collect(&mut self, doc: DocId, _: Score) {
        let Some(id) = self.ids.first(doc) else {
            return;
        };
        let line = id & 0xffff_ffff;
        match self.books.get((id >> 32) as usize) {
            Some(&b) if b != NOWHERE && line > 0 => self.out.push((b as u64) << 32 | (line - 1)),
            _ => (),
        }
    }
    fn harvest(self) -> Vec<u64> {
        self.out
    }
}
struct Open {
    searcher: Searcher,
    text: Field,
    /// The number of a book in the index, to its place on the shelf.
    books: Arc<Vec<u32>>,
    nodes: Vec<Shelfmark>,
    /// Which of the nodes is the book at each place.
    shelf: Vec<usize>,
    /// Books of the library which the index does not hold as they are now.
    absent: usize,
    dir: PathBuf,
    changed: Option<SystemTime>,
    last: Option<(String, Rc<Vec<u64>>)>,
}
fn changed(dir: &Path) -> Option<SystemTime> {
    std::fs::metadata(dir.join("meta.json"))
        .and_then(|m| m.modified())
        .ok()
}
impl Open {
    fn new(dir: &Path, lib: &Library) -> Result<Self> {
        let changed = changed(dir);
        let unknown = "אינדקס החיפוש של אוצריא במבנה שהגרסה הזו אינה מכירה";
        let index = tantivy::Index::open(ReadOnly(dir.into())).map_err(|_| unknown)?;
        let text = index.schema().get_field("text").map_err(|_| unknown)?;
        let reader: tantivy::IndexReader = index
            .reader_builder()
            .reload_policy(ReloadPolicy::Manual)
            .try_into()?;
        let searcher = reader.searcher();
        // The title of each book in the index, and the last of its lines.
        let mut found: HashMap<u64, (String, u64)> = HashMap::new();
        for seg in searcher.segment_readers() {
            let f = seg.fast_fields();
            let ids = f.u64("id").map_err(|_| unknown)?;
            let titles = f.str("title")?.ok_or(unknown)?;
            for doc in seg.doc_ids_alive() {
                let Some(id) = ids.first(doc) else { continue };
                let line = id & 0xffff_ffff;
                if let Some(b) = found.get_mut(&(id >> 32)) {
                    b.1 = b.1.max(line);
                    continue;
                }
                let mut title = String::new();
                if let Some(o) = titles.term_ords(doc).next() {
                    titles.ord_to_str(o, &mut title)?;
                }
                found.insert(id >> 32, (title, line));
            }
        }
        let nodes = lib.shelfmarks()?;
        let sizes = lib.sizes()?;
        let mut place = HashMap::new();
        let mut shelf = vec![];
        for (i, n) in nodes.iter().enumerate() {
            if let Some(book) = n.book {
                place.insert(
                    n.title.as_str(),
                    (shelf.len() as u32, sizes.get(&book).copied().unwrap_or(0)),
                );
                shelf.push(i)
            }
        }
        // Take only books whose lines are still numbered as in the index.
        let top = found
            .keys()
            .max()
            .map_or(0, |n| *n as usize + 1)
            .min(1 << 20);
        let mut books = vec![NOWHERE; top];
        let mut held = std::collections::BTreeSet::new();
        for (number, (title, lines)) in &found {
            if let (Some((at, size)), Some(slot)) =
                (place.get(title.as_str()), books.get_mut(*number as usize))
            {
                if size == lines {
                    *slot = *at;
                    held.insert(*at);
                }
            }
        }
        if held.is_empty() {
            return Err("אינדקס החיפוש של אוצריא אינו שייך למאגר המחובר".into());
        }
        let absent = shelf.len() - held.len();
        Ok(Self {
            searcher,
            text,
            books: Arc::new(books),
            nodes,
            shelf,
            absent,
            dir: dir.to_owned(),
            changed,
            last: None,
        })
    }
    fn hits(&self, asked: &[Asked], loose: Loose, phrase: bool) -> Result<Vec<u64>> {
        let list = asked.iter().map(|a| a.pattern(loose)).collect::<Vec<_>>();
        let query: Box<dyn Query> = if phrase {
            let mut q = RegexPhraseQuery::new(self.text, list);
            q.set_max_expansions(60_000);
            Box::new(q)
        } else {
            let each = list
                .iter()
                .map(|p| Ok(Box::new(RegexQuery::from_pattern(p, self.text)?) as Box<dyn Query>))
                .collect::<Result<Vec<_>>>()?;
            Box::new(BooleanQuery::intersection(each))
        };
        let gather = Gather {
            books: self.books.clone(),
        };
        Ok(self
            .searcher
            .search(&query, &gather)
            .map_err(|_| "החיפוש רחב מדי. אפשר להוסיף אות או מילה")?)
    }
}
/// The place of the words in a line: which of its words match.
fn placed(line: &[String], asked: &[Asked], loose: Loose, phrase: bool) -> Option<Vec<usize>> {
    if phrase {
        return (0..(line.len() + 1).checked_sub(asked.len())?)
            .find(|&i| asked.iter().zip(&line[i..]).all(|(a, w)| a.fits(w, loose)))
            .map(|i| (i..i + asked.len()).collect());
    }
    // The closest group of words which contains all that was asked for.
    let mut seen = vec![None::<usize>; asked.len()];
    let mut best: Option<(usize, Vec<usize>)> = None;
    for (i, w) in line.iter().enumerate() {
        let mut any = false;
        for (a, s) in asked.iter().zip(&mut seen) {
            if a.fits(w, loose) {
                *s = Some(i);
                any = true
            }
        }
        if any && seen.iter().all(Option::is_some) {
            let at = seen.iter().flatten().copied().collect::<Vec<_>>();
            let span = i - at.iter().min().unwrap();
            if best.as_ref().is_none_or(|b| span < b.0) {
                best = Some((span, at))
            }
        }
    }
    best.map(|b| b.1)
}
/// The words of a line, as they are shown and as they are compared.
fn shown(text: &str) -> (Vec<String>, Vec<String>) {
    let (mut show, mut same) = (vec![], vec![]);
    for w in text.split(|c: char| c.is_whitespace() || c == '־') {
        let bare = plain(w);
        let bare = bare
            .split(' ')
            .filter(|x| !x.is_empty())
            .collect::<Vec<_>>();
        let look = w
            .chars()
            .filter(|c| !matches!(c, '\u{591}'..='\u{5bd}' | '\u{5bf}'..='\u{5c2}' | '\u{5c4}'..='\u{5c7}'))
            .collect::<String>();
        match bare.as_slice() {
            // A mark standing alone belongs to the word before it.
            [] => {
                if let (Some(l), false) = (show.last_mut(), look.is_empty()) {
                    let l: &mut String = l;
                    l.push(' ');
                    l.push_str(&look)
                }
            }
            [one] => {
                show.push(look);
                same.push(fold(one))
            }
            many => {
                for x in many {
                    show.push(x.to_string());
                    same.push(fold(x))
                }
            }
        }
    }
    (show, same)
}
/// The words around the match, as [text, matched] pieces.
fn excerpt(words: &[String], hits: &[usize]) -> Value {
    let (a, b) = (
        *hits.iter().min().unwrap_or(&0),
        *hits.iter().max().unwrap_or(&0),
    );
    let mut out: Vec<(String, bool)> = vec![];
    let mut last = None;
    for (i, w) in words.iter().enumerate() {
        if i + 9 < a || i > b + 14 || (i > a + 8 && i + 8 < b && !hits.contains(&i)) {
            continue;
        }
        let hit = hits.contains(&i);
        let gap = match last {
            Some(l) if l + 1 != i => " … ",
            Some(_) => " ",
            None if i > 0 => "… ",
            None => "",
        };
        last = Some(i);
        match out.last_mut() {
            Some(l) if l.1 == hit && gap.trim().is_empty() => {
                l.0.push_str(gap);
                l.0.push_str(w)
            }
            _ => {
                if let (Some(l), false) = (out.last_mut(), gap.is_empty()) {
                    if l.1 {
                        out.push((gap.into(), false))
                    } else {
                        l.0.push_str(gap)
                    }
                } else if !gap.is_empty() {
                    out.push((gap.into(), false))
                }
                out.push((w.to_string(), hit))
            }
        }
    }
    if last.is_some_and(|l| l + 1 < words.len()) {
        out.push((" …".into(), false))
    }
    json!(out)
}

/// The index, opened when it is first asked for.
#[derive(Default)]
pub struct Words {
    open: Option<Open>,
}
/// A folder chosen by hand, remembered beside the other settings.
fn remembered() -> PathBuf {
    crate::config().with_file_name("words.txt")
}
fn holds_index(dir: &Path) -> bool {
    dir.is_absolute() && dir.join("meta.json").is_file()
}
fn find_index(db: &Path) -> Option<PathBuf> {
    let chosen = std::fs::read_to_string(remembered())
        .ok()
        .map(|s| PathBuf::from(s.trim()));
    let home = std::env::var_os("APPDATA").map(|p| PathBuf::from(p).join("otzaria").join("index"));
    let near = db.ancestors().skip(1).take(2).map(|p| p.join("index"));
    chosen
        .into_iter()
        .chain(near)
        .chain(home)
        .find(|p| holds_index(p))
}
impl Words {
    pub fn choose(&mut self, dir: &Path) -> Result<()> {
        let dir = [dir.to_path_buf(), dir.join("index")]
            .into_iter()
            .find(|p| holds_index(p))
            .ok_or("אין בתיקייה הזו אינדקס חיפוש של אוצריא")?;
        let file = remembered();
        std::fs::create_dir_all(file.parent().unwrap())?;
        std::fs::write(file, dir.to_string_lossy().as_bytes())?;
        self.open = None;
        Ok(())
    }
    fn ready(&mut self, lib: &Library, db: &Path) -> Result<&mut Open> {
        let dir = find_index(db).ok_or(MISSING)?;
        // Otzaria may have brought its index up to date since.
        if self
            .open
            .as_ref()
            .is_some_and(|o| o.dir != dir || o.changed != changed(&dir))
        {
            self.open = None
        }
        if self.open.is_none() {
            self.open = Some(Open::new(&dir, lib)?)
        }
        Ok(self.open.as_mut().unwrap())
    }
    pub fn find(&mut self, lib: &Library, db: &Path, msg: &Value) -> Result<Value> {
        let q = msg["q"].as_str().unwrap_or("");
        let asked = Asked::all(q);
        if asked.is_empty()
            || asked
                .iter()
                .any(|a| a.start_only && a.word.chars().count() < 2)
        {
            return Err("יש להקליד לפחות שתי אותיות".into());
        }
        if asked.iter().map(|a| a.word.chars().count()).sum::<usize>() < 2 {
            return Err("יש להקליד לפחות שתי אותיות".into());
        }
        if asked.len() > 12 {
            return Err("אפשר לחפש עד 12 מילים".into());
        }
        let phrase = msg["phrase"].as_bool().unwrap_or(true) && asked.len() > 1;
        let loose = Loose {
            prefix: msg["prefix"].as_bool().unwrap_or(false),
            spelling: msg["spelling"].as_bool().unwrap_or(false),
        };
        let o = self.ready(lib, db)?;
        let key = format!("{q}|{loose:?}|{phrase}");
        let all = match &o.last {
            Some((k, all)) if *k == key => all.clone(),
            _ => {
                let all = Rc::new(o.hits(&asked, loose, phrase)?);
                o.last = Some((key, all.clone()));
                all
            }
        };
        let range = |n: &Shelfmark| {
            let a = all.partition_point(|h| h >> 32 < n.start);
            a..all.partition_point(|h| h >> 32 < n.end)
        };
        let node = msg["node"].as_u64().map(|n| n as usize);
        let here = match node {
            Some(n) => range(o.nodes.get(n).ok_or("בחירה לא תקינה")?),
            None => 0..all.len(),
        };
        let parts = o
            .nodes
            .iter()
            .enumerate()
            .filter(|(_, n)| n.parent == node)
            .map(|(i, n)| (i, n, range(n).len()))
            .filter(|p| p.2 > 0)
            .map(|(i, n, k)| json!([i, n.title, k]))
            .collect::<Vec<_>>();
        let mut path = vec![];
        let mut up = node;
        while let Some(i) = up {
            path.insert(0, json!([i, o.nodes[i].title]));
            up = o.nodes[i].parent;
        }
        let from = msg["from"].as_u64().unwrap_or(0) as usize;
        let page = &all[here.clone()];
        let mut items = vec![];
        for hit in page.iter().skip(from).take(PAGE) {
            let book = &o.nodes[o.shelf[(hit >> 32) as usize]];
            let row = (hit & 0xffff_ffff) as i64;
            let (href, text) = lib.line_at(book.book.unwrap(), row)?;
            let (words, folded) = shown(&text);
            // The index also covers footnotes, which are not part of the line.
            let at = placed(&folded, &asked, loose, phrase);
            items.push(json!({"q":Place::key(&book.title,row),"ref":href.unwrap_or_else(||format!("{}, שורה {}",book.title,row+1)),"parts":excerpt(&words,at.as_deref().unwrap_or(&[])),"aside":at.is_none()}));
        }
        let next = (from + items.len() < page.len()).then_some(from + items.len());
        Ok(
            json!({"items":items,"next":next,"total":page.len(),"parts":parts,"path":path,"absent":o.absent}),
        )
    }
}
const PAGE: usize = 50;
pub const MISSING: &str = "לא נמצא אינדקס החיפוש של אוצריא. אפשר לבנות אותו בהגדרות של אוצריא";
impl Library {
    /// All categories and books in the order of the shelf.
    fn shelfmarks(&self) -> Result<Vec<Shelfmark>> {
        type Lists = HashMap<Option<i64>, Vec<(i64, String)>>;
        let ordered = |table: &str, name: &str| {
            if self.supports(&format!("select orderIndex from {table}")) {
                format!("orderIndex,{name}")
            } else {
                name.to_string()
            }
        };
        let lists = |sql: &str| -> Result<Lists> {
            let mut out = Lists::new();
            let mut st = self.c.prepare(sql)?;
            for r in st.query_map([], |r| Ok((r.get(0)?, (r.get(1)?, r.get(2)?))))? {
                let (k, v) = r?;
                out.entry(k).or_default().push(v)
            }
            Ok(out)
        };
        let mut below = Lists::new();
        if self.supports("select id,title,parentId from category") {
            below = lists(&format!(
                "select parentId,id,title from category order by {}",
                ordered("category", "id")
            ))?;
        }
        let shelf = if self.supports("select categoryId from book") {
            "categoryId"
        } else {
            "null"
        };
        let mut books = lists(&format!(
            "select {shelf},id,title from book where title is not null order by {}",
            ordered("book", "title")
        ))?;
        for list in books.values_mut() {
            list.retain(|b| !self.reserved(b.0))
        }
        fn walk(
            cat: Option<i64>,
            up: Option<usize>,
            count: &mut u64,
            below: &mut Lists,
            books: &mut Lists,
            out: &mut Vec<Shelfmark>,
        ) {
            // Taken out as they are used, so a loop of categories would end.
            for (id, title) in below.remove(&cat).unwrap_or_default() {
                let at = out.len();
                out.push(Shelfmark {
                    title,
                    parent: up,
                    start: *count,
                    end: *count,
                    book: None,
                });
                walk(Some(id), Some(at), count, below, books, out);
                out[at].end = *count;
            }
            for (id, title) in books.remove(&cat).unwrap_or_default() {
                out.push(Shelfmark {
                    title,
                    parent: up,
                    start: *count,
                    end: *count + 1,
                    book: Some(id),
                });
                *count += 1;
            }
        }
        let mut out = vec![];
        let mut count = 0;
        walk(None, None, &mut count, &mut below, &mut books, &mut out);
        // Books whose category is missing are still part of the library.
        let mut rest = books.into_iter().collect::<Vec<_>>();
        rest.sort();
        for (_, list) in rest {
            books = Lists::from([(None, list)]);
            walk(None, None, &mut count, &mut below, &mut books, &mut out);
        }
        Ok(out)
    }
    /// The number of lines in every book.
    fn sizes(&self) -> Result<HashMap<i64, u64>> {
        let sql = if self.supports("select totalLines from book") {
            "select id,totalLines from book"
        } else {
            "select bookId,max(lineIndex)+1 from line group by bookId"
        };
        let mut st = self.c.prepare(sql)?;
        let rows = st.query_map([], |r| Ok((r.get(0)?, r.get::<_, i64>(1)?.max(0) as u64)))?;
        Ok(rows.collect::<rusqlite::Result<_>>()?)
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn loose_words() {
        let word = |w: &str| Asked::all(w).pop().unwrap();
        let loose = |prefix, spelling| Loose { prefix, spelling };
        let a = word("שולחן");
        // The pattern given to the index must agree with the marking of words.
        let check = |a: &Asked, text: &str, l: Loose, want: bool| {
            let re = regex::Regex::new(&format!("^(?:{})$", a.pattern(l))).unwrap();
            assert_eq!(re.is_match(text), want, "pattern {text} {l:?}");
            assert_eq!(a.fits(&fold(&plain(text)), l), want, "fits {text} {l:?}");
        };
        check(&a, "שולחן", loose(false, false), true);
        check(&a, "בשולחן", loose(false, false), false);
        check(&a, "בשולחן", loose(true, false), true);
        check(&a, "שלחן", loose(true, false), false);
        check(&a, "ושלחן", loose(true, true), true);
        check(&a, "שולחנות", loose(true, true), false);
        check(&word("ספר"), "ספרו", loose(true, true), false);
        check(&word("דן"), "דין", loose(true, true), false);
        check(&word("רמב״ם"), "להרמב\"ם", loose(true, false), true);
        check(&word("רמב״ם"), "הרמב\"ם", loose(true, false), true);
        check(&word("רמבם"), "רמב\"ם", loose(false, false), true);
        check(&word("שולח*"), "שולחנות", loose(false, false), true);
        assert_eq!(Asked::all("על־כן, אמר*").len(), 3);
    }
    #[test]
    fn closest_words() {
        let line = "אמר רבא ועוד אמר ליה רבא לאביי"
            .split(' ')
            .map(fold)
            .collect::<Vec<_>>();
        let asked = ["אמר", "רבא"].map(|w| Asked::all(w).pop().unwrap());
        let l = Loose::default();
        assert_eq!(placed(&line, &asked, l, true), Some(vec![0, 1]));
        assert_eq!(placed(&line, &asked, l, false), Some(vec![0, 1]));
        let asked = ["ליה", "אמר"].map(|w| Asked::all(w).pop().unwrap());
        assert_eq!(placed(&line, &asked, l, true), None);
        assert_eq!(placed(&line, &asked, l, false), Some(vec![4, 3]));
        assert_eq!(placed(&line[..1], &asked, l, true), None);
        assert_eq!(
            excerpt(&["א", "ב", "ג"].map(String::from), &[1]),
            json!([["א ", false], ["ב", true], [" ", false], ["ג", false]])
        );
    }
    #[test]
    fn text_of_results() {
        let (show, same) = shown("אָמַר רמב״ם, על־כן - (שו\"ע).");
        assert_eq!(show, ["אמר", "רמב״ם,", "על", "כן -", "(שו\"ע)."]);
        assert_eq!(same, ["אמר", "רמבמ", "על", "כנ", "שוע"]);
    }
}
