use super::*;
use rusqlite::Connection;
/// The %APPDATA% of the tests: an empty folder of this run, so that nothing
/// on the computer of whoever runs them is read or written.
pub fn appdata() -> PathBuf {
    static DIR: std::sync::OnceLock<PathBuf> = std::sync::OnceLock::new();
    DIR.get_or_init(|| {
        let dir = std::env::temp_dir().join(format!("iyun-appdata-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        dir
    })
    .clone()
}
#[test]
fn tests_have_their_own_appdata() {
    let own = appdata();
    assert!(own.starts_with(std::env::temp_dir()));
    assert!(config().starts_with(&own));
    if let Some(real) = std::env::var_os("APPDATA") {
        assert!(!config().starts_with(PathBuf::from(real)));
    }
}
fn books() -> Vec<Book> {
    catalog(&[(3, norm("משנה תורה, הלכות שבת"))])
}
#[test]
fn numbers() {
    for n in 1..=2000 {
        assert_eq!(num(&heb(n)), Some(n))
    }
    // The customary order of numbers whose plain order spells a word of ill omen.
    for (s, n) in [
        ("ער", 270),
        ("ערב", 272),
        ("ערה", 275),
        ("רחצ", 298),
        ("דש", 304),
        ("שדמ", 344),
        ("תער", 670),
    ] {
        assert_eq!(num(s), Some(n), "{s}")
    }
    // Any other order is a word, not a number.
    for s in ["אי", "אמ", "בר", "קר"] {
        assert_eq!(num(s), None, "{s}")
    }
}
#[test]
fn a_failure_nobody_foresaw_is_answered_and_the_data_folder_is_never_empty() {
    let quiet = std::panic::take_hook();
    std::panic::set_hook(Box::new(|_| {}));
    let v = crate::guarded(|| panic!("unforeseen"));
    std::panic::set_hook(quiet);
    assert!(
        v["error"]
            .as_str()
            .is_some_and(|e| e.starts_with("תקלה פנימית")),
        "{v}"
    );
    assert_eq!(crate::guarded(|| json!({"ok":true})), json!({"ok":true}));
    let at = |a: &str, p: &str| crate::appdata_from(Some(a.into()), Some(p.into()));
    assert_eq!(at("C:/data", "C:/me"), std::path::PathBuf::from("C:/data"));
    assert_eq!(
        at("", "C:/me"),
        std::path::Path::new("C:/me")
            .join("AppData")
            .join("Roaming")
    );
    assert!(
        crate::appdata_from(None, None).is_absolute(),
        "never the folder the program was started from"
    );
}
#[test]
fn a_library_with_a_write_ahead_log_gets_no_files_beside_it() {
    let dir = std::env::temp_dir().join(format!("iyun-wal-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&dir);
    std::fs::create_dir_all(&dir).unwrap();
    let path = dir.join("seforim.db");
    let c = Connection::open(&path).unwrap();
    c.execute_batch("pragma journal_mode=wal;create table book(id integer primary key,title text);
 insert into book values(1,'בראשית');create table line(id integer primary key,bookId,lineIndex,heRef,content);
 insert into line values(1,1,1,'בראשית א א','בראשית ברא');").unwrap();
    drop(c);
    let names = || {
        let mut v: Vec<_> = std::fs::read_dir(&dir)
            .unwrap()
            .map(|e| e.unwrap().file_name())
            .collect();
        v.sort();
        v
    };
    assert_eq!(names(), ["seforim.db"], "the library is closed and whole");
    let mut app = App::default();
    app.load(path.clone(), false).unwrap();
    assert_eq!(
        app.request(json!({"q":"בראשית א א"})).unwrap()["lines"],
        json!(["בראשית ברא"])
    );
    assert_eq!(
        names(),
        ["seforim.db"],
        "nothing was written beside it while it was read"
    );
    drop(app);
    assert_eq!(names(), ["seforim.db"], "nor after it was closed");
    let _ = std::fs::remove_dir_all(dir);
}
#[test]
fn two_books_of_one_name_are_told_apart() {
    let (mut app, path) = sample("twins", "create table book(id integer primary key,title text);
 insert into book values(1,'ספר יחיד'),(2,'ספר כפול'),(3,'ספר כפול'),(4,'בראשית');
 create table line(id integer primary key,bookId,lineIndex,heRef,content);
 insert into line values(1,1,0,null,'יחיד'),(2,2,0,null,'הראשון'),(3,3,0,null,'השני'),(4,4,0,'בראשית א א','בראשית ברא');");
    let mut ask = |v| app.request(v).map_err(|e| e.to_string());
    // A book whose name is its own is told by its name, as it always was.
    let alone = ask(json!({"op":"headings","bid":1})).unwrap()["start"]
        .as_str()
        .unwrap()
        .to_string();
    assert_eq!(alone, "מקור::ספר יחיד::0");
    for (bid, text) in [(2, "הראשון"), (3, "השני")] {
        let start = ask(json!({"op":"headings","bid":bid})).unwrap()["start"].clone();
        let r = ask(json!({"q":start})).unwrap();
        assert_eq!(
            (r["bid"].as_i64(), &r["lines"]),
            (Some(bid), &json!([text])),
            "{start}"
        );
        assert_eq!(
            ask(json!({"q":r["q"]})).unwrap()["bid"],
            bid,
            "what it is opened by opens it again"
        );
    }
    // By its name the choice is between two places, and each opens its own book.
    let e = app.request(json!({"q":"ספר כפול"})).unwrap_err();
    let list = e
        .downcast_ref::<crate::shelf::Choices>()
        .unwrap()
        .list
        .clone();
    assert_eq!(list.len(), 2);
    assert_ne!(list[0], list[1], "the two choices are not one and the same");
    let mut opened: Vec<_> = list
        .iter()
        .map(|q| app.request(json!({"q":q})).unwrap()["bid"].as_i64())
        .collect();
    opened.sort();
    assert_eq!(opened, [Some(2), Some(3)]);
    // A key kept from before, by the name alone, still opens.
    assert_eq!(
        app.request(json!({"q":"מקור::ספר כפול::0"})).unwrap()["bid"],
        2
    );
    // A number that names another book now gives way to the name.
    assert_eq!(
        app.request(json!({"q":"מקור::#1#ספר כפול::0"})).unwrap()["bid"],
        2
    );
    drop(app);
    let _ = std::fs::remove_file(path);
}
/// The version is written in Cargo.toml. Whatever must repeat it agrees with it.
#[test]
fn one_version_everywhere() {
    let version = concat!(
        env!("CARGO_PKG_VERSION_MAJOR"),
        ".",
        env!("CARGO_PKG_VERSION_MINOR")
    );
    let root = std::path::Path::new(env!("CARGO_MANIFEST_DIR"));
    let read = |name: &str| {
        std::fs::read_to_string(root.join(name)).unwrap_or_else(|e| panic!("{name}: {e}"))
    };
    assert!(
        read("installer.nsi").contains(&format!("!define VERSION \"{version}\"")),
        "installer.nsi"
    );
    assert!(
        read("README.md")
            .lines()
            .next()
            .unwrap()
            .contains(&format!("עיון {version}")),
        "README.md"
    );
    let guide = read(&format!("Iyun-{version}-Guide-HE.md"));
    assert!(
        guide.contains(&format!("# מדריך לעיון {version}")),
        "the guide"
    );
    assert_eq!(crate::NAMED, format!("עיון {version}"));
    assert!(
        crate::PAGE.contains(&format!("const VERSION = \"{version}\";")),
        "the page"
    );
    // The page and the window take it from there, and do not write it again.
    for name in [
        "src/look.js",
        "src/shells.js",
        "src/roshem.js",
        "src/more.js",
        "src/main.rs",
    ] {
        assert!(
            !read(name).contains(&format!("עיון {version}")),
            "{name} writes the version by hand"
        );
    }
}
/// The thread of the personal file has no library. Everything that is sent to
/// it must be answered without one, and saving must be among it.
#[test]
fn the_personal_file_is_served_without_a_library() {
    for op in ["preferences", "changed", "save", "recover", "days", "day"] {
        assert!(crate::personal(Some(op)), "{op}");
    }
    for op in ["start", "words", "open", "pick"] {
        assert!(!crate::personal(Some(op)), "{op}");
    }
    assert!(!crate::personal(None));
    // Reading the settings sets the switch of PDF files, as they say.
    let _switch = crate::PDF_SWITCH.lock();
    let mut app = App::default();
    assert!(app.lib.is_none());
    let r = app.request(json!({"op":"preferences"})).unwrap();
    assert!(r["prefs"].is_object(), "{r}");
    let mut prefs = r["prefs"].clone();
    prefs["notes"] = json!({"בדיקת תהליכון":{"text":"נשמר"}});
    app.request(json!({"op":"save","prefs":prefs,"today":"2026-12-30"}))
        .unwrap();
    let again = App::default().request(json!({"op":"preferences"})).unwrap();
    assert_eq!(again["prefs"]["notes"]["בדיקת תהליכון"]["text"], "נשמר");
    assert!(app.request(json!({"op":"days"})).is_ok());
}
#[test]
fn a_section_too_long_is_refused_and_not_cut() {
    let (mut app, path) = sample(
        "long",
        "create table book(id integer primary key,title text);
 insert into book values(1,'שולחן ערוך, אורח חיים');
 create table line(id integer primary key,bookId,lineIndex,heRef,content);
 with recursive n(i) as (select 1 union all select i+1 from n where i<2300)
 insert into line select i,1,i,null,case when i%500=0 then '' else 'שורה' end from n;
 create table tocEntry(bookId,lineId,textId);insert into tocEntry values(1,1,1);
 create table tocText(id,text);insert into tocText values(1,'סימן א');",
    );
    let r = app.request(json!({"q":"אוח א"}));
    assert!(
        r.is_err(),
        "a part of the siman was shown as if it were all of it: {} lines",
        r.unwrap()["lines"].as_array().map_or(0, |l| l.len())
    );
    drop(app);
    let _ = std::fs::remove_file(path);
}
#[test]
fn customary_numbers_and_hyphened_names() {
    let (mut app, path) = sample("customary", "create table book(id integer primary key,title text);
 insert into book values(1,'שולחן ערוך, אורח חיים'),(2,'שולחן ערוך, אבן העזר');
 create table line(id integer primary key,bookId,lineIndex,heRef,content);
 insert into line values(1,1,1,null,'רסט'),(2,1,2,null,'ער'),(3,1,3,null,'רעא'),(4,2,1,null,'אבן העזר א'),
 (5,1,4,null,'שלג'),(6,1,5,null,'בלי מספר'),(7,1,6,null,'שלה');
 create table tocEntry(bookId,lineId,textId);insert into tocEntry values(1,1,1),(1,2,2),(1,3,3),(2,4,4),(1,5,5),(1,6,6),(1,7,7);
 create table tocText(id,text);insert into tocText values(1,'סימן רסט'),(2,'סימן ער'),(3,'סימן רעא'),(4,'סימן א'),
 (5,'סימן שלג'),(6,'סימן שלד*'),(7,'סימן שלה');");
    let lines = |app: &mut App, q: &str| {
        app.request(json!({"q":q}))
            .map(|v| v["lines"].clone())
            .map_err(|e| e.to_string())
    };
    assert_eq!(
        lines(&mut app, "אוח ער"),
        Ok(json!(["ער"])),
        "the customary order is read"
    );
    assert_eq!(
        lines(&mut app, "אוח 270"),
        Ok(json!(["ער"])),
        "and found by its number"
    );
    assert_eq!(
        lines(&mut app, "אוח רסט"),
        Ok(json!(["רסט"])),
        "the siman before it ends where it begins"
    );
    assert_eq!(
        lines(&mut app, "אוח שלג"),
        Ok(json!(["שלג"])),
        "a heading that is not read still ends the siman before it"
    );
    for q in ["אבן־העזר א", "אבן-העזר א", "אבן העזר א"] {
        assert_eq!(lines(&mut app, q), Ok(json!(["אבן העזר א"])), "{q}");
    }
    drop(app);
    let _ = std::fs::remove_file(path);
}
#[test]
fn variants() {
    let books = books();
    for (queries,k,a,b) in [
 ("יוד קי|יודקי|יו״ד ק״י|יורה דעה 110|שו״ע יו״ד סימן קי|יור״ד קי|שוע יוד קי|יוד110|יוֹרֶה דֵעָה קי",'S',110,None),
 ("יוד קי:ג|יוד קי ג|יורה דעה סימן קי סעיף ג|יוד110:3",'S',110,Some(3)),
 ("או״ח קכח ג",'S',128,Some(3)),
 ("ב״ק כג:|בבא קמא כג ע״ב|בק 23:|גמרא בבא קמא דף כג עמוד ב|בק 23b",'B',23,Some(2)),
 ("בק כג|בק כג.|בבא קמא 23 א",'B',23,Some(1)),
 ("בראשית א ג|בראשית 1:3|בראשית פרק א פסוק ג",'T',1,Some(3)),
 ("רמבם שבת פ״ג ה״ד|רמבם שבת ג ד|רמב״ם הלכות שבת פרק ג הלכה ד",'R',3,Some(4))
 ]{for q in queries.split('|'){let v=parse(&books,q);assert_eq!(v.len(),1,"{q}");assert_eq!((v[0].book.kind,v[0].a,v[0].b),(k,a,b),"{q}")}}
}
#[test]
fn reject() {
    for q in [
        "",
        "יוד",
        "יוד קי ג ד",
        "בק כג ג",
        "בק 0",
        "יוד קי סעיף",
        "בראשית ב א-ד",
        "יוד קי טעות",
        "יוד 2001",
        "בראשתי א א",
    ] {
        assert!(parse(&books(), q).is_empty(), "{q}")
    }
    assert!(!suggestions(&books(), "בראשתי א א").is_empty())
}
#[test]
fn database() {
    let path = std::env::temp_dir().join(format!("iyun-{}.db", std::process::id()));
    let _ = std::fs::remove_file(&path);
    let c = Connection::open(&path).unwrap();
    c.execute_batch("create table book(id integer primary key,title text);
 insert into book values(1,'שולחן ערוך, יורה דעה'),(2,'בבא קמא'),(3,'בראשית');
 create table line(id integer primary key,bookId,lineIndex,heRef);
 insert into line values(1,1,1,null),(2,1,2,null),(3,1,3,null),(4,2,1,'בבא קמא, כג.'),(5,2,2,'בבא קמא, כג:'),(6,2,3,'בבא קמא, כד.'),(7,3,1,'בראשית א ג');
 create table tocEntry(bookId,lineId,textId);insert into tocEntry values(1,1,1),(1,3,2);
 create table tocText(id,text);insert into tocText values(1,'סימן ק״י - לדוגמה'),(2,'סימן קיא');
 create table line_ref(bookId,refKeyHash,lineIndex);insert into line_ref values(1,8407069835333534932,2);
 create table line_content(id,content);insert into line_content values(1,'כותרת'),(3,'אחר'),(4,'A'),(5,'B'),(6,'C'),(7,'D');
 create table zstd_dict(dict blob);").unwrap();
    let dict = b"sample dictionary used to encode content";
    let data = zstd::bulk::Compressor::with_dictionary(5, dict)
        .unwrap()
        .compress("<b>בדיקה</b>".as_bytes())
        .unwrap();
    c.execute("insert into zstd_dict values(?)", [dict.as_slice()])
        .unwrap();
    c.execute("insert into line_content values(2,?)", [data])
        .unwrap();
    drop(c);
    let original = std::fs::read(&path).unwrap();
    let mut app = App::default();
    app.load(path.clone(), false).unwrap();
    for (q, expected) in [
        ("יוד קי ג", json!(["בדיקה"])),
        ("יודקי", json!(["כותרת", "בדיקה"])),
        ("בק כג:", json!(["B"])),
        ("בק כג.", json!(["A"])),
        ("בראשית א ג", json!(["D"])),
    ] {
        assert_eq!(
            app.request(json!({"q":q})).unwrap()["lines"],
            expected,
            "{q}"
        )
    }
    for q in ["יוד קי ד", "יוד קט", "בק כה:", "בראשית א ד"] {
        assert!(app.request(json!({"q":q})).is_err(), "{q}")
    }
    drop(app);
    assert_eq!(original, std::fs::read(&path).unwrap());
    std::fs::remove_file(path).unwrap();
}
#[test]
fn ranges_and_keyboard() {
    let b = books();
    for query in [
        "יוד קי ג-ה",
        "יו״ד קי ג–ה",
        "יורה דעה 110:3-5",
        "יוד קי ג־ה",
    ] {
        let hits = resolve(&b, query).unwrap();
        assert_eq!(hits.len(), 3);
        assert_eq!(hits[2].b, Some(5));
        assert!(caption(&hits).contains("ג׳–ה׳"));
    }
    for query in [
        "יוד קי ה-ג",
        "יוד קי ג-",
        "בק כג א-ב",
        "יוד 110 1-50",
        "יוד קי-קיא",
    ] {
        assert!(resolve(&b, query).is_err())
    }
    assert_eq!(suggestions(&b, "hus eh")[0], "יוד קי");
}
#[test]
fn comment_links_and_compressed_text() {
    let path = std::env::temp_dir().join(format!("iyun-links-{}.db", std::process::id()));
    let _ = std::fs::remove_file(&path);
    let c = Connection::open(&path).unwrap();
    c.execute_batch("create table book(id integer primary key,title text);
 insert into book values(1,'בראשית'),(2,'פירוש א'),(3,'פירוש ב');
 create table line(id integer primary key,bookId integer,lineIndex integer);
 insert into line values(10,1,1),(11,1,2),(21,2,5),(22,2,3),(31,3,1);
 create table line_content(id integer primary key,content blob);
 create table connection_type(id,name);
 insert into connection_type values(5,'COMMENTARY'),(6,'SUPER_COMMENTARY'),(7,'REFERENCE');
 create table link(sourceLineId,targetLineId,connectionTypeId);
 insert into link values(10,21,5),(10,21,5),(21,10,5),(11,21,5),(22,10,5),(31,11,6),(10,31,7),(10,11,5);
 create table default_commentator(bookId,commentatorBookId,position);
 insert into default_commentator values(1,3,1);").unwrap();
    let bytes = zstd::bulk::compress("<b>בדיקה</b>".as_bytes(), 3).unwrap();
    c.execute("insert into line_content values(21,?)", [bytes])
        .unwrap();
    drop(c);
    let lib = Library::open(&path).unwrap();
    let result = lib.links(1, &[10, 11]).unwrap();
    let groups = result["groups"].as_array().unwrap();
    assert_eq!(groups.len(), 2);
    assert_eq!(groups[0]["id"], 3);
    assert_eq!(groups[0]["entries"], json!([{"id":31,"src":[11]}]));
    assert_eq!(
        groups[1]["entries"],
        json!([{"id":22,"src":[10]},{"id":21,"src":[10,11]}])
    );
    assert_eq!(lib.texts(2, &[21]).unwrap()["items"][0]["text"], "בדיקה");
    assert_eq!(lib.texts(3, &[21]).unwrap()["items"], json!([]));
    drop(lib);
    std::fs::remove_file(path).unwrap();
}
#[test]
fn direct_citations() {
    let b = books();
    for s in [
        "שך יוד קי כג",
        "שך יו״ד קי סקכג",
        "ש״ך יו״ד סימן ק״י ס״ק כ״ג",
        "שפתי כהן על שולחן ערוך יורה דעה 110:23",
        "יוד קי שך כג",
        "שך יוד 110 סעיף קטן 23",
    ] {
        let d = direct::recognize(&b, s).expect(s);
        assert_eq!(d.n, 23);
        assert_eq!(d.base.a, 110);
        assert_eq!(d.base.b, None);
        assert_eq!(d.section, "יורה דעה");
        assert_eq!(
            d.query(d.base.a, d.n.saturating_add_signed(-1)),
            "ש״ך יורה דעה 110 22"
        )
    }
    for s in [
        "יוד קי טז",
        "שך יוד קי",
        "שך יוד קי כג כד",
        "יוד קי ג",
        "שך יוד קי 0",
    ] {
        assert!(direct::recognize(&b, s).is_none(), "{s}")
    }
    for (s, p) in [
        ("טור יוד קי", "יורה דעה"),
        ("הטור חו״מ ג", "חושן משפט"),
        ("טור אבהע 1", "אבן העזר"),
        ("ארבעה טורים או״ח ד", "אורח חיים"),
    ] {
        let h = resolve(&b, s).unwrap();
        assert_eq!(h[0].book.kind, 'U');
        assert_eq!(direct::part(&h[0].book), p)
    }
}
#[test]
fn numbering_modes() {
    let path = std::env::temp_dir().join(format!("iyun-direct-{}.db", std::process::id()));
    let _ = std::fs::remove_file(&path);
    let c = Connection::open(&path).unwrap();
    c.execute_batch("create table book(id integer primary key,title);
 insert into book values(1,'שולחן ערוך, יורה דעה'),(2,'שפתי כהן על שולחן ערוך יורה דעה'),(3,'טורי זהב על שולחן ערוך יורה דעה');
 create table line(id integer primary key,bookId,lineIndex,heRef,content);
 insert into line values(7,1,1,'שולחן ערוך, יורה דעה קי א','A'),(8,1,2,'שולחן ערוך, יורה דעה קי ב','B'),(9,3,1,'טורי זהב על שולחן ערוך יורה דעה, קי, כג','pair');
 create table connection_type(id,name);insert into connection_type values(3,'COMMENTARY');
 create table link(sourceLineId,targetLineId,connectionTypeId);
 insert into link values(9,7,3),(8,123,3);").unwrap();
    for n in 1..=24 {
        let href = format!(
            "שפתי כהן על שולחן ערוך יורה דעה, קי, {}, {}",
            if n <= 20 { "א" } else { "ב" },
            heb(if n <= 20 { n } else { n - 20 })
        );
        c.execute(
            "insert into line values(?,2,?,?,?)",
            (100 + n, n, href, format!("chunk{n}")),
        )
        .unwrap();
    }
    let mut app = App::default();
    app.load(path.clone(), false).unwrap();
    let toc = app
        .request(json!({"op":"toc","q":"שולחן ערוך, יורה דעה"}))
        .unwrap();
    assert_eq!(toc["sections"][0][1], "שולחן ערוך, יורה דעה 110");
    let r = app.request(json!({"q":"שך יוד קי כג"})).unwrap();
    assert_eq!(r["direct"]["items"][0]["text"], "chunk23");
    assert_eq!(r["direct"]["linked"], json!([8]));
    assert_eq!(r["direct"]["inferred"], true);
    let z = app.request(json!({"q":"טז יוד קי כג"})).unwrap();
    assert_eq!(z["direct"]["items"][0]["text"], "pair");
    assert_eq!(z["direct"]["linked"], json!([7]));
    assert_eq!(z["direct"]["inferred"], false);
    assert!(app.request(json!({"q":"טז יוד קי כד"})).is_err());
    c.execute("delete from line where id=102", []).unwrap();
    assert!(app.request(json!({"q":"שך יוד קי כג"})).is_err());
    drop(app);
    drop(c);
    std::fs::remove_file(path).unwrap()
}

#[test]
fn combined_tur_sections() {
    for mode in ["toc", "refs", "mixed"] {
        let toc = mode != "refs";
        let path = std::env::temp_dir().join(format!("iyun-tur-{}-{toc}.db", std::process::id()));
        let _ = std::fs::remove_file(&path);
        let c = Connection::open(&path).unwrap();
        c.execute_batch("create table book(id,title);insert into book values(1,'טור');
 create table line(id,bookId,lineIndex,heRef,content);
 insert into line values(1,1,1,'טור, אורח חיים, קי, א','OC'),(2,1,2,'טור, יורה דעה, קי, א','YD'),(3,1,3,'טור, יורה דעה, קי, ב','YD2'),(4,1,4,'טור, חושן משפט, קי, א','CM');").unwrap();
        if toc {
            c.execute_batch("update line set heRef=null;create table tocEntry(bookId,lineId,textId,level);create table tocText(id,text);
 insert into tocText values(1,'אורח חיים'),(2,'יורה דעה'),(3,'חושן משפט'),(4,'סימן קי');
 insert into tocEntry values(1,1,1,1),(1,1,4,2),(1,2,2,1),(1,2,4,2),(1,4,3,1),(1,4,4,2);").unwrap();
        }
        if mode == "mixed" {
            c.execute_batch("update line set heRef='טור, יורה דעה, קי, א' where id=2")
                .unwrap();
        }
        let mut app = App::default();
        app.load(path.clone(), false).unwrap();
        for q in ["טור יוד קי ה", "טור, יורה דעה · סימן ק״י סעיף ה׳"]
        {
            let r = app.request(json!({"q":q})).unwrap();
            assert_eq!(r["lines"], json!(["YD", "YD2"]));
            assert_eq!(r["wholeTur"], true);
        }
        assert!(app.request(json!({"q":"טור אהע קי"})).is_err());
        assert!(app.request(json!({"q":"טור יוד קיא"})).is_err());
        assert_eq!(
            app.request(json!({"q":"טור חומ קי"})).unwrap()["lines"],
            json!(["CM"])
        );
        drop(app);
        drop(c);
        std::fs::remove_file(path).unwrap()
    }
}
#[test]
fn reference_context() {
    let ctx = json!({"kind":"S","book":"יורה דעה","siman":110,"part":"יורה דעה","directName":"שך"});
    assert_eq!(lookup::expand("סעיף ה", &ctx), "יורה דעה 110 ה");
    assert_eq!(lookup::expand("ס״ק כד", &ctx), "שך יורה דעה 110 כד");
    for q in [
        "מקום::shulchan_arukh_yoreh_de_ah::110_3",
        "כמבואר ביו״ד סי׳ קי ס״ג",
    ] {
        let s = lookup::expand(q, &ctx);
        let h = resolve(&books(), &s).unwrap();
        assert_eq!((h[0].a, h[0].b), (110, Some(3)));
    }
}
#[test]
fn position_and_entities() {
    let (s,a)=anchors::decode("  א😀&amp;<i data-commentator='Siftei Kohen' data-label='כג' data-order=23></i>ב<script>bad</script>");
    assert_eq!(s, "א😀&ב");
    assert_eq!(a[0]["at"], 4);
    assert_eq!(a[0]["number"], 23);
}

#[test]
fn tur_direct_and_part_boundaries() {
    let path = std::env::temp_dir().join(format!("iyun-tur-comments-{}.db", std::process::id()));
    let _ = std::fs::remove_file(&path);
    let c = Connection::open(&path).unwrap();
    c.execute_batch("create table book(id,title);insert into book values(1,'טור'),(2,'בית יוסף'),(3,'בית חדש, יורה דעה'),(4,'ב״ח, אורח חיים'),(5,'דרכי משה על הטור');
 create table line(id,bookId,lineIndex,heRef,content);
 insert into line values(1,1,1,'טור, יורה דעה, קי','YD'),(2,1,2,'טור, יורה דעה, קיא','next'),(3,1,3,'טור, אורח חיים, קי','OC'),
 (11,2,1,'בית יוסף, אורח חיים, קי, א','wrong'),(12,2,2,'בית יוסף, יורה דעה, קי, א','BY1'),(13,2,3,'בית יוסף, יורה דעה, קי, ב','BY2'),(14,2,4,'בית יוסף, יורה דעה, קיא, א','BY3'),
 (15,3,1,'בית חדש, יורה דעה, סימן קי, א','BACH'),(16,4,1,'ב״ח, אורח חיים, סימן קי','wrong'),(17,5,1,null,'DM');
 create table connection_type(id,name);insert into connection_type values(3,'COMMENTARY');
 create table link(sourceLineId,targetLineId,connectionTypeId);insert into link values(12,1,3),(1,17,3);").unwrap();
    let mut app = App::default();
    app.load(path.clone(), false).unwrap();
    for q in [
        "בית יוסף יוד קי",
        "ב״י יו״ד סי׳ ק״י",
        "בית יוסף על הטור יורה דעה 110",
    ] {
        let r = app.request(json!({"q":q})).unwrap();
        assert_eq!(r["kind"], "U");
        assert_eq!(r["direct"]["items"][0]["text"], "BY1");
        assert_eq!(r["direct"]["items"][1]["text"], "BY2");
        assert_eq!(r["direct"]["items"][0]["src"], json!([1]));
        assert_eq!(r["direct"]["items"][1]["src"], json!([]));
        assert_eq!(r["direct"]["items"].as_array().unwrap().len(), 2);
        assert_eq!(r["direct"]["linked"], json!([1]));
        let next = app.request(json!({"q":r["next"]})).unwrap();
        assert_eq!(next["direct"]["items"][0]["text"], "BY3");
    }
    for q in ["בח יוד קי", "ב״ח יורה דעה סימן קי", "בית חדש יו״ד 110"]
    {
        let r = app.request(json!({"q":q})).unwrap();
        assert_eq!(r["direct"]["items"][0]["text"], "BACH");
        assert_eq!(r["direct"]["linked"], json!([]));
    }
    let r = app.request(json!({"q":"דרכי משה יוד קי"})).unwrap();
    assert_eq!(r["direct"]["items"][0]["text"], "DM");
    assert!(app.request(json!({"q":"בח יוד קיא"})).is_err());
    drop(app);
    drop(c);
    std::fs::remove_file(path).unwrap()
}
#[test]
fn library_layout_seven() {
    let path = std::env::temp_dir().join(format!("iyun-seven-{}.db", std::process::id()));
    let _ = std::fs::remove_file(&path);
    let c = Connection::open(&path).unwrap();
    c.execute_batch("create table book(id integer primary key,title);
 insert into book values(1,'שולחן ערוך, יורה דעה'),(2,'שפתי כהן על שולחן ערוך יורה דעה'),(3,'תרגום לדוגמה'),(4,'ספר כללי'),(5,'ספר שמור'),(6,'טור');
 create table line(id integer primary key,bookId,lineIndex,heRef,content);
 insert into line values(1,1,1,'שולחן ערוך, יורה דעה, קי, א','ראשון'),(2,1,2,'שולחן ערוך, יורה דעה, קי, ב','שני'),
 (10,2,0,null,'סימן קי'),(11,2,1,null,'סעיף קטן א'),(12,2,2,'שפתי כהן על שולחן ערוך יורה דעה, קי, א, א','פתיחה'),(13,2,3,'שפתי כהן על שולחן ערוך יורה דעה, קי, א, ב','המשך'),(14,2,4,'שפתי כהן על שולחן ערוך יורה דעה, קי, א, ג','סוף'),(15,2,5,null,'סעיף קטן ב'),(16,2,6,'שפתי כהן על שולחן ערוך יורה דעה, קי, ב, א','אחר'),
 (20,3,0,null,'תרגום'),(21,3,1,null,'קשר רופף'),
 (30,4,0,null,'ספר כללי'),(31,4,1,'ספר כללי, א, א','אָמַר רבי'),(32,4,2,'ספר כללי, א, ב','דבר שני'),(33,4,3,'ספר כללי, ב, א','דבר שלישי'),
 (40,5,0,null,'טקסט'),
 (50,6,0,'טור, יורה דעה, קי','[סעיף א] דבר [סעיפים ב, ג] עוד');
 create table tocText(id,text);insert into tocText values(1,'סימן קי'),(2,'סעיף קטן א'),(3,'סעיף קטן ב'),(4,'פרק א'),(5,'פרק ב');
 create table tocEntry(id integer primary key,bookId,level,lineId,textId);
 insert into tocEntry values(1,2,1,10,1),(2,2,2,11,2),(3,2,2,15,3),(4,4,1,31,4),(5,4,1,33,5);
 create table connection_type(id,name);insert into connection_type values(1,'COMMENTARY'),(3,'TARGUM'),(9,'EIN_MISHPAT');
 create table link(id integer primary key,sourceLineId,targetLineId,connectionTypeId);
 insert into link values(1,1,12,1),(2,1,20,3),(3,1,21,1),(4,1,33,9),(5,1,40,1);
 create table link_range(linkId,side,endLineId,endLineIndex);insert into link_range values(1,1,14,4);
 create table link_coverage(lineId,linkId,side);insert into link_coverage values(2,2,0);
 create table link_suppressed_side(linkId,side,reasonMask);insert into link_suppressed_side values(3,0,1);
 create table link_anchor(linkId,side,charStart,charEnd,label);insert into link_anchor values(1,0,3,3,'א');
 create table line_note(lineId,noteIndex,charPos,hasMarker,body);insert into line_note values(31,0,4,1,'הערה');
 create table line_dh(bookId,dhText,lineIndex,dhDisplay);insert into line_dh values(4,'דבר שני',2,'דבר שני'),(5,'דבר שני',0,'דבר שני');
 create table book_acronym(bookId,term);insert into book_acronym values(4,'ס״כ');
 create table banner(id,text);insert into banner values(1,'בתוכנת אוצריא בלבד');
 create table book_banner(bookId,bannerId);insert into book_banner values(5,1);
 create table schema_meta(key,value);insert into schema_meta values('db_schema_version','8');").unwrap();
    drop(c);
    let mut app = App::default();
    let start = app.load(path.clone(), false).unwrap();
    assert!(start["warning"].as_str().unwrap().contains('8'));
    // A passage of several lines is complete, both in the pane and directly.
    let r = app
        .request(json!({"op":"links","bid":1,"ids":[1,2]}))
        .unwrap();
    let group = |id: i64| {
        r["groups"]
            .as_array()
            .unwrap()
            .iter()
            .find(|g| g["id"] == id)
            .cloned()
    };
    let ids = |g: Value| {
        g["entries"]
            .as_array()
            .unwrap()
            .iter()
            .map(|e| e["id"].as_i64().unwrap())
            .collect::<Vec<_>>()
    };
    assert_eq!(ids(group(2).unwrap()), [12, 13, 14]);
    // A translation covers the second line too, and a hidden link names none.
    let targum = group(3).unwrap();
    assert_eq!(targum["entries"][0]["src"], json!([1, 2]));
    assert_eq!(targum["entries"][1]["src"], json!([]));
    assert!(group(5).is_none());
    let r = app.request(json!({"op":"open","q":"שך יוד קי א"})).unwrap();
    let direct = r["direct"]["items"].as_array().unwrap();
    assert_eq!(
        direct
            .iter()
            .map(|i| i["id"].as_i64().unwrap())
            .collect::<Vec<_>>(),
        [12, 13, 14]
    );
    let r = app
        .request(json!({"op":"cue","bid":1,"lid":1,"at":3,"number":1}))
        .unwrap();
    assert_eq!(r["groups"][0]["ids"], json!([12, 13, 14]));
    let r = app
        .request(json!({"op":"cue","bid":1,"lid":1,"at":3,"number":2}))
        .unwrap();
    assert_eq!(r["groups"], json!([]));
    let r = app
        .request(json!({"op":"related","bid":1,"ids":[1]}))
        .unwrap();
    assert_eq!(r["kinds"][0]["items"][0]["id"], 33);
    // Any other book, by title or by acronym.
    for (q, lines) in [
        ("ספר כללי א", 2),
        ("ס״כ א ב", 1),
        ("ספר כללי פרק ב", 1),
        ("מקור::ספר כללי::3", 1),
    ] {
        let r = app.request(json!({"op":"open","q":q})).unwrap();
        assert_eq!(
            (r["kind"].as_str(), r["lines"].as_array().unwrap().len()),
            (Some("G"), lines),
            "{q}"
        );
    }
    let r = app
        .request(json!({"op":"open","q":"ספר כללי א א"}))
        .unwrap();
    assert_eq!(r["markers"][0][0]["note"], "הערה");
    assert_eq!(r["next"], "ספר כללי א ב");
    assert!(app.request(json!({"op":"open","q":"ספר כללי ט"})).is_err());
    let r = app
        .request(json!({"op":"inside","bid":4,"q":"אמר"}))
        .unwrap();
    assert_eq!(r["items"].as_array().unwrap().len(), 1);
    // Texts released for Otzaria alone are not shown anywhere.
    let r = app.request(json!({"op":"openings","q":"דבר שני"})).unwrap();
    assert_eq!(r["items"].as_array().unwrap().len(), 1);
    assert!(app.request(json!({"op":"open","q":"ספר שמור"})).is_err());
    assert!(app
        .request(json!({"op":"texts","bid":5,"ids":[40]}))
        .is_err());
    let r = app
        .request(json!({"op":"open","q":"טור יוד קי ב"}))
        .unwrap();
    assert_eq!(r["targetSeif"], 2);
    let marks = r["markers"][0].as_array().unwrap();
    assert_eq!(
        marks
            .iter()
            .map(|m| m["seif"].as_u64().unwrap())
            .collect::<Vec<_>>(),
        [1, 2, 3]
    );
    let r = app.request(json!({"op":"open","q":"יוד קי ב"})).unwrap();
    assert_eq!(r["seifs"], json!([2]));
    drop(app);
    let _ = std::fs::remove_file(path);
}
fn sample(name: &str, sql: &str) -> (App, std::path::PathBuf) {
    let path = std::env::temp_dir().join(format!("iyun-{name}-{}.db", std::process::id()));
    let _ = std::fs::remove_file(&path);
    Connection::open(&path).unwrap().execute_batch(sql).unwrap();
    let mut app = App::default();
    app.load(path.clone(), false).unwrap();
    (app, path)
}
#[test]
fn beside_the_base_text() {
    let (mut app, path) = sample("beside", "create table book(id integer primary key,title,collectiveTitleHe);
 insert into book values(1,'בבא קמא',null),(2,'רש\"י על בבא קמא','רש\"י'),(3,'תוספות על בבא קמא','תוספות'),(4,'בראשית',null),(5,'רש\"י על בראשית','רש\"י');
 create table book_base_text(bookId,baseBookId);insert into book_base_text values(2,1),(3,1),(5,4);
 create table line(id integer primary key,bookId,lineIndex,heRef,content);
 insert into line values(1,1,0,'בבא קמא, כג., א','שורה א'),(2,1,1,'בבא קמא, כג., ב','שורה ב'),(3,1,2,'בבא קמא, כג:, א','שורה ג'),(4,1,3,'בבא קמא, כד., א','שורה ד'),
 (10,2,0,null,'דף כג.'),(11,2,1,'רש\"י על בבא קמא, כג., א, א','דיבור א'),(12,2,2,'רש\"י על בבא קמא, כג., ב, א','דיבור ב'),(13,2,3,'רש\"י על בבא קמא, כג., ב, ב','נמשך לעמוד הבא'),(14,2,4,'רש\"י על בבא קמא, כד., א, א','דיבור ג'),
 (20,3,0,'תוספות על בבא קמא, כג:, א, א','תוספות'),
 (30,4,0,'בראשית, א, א','פסוק א'),(31,4,1,'בראשית, א, ב','פסוק ב'),(32,4,2,'בראשית, ב, א','פרק ב'),
 (40,5,0,'רש\"י על בראשית, א, א, א','רש״י א'),(41,5,1,'רש\"י על בראשית, ב, א, א','רש״י ב');
 create table tocText(id,text);insert into tocText values(1,'דף כג.');
 create table tocEntry(id integer primary key,bookId,level,lineId,textId);insert into tocEntry values(1,2,1,10,1);
 create table connection_type(id,name);insert into connection_type values(1,'COMMENTARY');
 create table link(id integer primary key,sourceLineId,targetLineId,connectionTypeId);
 insert into link values(1,1,11,1),(2,2,12,1),(3,3,13,1),(4,4,14,1),(5,3,20,1),(6,30,40,1),(7,32,41,1);");
    let mut open = |q: &str| app.request(json!({"op":"open","q":q})).unwrap();
    let r = open("רשי ב״ק כג");
    assert_eq!(
        (r["kind"].as_str(), r["bid"].as_i64()),
        (Some("B"), Some(1))
    );
    assert_eq!(r["ids"], json!([1, 2]));
    let items = r["direct"]["items"].as_array().unwrap();
    // The heading is dropped, and a comment on the next side says where.
    assert_eq!(items.len(), 3);
    assert_eq!(items[1]["src"], json!([2]));
    assert_eq!(items[2]["src"], json!([]));
    assert_eq!(items[2]["away"], "בבא קמא 23:");
    assert_eq!(r["next"], "רש\"י על בבא קמא כד.");
    // By itself, on request.
    let alone = open(r["direct"]["alone"].as_str().unwrap());
    assert_eq!(
        (alone["kind"].as_str(), alone["bid"].as_i64()),
        (Some("G"), Some(2))
    );
    assert_eq!(open("תוס׳ ב״ק כג ע״ב")["direct"]["items"][0]["id"], 20);
    let r = open("מקור::רש\"י על בבא קמא::2");
    assert_eq!(r["direct"]["linked"], json!([2]));
    assert_eq!(r["direct"]["focus"], 1);
    // The next verse with a comment, across the chapter.
    let r = open("רש״י בראשית א א");
    assert_eq!(r["ids"], json!([30, 31]));
    assert_eq!(r["next"], "רש\"י על בראשית ב א");
    let missing = app.request(json!({"op":"open","q":"רש״י בראשית א ב"}));
    assert!(missing.unwrap_err().to_string().contains("אין במאגר"));
    drop(app);
    let _ = std::fs::remove_file(path);
}
#[test]
fn stepping_by_line_order() {
    let mut sql = String::from("create table book(id integer primary key,title);
 insert into book values(1,'בראשית'),(2,'ספר ארוך'),(3,'שולחן ערוך, יורה דעה'),(4,'שפתי כהן על שולחן ערוך יורה דעה');
 create table line(id integer primary key,bookId,lineIndex,heRef,content);
 insert into line values(1,1,0,'בראשית, א, א','א'),(2,1,1,'בראשית, א, ב','ב'),(3,1,2,null,'פרק ב'),(4,1,3,'בראשית, ב, א','ג'),
 (5,3,0,'שולחן ערוך, יורה דעה, קי, א','א'),(6,3,1,'שולחן ערוך, יורה דעה, קיא, א','ב'),(7,3,2,'שולחן ערוך, יורה דעה, קיב, א','ג'),
 (8,4,0,null,'סימן קי'),(9,4,1,'שפתי כהן על שולחן ערוך יורה דעה, קי, א','ש״ך א'),(10,4,2,'שפתי כהן על שולחן ערוך יורה דעה, קי, ב','ש״ך ב'),(11,4,3,null,'סימן קיב'),(12,4,4,'שפתי כהן על שולחן ערוך יורה דעה, קיב, א','ש״ך ג');
 create table tocText(id,text);insert into tocText values(1,'סימן קי'),(2,'סימן קיב');
 create table tocEntry(id integer primary key,bookId,level,lineId,textId);insert into tocEntry values(1,4,1,8,1),(2,4,1,11,2);\n");
    for n in 1..=80 {
        sql += &format!(
            "insert into line values({},2,{n},'ספר ארוך, א, {}','שורה');\n",
            100 + n,
            heb(n)
        );
    }
    sql += "insert into line values(300,2,81,'ספר ארוך, ב, א','סוף');";
    let (mut app, path) = sample("steps", &sql);
    let mut open = |q: &str| app.request(json!({"op":"open","q":q})).unwrap();
    assert_eq!(open("בראשית א ב")["next"], "בראשית 2 1");
    assert_eq!(open("בראשית ב א")["prev"], "בראשית 1 2");
    assert_eq!(open("בראשית א")["next"], "בראשית 2");
    assert_eq!(open("בראשית ב")["next"], "");
    // Numbers 71 and 72 are not the two sides of a daf.
    let r = open("ספר ארוך א");
    assert_eq!(r["lines"].as_array().unwrap().len(), 80);
    assert_eq!(r["next"], "ספר ארוך ב");
    assert_eq!(open("ספר ארוך א עב")["ids"], json!([172]));
    // Past the last comment, to the next siman that has any.
    let r = open("שך יוד קי ב");
    assert_eq!(r["prev"], "ש״ך יורה דעה 110 1");
    let r = open(r["next"].as_str().unwrap());
    assert_eq!(r["label"], "ש״ך · יורה דעה סימן קי״ב ס״ק א׳");
    assert_eq!(r["q"], "ש״ך יורה דעה 112 1");
    assert_eq!(
        open(r["prev"].as_str().unwrap())["direct"]["items"][0]["id"],
        10
    );
    drop(app);
    let _ = std::fs::remove_file(path);
}
/// The search reads an index made by another program, so it must notice when
/// that is missing, or no longer describes the books as they are.
#[test]
fn words_through_a_foreign_index() {
    // Among its books is a PDF file, read or not by the switch.
    let _switch = crate::PDF_SWITCH.lock();
    use tantivy::{doc, schema::*, Index};
    let dir = std::env::temp_dir().join(format!("iyun-words-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&dir);
    std::fs::create_dir_all(dir.join("index")).unwrap();
    let path = dir.join("seforim.db");
    Connection::open(&path)
        .unwrap()
        .execute_batch(
            "create table category(id integer primary key,parentId integer,title text);
             insert into category values(1,null,'תנך'),(2,null,'מפרשים');
             create table book(id integer primary key,title text,categoryId integer);
             insert into book values(1,'בראשית',1),(2,'ספר ב',2),(3,'ספר ג',2);
             create table line(id integer primary key,bookId integer,lineIndex integer,content text);
             insert into line values(1,1,0,'<b>שולחן</b> ערוך'),(2,1,1,'אחר'),(3,2,0,'והשלחן, ערוך'),(4,3,0,'שולחן ערוך');",
        )
        .unwrap();
    let lib = Library::open(&path).unwrap();
    let ask = |w: &mut crate::words::Words, q: &str, more: serde_json::Value| {
        let mut m = json!({"q":q});
        m.as_object_mut()
            .unwrap()
            .extend(more.as_object().unwrap().clone());
        w.find(&lib, None, &path, &m)
    };
    let mut words = crate::words::Words::default();
    let e = ask(&mut words, "שולחן", json!({})).unwrap_err().to_string();
    assert_eq!(e, crate::words::MISSING);
    let mut s = Schema::builder();
    let text = s.add_text_field("text", TEXT);
    let title = s.add_text_field("title", STRING | FAST);
    let id = s.add_u64_field("id", FAST);
    let index = Index::create_in_dir(dir.join("index"), s.build()).unwrap();
    let mut out = index.writer_with_num_threads(1, 20_000_000).unwrap();
    // Numbered unlike the library. The third book has since lost a line.
    for (book, name, line, t) in [
        (71u64, "בראשית", 1u64, "שולחן ערוך"),
        (71, "בראשית", 2, "אחר"),
        (1, "ספר ב", 1, "והשלחן ערוך"),
        (2, "ספר ג", 1, "שולחן ערוך"),
        (2, "ספר ג", 2, "שולחן ערוך"),
        (9, "ספר שנמחק", 1, "שולחן ערוך"),
    ] {
        out.add_document(doc!(text=>t,title=>name,id=>book<<32|line))
            .unwrap();
    }
    out.commit().unwrap();
    let r = ask(&mut words, "שולחן ערוך", json!({})).unwrap();
    assert_eq!(
        (r["total"].as_u64(), r["absent"].as_u64()),
        (Some(1), Some(1))
    );
    assert_eq!(r["items"][0]["q"], "מקור::בראשית::0");
    assert_eq!(r["items"][0]["parts"], json!([["שולחן ערוך", true]]));
    assert_eq!(
        (&r["items"][0]["bid"], &r["items"][0]["lid"]),
        (&json!(1), &json!(1))
    );
    let all = json!({"prefix":true,"spelling":true});
    let r = ask(&mut words, "שולחן ערוך", all.clone()).unwrap();
    assert_eq!(r["total"], 2);
    assert_eq!(r["parts"], json!([[0, "תנך", 1], [2, "מפרשים", 1]]));
    let r = ask(&mut words, "ערוך שולחן", all).unwrap();
    assert_eq!(r["total"], 0);
    let r = ask(&mut words, "ערוך שולחן", json!({"phrase":false})).unwrap();
    assert_eq!(r["total"], 1);
    // Words near one another, and words which must not be there.
    let near = |gap: u64, ordered: bool| json!({"how":"near","gap":gap,"ordered":ordered});
    for (q, more, total) in [
        ("ערוך שולחן", near(0, false), 1),
        ("ערוך שולחן", near(9, true), 0),
        ("שולחן ערוך", near(0, true), 1),
        ("שולחן ערוך", json!({"how":"phrase"}), 1),
        ("ערוך", json!({"how":"line"}), 2),
        ("ערוך -שולחן", json!({}), 1),
        ("ערוך", json!({"without":"שולחן"}), 1),
        ("ערוך -שולחן", json!({"prefix":true,"spelling":true}), 0),
    ] {
        let r = ask(&mut words, q, more.clone()).unwrap();
        assert_eq!(r["total"], total, "{q} {more}");
    }
    assert!(ask(&mut words, "-שולחן", json!({})).is_err());
    assert!(ask(&mut words, "א ב ג ד ה ו ז", near(3, false)).is_err());
    // With books of the user's own, after those of the library.
    std::fs::create_dir_all(dir.join("mine")).unwrap();
    std::fs::write(
        dir.join("mine").join("שלי.txt"),
        "פתיחה\nשולחן ועוד ערוך\n<b>שולחן</b> ערוך",
    )
    .unwrap();
    std::fs::write(dir.join("mine").join("סריקה.pdf"), "x").unwrap();
    crate::own::CHOSEN.with(|c| *c.borrow_mut() = Some(dir.join("mine")));
    let own = Library::own(&path, &Default::default()).unwrap();
    let mut mine = |q: &str, more: serde_json::Value| {
        let mut m = json!({"q":q});
        m.as_object_mut()
            .unwrap()
            .extend(more.as_object().unwrap().clone());
        words.find(&lib, Some(&own), &path, &m).unwrap()
    };
    let r = mine("שולחן ערוך", json!({}));
    assert_eq!(
        (r["total"].as_u64(), r["unread"].as_u64()),
        (Some(2), Some(1))
    );
    assert_eq!(r["items"][1]["q"], "מקור::שלי::2");
    assert_eq!(r["parts"][1][1], "ספרים אישיים");
    let r = mine("שולחן ערוך", json!({"node":r["parts"][1][0]}));
    assert_eq!(r["total"], 1);
    assert_eq!(mine("שולחן ערוך", near(1, true))["total"], 3);
    assert_eq!(mine("שולחן ערוך -ועוד", near(1, true))["total"], 2);
    std::fs::write(dir.join("mine").join("שלי.txt"), "אין כאן דבר").unwrap();
    assert_eq!(mine("שולחן ערוך", near(1, true))["total"], 1);
    crate::own::CHOSEN.with(|c| *c.borrow_mut() = None);
    drop(own);
    let (tx, rx) = std::sync::mpsc::channel();
    let queue = crate::search_worker::SearchWorker::new(move |r| {
        let _ = tx.send(r);
    });
    assert!(queue.submit(
        path.clone(),
        json!({"op":"words","seq":11,"q":"שולחן ערוך"})
    ));
    let reply = rx.recv_timeout(std::time::Duration::from_secs(10)).unwrap();
    assert_eq!(reply["total"], 1);
    assert_eq!(reply["seq"], 11);
    // More results of a search do not stop a search asked just before them,
    // and a new search does not stop them.
    for (seq, more) in [(21, json!(null)), (22, json!(0)), (23, json!(null))] {
        let mut msg = json!({"op":"words","seq":seq,"q":"שולחן ערוך"});
        if !more.is_null() {
            msg["from"] = more;
        }
        assert!(queue.submit(path.clone(), msg));
    }
    let mut answered = vec![];
    for _ in 0..3 {
        let r = rx.recv_timeout(std::time::Duration::from_secs(10)).unwrap();
        answered.push((r["seq"].as_i64().unwrap(), r["cancelled"] == true));
    }
    // The first search may have given way to the third, if it was not yet
    // done. The page between them was answered, and so was the last search.
    assert_eq!(
        answered.iter().map(|a| a.0).collect::<Vec<_>>(),
        [21, 22, 23]
    );
    assert_eq!((answered[1].1, answered[2].1), (false, false));
    queue.invalidate();
    assert!(queue.submit(PathBuf::new(), json!({"op":"words","seq":12,"q":"בדיקה"})));
    let reply = rx.recv_timeout(std::time::Duration::from_secs(10)).unwrap();
    assert!(reply["error"].is_string());
    drop((out, index, words, queue));
    let _ = std::fs::remove_dir_all(&dir);
}

#[test]
fn rambam_by_name() {
    let names = "שבת|מלווה ולווה|עבודה זרה וחוקות הגויים|תפילה וברכת כהנים|תפילין ומזוזה וספר תורה|מילה|שופר וסוכה ולולב|מגילה וחנוכה|שאלה ופיקדון|מלכים ומלחמות|כלים|תעניות|טומאת אוכלים|גזילה ואבידה|קידוש החודש|מאכלות אסורות|תשובה|ביכורים ושאר מתנות כהונה שבגבולין|סנהדרין והעונשין המסורין להם|חמץ ומצה|רוצח ושמירת נפש";
    let rows: Vec<_> = names
        .split('|')
        .enumerate()
        .map(|(i, n)| (i as i64 + 1, norm(&format!("משנה תורה, הלכות {n}"))))
        .collect();
    let mut books = catalog(&rows);
    // As it is named after the library is read.
    for (b, n) in books
        .iter_mut()
        .filter(|b| b.kind == 'R')
        .zip(names.split('|'))
        .skip(3)
    {
        b.title = format!("משנה תורה, הלכות {n}")
    }
    let id = |q: &str| {
        let v = parse(&books, q);
        (v.len() == 1 && v[0].book.kind == 'R').then(|| (v[0].book.id.unwrap(), v[0].a, v[0].b))
    };
    for (qs, n) in [
        ("מלוה ולווה ג ד|מלווה ולווה ג ד|מלוה ולוה ג ד|הלכות מלוה ולוה פרק ג הלכה ד|רמב״ם מלוה ולוה פ״ג ה״ד|מלוה ולוה פ״ג ה״ד|מלוה ג ד|הל׳ מלוה ולוה ג:ד", 2),
        ("רמבם שבת ג ד|הלכות שבת ג ד", 1),
        ("רמבם ע״ז ג ד|הלכות עבודה זרה ג ד", 3),
        ("תפילה ג ד|תפלה ג ד|נשיאת כפים ג ד", 4),
        ("תפילין ג ד|מזוזה ג ד|הלכות ספר תורה ג ד|תפלין ומזוזה וספר תורה ג ד", 5),
        ("מילה ג ד|הלכות מילה ג ד", 6),
        ("לולב ג ד|הלכות סוכה ג ד", 7),
        ("חנוכה ג ד|חנכה ג ד|הלכות מגילה ג ד", 8),
        ("שאלה ופקדון ג ד|פקדון ג ד", 9),
        ("הלכות מלכים ג ד|מלכים ומלחמות ג ד", 10),
        ("הלכות כלים ג ד", 11),
        ("תעניות ג ד", 12),
        ("טומאת אוכלין ג ד", 13),
        ("גזלה ואבדה ג ד|אבידה ג ד", 14),
        ("קדוש החדש ג ד", 15),
        ("מאכלות אסורות ג ד|מאכ״א ג ד", 16),
        ("תשובה ג ד", 17),
        ("הלכות סנהדרין ג ד", 19),
        ("חמץ ומצה ג ד|רמבם חו״מ ג ד", 20),
        ("רוצח ג ד", 21),
    ] {
        for q in qs.split('|') {
            assert_eq!(id(q), Some((n, 3, Some(4))), "{q}")
        }
    }
    assert_eq!(id("מלוה ולוה פי״ג הי״ד"), Some((2, 13, Some(14))));
    assert_eq!(id("מלוה ולוה ג"), Some((2, 3, None)));
    // Alone, these are first of all a tractate, a book of Tanach or a part.
    for q in [
        "שבת ג ד",
        "סוכה ג ד",
        "כלים ג ד",
        "ביכורים ג ד",
        "מלכים ג ד",
        "סנהדרין ג ד",
        "מלוה ולוה",
        "אבגד ג ד",
    ] {
        assert_eq!(id(q), None, "{q}")
    }
    assert_eq!(parse(&books, "שבת ג")[0].book.kind, 'B');
    assert_eq!(parse(&books, "חו״מ ג ד")[0].book.kind, 'S');
    assert_eq!(resolve(&books, "מלוה ולוה ג ד-ו").unwrap().len(), 3);
    assert!(suggestions(&books, "מלוה")[0].contains("ולווה"));
}
