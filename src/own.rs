// Books of the user's own: those which were added in Otzaria, and those in a
// folder that was chosen here.
//
// Otzaria registers such books in user_books.db, apart from its library, and
// reads the text from the file itself each time. The same is done here: the
// names are gathered into a small library in memory, and a book is read from
// its file when it is first needed. Neither the files nor Otzaria's databases
// are ever written to. All numbers of these books, of their lines and of their
// categories are below zero, so that they are never taken for the library's.
use crate::db::{clean, Library, Result};
use crate::files::{self, Kind};
use crate::parser::norm;
use rusqlite::{params, Connection, OpenFlags};
use std::{
    cell::RefCell,
    collections::{HashMap, HashSet},
    hash::{Hash, Hasher},
    path::{Path, PathBuf},
    time::UNIX_EPOCH,
};

/// Room for the lines of one book in the number of a line.
const ROOM: i64 = 1 << 24;
/// Books of the chosen folder are numbered from here.
const FOLDER: i64 = 1 << 24;
const MOST: usize = 5000;
const ROOT: &str = "ספרים אישיים";

struct Source {
    path: PathBuf,
    kind: Kind,
    /// Lines which Otzaria keeps by itself: the database and the book in it.
    stored: Option<(PathBuf, i64)>,
    /// The size and the time of the file as it was read.
    loaded: Option<(u64, i64)>,
}
impl Source {
    /// The file whose time tells that the text has changed.
    fn watched(&self) -> &Path {
        self.stored.as_ref().map_or(&self.path, |s| &s.0)
    }
    /// The lines of the book, and the references Otzaria gives them.
    fn rows(&self, bid: i64, caches: &[PathBuf], now: (u64, i64)) -> Result<Rows> {
        if let Some((db, id)) = &self.stored {
            let list = stored(db, *id)?;
            let text = list.iter().map(|l| l.1.as_str()).collect::<Vec<_>>();
            let rows = files::parse("txt", text.join("\n").as_bytes())?;
            // Lines are one to one only when none of them is broken.
            let refs = if rows.len() == list.len() {
                list.into_iter().map(|l| l.2).collect()
            } else {
                vec![]
            };
            return Ok((rows, refs));
        }
        let rows = match self.kind {
            Kind::Pdf => {
                use std::sync::atomic::Ordering::Relaxed;
                if !crate::PDF_TEXT.load(Relaxed) || scanned(&self.path, now) {
                    return Err(Box::new(Outside { bid, why: None }));
                }
                let pages = unread(bid, crate::pdf::text_of(&self.path))?;
                if !crate::pdf::has_text(&pages) {
                    remember_scanned(&self.path, now);
                    return Err(Box::new(Outside { bid, why: None }));
                }
                files::pages(&pages)
            }
            Kind::Read => files::read(&self.path)?,
            Kind::Cached => {
                let ext = files::extension(&self.path);
                let text = converted(caches, &self.path, now).ok_or_else(|| {
                    format!("עיון אינה קוראת קובצי {ext} בעצמה. אפשר לפתוח את הספר פעם אחת באוצריא, או לשמור אותו כקובץ DOCX")
                })?;
                files::parse("txt", text.as_bytes())?
            }
        };
        Ok((rows, vec![]))
    }
}
type Rows = (Vec<files::Row>, Vec<Option<String>>);
#[derive(Default)]
pub struct Files {
    list: RefCell<HashMap<i64, Source>>,
    caches: Vec<PathBuf>,
    pub stamp: u64,
}
/// A book which is opened by another program: a PDF file with no text, or
/// one that could not be read (damaged, locked by a password, too big, or
/// too slow). `why` says what went wrong, when something did.
#[derive(Debug)]
pub struct Outside {
    pub bid: i64,
    pub why: Option<String>,
}
impl std::fmt::Display for Outside {
    fn fmt(&self, f: &mut std::fmt::Formatter) -> std::fmt::Result {
        match &self.why {
            Some(why) => write!(f, "עיון לא הצליחה לקרוא את קובץ ה־PDF: {why}"),
            None => f.write_str("זה קובץ PDF, ואין בו טקסט שעיון יכולה להציג"),
        }
    }
}
/// A PDF file that could not be read still opens in another program.
fn unread(bid: i64, pages: Result<Vec<String>>) -> Result<Vec<String>> {
    pages.map_err(|e| {
        Box::new(Outside {
            bid,
            why: Some(e.to_string()),
        }) as _
    })
}
impl std::error::Error for Outside {}

