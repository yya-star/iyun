#![cfg_attr(windows, windows_subsystem = "windows")]
// Much of the program serves the window, which is built for Windows only.
// Elsewhere, where only the engine and its tests are built, it is not dead.
#![cfg_attr(not(windows), allow(dead_code, unused_imports))]
mod about;
mod anchors;
mod beside;
mod db;
mod desk;
mod direct;
mod docx;
mod files;
mod lookup;
mod marks;
mod own;
#[cfg(windows)]
mod paper;
mod parser;
mod pdf;
mod rambam;
#[cfg(any(windows, test))]
mod search_worker;
mod shelf;
mod storage;
#[cfg(test)]
mod tests;
mod tur;
mod words;
use db::Library;
use parser::*;
use serde_json::{json, Value};
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering::Relaxed};
/// Whether the size and place of the window are written down.
static KEEP: AtomicBool = AtomicBool::new(true);
/// Set when the engine answers tests over standard input. Then it shows no
/// file dialog and starts no window or other program: a dialog that nobody
/// sees would hold the tests forever, and a test must not open programs on
/// the computer of whoever runs it.
pub static TESTING: AtomicBool = AtomicBool::new(false);
/// Whether the text of PDF files of the user's own is read, as the setting
/// says. Off, such files open in another program, as before.
pub static PDF_TEXT: AtomicBool = AtomicBool::new(true);
/// The switch above is one for the whole program. The tests run side by side,
/// so a test that turns it, or that needs it as it is, holds this meanwhile.
#[cfg(test)]
pub static PDF_SWITCH: std::sync::Mutex<()> = std::sync::Mutex::new(());
/// A file dialog of Windows, which under test answers as if cancelled.
#[cfg(windows)]
struct Dialog(Option<rfd::FileDialog>);
#[cfg(windows)]
impl Dialog {
    fn new() -> Self {
        Self((!TESTING.load(Relaxed)).then(rfd::FileDialog::new))
    }
    fn set_file_name(self, name: &str) -> Self {
        Self(self.0.map(|d| d.set_file_name(name)))
    }
    fn add_filter(self, name: &str, ext: &[&str]) -> Self {
        Self(self.0.map(|d| d.add_filter(name, ext)))
    }
    fn save_file(self) -> Option<PathBuf> {
        self.0?.save_file()
    }
    fn pick_file(self) -> Option<PathBuf> {
        self.0?.pick_file()
    }
    fn pick_folder(self) -> Option<PathBuf> {
        self.0?.pick_folder()
    }
}
/// A window which was opened from another one, for one source.
fn asked_to_open() -> Option<String> {
    let mut args = std::env::args().skip(1);
    (args.next()? == "--open").then(|| args.next()).flatten()
}
/// %APPDATA%. The tests of the engine have a folder of their own instead, so
/// that they never read or write the settings, notes or index of whoever runs
/// them.
pub fn appdata() -> PathBuf {
    #[cfg(test)]
    return tests::appdata();
    #[cfg(not(test))]
    appdata_from(std::env::var_os("APPDATA"), std::env::var_os("USERPROFILE"))
}
/// Without %APPDATA% the personal files would be written wherever the program
/// happened to be started from. They go to the usual place under the profile
/// of the user, or else to the folder of temporary files.
fn appdata_from(
    appdata: Option<std::ffi::OsString>,
    profile: Option<std::ffi::OsString>,
) -> PathBuf {
    let set = |v: Option<std::ffi::OsString>| v.filter(|v| !v.is_empty()).map(PathBuf::from);
    set(appdata)
        .or_else(|| set(profile).map(|p| p.join("AppData").join("Roaming")))
        .unwrap_or_else(|| std::env::temp_dir().join("Iyun-data"))
}
/// The requests about the personal file: settings, notes and their backups.
/// In the window they have a thread of their own, so that a note is saved at
/// once also while a long file is being read.
pub(crate) fn personal(op: Option<&str>) -> bool {
    matches!(
        op,
        Some("preferences" | "changed" | "recover" | "save" | "days" | "day")
    )
}
/// The name of the program with its version, which is written in Cargo.toml only.
pub(crate) const NAMED: &str = concat!(
    "עיון ",
    env!("CARGO_PKG_VERSION_MAJOR"),
    ".",
    env!("CARGO_PKG_VERSION_MINOR")
);
/// A request that fails in a way that nobody foresaw is answered as an error,
/// so that the thread which answers stays alive and the page is not left
/// waiting for ever.
pub(crate) fn guarded(work: impl FnOnce() -> Value) -> Value {
    std::panic::catch_unwind(std::panic::AssertUnwindSafe(work)).unwrap_or_else(|_| {
        json!({"error":"תקלה פנימית בבקשה הזאת. אפשר להמשיך לעבוד. אם היא חוזרת, כדאי לסגור את עיון ולפתוח שוב"})
    })
}
fn config() -> PathBuf {
    appdata().join("Iyun").join("library.txt")
}
fn discover() -> Vec<PathBuf> {
    let mut v = vec![];
    if let Ok(t) = std::fs::read_to_string(config()) {
        v.push(PathBuf::from(t.trim()))
    }
    let root = appdata().join("otzaria");
    for (file, k) in [
        ("otzaria_capabilities.json", "libraryDbPath"),
        ("shared_preferences.json", "flutter.key-library-path"),
    ] {
        if let Ok(t) = std::fs::read_to_string(root.join(file)) {
            if let Ok(j) = serde_json::from_str::<Value>(t.trim_start_matches('\u{feff}')) {
                if let Some(p) = j[k].as_str() {
                    let mut path = PathBuf::from(p);
                    if path.is_dir() {
                        path.push("seforim.db")
                    }
                    v.push(path)
                }
            }
        }
    }
    v.push(root.join("books/seforim.db"));
    v.push(PathBuf::from(r"C:\ProgramData\otzaria\books\seforim.db"));
    v
}
/// What went wrong, together with names to choose from when there are any.
/// The lines a request is about.
pub fn some_lines(msg: &Value) -> db::Result<Vec<i64>> {
    let ids: Vec<i64> = serde_json::from_value(msg["ids"].clone())?;
    if ids.is_empty() || ids.len() > 20000 {
        return Err("מספר שורות לא תקין".into());
    }
    Ok(ids)
}
fn failure(e: Box<dyn std::error::Error>) -> Value {
    let list = e.downcast_ref::<shelf::Choices>().map(|c| &c.list);
    let outside = e.downcast_ref::<own::Outside>().map(|o| o.bid);
    json!({"error":e.to_string(),"choices":list,"outside":outside})
}
#[derive(Default)]
struct App {
    lib: Option<Library>,
    /// Books which are not of the library but of the user.
    own: Option<Library>,
    books: Vec<Book>,
    path: PathBuf,
    words: words::Words,
    store: storage::Store,
    /// The Word document saved last. Only this one can be opened from here.
    paper: Option<PathBuf>,
}
impl App {
    fn load(&mut self, path: PathBuf, save: bool) -> db::Result<Value> {
        let lib = Library::open(&path)?;
        let count = lib.books.iter().filter(|b| b.id.is_some()).count();
        self.books = lib.books.clone();
        self.lib = Some(lib);
        self.path = path.clone();
        self.own = None;
        self.refresh_own();
        self.words = Default::default();
        if save {
            let file = config();
            let _ = std::fs::create_dir_all(file.parent().unwrap());
            let _ = std::fs::write(file, path.to_string_lossy().as_bytes());
        }
        let lib = self.lib.as_ref().unwrap();
        Ok(
            json!({"status":format!("{} ספרים במאגר · {count} ספרי יסוד",lib.shelf.titles.len()),"warning":lib.schema_warning(),"path":path}),
        )
    }
    fn request(&mut self, msg: Value) -> db::Result<Value> {
        let q = msg["q"].as_str().unwrap_or("").trim();
        if q.len() > 512 {
            return Err("הקלדה ארוכה מדי".into());
        }
        match msg["op"].as_str() {
            // Another window may have saved a note in the meantime.
            Some(op @ ("preferences" | "changed")) => {
                let file = config().with_file_name("preferences.json");
                let Some(prefs) = self.store.load(&file, op == "changed")? else {
                    return Ok(json!({}));
                };
                KEEP.store(prefs["place"] != false, Relaxed);
                PDF_TEXT.store(prefs["pdfText"] != false, Relaxed);
                if op == "changed" {
                    return Ok(json!({"prefs":prefs}));
                }
                return Ok(
                    json!({"prefs":prefs,"commentators":marks::table(),"open":asked_to_open()}),
                );
            }
            // The daily backups of the notes, and one of them to restore.
            Some("days") => {
                return Ok(storage::list_days(
                    &config().with_file_name("preferences.json"),
                ));
            }
            Some("day") => {
                let file = config().with_file_name("preferences.json");
                return Ok(
                    json!({"data":storage::read_day(&file, msg["day"].as_str().unwrap_or(""))?}),
                );
            }
            Some("recover") => {
                let file = config().with_file_name("preferences.json");
                return Ok(json!({"prefs":self.store.recover(&file)?}));
            }
            Some("save") => {
                let file = config().with_file_name("preferences.json");
                let today = msg["today"].as_str().unwrap_or("");
                let result = self.store.save(&file, &msg["prefs"], today)?;
                let keep = msg["prefs"]["place"] != false;
                PDF_TEXT.store(msg["prefs"]["pdfText"] != false, Relaxed);
                if KEEP.swap(keep, Relaxed) && !keep {
                    let _ = std::fs::remove_file(file.with_file_name("window.json"));
                }
                return Ok(result);
            }
            Some("export") => {
                let text = msg["text"].as_str().ok_or("אין מה לשמור")?;
                let name = msg["name"].as_str().unwrap_or("iyun.json");
                #[cfg(windows)]
                if let Some(path) = Dialog::new().set_file_name(name).save_file() {
                    std::fs::write(&path, text)?;
                    return Ok(json!({"saved":path}));
                }
                #[cfg(not(windows))]
                let _ = (text, name);
                return Ok(json!({"cancel":true}));
            }
            Some("import") => {
                #[cfg(windows)]
                if let Some(path) = Dialog::new().add_filter("עיון", &["json"]).pick_file() {
                    if std::fs::metadata(&path)?.len() > 16 << 20 {
                        return Err("הקובץ גדול מדי".into());
                    }
                    let text = std::fs::read_to_string(path)?;
                    let data: Value = serde_json::from_str(text.trim_start_matches('\u{feff}'))
                        .map_err(|_| "זה אינו קובץ גיבוי של עיון")?;
                    return Ok(json!({"data":data}));
                }
                return Ok(json!({"cancel":true}));
            }
            Some("words") => {
                self.refresh_own();
                let lib = self.lib.as_ref().ok_or("יש לחבר מאגר")?;
                return self.words.find(lib, self.own.as_ref(), &self.path, &msg);
            }
            Some("wordsPlace") => {
                #[cfg(windows)]
                if let Some(dir) = Dialog::new().pick_folder() {
                    self.words.choose(&dir)?;
                    return Ok(json!({"ok":true}));
                }
                return Ok(json!({"cancel":true}));
            }
            Some("word") => {
                let items = msg["items"].as_array().ok_or("אין מה לשמור")?;
                let bytes = docx::build(
                    items,
                    msg["font"].as_str().unwrap_or("David"),
                    msg["size"].as_u64().unwrap_or(12) as u32,
                    msg["justify"].as_bool().unwrap_or(false),
                );
                #[cfg(windows)]
                if let Some(path) = Dialog::new()
                    .add_filter("Word", &["docx"])
                    .set_file_name(msg["name"].as_str().unwrap_or("iyun.docx"))
                    .save_file()
                {
                    std::fs::write(&path, bytes)?;
                    self.paper = Some(path.clone());
                    return Ok(json!({"saved":path,"programs":desk::programs(false)}));
                }
                #[cfg(not(windows))]
                let _ = bytes;
                return Ok(json!({"cancel":true}));
            }
            // A page for Roshem, laid out there with the comments around the text.
            Some("ktav") => {
                let text = msg["text"].as_str().ok_or("אין מה לשמור")?;
                #[cfg(windows)]
                if let Some(path) = Dialog::new()
                    .add_filter("רושם", &["ktav"])
                    .set_file_name(msg["name"].as_str().unwrap_or("iyun.ktav"))
                    .save_file()
                {
                    std::fs::write(&path, text)?;
                    self.paper = Some(path.clone());
                    return Ok(json!({"saved":path,"programs":desk::programs(true)}));
                }
                #[cfg(not(windows))]
                let _ = text;
                return Ok(json!({"cancel":true}));
            }
            // Only the place is chosen here. The window itself writes the page.
            Some("pdf") => {
                #[cfg(windows)]
                if let Some(path) = Dialog::new()
                    .add_filter("PDF", &["pdf"])
                    .set_file_name(msg["name"].as_str().unwrap_or("iyun.pdf"))
                    .save_file()
                {
                    self.paper = Some(path.clone());
                    return Ok(json!({"pdf":path}));
                }
                return Ok(json!({"cancel":true}));
            }
            Some("pins") => {
                let ids: Vec<i64> = serde_json::from_value(msg["ids"].clone())?;
                let books: Vec<i64> = serde_json::from_value(msg["books"].clone())?;
                if ids.len() > 20000 || books.len() > 20 {
                    return Err("הקטע גדול מדי".into());
                }
                let bid = msg["bid"].as_i64().ok_or("חסר מזהה ספר")?;
                return self.lib_of(bid)?.pins(bid, &ids, &books);
            }
            Some("read") => {
                let path = self.paper.as_ref().ok_or("אין קובץ שנשמר")?;
                if !path.is_file() {
                    return Err("הקובץ אינו במקומו".into());
                }
                desk::open(path, msg["with"].as_str())?;
                return Ok(json!({"ok":true}));
            }
            Some("places") => {
                let books = &self.books;
                let unit = |bid: i64, title: &str| {
                    let kind = books.iter().find(|b| b.id == Some(bid)).map(|b| b.kind);
                    match kind {
                        Some('T') => Some("פסוק"),
                        _ if title.starts_with("משנה תורה") => Some("הלכה"),
                        _ if title == "משנה ברורה" => Some("סעיף קטן"),
                        _ if title.starts_with("משנה ") => Some("משנה"),
                        _ if [
                            "שולחן ערוך",
                            "ערוך השולחן",
                            "קיצור שולחן ערוך",
                            "חיי אדם",
                            "חכמת אדם",
                        ]
                        .iter()
                        .any(|b| title.starts_with(b)) =>
                        {
                            Some("סעיף")
                        }
                        _ => None,
                    }
                };
                let shelf = self.shelf()?;
                let list = msg["ids"].as_array().ok_or("בקשה לא תקינה")?;
                let out = list
                    .iter()
                    .map(|id| {
                        let id = id.as_i64()?;
                        let lib = if id < 0 { self.own.as_ref()? } else { shelf };
                        lib.place(id, unit).ok()
                    })
                    .collect::<Vec<_>>();
                return Ok(json!({"places":out}));
            }
            Some("browse") => {
                let cat = msg["cat"].as_i64();
                if let Some(cat) = cat.filter(|c| *c < 0) {
                    let own = self.own.as_ref().ok_or("אין ספרים אישיים")?;
                    let mut v = own.browse(Some(cat))?;
                    own.note_scanned(&mut v);
                    return Ok(v);
                }
                let mut v = self.shelf()?.browse(cat)?;
                if cat.is_none() {
                    self.refresh_own();
                    if let Some(own) = self.own.as_ref().filter(|o| o.own_count() > 0) {
                        let mut more = own.browse(None)?;
                        own.note_scanned(&mut more);
                        for k in ["cats", "books"] {
                            if let (Some(l), Some(m)) =
                                (v[k].as_array_mut(), more[k].as_array_mut())
                            {
                                l.append(m)
                            }
                        }
                    }
                }
                return Ok(v);
            }
            // The books and categories which the reader chose to search in, as
            // they are numbered in this release of the library.
            Some("chosen") => {
                self.refresh_own();
                let lib = self.lib.as_ref().ok_or("יש לחבר מאגר")?;
                let mut out = vec![];
                for item in msg["items"].as_array().ok_or("בקשה לא תקינה")? {
                    let (cat, id) = (item["cat"] == true, item["id"].as_i64().unwrap_or(0));
                    let title = item["title"].as_str().unwrap_or("");
                    let from = if id < 0 { self.own.as_ref() } else { Some(lib) };
                    let now = from.map_or(Ok(None), |l| l.still(cat, id, title))?;
                    let mut item = json!({"id":now.unwrap_or(id),"title":title});
                    if cat {
                        item["cat"] = json!(true)
                    }
                    if now.is_none() {
                        item["gone"] = json!(true)
                    }
                    out.push(item)
                }
                return Ok(json!({"items":out}));
            }
            Some("titles") => {
                let mut v = self.shelf()?.search_titles(q);
                if let Some(own) = &self.own {
                    // The user's own come first. There are few of them.
                    let mut more = own.search_titles(q);
                    own.note_scanned(&mut more);
                    let n = v["total"].as_u64().unwrap_or(0) + more["total"].as_u64().unwrap_or(0);
                    if let (Some(l), Some(m)) =
                        (v["books"].as_array_mut(), more["books"].as_array_mut())
                    {
                        m.append(l);
                        *l = std::mem::take(m)
                    }
                    v["total"] = json!(n)
                }
                return Ok(v);
            }
            // A folder of books of the user's own, or none.
            Some("ownPlace") => {
                if msg["off"] == true {
                    let _ = std::fs::remove_file(own::chosen_file());
                } else if msg["ask"] != true {
                    #[cfg(windows)]
                    match Dialog::new().pick_folder() {
                        Some(dir) => {
                            let file = own::chosen_file();
                            std::fs::create_dir_all(file.parent().unwrap())?;
                            std::fs::write(file, dir.to_string_lossy().as_bytes())?;
                        }
                        None => return Ok(json!({"cancel":true})),
                    }
                }
                self.refresh_own();
                let count = self.own.as_ref().map_or(0, |o| o.own_count());
                return Ok(json!({"folder":own::folder(),"count":count}));
            }
            Some("outside") => {
                let bid = msg["bid"].as_i64().ok_or("חסר מזהה ספר")?;
                let own = self.own.as_ref().ok_or("אין ספרים אישיים")?;
                let file = own.own_file(bid).ok_or("הקובץ אינו במקומו")?;
                desk::open(&file, None)?;
                return Ok(json!({"ok":true}));
            }
            Some("headings") => {
                let bid = msg["bid"].as_i64().ok_or("חסר מזהה ספר")?;
                return self.lib_of(bid)?.headings(bid, msg["parent"].as_i64());
            }
            Some("chain") => {
                let get = |k: &str| msg[k].as_i64().ok_or("בקשה לא תקינה");
                return self.lib_of(get("bid")?)?.chain(get("bid")?, get("lid")?);
            }
            Some("around") => {
                let get = |k: &str| msg[k].as_i64().ok_or("בקשה לא תקינה");
                let more = msg["more"].as_i64().unwrap_or(4);
                return self
                    .lib_of(get("bid")?)?
                    .around(get("bid")?, get("lid")?, more);
            }
            Some("trail") => {
                let get = |k: &str| msg[k].as_i64().ok_or("בקשה לא תקינה");
                return self.lib_of(get("bid")?)?.trail(get("bid")?, get("lid")?);
            }
            Some("heading") => {
                let bid = msg["bid"].as_i64().ok_or("חסר מזהה ספר")?;
                return self.lib_of(bid)?.find_heading(bid, q);
            }
            Some("about") => {
                let bid = msg["bid"].as_i64().ok_or("חסר מזהה ספר")?;
                return self.lib_of(bid)?.about(bid);
            }
            Some("author") => {
                return self
                    .shelf()?
                    .author(msg["id"].as_i64().ok_or("בקשה לא תקינה")?)
            }
            Some("authors") => return self.shelf()?.authors(q),
            Some("aliyah") => {
                return self
                    .shelf()?
                    .aliyah(q, msg["part"].as_u64().unwrap_or(1) as usize)
            }
            // Another window of this program, with one source open in it.
            Some("window") => {
                if TESTING.load(Relaxed) {
                    return Ok(json!({"ok":true}));
                }
                std::process::Command::new(std::env::current_exe()?)
                    .args(["--open", q])
                    .spawn()?;
                return Ok(json!({"ok":true}));
            }
            Some("openings") => return self.shelf()?.openings(q, msg["bid"].as_i64()),
            Some("inside") => {
                let bid = msg["bid"].as_i64().ok_or("חסר מזהה ספר")?;
                return self.lib_of(bid)?.inside(bid, q);
            }
            Some("where") => {
                let get = |k: &str| msg[k].as_i64().ok_or("בקשה לא תקינה");
                return self
                    .lib_of(get("bid")?)?
                    .reference(get("bid")?, get("lid")?);
            }
            Some("related") => {
                let bid = msg["bid"].as_i64().ok_or("חסר מזהה ספר")?;
                let ids: Vec<i64> = serde_json::from_value(msg["ids"].clone())?;
                if bid < 0 {
                    return Ok(json!({"kinds":[],"more":false}));
                }
                return self.shelf()?.related(bid, &ids);
            }
            Some("cue") => {
                let get = |k: &str| msg[k].as_i64().ok_or("בקשה לא תקינה");
                return self.lib_of(get("bid")?)?.cue(
                    get("bid")?,
                    get("lid")?,
                    get("at")?,
                    msg["number"].as_u64().map(|n| n as u32),
                    msg["book"].as_i64(),
                );
            }
            Some("links") | Some("texts") => {
                let bid = msg["bid"].as_i64().ok_or("חסר מזהה ספר")?;
                // Nothing in the library speaks of a book of the user's own.
                if bid < 0 && msg["op"] == "links" {
                    return Ok(json!({"groups":[]}));
                }
                let lib = self.lib_of(bid)?;
                return if msg["op"] == "links" {
                    lib.links_of(&msg)
                } else {
                    lib.texts(bid, &some_lines(&msg)?)
                };
            }
            Some("toc") => {
                let book = self
                    .books
                    .iter()
                    .find(|b| b.title == q)
                    .ok_or("ספר לא מזוהה")?;
                let items = if let Some(lib) = &self.lib {
                    lib.contents(book)?
                } else {
                    vec![]
                };
                return Ok(json!({"sections":items}));
            }
            Some("turReport") => {
                return Ok(json!({"report":self.lib.as_ref().ok_or("אין מאגר")?.tur_report()?}))
            }
            Some("catalog") => {
                let connected = self.lib.is_some();
                let list = self
                    .books
                    .iter()
                    .filter(|b| !connected || b.id.is_some())
                    .map(|b| json!([b.kind, b.title, b.aliases]))
                    .collect::<Vec<_>>();
                return Ok(json!({"books":list}));
            }
            Some("start") => {
                self.books = catalog(&[]);
                for p in discover() {
                    if p.is_file() {
                        if let Ok(v) = self.load(p, false) {
                            return Ok(v);
                        }
                    }
                }
                return Ok(json!({"status":"בחירת מאגר","path":""}));
            }
            Some("pick") => {
                #[cfg(windows)]
                if let Some(path) = Dialog::new().add_filter("Otzaria", &["db"]).pick_file() {
                    return self.load(path, true);
                }
                return Ok(json!({"cancel":true}));
            }
            _ => (),
        }
        let alone = q.strip_prefix(beside::ALONE);
        if q.starts_with(shelf::PLACE) || alone.is_some() {
            let title = alone
                .or(q.strip_prefix(shelf::PLACE))
                .and_then(shelf::Place::parts)
                .map_or("", |s| s.1);
            let lib = self.lib_named(title)?;
            let key = alone.map_or(q.to_string(), |s| format!("{}{s}", shelf::PLACE));
            let place = lib.locate(&key, 60)?.ok_or("הפניה לא תקינה")?;
            if msg["op"] == "hint" {
                return Ok(json!({"hint":place.label,"options":[]}));
            }
            let line = q
                .rsplit("::")
                .next()
                .and_then(|n| n.parse().ok())
                .unwrap_or(0);
            let id = lib.line_id(place.bid, line);
            // Open the fixed books in their usual view, with all its tools.
            let native = lib.native(place.bid, line).filter(|_| alone.is_none());
            let mut v = match native.map(|t| self.request(json!({"op":"open","q":t}))) {
                Some(Ok(v))
                    if v["ids"]
                        .as_array()
                        .is_some_and(|l| l.iter().any(|x| x.as_i64() == id)) =>
                {
                    v
                }
                _ => self.open_place(place, q, id)?,
            };
            if v["direct"]["beside"] != true {
                v["focus"] = json!(v["ids"]
                    .as_array()
                    .and_then(|l| l.iter().position(|x| x.as_i64() == id)));
            }
            return Ok(v);
        }
        let expanded = lookup::expand(q, &msg["context"]);
        let q = expanded.as_str();
        let normalized = norm(q);
        let parallel = ["טור ושוע ", "טור ושולחנ ערוכ ", "טור שוע ", "שוע וטור "]
            .iter()
            .find_map(|p| normalized.strip_prefix(p));
        let tur_query = tur::recognize(&self.books, q);
        let direct = direct::recognize(&self.books, q);
        let mut result = if let Some(addr) = parallel {
            let h = resolve(&self.books, &format!("טור {addr}"))?;
            if h.len() != 1 || h[0].book.kind != 'U' || h[0].b.is_some() {
                return Err("להשוואה יש להזין חלק וסימן".into());
            }
            Ok(h)
        } else if let Some((_, hit)) = &tur_query {
            Ok(vec![hit.clone()])
        } else if let Some(d) = &direct {
            Ok(vec![d.base.clone()])
        } else {
            resolve(&self.books, q)
        };
        // Not one of the fixed books, so look through the whole library.
        if result.is_err() && direct.is_none() && parallel.is_none() {
            let found = self.lib.as_ref().map(|lib| {
                // A name shared by many books is worth scanning only on Enter.
                lib.locate(q, if msg["op"] == "hint" { 8 } else { 60 })
            });
            // A book of the user's own, when the library has no such place.
            let found = match found {
                Some(Ok(Some(p))) => Some(Ok(Some(p))),
                other => match self.own.as_ref().map(|o| o.locate(q, 8)) {
                    Some(Ok(Some(p))) => Some(Ok(Some(p))),
                    Some(Err(e)) if e.is::<own::Outside>() => Some(Err(e)),
                    Some(Err(e)) if matches!(other, Some(Ok(None))) => Some(Err(e)),
                    _ => other,
                },
            };
            if msg["op"] == "hint" {
                if let Some(Ok(Some(place))) = found {
                    return Ok(json!({"hint":place.label,"options":[]}));
                }
            } else {
                match found {
                    Some(Ok(Some(place))) => return self.open_place(place, q, None),
                    Some(Err(e)) => return Err(e),
                    Some(Ok(None)) => {
                        // Letters typed in the other keyboard layout come first.
                        let typed = if q.bytes().any(|b| b.is_ascii_alphabetic()) {
                            keyboard(q)
                        } else {
                            q.to_string()
                        };
                        if typed != q
                            && (resolve(&self.books, &typed).is_ok()
                                || direct::recognize(&self.books, &typed).is_some())
                        {
                            return Err(Box::new(shelf::Choices {
                                message: "המקלדת הייתה באנגלית. האם הכוונה לזה?".into(),
                                list: vec![typed],
                            }));
                        }
                        let near = |l: &Option<Library>| l.as_ref().and_then(|l| l.guess(&typed));
                        let g = near(&self.lib).or_else(|| near(&self.own));
                        if let Some(g) = g {
                            return Err(Box::new(g));
                        }
                    }
                    None => (),
                }
            }
        }
        let mut tur_whole = false;
        let mut tur_seif = None;
        if let Ok(v) = &mut result {
            if v[0].book.kind == 'U' && v[0].b.is_some() {
                tur_whole = true;
                tur_seif = v[0].b;
                v.truncate(1);
                v[0].b = None
            }
        }
        if msg["op"] == "hint" {
            let hint = direct
                .as_ref()
                .map(|d| d.label())
                .or_else(|| {
                    tur_query
                        .as_ref()
                        .map(|(name, h)| format!("{name} · {}", h.label()))
                })
                .or_else(|| result.as_ref().ok().map(|v| caption(v)));
            let options = if hint.is_some() {
                vec![]
            } else {
                let mut opts = suggestions(&self.books, q);
                if let Some(name) = tur::commentator(&norm(q)) {
                    opts = self
                        .books
                        .iter()
                        .filter(|b| b.kind == 'U')
                        .map(|b| format!("{name} {} ", direct::part(b)))
                        .collect();
                }
                opts.extend(direct::complete(q));
                let translated = keyboard(q);
                if translated != q && direct::recognize(&self.books, &translated).is_some() {
                    opts.insert(0, translated)
                }
                for lib in self.own.iter().chain(&self.lib) {
                    for t in lib.complete_title(q, 5) {
                        if !opts.contains(&t) {
                            opts.push(t)
                        }
                    }
                }
                opts.truncate(7);
                opts
            };
            let hint = hint.map(|s| {
                if parallel.is_some() {
                    format!(
                        "טור ושו״ע · {} · סימן {}",
                        direct::part(&result.as_ref().unwrap()[0].book),
                        display(result.as_ref().unwrap()[0].a)
                    )
                } else if tur_whole {
                    format!("{s} · בטור ייפתח הסימן במקום הסעיף")
                } else {
                    s
                }
            });
            return Ok(json!({"hint":hint,"options":options}));
        }
        let hits = result?;
        let h = &hits[0];
        let lib = self
            .lib
            .as_ref()
            .ok_or("כדי לקרוא יש לחבר את מאגר אוצריא")?;
        let mut ids = vec![];
        let mut lines = vec![];
        let mut markers = vec![];
        // How many letters were added before the stored text of a line.
        let mut lead = serde_json::Map::new();
        for item in &hits {
            let mut text = lib
                .read(item, &mut ids, &mut markers)
                .map_err(|e| format!("{} — {}", item.label(), e))?;
            if hits.len() > 1 {
                let prefix = format!("({}) ", display(item.b.unwrap()));
                let i = markers.len() - text.len();
                for m in &mut markers[i] {
                    let more = prefix.encode_utf16().count() as u64;
                    m.as_object_mut()
                        .and_then(|m| m.get("at").cloned().map(|at| m.entry("src").or_insert(at)));
                    for k in ["at", "end"] {
                        if let Some(n) = m[k].as_u64() {
                            m[k] = json!(n + more)
                        }
                    }
                }
                text[0].insert_str(0, &prefix);
                let first = ids[ids.len() - text.len()];
                lead.insert(first.to_string(), json!(prefix.chars().count()));
            }
            lines.append(&mut text);
        }
        // Mark where each seif of the Shulchan Arukh stands in either book.
        let seifs = if h.book.kind == 'S' && h.b.is_none() {
            lib.seif_numbers(h.book.id.unwrap(), h.a, &ids)?
        } else {
            hits.iter()
                .filter(|_| h.book.kind == 'S' && hits.len() == ids.len())
                .map(|x| x.b)
                .collect()
        };
        if h.book.kind == 'U' {
            for (text, marks) in lines.iter().zip(&mut markers) {
                for (at, n) in tur::seifim(text) {
                    marks.push(json!({"at":at,"seif":n,"label":"","who":""}))
                }
                marks.sort_by_key(|m| m["at"].as_u64());
            }
        }
        let (credit, locked) = lib.credit(h.book.id.unwrap());
        let parent = if h.b.is_some() && h.book.kind != 'B' {
            Some(format!("{} {}", h.book.title, h.a))
        } else {
            None
        };
        let mut label = caption(&hits);
        let mut companion = Value::Null;
        if let Some(d) = &direct {
            companion = lib.direct(d, &ids)?;
            label = companion["label"].as_str().unwrap_or_default().to_string();
        }
        if let Some((name, _)) = &tur_query {
            label = format!("{name} · {}", h.label());
            companion = lib.tur_direct(&h.book, h.a, &ids, name, &label)?;
        }
        if parallel.is_some() {
            label = format!(
                "טור ושו״ע · {} · סימן {}",
                direct::part(&h.book),
                display(h.a)
            );
        }
        let next = |step: i32| {
            if direct.is_some() {
                let key = if step > 0 { "next" } else { "prev" };
                return companion[key].as_str().unwrap_or_default().to_string();
            }
            let edge = if step > 0 { hits.last().unwrap() } else { h };
            let near = lib.neighbour(edge, &ids, step > 0);
            // The Tur alone, with its commentary, or beside the Shulchan Arukh.
            let lead = if parallel.is_some() {
                Some("טור ושוע")
            } else {
                tur_query.as_ref().map(|t| t.0)
            };
            if let Some(lead) = lead {
                let a = match near {
                    Some(p) => p.map_or(0, |p| p.0),
                    None => h.a.saturating_add_signed(step),
                };
                return if a > 0 {
                    format!("{lead} {} {a}", direct::part(&h.book))
                } else {
                    String::new()
                };
            }
            if let Some(place) = near {
                return place.map_or(String::new(), |(a, b)| {
                    format!(
                        "{} {a}{}",
                        h.book.title,
                        b.map(|v| format!(" {v}")).unwrap_or_default()
                    )
                });
            }
            let h = if step > 0 { hits.last().unwrap() } else { h };
            let (mut a, mut b) = (h.a as i32, h.b.map(|x| x as i32));
            if h.book.kind == 'B' {
                let side = b.unwrap() + step;
                if side == 3 {
                    a += 1;
                    b = Some(1)
                } else if side == 0 {
                    a -= 1;
                    b = Some(2)
                } else {
                    b = Some(side)
                }
            } else if let Some(v) = b {
                b = Some(v + step)
            } else {
                a += step
            }
            if a < 1 || b == Some(0) {
                return String::new();
            }
            format!(
                "{} {}{}",
                h.book.title,
                a,
                b.map(|v| format!(" {v}")).unwrap_or_default()
            )
        };
        Ok(
            json!({"lead":lead,"seifs":seifs,"targetSeif":tur_seif,"credit":credit,"locked":locked,"compare":parallel.is_some(),"wholeTur":tur_whole,"markers":markers,"ids":ids,"book":h.book.title,"bid":h.book.id,"label":label,"sourceLabel":caption(&hits),"direct":companion,"siman":h.a,"part":if matches!(h.book.kind,'S'|'U'){direct::part(&h.book)}else{String::new()},"parent":parent,"kind":h.book.kind,"lines":lines,"q":companion["q"].as_str().unwrap_or(q),"prev":next(-1),"next":next(1)}),
        )
    }
}
impl App {
    fn shelf(&self) -> db::Result<&Library> {
        Ok(self.lib.as_ref().ok_or("יש לחבר מאגר")?)
    }
    /// The library to which a book belongs. Books of the user's own are
    /// numbered below zero.
    fn lib_of(&self, bid: i64) -> db::Result<&Library> {
        if bid < 0 {
            return Ok(self.own.as_ref().ok_or("אין ספרים אישיים")?);
        }
        self.shelf()
    }
    fn lib_named(&self, title: &str) -> db::Result<&Library> {
        let mine = |o: &&Library| o.shelf.titles.iter().any(|t| t.1 == title);
        self.own
            .as_ref()
            .filter(mine)
            .map_or_else(|| self.shelf(), Ok)
    }
    /// Read the list of the user's own books again, if it has changed.
    fn refresh_own(&mut self) {
        let Some(lib) = &self.lib else { return };
        let stamp = own::stamp(&self.path);
        if self.own.as_ref().is_some_and(|o| o.own_stamp() == stamp) {
            return;
        }
        let taken = lib.shelf.titles.iter().map(|t| norm(&t.1)).collect();
        self.own = Library::own(&self.path, &taken).ok();
    }
    fn open_place(&mut self, p: shelf::Place, q: &str, focus: Option<i64>) -> db::Result<Value> {
        let lib = self.lib_of(p.bid)?;
        let alone = q.starts_with(beside::ALONE);
        let key = |line: i64| match lib.section(p.bid, line) {
            Ok(s) => {
                let key = lib.key(s.bid, &s.title, s.lo);
                if alone {
                    key.replacen(shelf::PLACE, beside::ALONE, 1)
                } else {
                    key
                }
            }
            Err(_) => String::new(),
        };
        let step = |forward: bool, line: i64| {
            (p.depth > 0 && !alone)
                .then(|| lib.beside(&p, forward))
                .flatten()
                .unwrap_or_else(|| key(line))
        };
        let prev = if p.lo > 0 {
            step(false, p.lo - 1)
        } else {
            String::new()
        };
        let next = step(true, p.hi);
        // A heading line alone does not make the section any larger.
        let parent = lib
            .section(p.bid, p.lo)
            .ok()
            .filter(|s| !p.whole && (p.lo - s.lo).max(0) + (s.hi - p.hi).max(0) > 1)
            .map(|s| lib.key(s.bid, &s.title, p.lo));
        let coded = q.starts_with(shelf::PLACE) || alone;
        let show = if coded {
            p.label.clone()
        } else {
            q.to_string()
        };
        if !alone {
            if let Some(side) = lib.companion(&p)? {
                let base = lib.native(side.base, side.line);
                if let Some(Ok(mut v)) = base.map(|t| self.request(json!({"op":"open","q":t}))) {
                    let open: Vec<i64> = serde_json::from_value(v["ids"].clone())?;
                    v["direct"] = side.pane(self.shelf()?, &p, &open, focus);
                    for (k, x) in [
                        ("label", json!(p.label)),
                        ("show", json!(show)),
                        ("q", json!(q)),
                        ("prev", json!(prev)),
                        ("next", json!(next)),
                        ("parent", json!(parent)),
                    ] {
                        v[k] = x;
                    }
                    return Ok(v);
                }
            }
        }
        let lib = self.lib_of(p.bid)?;
        let (mut ids, mut markers) = (vec![], vec![]);
        let lines = lib.read_span(p.bid, p.lo, p.hi, &mut ids, &mut markers)?;
        let (credit, locked) = lib.credit(p.bid);
        let label = if alone {
            format!("{} · כספר", p.label)
        } else {
            p.label.clone()
        };
        Ok(
            json!({"credit":credit,"locked":locked,"compare":false,"wholeTur":false,"markers":markers,"ids":ids,"book":p.title,"bid":p.bid,"label":label,"sourceLabel":p.label,"show":show,"direct":null,"part":"","kind":"G","lines":lines,"q":q,"parent":parent,"prev":prev,"next":next}),
        )
    }
    #[cfg(any(test, not(windows), debug_assertions))]
    fn answer(&mut self, line: &str) -> Value {
        let request: Value = serde_json::from_str(line).unwrap_or_default();
        let asked = request.clone();
        let mut v = guarded(|| self.request(asked).unwrap_or_else(failure));
        v["seq"] = request["seq"].clone();
        v
    }
}
/// The page of the window, put together by build.rs from src/page.txt.
const PAGE: &str = include_str!(concat!(env!("OUT_DIR"), "/page.html"));
/// Line-based access to the engine, for tests. Not part of release builds.
/// `--page` writes the page that the window shows, so that the tests check
/// the very same page.
#[cfg(any(not(windows), debug_assertions))]
fn serve() -> bool {
    if std::env::args().nth(1).as_deref() == Some("--page") {
        use std::io::Write;
        let _ = std::io::stdout().write_all(PAGE.as_bytes());
        return true;
    }
    if std::env::args().nth(1).as_deref() != Some("--ipc") {
        return false;
    }
    TESTING.store(true, Relaxed);
    let mut app = App::default();
    use std::io::BufRead;
    for line in std::io::stdin().lock().lines().map_while(Result::ok) {
        println!("{}", app.answer(&line))
    }
    true
}
#[cfg(not(windows))]
fn main() {
    if pdf::serve() || serve() {
        return;
    }
    let mut app = App::default();
    let mut args = std::env::args().skip(1);
    app.load(args.next().unwrap().into(), false).unwrap();
    println!(
        "{}",
        app.request(json!({"q":args.collect::<Vec<_>>().join(" ")}))
            .unwrap()
    )
}
#[cfg(windows)]
/// The window opens where it was closed, if that place is still on a screen.
fn place_file() -> PathBuf {
    config().with_file_name("window.json")
}
#[cfg(windows)]
fn recall(window: &tao::window::Window) -> bool {
    use tao::dpi::{PhysicalPosition, PhysicalSize};
    let Some(old) = std::fs::read(place_file())
        .ok()
        .and_then(|b| serde_json::from_slice::<Value>(&b).ok())
    else {
        return false;
    };
    let get = |k: &str| old[k].as_i64().map(|n| n.clamp(-30000, 30000) as i32);
    let (Some(x), Some(y), Some(w), Some(h)) = (get("x"), get("y"), get("w"), get("h")) else {
        return false;
    };
    // The title and most of the width must stay within reach.
    let seen = window.available_monitors().any(|m| {
        let (at, size) = (m.position(), m.size());
        let (right, bottom) = (at.x + size.width as i32, at.y + size.height as i32);
        let wide = (x + w).min(right) - x.max(at.x);
        w > 300 && h > 200 && wide * 10 >= w * 9 && y >= at.y - 10 && y + h <= bottom + 10
    });
    if !seen {
        return false;
    }
    window.set_inner_size(PhysicalSize::new(w as u32, h as u32));
    // A second window does not hide the one it came from.
    let aside = asked_to_open().is_some();
    let by = if aside { 36 } else { 0 };
    window.set_outer_position(PhysicalPosition::new(x + by, y + by));
    window.set_maximized(old["max"] == true && !aside);
    true
}
#[cfg(windows)]
fn keep_place(window: &tao::window::Window) {
    if window.is_minimized() || !KEEP.load(Relaxed) || asked_to_open().is_some() {
        return;
    }
    let mut now = std::fs::read(place_file())
        .ok()
        .and_then(|b| serde_json::from_slice::<Value>(&b).ok())
        .filter(Value::is_object)
        .unwrap_or(json!({}));
    now["max"] = json!(window.is_maximized());
    if !window.is_maximized() {
        let size = window.inner_size();
        if let Ok(at) = window.outer_position() {
            now = json!({"x":at.x,"y":at.y,"w":size.width,"h":size.height,"max":false});
        }
    } else if now["w"].is_null() {
        // Never seen at another size: only the enlarged state is known.
        let size = window.inner_size();
        now = json!({"x":0,"y":0,"w":size.width*4/5,"h":size.height*4/5,"max":true});
    }
    let _ = std::fs::create_dir_all(place_file().parent().unwrap());
    let _ = std::fs::write(place_file(), now.to_string());
}
/// Keep the whole window on the screen. With enlarged text in Windows the
/// usual size can be taller than the space above the taskbar.
#[cfg(windows)]
fn fit(window: &tao::window::Window) {
    use tao::dpi::{PhysicalPosition, PhysicalSize};
    #[link(name = "user32")]
    extern "system" {
        fn SystemParametersInfoW(action: u32, param: u32, out: *mut [i32; 4], flags: u32) -> i32;
    }
    const WORK_AREA: u32 = 0x30;
    let mut area = [0i32; 4];
    // SAFETY: the call fills one RECT, which is four 32-bit integers.
    if unsafe { SystemParametersInfoW(WORK_AREA, 0, &mut area, 0) } == 0 {
        return;
    }
    let (room_w, room_h) = (area[2] - area[0], area[3] - area[1]);
    let (inner, outer) = (window.inner_size(), window.outer_size());
    let frame = (
        outer.width.saturating_sub(inner.width) as i32,
        outer.height.saturating_sub(inner.height) as i32,
    );
    if room_w <= frame.0 || room_h <= frame.1 {
        return;
    }
    let w = (inner.width as i32).min(room_w - frame.0);
    let h = (inner.height as i32).min(room_h - frame.1);
    window.set_inner_size(PhysicalSize::new(w as u32, h as u32));
    window.set_outer_position(PhysicalPosition::new(
        area[0] + (room_w - w - frame.0) / 2,
        area[1] + (room_h - h - frame.1) / 2,
    ));
}

