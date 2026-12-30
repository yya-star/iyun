// Word search across the whole library, through the index Otzaria keeps.
//
// The index is only ever read. It is opened without memory mapping and without
// taking its lock, so that Otzaria stays free to replace its files meanwhile.
// Books are matched by title, since the index numbers them in its own way.
use crate::db::{Library, Result};
use crate::shelf::plain;
use serde_json::{json, Value};
use std::{
    collections::{HashMap, HashSet},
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
    postings::Postings,
    query::{BooleanQuery, Query, RegexPhraseQuery, RegexQuery},
    schema::{Field, IndexRecordOption},
    DocId, DocSet, HasLen, ReloadPolicy, Score, Searcher, SegmentOrdinal, SegmentReader,
    TERMINATED,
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
/// How the words that were asked for must stand in a line.
#[derive(Clone, Copy, Debug, PartialEq)]
enum How {
    /// One after another, as they were written.
    Phrase,
    /// With no more than so many other words between each two.
    Near { gap: usize, ordered: bool },
    /// Anywhere in the line.
    Line,
}
/// More words than this have too many orders to be tried.
const NEAR: usize = 6;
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
    /// What is asked for, and what must not be there: a word after a minus.
    fn parted(q: &str) -> (Vec<Self>, Vec<Self>) {
        let (no, yes): (Vec<_>, Vec<_>) = q
            .split_whitespace()
            .partition(|w| w.starts_with(['-', '–']) && !plain(w).is_empty());
        (Self::all(&yes.join(" ")), Self::all(&no.join(" ")))
    }
    /// Whether one of the words to leave out is two words joined, as על־כן.
    /// Left out word by word it would take away every line with either of
    /// them, which is not what was asked.
    fn joined(q: &str, without: &str) -> bool {
        q.split_whitespace()
            .filter(|w| w.starts_with(['-', '–']))
            .chain(without.split_whitespace())
            .any(|w| plain(w).split(' ').filter(|x| !x.is_empty()).count() > 1)
    }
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
    /// None when there is no index of Otzaria: then only the user's own books
    /// are searched, line by line.
    searcher: Option<Searcher>,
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
    /// How many of the nodes and of the books are the library's. After them
    /// come the user's own.
    fixed: (usize, usize),
    own_stamp: u64,
    own: HashMap<i64, Own>,
    /// Books of the user's own whose text could not be had.
    unread: usize,
}
/// The words of a book of the user's own, a text for each line and note.
struct Own {
    stamp: u64,
    lines: Vec<(u32, String)>,
}
/// So much of the user's own books is kept in memory between searches.
const KEPT: usize = 160 << 20;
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
            searcher: Some(searcher),
            text,
            books: Arc::new(books),
            fixed: (nodes.len(), shelf.len()),
            own_stamp: 0,
            unread: 0,
            own: HashMap::new(),
            nodes,
            shelf,
            absent,
            dir: dir.to_owned(),
            changed,
            last: None,
        })
    }
    /// Without an index: the user's own books alone.
    fn own_only() -> Self {
        Self {
            searcher: None,
            text: Field::from_field_id(0),
            books: Arc::new(vec![]),
            nodes: vec![],
            shelf: vec![],
            absent: 0,
            dir: PathBuf::new(),
            changed: None,
            last: None,
            fixed: (0, 0),
            own_stamp: 0,
            own: HashMap::new(),
            unread: 0,
        }
    }
    /// Put the user's own books after those of the library.
    fn attach(&mut self, own: Option<&Library>) -> Result<()> {
        let stamp = own.map_or(0, |o| o.own_stamp());
        if self.own_stamp == stamp {
            return Ok(());
        }
        self.own_stamp = stamp;
        self.last = None;
        self.nodes.truncate(self.fixed.0);
        self.shelf.truncate(self.fixed.1);
        let (nodes, books) = (self.fixed.0, self.fixed.1 as u64);
        for mut n in own.map_or(Ok(vec![]), |o| o.shelfmarks())? {
            n.parent = n.parent.map(|p| p + nodes);
            n.start += books;
            n.end += books;
            if n.book.is_some() {
                self.shelf.push(self.nodes.len())
            }
            self.nodes.push(n)
        }
        let nodes = &self.nodes;
        self.own
            .retain(|bid, _| nodes.iter().any(|n| n.book == Some(*bid)));
        Ok(())
    }
    /// Search the user's own books, line by line, or only those that `inside`
    /// has. Returns also how many of them could not be read.
    fn own_hits(
        &mut self,
        lib: &Library,
        look: &Look,
        inside: Option<&[bool]>,
        out: &mut Vec<u64>,
    ) -> usize {
        let mut unread = 0;
        let mut kept = self.own.values().map(Own::size).sum::<usize>();
        for at in self.fixed.1..self.shelf.len() {
            if inside.is_some_and(|l| l.get(at) != Some(&true)) {
                continue;
            }
            let Some(bid) = self.nodes[self.shelf[at]].book else {
                continue;
            };
            let stamp = lib.own_mark(bid);
            let fresh = self.own.get(&bid).filter(|o| Some(o.stamp) == stamp);
            let read;
            let book = match (fresh, stamp) {
                (Some(o), _) => o,
                (None, Some(stamp)) => {
                    kept -= self.own.remove(&bid).map_or(0, |o| o.size());
                    let Ok(lines) = lib.own_lines(bid) else {
                        unread += 1;
                        continue;
                    };
                    let lines = lines
                        .into_iter()
                        .map(|(i, t)| (i, shown(&t).1.join(" ")))
                        .filter(|l| !l.1.is_empty())
                        .collect();
                    let o = Own { stamp, lines };
                    if kept + o.size() <= KEPT {
                        kept += o.size();
                        self.own.entry(bid).insert_entry(o).into_mut()
                    } else {
                        read = o;
                        &read
                    }
                }
                _ => {
                    unread += 1;
                    continue;
                }
            };
            // A line comes once, also when a note of it matches as well, and
            // is left out as a whole when one of them has an unwanted word.
            let mut i = 0;
            while i < book.lines.len() {
                let line = book.lines[i].0;
                let n = book.lines[i..].iter().take_while(|l| l.0 == line).count();
                let parts = &book.lines[i..i + n];
                i += n;
                if parts.iter().any(|l| look.finds(&l.1)) && !parts.iter().any(|l| look.bars(&l.1))
                {
                    out.push((at as u64) << 32 | line as u64)
                }
            }
        }
        unread
    }
    /// The lines of some places in the library, as hits are numbered.
    fn numbered(&self, lines: &[(i64, i64)]) -> Vec<u64> {
        let at = self
            .shelf
            .iter()
            .enumerate()
            .filter_map(|(i, n)| Some((self.nodes[*n].book?, i as u64)))
            .collect::<HashMap<_, _>>();
        let mut out = lines
            .iter()
            .filter_map(|(bid, line)| Some(at.get(bid)? << 32 | *line as u64))
            .collect::<Vec<_>>();
        out.sort_unstable();
        out.dedup();
        out
    }
    /// Words near one another, by the places of the words in the index.
    fn near(&self, asked: &[Asked], loose: Loose, gap: usize, ordered: bool) -> Result<Vec<u64>> {
        let broad = "החיפוש רחב מדי. אפשר להוסיף אות או מילה";
        let list = asked
            .iter()
            .map(|a| tantivy_fst::Regex::new(&a.pattern(loose)).map_err(|_| broad))
            .collect::<std::result::Result<Vec<_>, _>>()?;
        let Some(searcher) = &self.searcher else {
            return Ok(vec![]);
        };
        let gather = Gather {
            books: self.books.clone(),
        };
        let mut found = vec![];
        for (number, seg) in searcher.segment_readers().iter().enumerate() {
            let index = seg.inverted_index(self.text)?;
            // First the lines which hold all the words.
            let mut both: Option<Vec<u64>> = None;
            let mut terms = vec![];
            for word in &list {
                let mut bits = vec![0u64; seg.max_doc() as usize / 64 + 1];
                let mut infos = vec![];
                let mut stream = index.terms().search(word).into_stream()?;
                while stream.advance() {
                    let info = stream.value().clone();
                    let mut block =
                        index.read_block_postings_from_terminfo(&info, IndexRecordOption::Basic)?;
                    while block.block_len() > 0 {
                        for d in block.docs() {
                            bits[*d as usize / 64] |= 1 << (d % 64)
                        }
                        block.advance()
                    }
                    infos.push(info);
                }
                if let Some(b) = &both {
                    bits.iter_mut().zip(b).for_each(|(x, y)| *x &= y)
                }
                both = Some(bits);
                terms.push(infos);
            }
            let both = both.unwrap_or_default();
            if both.iter().all(|b| *b == 0) {
                continue;
            }
            // Then where each of the words stands in them.
            let mut events: Vec<(u64, u32)> = vec![];
            let mut places = vec![];
            for (k, infos) in terms.iter().enumerate() {
                for info in infos {
                    let mut p = index.read_postings_from_terminfo(
                        info,
                        IndexRecordOption::WithFreqsAndPositions,
                    )?;
                    let mut doc = p.doc();
                    while doc != TERMINATED {
                        if both[doc as usize / 64] >> (doc % 64) & 1 == 1 {
                            p.positions(&mut places);
                            events.extend(
                                places
                                    .iter()
                                    .map(|x| ((doc as u64) << 32 | *x as u64, 1 << k)),
                            );
                        }
                        doc = p.advance()
                    }
                }
                if events.len() > 40_000_000 {
                    return Err(broad.into());
                }
            }
            events.sort_unstable();
            let mut part = gather.for_segment(number as SegmentOrdinal, seg)?;
            for line in events.chunk_by(|a, b| a.0 >> 32 == b.0 >> 32) {
                let doc = (line[0].0 >> 32) as DocId;
                if seg.alive_bitset().is_some_and(|a| !a.is_alive(doc)) {
                    continue;
                }
                let places = line.iter().map(|e| (e.0 as u32 as usize, e.1));
                if chain(places, asked.len(), gap, ordered).is_some() {
                    part.collect(doc, 0.0)
                }
            }
            found.push(part.harvest());
        }
        Ok(gather.merge_fruits(found)?)
    }
    fn hits(&self, asked: &[Asked], loose: Loose, how: How) -> Result<Vec<u64>> {
        let Some(searcher) = &self.searcher else {
            return Ok(vec![]);
        };
        if let (How::Near { gap, ordered }, true) = (how, asked.len() > 1) {
            return self.near(asked, loose, gap, ordered);
        }
        let phrase = how == How::Phrase && asked.len() > 1;
        let list = asked.iter().map(|a| a.pattern(loose)).collect::<Vec<_>>();
        let query: Box<dyn Query> = if phrase {
            let mut q = RegexPhraseQuery::new(self.text, list);
            q.set_max_expansions(60_000);
            Box::new(q)
        } else {
            let each = list
                .iter()
                .map(|p| {
                    // A word too long for the index to take in is too broad.
                    let q = RegexQuery::from_pattern(p, self.text).map_err(|_| {
                        "החיפוש רחב מדי. אפשר לקצר את המילה או לכבות את הכתיב החסר והמלא"
                    })?;
                    Ok(Box::new(q) as Box<dyn Query>)
                })
                .collect::<Result<Vec<_>>>()?;
            Box::new(BooleanQuery::intersection(each))
        };
        let gather = Gather {
            books: self.books.clone(),
        };
        Ok(searcher
            .search(&query, &gather)
            .map_err(|_| "החיפוש רחב מדי. אפשר להוסיף אות או מילה")?)
    }
}
impl Own {
    fn size(&self) -> usize {
        self.lines.iter().map(|l| l.1.len() + 32).sum()
    }
}
/// What is looked for in a book of the user's own.
struct Look<'a> {
    asked: &'a [Asked],
    bar: &'a [Asked],
    loose: Loose,
    how: How,
}
impl Look<'_> {
    fn finds(&self, line: &str) -> bool {
        // Most lines are passed over without parting them into words.
        let exact = |a: &Asked| !a.spelling(self.loose) || a.start_only;
        if self
            .asked
            .iter()
            .any(|a| exact(a) && !line.contains(&a.word))
        {
            return false;
        }
        let words = line.split(' ').collect::<Vec<_>>();
        placed(&words, self.asked, self.loose, self.how).is_some()
    }
    fn bars(&self, line: &str) -> bool {
        !self.bar.is_empty()
            && line
                .split(' ')
                .any(|w| self.bar.iter().any(|a| a.fits(w, self.loose)))
    }
}
/// Find a word for each of those asked for, with no more than `gap` others
/// between each two neighbours. The places come in their order, each with a
/// bit for every word which fits it.
fn chain(
    places: impl IntoIterator<Item = (usize, u32)>,
    count: usize,
    gap: usize,
    ordered: bool,
) -> Option<[usize; NEAR]> {
    if count == 0 || count > NEAR {
        return None;
    }
    let near = |last: usize, now: usize| now > last && now - last <= gap + 1;
    // For every set of the words, the latest place where a chain of them
    // ends. Only the last place matters for what may follow.
    let mut best = [None::<(usize, [usize; NEAR])>; 1 << NEAR];
    let mut places = places.into_iter().peekable();
    while let Some((at, mut fits)) = places.next() {
        while let Some(more) = places.next_if(|p| p.0 == at) {
            fits |= more.1
        }
        // From the large sets down, so that one place serves only one word.
        for set in (0..1usize << count).rev() {
            // In order, only the beginnings of what was asked for are sets.
            if ordered && set & (set + 1) != 0 {
                continue;
            }
            let from = if set == 0 {
                [0; NEAR]
            } else {
                match best[set] {
                    Some((last, all)) if near(last, at) => all,
                    _ => continue,
                }
            };
            for k in 0..count {
                if fits >> k & 1 == 0
                    || set >> k & 1 == 1
                    || ordered && set.count_ones() as usize != k
                {
                    continue;
                }
                let mut all = from;
                all[k] = at;
                best[set | 1 << k] = Some((at, all));
            }
        }
        if let Some((_, all)) = best[(1 << count) - 1] {
            return Some(all);
        }
    }
    None
}
/// The place of the words in a line: which of its words match.
fn placed(line: &[impl AsRef<str>], asked: &[Asked], loose: Loose, how: How) -> Option<Vec<usize>> {
    if let (How::Near { gap, ordered }, true) = (how, asked.len() > 1) {
        let places = line.iter().enumerate().map(|(i, w)| {
            let fits = asked.iter().enumerate().map(|(k, a)| {
                let fit = a.fits(w.as_ref(), loose);
                (fit as u32) << k
            });
            (i, fits.sum())
        });
        return chain(places, asked.len(), gap, ordered).map(|all| all[..asked.len()].to_vec());
    }
    if how == How::Phrase {
        return (0..(line.len() + 1).checked_sub(asked.len())?)
            .find(|&i| {
                asked
                    .iter()
                    .zip(&line[i..])
                    .all(|(a, w)| a.fits(w.as_ref(), loose))
            })
            .map(|i| (i..i + asked.len()).collect());
    }
    // The closest group of words which contains all that was asked for.
    let mut seen = vec![None::<usize>; asked.len()];
    let mut best: Option<(usize, Vec<usize>)> = None;
    for (i, w) in line.iter().enumerate() {
        let mut any = false;
        for (a, s) in asked.iter().zip(&mut seen) {
            if a.fits(w.as_ref(), loose) {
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
    let home = Some(crate::appdata().join("otzaria").join("index"));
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
    /// The index, or with `own_only` and no index the user's own books alone.
    fn ready(&mut self, lib: &Library, db: &Path, own_only: bool) -> Result<&mut Open> {
        let Some(dir) = find_index(db) else {
            if !own_only {
                return Err(MISSING.into());
            }
            if self.open.as_ref().is_some_and(|o| o.searcher.is_some()) {
                self.open = None
            }
            return Ok(self.open.get_or_insert_with(Open::own_only));
        };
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
    pub fn find(
        &mut self,
        lib: &Library,
        own: Option<&Library>,
        db: &Path,
        msg: &Value,
    ) -> Result<Value> {
        let q = msg["q"].as_str().unwrap_or("");
        let (asked, mut bar) = Asked::parted(q);
        let without = msg["without"].as_str().unwrap_or("");
        if Asked::joined(q, without) {
            return Err(
                "אפשר להוציא מהחיפוש מילים בודדות, ולא צירוף במקף. יש לכתוב רק אחת מהמילים".into(),
            );
        }
        bar.extend(Asked::all(without));
        if asked.is_empty() && !bar.is_empty() {
            return Err("יש להקליד גם מילים שכן לחפש".into());
        }
        if bar.iter().any(|a| a.word.chars().count() < 2) || bar.len() > 12 {
            return Err("אפשר להוציא מהחיפוש עד 12 מילים, של שתי אותיות ומעלה".into());
        }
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
        let how = match msg["how"].as_str() {
            Some("near") if asked.len() > NEAR => {
                return Err("במילים קרובות אפשר לחפש עד 6 מילים".into())
            }
            Some("near") => How::Near {
                gap: msg["gap"].as_u64().unwrap_or(5).min(50) as usize,
                ordered: msg["ordered"].as_bool().unwrap_or(false),
            },
            Some("line") => How::Line,
            Some(_) => How::Phrase,
            None if msg["phrase"].as_bool().unwrap_or(true) => How::Phrase,
            None => How::Line,
        };
        let loose = Loose {
            prefix: msg["prefix"].as_bool().unwrap_or(false),
            spelling: msg["spelling"].as_bool().unwrap_or(false),
        };
        // Without an index the user's own books are still searched, unless
        // this was switched off, or the search is in books of the library.
        let within = &msg["within"];
        // Only some of the books: those of one author, or books and whole
        // categories that the reader chose.
        let only = match (within["books"].as_array(), within["cats"].as_array()) {
            (None, None) => None,
            (books, cats) => {
                let ids = |l: Option<&Vec<Value>>| {
                    l.into_iter()
                        .flatten()
                        .filter_map(Value::as_i64)
                        .collect::<Vec<_>>()
                };
                let mut all = ids(books).into_iter().collect::<HashSet<_>>();
                for cat in ids(cats) {
                    match (own, cat < 0) {
                        (Some(own), true) => all.extend(own.books_under(cat)?),
                        (None, true) => {}
                        _ => all.extend(lib.books_under(cat)?),
                    }
                }
                Some(all)
            }
        };
        let own_only = msg["ownWithoutIndex"].as_bool().unwrap_or(true)
            && within["bid"].is_null()
            && only.as_ref().is_none_or(|l| l.iter().all(|b| *b < 0));
        let o = self.ready(lib, db, own_only)?;
        o.attach(own)?;
        if o.searcher.is_none() && o.shelf.len() == o.fixed.1 {
            return Err(MISSING.into());
        }
        // Only the commentaries which are linked to the lines that are open.
        let scope = match within["bid"].as_i64() {
            Some(bid) => {
                let lines = if bid < 0 {
                    vec![]
                } else {
                    lib.linked_lines(within)?
                };
                if lines.is_empty() {
                    return Err("אין במאגר מפרשים על המקור הפתוח".into());
                }
                Some(o.numbered(&lines))
            }
            None => None,
        };
        let inside = only.as_ref().map(|only| {
            o.shelf
                .iter()
                .map(|n| o.nodes[*n].book.is_some_and(|b| only.contains(&b)))
                .collect::<Vec<_>>()
        });
        // How many of these books the index does not have.
        let absent = match &inside {
            None => o.absent,
            Some(inside) if o.searcher.is_some() => {
                let held = o.books.iter().copied().collect::<HashSet<_>>();
                let missing = |i: &usize| inside[*i] && !held.contains(&(*i as u32));
                (0..o.fixed.1).filter(missing).count()
            }
            Some(_) => 0,
        };
        let own = own.filter(|_| only.as_ref().is_none_or(|l| l.iter().any(|b| *b < 0)));
        // Files may change at any time, so that these are always looked at.
        let marks = own
            .filter(|_| scope.is_none())
            .map_or(0, |own| own.own_marks());
        let without = msg["without"].as_str().unwrap_or("");
        let key = format!("{q}|{without}|{loose:?}|{how:?}|{within}|{marks}");
        let all = match &o.last {
            Some((k, all)) if *k == key => all.clone(),
            _ => {
                let mut all = o.hits(&asked, loose, how)?;
                if let Some(s) = &scope {
                    all.retain(|h| s.binary_search(h).is_ok())
                }
                if let Some(inside) = &inside {
                    all.retain(|h| inside.get((h >> 32) as usize) == Some(&true))
                }
                if !all.is_empty() {
                    for a in &bar {
                        let no = o.hits(std::slice::from_ref(a), loose, How::Line)?;
                        all.retain(|h| no.binary_search(h).is_err())
                    }
                }
                o.unread = 0;
                if let (Some(own), None) = (own, &scope) {
                    let look = Look {
                        asked: &asked,
                        bar: &bar,
                        loose,
                        how,
                    };
                    o.unread = o.own_hits(own, &look, inside.as_deref(), &mut all)
                }
                let all = Rc::new(all);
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
            let bid = book.book.unwrap();
            let from = own.filter(|_| bid < 0).unwrap_or(lib);
            let (href, text) = from.line_at(bid, row)?;
            let (words, folded) = shown(&text);
            // The index also covers footnotes, which are not part of the line.
            let at = placed(&folded, &asked, loose, how);
            items.push(json!({"q":from.key(bid,&book.title,row),"ref":href.unwrap_or_else(||format!("{}, שורה {}",book.title,row+1)),"parts":excerpt(&words,at.as_deref().unwrap_or(&[])),"aside":at.is_none(),"bid":bid,"lid":from.line_id(bid,row),"locked":from.credit(bid).1}));
        }
        let next = (from + items.len() < page.len()).then_some(from + items.len());
        Ok(
            json!({"items":items,"next":next,"total":page.len(),"parts":parts,"path":path,"absent":absent,"unread":o.unread,"ownOnly":o.searcher.is_none(),"noText":own.map_or(0,|o|o.scanned_books().len())}),
        )
    }
}
const PAGE: usize = 50;
pub const MISSING: &str = "לא נמצא אינדקס החיפוש של אוצריא. אפשר לבנות אותו בהגדרות של אוצריא";
impl Library {
    /// The lines of the commentaries on some lines of a book, each by its own
    /// book and place.
    fn linked_lines(&self, source: &Value) -> Result<Vec<(i64, i64)>> {
        let groups = self.links_of(source)?;
        let mut linked = groups["groups"]
            .as_array()
            .into_iter()
            .flatten()
            .flat_map(|g| g["entries"].as_array().into_iter().flatten())
            .filter_map(|e| e["id"].as_i64())
            .collect::<Vec<_>>();
        linked.sort_unstable();
        linked.dedup();
        let mut out = vec![];
        for part in linked.chunks(400) {
            let marks = vec!["?"; part.len()].join(",");
            let mut st = self.c.prepare(&format!(
                "select bookId,lineIndex from line where id in ({marks})"
            ))?;
            let rows = st.query_map(rusqlite::params_from_iter(part), |r| {
                Ok((r.get(0)?, r.get(1)?))
            })?;
            for r in rows {
                out.push(r?)
            }
        }
        Ok(out)
    }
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
        assert_eq!(placed(&line, &asked, l, How::Phrase), Some(vec![0, 1]));
        assert_eq!(placed(&line, &asked, l, How::Line), Some(vec![0, 1]));
        let asked = ["ליה", "אמר"].map(|w| Asked::all(w).pop().unwrap());
        assert_eq!(placed(&line, &asked, l, How::Phrase), None);
        assert_eq!(placed(&line, &asked, l, How::Line), Some(vec![4, 3]));
        assert_eq!(placed(&line[..1], &asked, l, How::Phrase), None);
        assert_eq!(
            excerpt(&["א", "ב", "ג"].map(String::from), &[1]),
            json!([["א ", false], ["ב", true], [" ", false], ["ג", false]])
        );
    }
    #[test]
    fn near_words() {
        let line = "אמר רבא ועוד אמר ליה רבא לאביי הכי קאמר"
            .split(' ')
            .map(fold)
            .collect::<Vec<_>>();
        let find = |q: &str, gap, ordered| {
            placed(
                &line,
                &Asked::all(q),
                Loose::default(),
                How::Near { gap, ordered },
            )
        };
        assert_eq!(find("אמר רבא", 0, true), Some(vec![0, 1]));
        assert_eq!(find("רבא אמר", 0, true), None);
        assert_eq!(find("רבא אמר", 1, true), Some(vec![1, 3]));
        assert_eq!(find("רבא אמר", 0, false), Some(vec![1, 0]));
        assert_eq!(find("אמר אביי", 1, false), None);
        assert_eq!(find("אמר לאביי", 1, false), None);
        assert_eq!(find("אמר לאביי", 2, false), Some(vec![3, 6]));
        // The same word twice needs two places.
        assert_eq!(find("אמר אמר", 2, false), Some(vec![0, 3]));
        assert_eq!(find("אמר אמר", 1, false), None);
        assert_eq!(find("הכי ליה לאביי", 1, false), Some(vec![7, 4, 6]));
        assert_eq!(find("הכי ליה לאביי", 1, true), None);
    }
    /// Against every way to choose the places, on many short lines.
    #[test]
    fn near_words_all_ways() {
        fn any(l: &[u32], k: usize, n: usize, at: &mut Vec<usize>, gap: usize, ord: bool) -> bool {
            if k == n {
                let mut s = at.clone();
                s.sort_unstable();
                return (!ord || s == *at)
                    && s.windows(2).all(|w| w[1] > w[0] && w[1] - w[0] <= gap + 1);
            }
            (0..l.len()).any(|i| {
                if l[i] >> k & 1 == 0 {
                    return false;
                }
                at.push(i);
                let r = any(l, k + 1, n, at, gap, ord);
                at.pop();
                r
            })
        }
        let mut seed = 7u32;
        for _ in 0..4000 {
            let mut next = || {
                seed = seed.wrapping_mul(1664525).wrapping_add(1013904223);
                seed >> 16
            };
            let n = 2 + next() as usize % 3;
            let (gap, ordered) = (next() as usize % 3, next() % 2 == 0);
            let line = (0..8)
                .map(|_| next() & next() & ((1 << n) - 1))
                .collect::<Vec<_>>();
            let got = chain(line.iter().copied().enumerate(), n, gap, ordered);
            let want = any(&line, 0, n, &mut vec![], gap, ordered);
            assert_eq!(got.is_some(), want, "{line:?} {n} {gap} {ordered}");
        }
    }
    #[test]
    fn unwanted_words() {
        let (yes, no) = Asked::parted("אמר -רבא על־כן - –אביי");
        let list = |l: Vec<Asked>| l.into_iter().map(|a| a.word).collect::<Vec<_>>();
        assert_eq!(list(yes), ["אמר", "על", "כנ"]);
        assert_eq!(list(no), ["רבא", "אביי"]);
        let (asked, bar) = Asked::parted("אמר -רבא");
        let look = Look {
            asked: &asked,
            bar: &bar,
            loose: Loose {
                prefix: true,
                spelling: false,
            },
            how: How::Phrase,
        };
        assert!(look.finds("ואמר ליה") && !look.finds("ויאמר ליה"));
        assert!(look.bars("אמר לרבא") && !look.bars("אמר רבה"));
        // Two words joined are not left out as if each stood alone.
        assert!(Asked::joined("אמר -על־כן", "") && Asked::joined("אמר", "רבא על-כן"));
        assert!(!Asked::joined("אמר על־כן -רבא", "אביי רבה"));
    }
    #[test]
    fn text_of_results() {
        let (show, same) = shown("אָמַר רמב״ם, על־כן - (שו\"ע).");
        assert_eq!(show, ["אמר", "רמב״ם,", "על", "כן -", "(שו\"ע)."]);
        assert_eq!(same, ["אמר", "רמבמ", "על", "כנ", "שוע"]);
    }
}