/// Scanned PDF files, which have only pictures and no text. They are written
/// down by size and time, so that they are not read again in vain.
/// The numbers that books of a folder were given. The number of a book comes
/// from its path, and two paths may come to one number; then one of them moves
/// aside. Which one is written here, so that a file added or removed another
/// day does not change the number of a book and part its notes from it.
fn numbers_file() -> PathBuf {
    crate::config().with_file_name("own-ids.txt")
}
static NUMBERS: std::sync::Mutex<()> = std::sync::Mutex::new(());
/// The number of each of these paths, by what was written before and then by
/// the path itself. `taken` says whether a number already belongs to a book.
fn numbers(paths: &[String], base: impl Fn(&str) -> i64, taken: impl Fn(i64) -> bool) -> Vec<i64> {
    let _one = NUMBERS.lock();
    let file = numbers_file();
    let mut kept: HashMap<String, i64> = std::fs::read_to_string(&file)
        .unwrap_or_default()
        .lines()
        .filter_map(|l| {
            let (id, path) = l.split_once('\t')?;
            Some((path.to_string(), id.parse().ok()?))
        })
        .collect();
    let mut used: HashSet<i64> = kept.values().copied().collect();
    let before = kept.len();
    let out = paths
        .iter()
        .map(|p| {
            if let Some(id) = kept.get(p) {
                return *id;
            }
            let mut id = base(p);
            while used.contains(&id) || taken(id) {
                id += 1
            }
            used.insert(id);
            kept.insert(p.clone(), id);
            id
        })
        .collect();
    if kept.len() != before {
        let mut lines: Vec<_> = kept.iter().map(|(p, id)| format!("{id}\t{p}")).collect();
        lines.sort();
        // Written whole beside the list and then put in its place.
        let temp = file.with_extension(format!("{}.tmp", std::process::id()));
        if std::fs::create_dir_all(file.parent().unwrap_or(Path::new("."))).is_ok()
            && std::fs::write(&temp, lines.join("\n")).is_ok()
            && std::fs::rename(&temp, &file).is_err()
        {
            let _ = std::fs::remove_file(temp);
        }
    }
    out
}
fn scanned_list() -> PathBuf {
    crate::config().with_file_name("scanned.txt")
}
fn scanned_line(path: &Path, (size, time): (u64, i64)) -> String {
    format!("{size}\t{time}\t{}", path.display())
}
fn scanned(path: &Path, now: (u64, i64)) -> bool {
    let line = scanned_line(path, now);
    std::fs::read_to_string(scanned_list()).is_ok_and(|t| t.lines().any(|l| l == line))
}
fn remember_scanned(path: &Path, now: (u64, i64)) {
    let file = scanned_list();
    let mut list = std::fs::read_to_string(&file).unwrap_or_default();
    // Only files that are still there, so that the list does not grow forever.
    list = list
        .lines()
        .filter(|l| {
            l.splitn(3, '\t')
                .nth(2)
                .is_some_and(|p| Path::new(p).is_file())
        })
        .filter(|l| !l.ends_with(&format!("\t{}", path.display())))
        .map(|l| format!("{l}\n"))
        .collect();
    list += &scanned_line(path, now);
    list.push('\n');
    let _ = std::fs::create_dir_all(file.parent().unwrap());
    let _ = std::fs::write(file, list);
}

pub fn chosen_file() -> PathBuf {
    crate::config().with_file_name("own.txt")
}
#[cfg(test)]
thread_local! {
    /// A folder for one test, instead of what the reader has chosen.
    pub static CHOSEN: RefCell<Option<PathBuf>> = const { RefCell::new(None) };
}
/// The folder of books which was chosen here.
pub fn folder() -> Option<PathBuf> {
    if cfg!(test) {
        #[cfg(test)]
        return CHOSEN.with(|c| c.borrow().clone());
    }
    let s = std::fs::read_to_string(chosen_file()).ok()?;
    Some(PathBuf::from(s.trim())).filter(|p| p.is_absolute())
}
/// Where Otzaria may keep its databases, beside the library or by itself.
fn homes(db: &Path) -> Vec<PathBuf> {
    let near = db
        .ancestors()
        .skip(1)
        .take(2)
        .map(|p| p.join("databases"))
        .collect::<Vec<_>>();
    std::iter::once(crate::appdata().join("otzaria").join("databases"))
        .chain(near)
        .collect()
}
fn register(db: &Path) -> Option<PathBuf> {
    homes(db)
        .into_iter()
        .map(|p| p.join("user_books.db"))
        .find(|p| p.is_file())
}
/// The size of a file and its time, in milliseconds as Otzaria counts them.
fn mark(p: &Path) -> Option<(u64, i64)> {
    let m = std::fs::metadata(p).ok()?;
    let t = m.modified().ok()?.duration_since(UNIX_EPOCH).ok()?;
    Some((m.len(), t.as_millis() as i64))
}
/// Open a database of Otzaria so that nothing at all is written beside it.
pub(crate) fn peek(p: &Path) -> Result<Connection> {
    let mut wal = p.as_os_str().to_owned();
    wal.push("-wal");
    let busy = std::fs::metadata(&wal).is_ok_and(|m| m.len() > 0);
    let flags = OpenFlags::SQLITE_OPEN_READ_ONLY | OpenFlags::SQLITE_OPEN_NO_MUTEX;
    let c = if busy {
        Connection::open_with_flags(p, flags)?
    } else {
        // Without a journal the file is complete, and needs no lock either.
        let mut uri = String::from("file:");
        let text = p.to_string_lossy().replace('\\', "/");
        // A drive begins after a slash, and a share after four.
        if !text.starts_with('/') {
            uri.push('/')
        } else if text.starts_with("//") {
            uri.push_str("//")
        }
        for ch in text.chars() {
            match ch {
                '%' => uri.push_str("%25"),
                '?' => uri.push_str("%3f"),
                '#' => uri.push_str("%23"),
                _ => uri.push(ch),
            }
        }
        uri.push_str("?immutable=1");
        Connection::open_with_flags(uri, flags | OpenFlags::SQLITE_OPEN_URI)?
    };
    c.busy_timeout(std::time::Duration::from_secs(2))?;
    c.execute_batch("pragma query_only=on; pragma trusted_schema=off;")?;
    Ok(c)
}
/// The books in a folder, with the folders which lead to each.
fn walk(dir: &Path, up: &[String], out: &mut Vec<(Vec<String>, PathBuf)>) {
    let Ok(list) = std::fs::read_dir(dir) else {
        return;
    };
    let mut list = list.flatten().collect::<Vec<_>>();
    list.sort_by_key(|e| e.file_name());
    for e in list {
        let name = e.file_name().to_string_lossy().into_owned();
        // Links are not followed, so a folder can not lead back to itself.
        let Ok(t) = e.file_type() else { continue };
        if out.len() >= MOST || name.starts_with(['.', '~']) {
            continue;
        }
        if t.is_dir() && up.len() < 8 {
            let mut up = up.to_vec();
            up.push(name);
            walk(&e.path(), &up, out)
        } else if t.is_file() && files::kind(&files::extension(&e.path())).is_some() {
            out.push((up.to_vec(), e.path()))
        }
    }
}
fn listed() -> Vec<(Vec<String>, PathBuf)> {
    let mut out = vec![];
    if let Some(dir) = folder() {
        let name = dir
            .file_name()
            .map_or("תיקייה".into(), |n| n.to_string_lossy().into_owned());
        walk(&dir, &[name], &mut out)
    }
    out
}
fn hash(v: impl Hash) -> u64 {
    // The same in every run, for the numbers of books depend on it.
    #[derive(Default)]
    struct Fnv(u64);
    impl Hasher for Fnv {
        fn finish(&self) -> u64 {
            self.0
        }
        fn write(&mut self, b: &[u8]) {
            for b in b {
                self.0 = (self.0 ^ *b as u64).wrapping_mul(1099511628211)
            }
        }
    }
    let mut h = Fnv(0xcbf29ce484222325);
    v.hash(&mut h);
    h.finish()
}
/// Changes whenever a book is added or removed, in Otzaria or in the folder.
pub fn stamp(db: &Path) -> u64 {
    let base = register(db);
    let wal = base.as_ref().map(|p| p.with_file_name("user_books.db-wal"));
    let mark = |p: &Option<PathBuf>| p.as_deref().and_then(mark);
    hash((mark(&base), mark(&wal), listed())).max(1)
}