#[cfg(windows)]
fn main() {
    use tao::{
        dpi::LogicalSize,
        event::{Event, WindowEvent},
        event_loop::{ControlFlow, EventLoopBuilder},
        window::WindowBuilder,
    };
    if pdf::serve() {
        return;
    }
    #[cfg(debug_assertions)]
    if serve() {
        return;
    }
    let events = EventLoopBuilder::<String>::with_user_event().build();
    let proxy = events.create_proxy();
    let events_out = events.create_proxy();
    let close_proxy = events.create_proxy();
    let search_proxy = events.create_proxy();
    let search = search_worker::SearchWorker::new(move |answer| {
        let _ = search_proxy.send_event(answer.to_string());
    });
    let (tx, rx) = std::sync::mpsc::channel::<Value>();
    std::thread::spawn(move || {
        let mut app = App::default();
        for msg in rx {
            let seq = msg["seq"].clone();
            if msg["op"] == "words" && search.submit(app.path.clone(), msg.clone()) {
                continue;
            }
            let reset = matches!(msg["op"].as_str(), Some("pick" | "start" | "wordsPlace"));
            let mut v = guarded(|| app.request(msg).unwrap_or_else(failure));
            if reset && v["error"].is_null() && v["cancel"] != true {
                search.invalidate();
            }
            v["seq"] = seq;
            if proxy.send_event(v.to_string()).is_err() {
                break;
            }
        }
    });
    // The personal file is read and written on a thread of its own.
    let (keep_tx, keep_rx) = std::sync::mpsc::channel::<Value>();
    let keep_proxy = events.create_proxy();
    std::thread::spawn(move || {
        let mut app = App::default();
        for msg in keep_rx {
            let seq = msg["seq"].clone();
            let mut v = guarded(|| app.request(msg).unwrap_or_else(failure));
            v["seq"] = seq;
            if keep_proxy.send_event(v.to_string()).is_err() {
                break;
            }
        }
    });
    let window = WindowBuilder::new()
        .with_title(NAMED)
        .with_inner_size(LogicalSize::new(1080., 760.))
        .with_min_inner_size(LogicalSize::new(550., 475.))
        .with_visible(false)
        .build(&events)
        .unwrap();
    if !recall(&window) {
        fit(&window);
    }
    window.set_visible(true);
    // The open source is named in the title bar and in the task bar.
    let naming = events.create_proxy();
    // What the view keeps for itself goes beside the personal files of the
    // user, and not beside the program, where it may not be allowed to write.
    let kept = std::env::var_os("LOCALAPPDATA")
        .filter(|v| !v.is_empty())
        .map(|v| PathBuf::from(v).join("Iyun").join("WebView"));
    let context: &'static mut wry::WebContext = Box::leak(Box::new(wry::WebContext::new(kept)));
    let web = match wry::WebViewBuilder::new_with_web_context(context)
        .with_document_title_changed_handler(move |t| {
            let _ = naming.send_event(json!({ "title": t }).to_string());
        })
        .with_html(PAGE)
        .with_navigation_handler(|u| u == "about:blank" || u.starts_with("data:text/html"))
        .with_ipc_handler(move |req| {
            if req.body() == "reading-saved" {
                let _ = close_proxy.send_event("reading-saved".into());
            } else if let Ok(msg) = serde_json::from_str::<Value>(req.body()) {
                let _ = if personal(msg["op"].as_str()) {
                    keep_tx.send(msg)
                } else {
                    tx.send(msg)
                };
            }
        })
        .build(&window)
    {
        Ok(w) => w,
        Err(e) => {
            rfd::MessageDialog::new()
                .set_title("עיון")
                .set_description(format!("נדרשת סביבת Microsoft Edge WebView2\n{e}"))
                .show();
            return;
        }
    };
    // The keyboard goes to the page at once, where the source is typed.
    if !window.is_focused() {
        window.set_focus();
    }
    let _ = web.focus();
    let mut fresh = true;
    let mut closing: Option<std::time::Instant> = None;
    // The size is noted a moment after it changes, and not only on closing,
    // so that a second window or a sudden shutdown finds it too.
    let mut changed: Option<std::time::Instant> = None;
    events.run(move |ev, _, flow| {
        let rest = std::time::Duration::from_millis(500);
        if changed.is_some_and(|t| t.elapsed() >= rest) {
            changed = None;
            keep_place(&window);
        }
        *flow = changed.map_or(ControlFlow::Wait, |t| ControlFlow::WaitUntil(t + rest));
        if let Some(deadline) = closing {
            if std::time::Instant::now() >= deadline {
                *flow = ControlFlow::Exit;
                return;
            }
            *flow = ControlFlow::WaitUntil(deadline);
        }
        match ev {
            Event::WindowEvent {
                event: WindowEvent::CloseRequested,
                ..
            } => {
                keep_place(&window);
                // Let WebView2 drain queued writes even for a close mid-scroll.
                // A second close or a stalled webview must never trap the user.
                if closing.is_some() || web.evaluate_script("window.finishReading()").is_err() {
                    *flow = ControlFlow::Exit;
                } else {
                    let deadline = std::time::Instant::now() + std::time::Duration::from_secs(2);
                    closing = Some(deadline);
                    *flow = ControlFlow::WaitUntil(deadline);
                }
            }
            Event::WindowEvent {
                event: WindowEvent::Resized(_) | WindowEvent::Moved(_),
                ..
            } => {
                let now = std::time::Instant::now();
                changed = Some(now);
                *flow = ControlFlow::WaitUntil(now + rest);
            }
            Event::UserEvent(s) if s == "reading-saved" && closing.is_some() => {
                *flow = ControlFlow::Exit;
            }
            Event::UserEvent(s) => {
                if let Some(name) = s
                    .starts_with("{\"title\"")
                    .then(|| serde_json::from_str::<Value>(&s).ok())
                    .flatten()
                {
                    window.set_title(name["title"].as_str().unwrap_or("עיון"));
                    return;
                }
                // The first word from the page: only now it can take keys.
                if std::mem::take(&mut fresh) && window.is_focused() {
                    let _ = web.focus();
                }
                // A page to be written as PDF is written here, where the view is.
                let v = serde_json::from_str::<Value>(&s).ok();
                if let Some((path, v)) = v.and_then(|v| Some((v["pdf"].as_str()?.to_string(), v))) {
                    let answer = events_out.clone();
                    paper::write(&web, path, move |r| {
                        let text = match r {
                            Ok(()) => json!({"seq":v["seq"],"saved":v["pdf"],"programs":[]}),
                            Err(e) => json!({"seq":v["seq"],"error":e}),
                        };
                        let _ = answer.send_event(text.to_string());
                    });
                    return;
                }
                let _ = web.evaluate_script(&format!("window.receive({s})"));
            }
            _ => (),
        }
    })
}