struct Shelf<'a> {
    c: &'a Connection,
    taken: &'a HashSet<String>,
    used: HashSet<String>,
    list: HashMap<i64, Source>,
    titles: Vec<(i64, String)>,
}
impl Shelf<'_> {
    fn category(&self, id: i64, parent: Option<i64>, title: &str, order: f64) -> Result<()> {
        self.c.execute(
            "insert or ignore into category values(?,?,?,?)",
            params![-id, parent.map(|p| -p), title, order],
        )?;
        Ok(())
    }
    /// A name by which this book alone is called.
    fn unique(&mut self, title: &str) -> String {
        let title = clean(title);
        let mut name = title.clone();
        let mut n = 1;
        while self.taken.contains(&norm(&name)) || !self.used.insert(norm(&name)) {
            name = match n {
                1 => format!("{title} (אישי)"),
                n => format!("{title} (אישי {n})"),
            };
            n += 1
        }
        name
    }
    fn book(
        &mut self,
        id: i64,
        cat: Option<i64>,
        title: &str,
        order: f64,
        s: Source,
    ) -> Result<()> {
        let name = self.unique(title);
        self.c.execute(
            "insert into book values(?,?,?,?)",
            params![-id, cat.map(|c| -c), name, order],
        )?;
        self.titles.push((-id, name));
        self.list.insert(-id, s);
        Ok(())
    }
    /// The books which were added in Otzaria.
    fn otzaria(&mut self, path: &Path) -> Result<()> {
        let u = peek(path)?;
        // Whole numbers in some of its versions, and fractions in others.
        let order = |r: &rusqlite::Row| {
            Ok::<_, rusqlite::Error>(r.get::<_, Option<f64>>(3)?.unwrap_or(0.0))
        };
        {
            let mut st = u.prepare("select id,parentId,title,orderIndex from category")?;
            let mut rows = st.query([])?;
            while let Some(r) = rows.next()? {
                self.category(r.get(0)?, r.get(1)?, &r.get::<_, String>(2)?, order(r)?)?
            }
        }
        let has = |sql: &str| u.prepare(sql).is_ok();
        let place = if has("select filePath from book") {
            "filePath"
        } else {
            "null"
        };
        let mut st = u.prepare(&format!("select b.id,b.categoryId,b.title,b.orderIndex,{place},exists(select 1 from line l where l.bookId=b.id) from book b where b.title is not null order by b.id"))?;
        let mut rows = st.query([])?;
        while let Some(r) = rows.next()? {
            let (id, cat): (i64, Option<i64>) = (r.get(0)?, r.get(1)?);
            let title: String = r.get(2)?;
            let file = PathBuf::from(r.get::<_, Option<String>>(4)?.unwrap_or_default());
            let stored = r.get::<_, bool>(5)?;
            let kind = files::kind(&files::extension(&file));
            let kind = match kind {
                Some(k) => k,
                None if stored => Kind::Read,
                None => continue,
            };
            if !(1..FOLDER).contains(&id) {
                continue;
            }
            let source = Source {
                path: file,
                kind,
                stored: stored.then(|| (path.to_owned(), id)),
                loaded: None,
            };
            self.book(id, cat, &title, order(r)?, source)?
        }
        if let Ok(mut st) = u.prepare("select bookId,term from book_acronym") {
            let rows = st.query_map([], |r| Ok((r.get::<_, i64>(0)?, r.get::<_, String>(1)?)))?;
            for (id, term) in rows.flatten() {
                self.c
                    .execute("insert into book_acronym values(?,?)", params![-id, term])?;
            }
        }
        Ok(())
    }
    /// The books of the folder which was chosen here.
    fn folder(&mut self) -> Result<()> {
        let list = listed();
        if list.is_empty() {
            return Ok(());
        }
        let root: Option<i64> = self
            .c
            .query_row(
                "select -id from category where title=? and parentId is null",
                [ROOT],
                |r| r.get(0),
            )
            .ok();
        let mut next = FOLDER;
        let root = match root {
            Some(id) => id,
            None => {
                self.category(next, None, ROOT, 0.0)?;
                next += 1;
                next - 1
            }
        };
        // What Otzaria has already registered is not shown twice.
        let same = |p: &Path| p.to_string_lossy().replace('/', "\\").to_lowercase();
        let known = self
            .list
            .values()
            .map(|s| same(&s.path))
            .collect::<HashSet<_>>();
        let mut cats = HashMap::<Vec<String>, i64>::new();
        let list: Vec<_> = list
            .into_iter()
            .filter(|(_, path)| !known.contains(&same(path)))
            .collect();
        let paths: Vec<String> = list.iter().map(|(_, path)| same(path)).collect();
        // By the path, so that a note finds its book again another day.
        let ids = numbers(
            &paths,
            |p| FOLDER + (hash(p) % (1 << 26)) as i64,
            |id| self.list.contains_key(&-id),
        );
        for (n, ((up, path), id)) in list.into_iter().zip(ids).enumerate() {
            let mut cat = root;
            for i in 1..=up.len() {
                cat = match cats.get(&up[..i]) {
                    Some(id) => *id,
                    None => {
                        self.category(next, Some(cat), &up[i - 1], (1000 + next - FOLDER) as f64)?;
                        cats.insert(up[..i].to_vec(), next);
                        next += 1;
                        next - 1
                    }
                }
            }
            let title = path
                .file_stem()
                .map(|s| s.to_string_lossy().into_owned())
                .unwrap_or_default();
            let kind = files::kind(&files::extension(&path)).unwrap();
            let source = Source {
                path,
                kind,
                stored: None,
                loaded: None,
            };
            self.book(id, Some(cat), &title, n as f64, source)?
        }
        Ok(())
    }
}

type Stored = (i64, String, Option<String>);
/// The lines which Otzaria itself holds of a book, and their references.
fn stored(db: &Path, book: i64) -> Result<Vec<Stored>> {
    let u = peek(db)?;
    let mut st =
        u.prepare("select lineIndex,content,heRef from line where bookId=? order by lineIndex")?;
    let rows = st.query_map([book], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))?;
    Ok(rows.collect::<rusqlite::Result<_>>()?)
}
/// The text which Otzaria has made of a file, if the file is still the same.
fn converted(caches: &[PathBuf], file: &Path, now: (u64, i64)) -> Option<String> {
    let c = peek(caches.iter().find(|p| p.is_file())?).ok()?;
    let name = file.to_string_lossy();
    c.query_row(
        "select text from docx_text_cache where (filePath=?1 or substr(filePath,1,length(?1)+1)=?1||'#') and fileSize=?2 and lastModified=?3 order by length(text) limit 1",
        params![name, now.0 as i64, now.1],
        |r| r.get(0),
    )
    .ok()
}

impl Library {
    /// The user's own books, under names which the library does not use.
    pub fn own(db: &Path, taken: &HashSet<String>) -> Result<Self> {
        let c = Connection::open_in_memory()?;
        c.execute_batch(
            "create table category(id integer primary key,parentId,title,orderIndex);
             create table book(id integer primary key,categoryId,title,orderIndex);
             create table line(id integer primary key,bookId,lineIndex,heRef,content);
             create index line_place on line(bookId,lineIndex);
             create table tocText(id integer primary key,text);
             create table tocEntry(id integer primary key,bookId,level,textId,lineId);
             create index toc_book on tocEntry(bookId);
             create table line_note(lineId,noteIndex,charPos,body);
             create index note_line on line_note(lineId);
             create table book_acronym(bookId,term);",
        )?;
        let mut files = Files {
            stamp: stamp(db),
            caches: homes(db).into_iter().map(|p| p.join("cache.db")).collect(),
            ..Default::default()
        };
        let mut shelf = Shelf {
            c: &c,
            taken,
            used: HashSet::new(),
            list: HashMap::new(),
            titles: vec![],
        };
        c.execute_batch("begin")?;
        if let Some(p) = register(db) {
            // A register that can not be read must not hide the folder.
            let _ = shelf.otzaria(&p);
        }
        shelf.folder()?;
        let (list, titles) = (shelf.list, shelf.titles);
        c.execute_batch("commit")?;
        files.list = RefCell::new(list);
        let mut lib = Self::bare(c, files);
        lib.load_shelf(&titles);
        Ok(lib)
    }
    /// How many books of the user's own there are.
    pub fn own_count(&self) -> usize {
        self.files.as_ref().map_or(0, |f| f.list.borrow().len())
    }
    pub fn own_stamp(&self) -> u64 {
        self.files.as_ref().map_or(0, |f| f.stamp)
    }
    /// The file of a book, to be opened by another program.
    pub fn own_file(&self, bid: i64) -> Option<PathBuf> {
        let list = self.files.as_ref()?.list.borrow();
        let s = list.get(&bid)?;
        // Only a document is handed to another program, never a program or a
        // script that a changed list of books might name.
        let document = files::kind(&files::extension(&s.path)).is_some();
        (document && s.path.is_absolute() && s.path.is_file()).then(|| s.path.clone())
    }
    /// Changes with the text of a book. None when its file is missing.
    pub(crate) fn own_mark(&self, bid: i64) -> Option<u64> {
        let list = self.files.as_ref()?.list.borrow();
        mark(list.get(&bid)?.watched()).map(hash)
    }
    /// Changes with the text of any of the books.
    pub(crate) fn own_marks(&self) -> u64 {
        let Some(files) = &self.files else { return 0 };
        let mut all = files
            .list
            .borrow()
            .iter()
            .map(|(id, s)| (*id, mark(s.watched())))
            .collect::<Vec<_>>();
        all.sort_unstable();
        hash(all)
    }
    /// The books that are PDF files without text, as far as is known now.
    pub fn scanned_books(&self) -> HashSet<i64> {
        let Some(files) = &self.files else {
            return HashSet::new();
        };
        let known = std::fs::read_to_string(scanned_list()).unwrap_or_default();
        if known.is_empty() {
            return HashSet::new();
        }
        let known = known.lines().collect::<HashSet<_>>();
        let list = files.list.borrow();
        list.iter()
            .filter(|(_, s)| s.kind == Kind::Pdf)
            .filter(|(_, s)| {
                mark(&s.path).is_some_and(|now| known.contains(scanned_line(&s.path, now).as_str()))
            })
            .map(|(bid, _)| *bid)
            .collect()
    }
    /// Notes the scanned PDF files among the books of a list of the shelf.
    pub fn note_scanned(&self, v: &mut serde_json::Value) {
        let scanned = self.scanned_books();
        for b in v["books"].as_array_mut().into_iter().flatten() {
            if b[0].as_i64().is_some_and(|bid| scanned.contains(&bid)) {
                if let Some(b) = b.as_array_mut() {
                    b.push("ללא טקסט".into())
                }
            }
        }
    }
    /// The text of a book for searching: each line, and then its notes. It is
    /// read without being kept here. A PDF file without text, or when PDF
    /// files are not read, has no lines.
    pub(crate) fn own_lines(&self, bid: i64) -> Result<Vec<(u32, String)>> {
        let files = self.files.as_ref().ok_or("אין ספרים אישיים")?;
        let list = files.list.borrow();
        let s = list.get(&bid).ok_or("הספר אינו במאגר")?;
        let now = mark(s.watched()).ok_or("הקובץ אינו במקומו")?;
        let rows = match s.rows(bid, &files.caches, now) {
            // A file that could not be read counts as unread in the search.
            Err(e) if e.downcast_ref::<Outside>().is_some_and(|o| o.why.is_none()) => {
                return Ok(vec![])
            }
            r => r?.0,
        };
        let mut out = vec![];
        for (i, r) in rows.into_iter().enumerate() {
            out.push((i as u32, clean(&r.html)));
            out.extend(r.notes.iter().map(|n| (i as u32, clean(&n.1))))
        }
        Ok(out)
    }
    /// See that the lines of a book are here, as its file is now.
    pub(crate) fn fill(&self, bid: i64) -> Result<()> {
        let Some(files) = &self.files else {
            return Ok(());
        };
        let mut list = files.list.borrow_mut();
        let Some(s) = list.get_mut(&bid) else {
            return Ok(());
        };
        let Some(now) = mark(s.watched()) else {
            return Err(format!("הקובץ של הספר אינו במקומו: {}", s.watched().display()).into());
        };
        if s.loaded == Some(now) {
            return Ok(());
        }
        // What was drawn from a former state of the file is not kept.
        s.loaded = None;
        let (rows, refs) = s.rows(bid, &files.caches, now)?;
        self.put(bid, &rows, &refs)?;
        self.tocs.borrow_mut().remove(&bid);
        s.loaded = Some(now);
        Ok(())
    }
    /// The book to which a line belongs, by the number of the line.
    pub(crate) fn fill_line(&self, lid: i64) -> Result<()> {
        if self.files.is_some() && lid < 0 {
            self.fill(lid / ROOM)?;
        }
        Ok(())
    }
    fn put(&self, bid: i64, rows: &[files::Row], refs: &[Option<String>]) -> Result<()> {
        if rows.len() as i64 >= ROOM {
            return Err("בקובץ יש יותר מדי שורות".into());
        }
        let title = self.title(bid).unwrap_or_default().to_string();
        let own = norm(&title);
        let bare = norm(title.split(" (אישי").next().unwrap_or(&title));
        let tx = self.c.unchecked_transaction()?;
        let low = bid * ROOM - ROOM;
        for sql in [
            "delete from line_note where lineId>?1 and lineId<?2",
            "delete from tocText where id>?1 and id<?2",
            "delete from tocEntry where id>?1 and id<?2",
            "delete from line where id>?1 and id<?2",
        ] {
            tx.execute(sql, [low, bid * ROOM])?;
        }
        {
            let mut line = tx.prepare("insert into line values(?,?,?,?,?)")?;
            let mut head = tx.prepare("insert into tocEntry values(?1,?2,?3,?1,?1)")?;
            let mut name = tx.prepare("insert into tocText values(?,?)")?;
            let mut note = tx.prepare("insert into line_note values(?,?,?,?)")?;
            let mut chain: Vec<(u8, String)> = vec![];
            for (i, r) in rows.iter().enumerate() {
                let id = bid * ROOM - 1 - i as i64;
                if let Some(level) = r.level {
                    let text = clean(&r.html).replace('\n', " ");
                    if !text.is_empty() {
                        name.execute(params![id, text])?;
                        head.execute(params![id, bid, level])?;
                        chain.retain(|h| h.0 < level);
                        chain.push((level, text));
                    }
                }
                let kept = refs.get(i).cloned().flatten();
                let href = kept.filter(|r| r.starts_with(&title)).or_else(|| {
                    let names = chain
                        .iter()
                        .map(|h| h.1.as_str())
                        .filter(|t| norm(t) != own && norm(t) != bare)
                        .collect::<Vec<_>>();
                    (!names.is_empty()).then(|| format!("{title}, {}", names.join(", ")))
                });
                line.execute(params![id, bid, i as i64, href, r.html])?;
                for (k, (at, text)) in r.notes.iter().enumerate() {
                    note.execute(params![id, k as i64, *at as i64, text])?;
                }
            }
        }
        tx.commit()?;
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::App;
    use serde_json::json;
    fn library(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("iyun-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(dir.join("databases")).unwrap();
        std::fs::create_dir_all(dir.join("mine").join("חבורות")).unwrap();
        Connection::open(dir.join("seforim.db"))
            .unwrap()
            .execute_batch(
                "create table category(id integer primary key,parentId integer,title text,orderIndex);
                 insert into category values(1,null,'תנך',1);
                 create table book(id integer primary key,title text,categoryId integer,orderIndex);
                 insert into book values(1,'בראשית',1,1);
                 create table line(id integer primary key,bookId integer,lineIndex integer,content text,heRef text);
                 insert into line values(1,1,0,'בראשית ברא','בראשית א א');
                 create table tocText(id integer primary key,text text);
                 create table tocEntry(id integer primary key,bookId integer,level integer,textId integer,lineId integer);",
            )
            .unwrap();
        dir
    }
    /// The register as Otzaria makes it, with a book in a file, a book whose
    /// lines it keeps by itself, and one it converted.
    fn otzaria(dir: &Path) {
        let mine = dir.join("mine");
        std::fs::write(
            mine.join("chidush.txt"),
            "<h1>חידושי</h1>\nהקדמה\n<h2>סימן א</h2>\n<b>אמר</b> רבא\nועוד\n<h2>סימן ב</h2>\nסוף",
        )
        .unwrap();
        std::fs::write(mine.join("old.doc"), b"binary").unwrap();
        std::fs::write(mine.join("scan.pdf"), b"%PDF").unwrap();
        let c = Connection::open(dir.join("databases").join("user_books.db")).unwrap();
        c.execute_batch(
            "create table category(id integer primary key,parentId integer,title text,level integer,orderIndex integer);
             insert into category values(1,null,'ספרים אישיים',0,0),(2,1,'mine',1,0);
             create table book(id integer primary key,categoryId integer,title text,orderIndex real,filePath text);
             create table line(id integer primary key,bookId integer,lineIndex integer,content text,heRef text);
             insert into line values(1,2,0,'<h2>פרק א</h2>',null),(2,2,1,'שורה שמורה','שמור, פרק א, א');
             create table book_acronym(bookId integer,term text);
             insert into book_acronym values(1,'חידו');",
        )
        .unwrap();
        let path = |n: &str| mine.join(n).to_string_lossy().into_owned();
        for (id, title, file) in [
            (1, "חידושי", path("chidush.txt")),
            (2, "שמור", String::new()),
            (3, "בראשית", path("chidush.txt")),
            (4, "ישן", path("old.doc")),
            (5, "סרוק", path("scan.pdf")),
            (6, "אבד", path("gone.txt")),
        ] {
            c.execute(
                "insert into book values(?,2,?,?,?)",
                params![id, title, id as f64, file],
            )
            .unwrap();
        }
        let (size, time) = mark(&mine.join("old.doc")).unwrap();
        let k = Connection::open(dir.join("databases").join("cache.db")).unwrap();
        k.execute_batch("create table docx_text_cache(filePath text,fileSize integer,lastModified integer,text text);")
            .unwrap();
        k.execute(
            "insert into docx_text_cache values(?,?,?,'מן המטמון')",
            params![path("old.doc") + "#legacy-word", size as i64, time],
        )
        .unwrap();
    }
    fn listing(dir: &Path) -> Vec<(PathBuf, Vec<u8>)> {
        let mut out = std::fs::read_dir(dir)
            .unwrap()
            .map(|e| e.unwrap().path())
            .map(|p| (p.clone(), std::fs::read(p).unwrap()))
            .collect::<Vec<_>>();
        out.sort();
        out
    }
    #[test]
    fn books_from_otzaria() {
        let dir = library("own");
        otzaria(&dir);
        let before = listing(&dir.join("databases"));
        let mut app = App::default();
        app.load(dir.join("seforim.db"), false).unwrap();
        let mut ask = |v| app.request(v).map_err(|e| e.to_string());
        let r = ask(json!({"op":"browse"})).unwrap();
        assert_eq!(r["cats"], json!([[1, "תנך"], [-1, "ספרים אישיים"]]));
        let r = ask(json!({"op":"browse","cat":-1})).unwrap();
        assert_eq!(r["cats"], json!([[-2, "mine"]]));
        let r = ask(json!({"op":"browse","cat":-2})).unwrap();
        assert_eq!(
            r["books"],
            json!([
                [-1, "חידושי"],
                [-2, "שמור"],
                [-3, "בראשית (אישי)"],
                [-4, "ישן"],
                [-5, "סרוק"],
                [-6, "אבד"]
            ])
        );
        // The headings, and a place opened from them.
        let r = ask(json!({"op":"headings","bid":-1})).unwrap();
        assert_eq!(r["rows"][0][1], "סימן א", "{r}");
        let r = ask(json!({"q":r["rows"][0][2]})).unwrap();
        assert_eq!(r["bid"], -1);
        assert_eq!(r["focus"], 2);
        assert_eq!(r["lines"][3], "אמר רבא", "{r}");
        let (lid, bid) = (r["ids"][3].clone(), r["bid"].clone());
        let w = ask(json!({"op":"where","bid":bid,"lid":lid})).unwrap();
        assert_eq!(w["label"], "חידושי, סימן א");
        // By name, by an abbreviation, and by a heading.
        for q in ["חידושי", "חידו", "חידושי סימן ב", "שמור", "ישן"] {
            assert!(
                ask(json!({"q":q})).unwrap()["bid"].as_i64() < Some(0),
                "{q}"
            );
        }
        let r = ask(json!({"q":"חידושי סימן ב"})).unwrap();
        assert!(r["lines"].to_string().contains("סוף"), "{r}");
        let r = ask(json!({"q":"ישן"})).unwrap();
        assert_eq!(r["lines"], json!(["מן המטמון"]));
        // The library comes first where the names are alike.
        assert_eq!(ask(json!({"q":"בראשית א א"})).unwrap()["bid"], 1);
        assert!(ask(json!({"q":"סרוק"})).unwrap_err().contains("PDF"));
        assert!(ask(json!({"q":"אבד"})).unwrap_err().contains("gone.txt"));
        let links = ask(json!({"op":"links","bid":-1,"ids":[lid]})).unwrap();
        assert_eq!(links["groups"], json!([]));
        let r = ask(json!({"op":"inside","bid":-1,"q":"אמר רבא"})).unwrap();
        assert_eq!(r["items"].as_array().unwrap().len(), 1, "{r}");
        let r = ask(json!({"op":"titles","q":"חידושי"})).unwrap();
        assert_eq!(r["books"][0], json!([-1, "חידושי"]));
        // A file which was changed is read again.
        std::fs::write(dir.join("mine").join("chidush.txt"), "חדש לגמרי").unwrap();
        let r = ask(json!({"q":"חידושי"})).unwrap();
        assert_eq!(r["lines"], json!(["חדש לגמרי"]));
        drop(app);
        assert!(listing(&dir.join("databases")) == before);
        std::fs::remove_dir_all(dir).unwrap();
    }
    #[test]
    fn books_from_a_folder() {
        let dir = library("folder");
        std::fs::write(dir.join("mine").join("א.txt"), "תוכן").unwrap();
        std::fs::write(
            dir.join("mine").join("חבורות").join("שיעור.md"),
            "# שער\nדברים",
        )
        .unwrap();
        std::fs::write(dir.join("mine").join("x.exe"), "no").unwrap();
        let mut app = App::default();
        app.load(dir.join("seforim.db"), false).unwrap();
        assert_eq!(
            app.request(json!({"op":"browse"})).unwrap()["cats"][1],
            json!(null)
        );
        CHOSEN.with(|c| *c.borrow_mut() = Some(dir.join("mine")));
        let r = app.request(json!({"op":"browse"})).unwrap();
        let root = r["cats"][1].clone();
        assert_eq!(root[1], ROOT);
        let r = app.request(json!({"op":"browse","cat":root[0]})).unwrap();
        let r = app
            .request(json!({"op":"browse","cat":r["cats"][0][0]}))
            .unwrap();
        assert_eq!(r["books"][0][1], "א");
        assert_eq!(r["cats"][0][1], "חבורות");
        let r = app.request(json!({"q":"שיעור"})).unwrap();
        assert_eq!(r["lines"], json!(["שער", "דברים"]));
        // The same numbers another day.
        let bid = r["bid"].clone();
        std::fs::write(dir.join("mine").join("0.txt"), "ועוד").unwrap();
        let mut again = App::default();
        again.load(dir.join("seforim.db"), false).unwrap();
        assert_eq!(again.request(json!({"q":"שיעור"})).unwrap()["bid"], bid);
        CHOSEN.with(|c| *c.borrow_mut() = None);
        drop((app, again));
        std::fs::remove_dir_all(dir).unwrap();
    }
    #[test]
    fn own_books_without_an_index() {
        // No index of Otzaria: the words are still found in the user's own
        // books, and the answer says that the library was not searched.
        let dir = library("noindex");
        std::fs::write(
            dir.join("mine").join("שיעורים.txt"),
            "# פתיחה\nדין הנאה מאיסורין\nשורה אחרת",
        )
        .unwrap();
        CHOSEN.with(|c| *c.borrow_mut() = Some(dir.join("mine")));
        let mut app = App::default();
        app.load(dir.join("seforim.db"), false).unwrap();
        let r = app.request(json!({"op":"words","q":"הנאה"})).unwrap();
        assert_eq!(r["total"], 1, "{r}");
        assert_eq!(r["ownOnly"], true);
        assert!(
            r["items"][0]["ref"].as_str().unwrap().contains("שיעורים"),
            "{r}"
        );
        // Only in chosen books, or in a whole category; also of the user's own.
        std::fs::write(dir.join("mine").join("אחר.txt"), "# פתיחה\nעוד בדין הנאה").unwrap();
        let mut two = App::default();
        two.load(dir.join("seforim.db"), false).unwrap();
        let mut total = |within| {
            two.request(json!({"op":"words","q":"הנאה","within":within}))
                .unwrap()["total"]
                .clone()
        };
        assert_eq!(total(json!(null)), 2);
        let bid = r["items"][0]["bid"].clone();
        assert_eq!(total(json!({"books":[bid]})), 1);
        let mut third = App::default();
        third.load(dir.join("seforim.db"), false).unwrap();
        let cats = third.request(json!({"op":"browse"})).unwrap()["cats"].clone();
        let own = cats
            .as_array()
            .unwrap()
            .iter()
            .find(|c| c[1] == ROOT)
            .unwrap()[0]
            .clone();
        assert!(own.as_i64().unwrap() < 0);
        assert_eq!(total(json!({"cats":[own],"books":[]})), 2);
        // They are found again by name when the numbers are others.
        let title = third.request(json!({"op":"about","bid":bid})).unwrap()["title"].clone();
        let v = third.request(json!({"op":"chosen","items":[{"id":-5,"title":title},{"id":own,"title":ROOT,"cat":true},{"id":7777,"title":"אין כזה"}]})).unwrap();
        assert_eq!(v["items"][0]["id"], bid, "{v}");
        assert_eq!(
            v["items"][1],
            json!({"id":own,"title":ROOT,"cat":true}),
            "{v}"
        );
        assert_eq!(v["items"][2]["gone"], true, "{v}");
        drop((two, third));
        let none = app
            .request(json!({"op":"words","q":"מילה שאיננה"}))
            .unwrap();
        assert_eq!(none["total"], 0);
        // Switched off in the settings: as before, the index is asked for.
        let off = app.request(json!({"op":"words","q":"הנאה","ownWithoutIndex":false}));
        assert_eq!(off.unwrap_err().to_string(), crate::words::MISSING);
        // In the commentaries of a source the library itself is needed.
        let within = app.request(json!({"op":"words","q":"הנאה","within":{"bid":1}}));
        assert_eq!(within.unwrap_err().to_string(), crate::words::MISSING);
        CHOSEN.with(|c| *c.borrow_mut() = None);
        drop(app);
        std::fs::remove_dir_all(dir).unwrap();
    }
    #[test]
    fn pdf_files_by_page() {
        // A PDF with text is searched, and a hit is named by its page. A
        // scanned one has no lines, opens in another program and is noted.
        let _switch = crate::PDF_SWITCH.lock();
        let dir = library("pdf");
        let data = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("tests/data/pdf");
        for f in ["mixed.pdf", "scanned.pdf"] {
            std::fs::copy(data.join(f), dir.join("mine").join(f)).unwrap();
        }
        CHOSEN.with(|c| *c.borrow_mut() = Some(dir.join("mine")));
        let mut app = App::default();
        app.load(dir.join("seforim.db"), false).unwrap();
        let r = app.request(json!({"op":"words","q":"בדף"})).unwrap();
        assert_eq!(r["total"], 1, "{r}");
        assert_eq!(r["items"][0]["ref"], "mixed, עמוד 3", "{r}");
        let r = app.request(json!({"op":"words","q":"השמים"})).unwrap();
        assert_eq!(r["items"][0]["ref"], "mixed, עמוד 1", "{r}");
        assert_eq!(r["noText"], 1, "{r}");
        let text = app.request(json!({"q":"mixed"})).unwrap();
        assert!(
            text["lines"].to_string().contains("פרק 12 בדף abc סוף"),
            "{text}"
        );
        let opened = app.request(json!({"q":"scanned"}));
        assert!(opened.unwrap_err().is::<Outside>());
        // The whole tree of the own books, branch by branch.
        let mut notes = vec![];
        let mut open = vec![json!({"op":"browse"})];
        while let Some(ask) = open.pop() {
            let r = app.request(ask).unwrap();
            for c in r["cats"].as_array().unwrap() {
                if c[0].as_i64().is_some_and(|id| id < 0) {
                    open.push(json!({"op":"browse","cat":c[0]}))
                }
            }
            for b in r["books"].as_array().unwrap() {
                notes.push((b[1].as_str().unwrap().to_string(), b.get(2).cloned()))
            }
        }
        assert!(
            notes.contains(&("scanned".into(), Some(json!("ללא טקסט")))),
            "{notes:?}"
        );
        assert!(notes.contains(&("mixed".into(), None)), "{notes:?}");
        // With the setting off, PDF files are not read, as before.
        crate::PDF_TEXT.store(false, std::sync::atomic::Ordering::Relaxed);
        let mut again = App::default();
        again.load(dir.join("seforim.db"), false).unwrap();
        let off = again.request(json!({"op":"words","q":"בדף"})).unwrap();
        crate::PDF_TEXT.store(true, std::sync::atomic::Ordering::Relaxed);
        assert_eq!(off["total"], 0, "{off}");
        CHOSEN.with(|c| *c.borrow_mut() = None);
        drop((app, again));
        std::fs::remove_dir_all(dir).unwrap();
    }
    /// Two files whose paths come to one number: a file that is added later
    /// does not push the book that was there to another number.
    #[test]
    fn a_book_keeps_its_number_when_another_file_comes_to_the_same() {
        let dir = library("number");
        let mine = dir.join("mine");
        let same = |p: &Path| p.to_string_lossy().replace('/', "\\").to_lowercase();
        let base = |name: &str| hash(same(&mine.join(name))) % (1 << 26);
        // Two names of one number. The first of them in the order of the folder comes later.
        let mut seen = HashMap::new();
        let (early, late) = (0..)
            .find_map(|n| {
                let name = format!("{n:07}.txt");
                seen.insert(base(&name), name.clone())
                    .map(|other| (other, name))
            })
            .unwrap();
        assert!(early < late && base(&early) == base(&late));
        CHOSEN.with(|c| *c.borrow_mut() = Some(mine.clone()));
        let number = |name: &str| {
            let mut app = App::default();
            app.load(dir.join("seforim.db"), false).unwrap();
            app.request(json!({"q":name.trim_end_matches(".txt")}))
                .unwrap()["bid"]
                .as_i64()
                .unwrap()
        };
        std::fs::write(mine.join(&late), "ראשון בזמן").unwrap();
        let before = number(&late);
        std::fs::write(mine.join(&early), "בא אחריו").unwrap();
        assert_eq!(
            number(&late),
            before,
            "the book that was there keeps its number"
        );
        assert_ne!(number(&early), before, "and the new one has another");
        std::fs::remove_file(mine.join(&late)).unwrap();
        std::fs::write(mine.join(&late), "חזר").unwrap();
        assert_eq!(number(&late), before, "also after it was away");
        CHOSEN.with(|c| *c.borrow_mut() = None);
        std::fs::remove_dir_all(dir).unwrap();
    }
    #[test]
    fn only_documents_are_given_to_another_program() {
        let dir = library("outside");
        otzaria(&dir);
        // A list of books that was changed to name a script as the file of a
        // book whose lines are kept in the database.
        let script = dir.join("mine").join("run.bat");
        std::fs::write(&script, b"echo").unwrap();
        let c = Connection::open(dir.join("databases").join("user_books.db")).unwrap();
        c.execute(
            "update book set filePath=? where id=2",
            [script.to_string_lossy()],
        )
        .unwrap();
        drop(c);
        let mut app = App::default();
        app.load(dir.join("seforim.db"), false).unwrap();
        let own = app.own.as_ref().unwrap();
        assert_eq!(own.own_file(-2), None, "a script is not opened");
        assert!(
            own.own_file(-5).is_some_and(|p| p.ends_with("scan.pdf")),
            "a PDF file is"
        );
        drop(app);
        std::fs::remove_dir_all(dir).unwrap();
    }
    #[test]
    fn unreadable_pdf_files_open_outside() {
        // A damaged file, one locked by a password and one too big: each is
        // offered to another program, with what went wrong.
        let _switch = crate::PDF_SWITCH.lock();
        let dir = library("pdfbad");
        let data = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("tests/data/pdf");
        let mine = dir.join("mine");
        std::fs::write(
            mine.join("damaged.pdf"),
            b"%PDF-1.4\n1 0 obj << /Type /Catalog",
        )
        .unwrap();
        std::fs::copy(data.join("locked.pdf"), mine.join("locked.pdf")).unwrap();
        let big = std::fs::File::create(mine.join("big.pdf")).unwrap();
        big.set_len(65 * 1024 * 1024).unwrap();
        drop(big);
        CHOSEN.with(|c| *c.borrow_mut() = Some(mine.clone()));
        let mut app = App::default();
        app.load(dir.join("seforim.db"), false).unwrap();
        for name in ["damaged", "locked", "big"] {
            let e = app.request(json!({"q":name})).unwrap_err();
            let out = e.downcast_ref::<Outside>();
            assert!(out.is_some_and(|o| o.why.is_some()), "{name}: {e}");
            assert!(
                e.to_string().starts_with("עיון לא הצליחה לקרוא"),
                "{name}: {e}"
            );
            assert!(crate::failure(e)["outside"].is_i64(), "{name}");
        }
        // A file that took too long is offered the same way.
        let slow: Result<Vec<String>> = Err("קריאת קובץ ה־PDF ארכה יותר מדי".into());
        let e = unread(7, slow).unwrap_err();
        assert_eq!(e.downcast_ref::<Outside>().map(|o| o.bid), Some(7));
        assert!(e.to_string().contains("ארכה יותר מדי"));
        // The search goes on past them.
        assert!(app.request(json!({"op":"words","q":"בדף"})).is_ok());
        CHOSEN.with(|c| *c.borrow_mut() = None);
        drop(app);
        std::fs::remove_dir_all(dir).unwrap();
    }
    #[test]
    fn numbers() {
        // The number of a line tells its book, also at both ends of the room.
        for bid in [-1, -7, -(FOLDER + (1 << 26))] {
            for i in [0, 1, ROOM - 2] {
                let id = bid * ROOM - 1 - i;
                assert_eq!(id / ROOM, bid, "{bid} {i}");
                assert!(id > bid * ROOM - ROOM && id < bid * ROOM);
                assert!(id.abs() < 1 << 53);
            }
        }
        assert_eq!(hash("א"), hash("א"));
        assert_ne!(hash("א"), hash("ב"));
    }
}
