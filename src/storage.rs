// Each window edits its own snapshot. The file lock covers reading, merging,
// backing up and replacing the file. It is released by the OS on process exit.
use crate::db::Result;
use serde_json::{json, Value};
use std::{
    fs::{self, File, OpenOptions},
    io::{ErrorKind, Write},
    path::Path,
};
const MAX: usize = 8 << 20;
const DAMAGED:&str="קובץ ההעדפות אינו תקין. השמירה נעצרה כדי להגן על ההערות. יש לסגור את עיון ולבדוק את preferences.bak בתיקיית הנתונים.";
const CONFLICT: &str =
    "אותו פריט השתנה גם בחלון אחר. השמירה נעצרה. יש להעתיק את השינוי לפני טעינה מחדש.";
#[derive(Default)]
pub struct Store {
    base: Option<Value>,
}
/// The user's own work, which the daily backups keep: as in a backup to a file.
const WORK: [&str; 5] = ["notes", "saved", "sets", "paint", "searches"];
/// How many daily backups are kept.
pub const DAYS: usize = 14;
/// The folder of the daily backups, beside the settings.
fn days_dir(file: &Path) -> std::path::PathBuf {
    file.with_file_name("backups")
}
fn is_day(day: &str) -> bool {
    day.len() == 10
        && day.bytes().enumerate().all(|(i, c)| {
            if i == 4 || i == 7 {
                c == b'-'
            } else {
                c.is_ascii_digit()
            }
        })
}
/// Before the first change of a day to the user's work, what there was until
/// then is kept under the name of the day. Only the newest backups are kept.
fn daily(file: &Path, current: &Value, today: &str) -> Result<()> {
    if !is_day(today) {
        return Ok(());
    }
    let mut work = json!({"iyun":1});
    let mut any = false;
    for k in WORK {
        let v = current.get(k).cloned().unwrap_or(json!(null));
        any |= v.as_object().is_some_and(|o| !o.is_empty())
            || v.as_array().is_some_and(|a| !a.is_empty());
        work[k] = v;
    }
    let dir = days_dir(file);
    let path = dir.join(format!("notes-{today}.json"));
    if !any || path.exists() {
        return Ok(());
    }
    fs::create_dir_all(&dir)?;
    replace(&path, &serde_json::to_vec(&work)?)?;
    let mut all = days(file);
    all.reverse();
    for (day, old) in all.into_iter().skip(DAYS) {
        let _ = (day, fs::remove_file(old));
    }
    Ok(())
}
/// The daily backups, from the oldest: the day, and the file.
fn days(file: &Path) -> Vec<(String, std::path::PathBuf)> {
    let mut out = fs::read_dir(days_dir(file))
        .into_iter()
        .flatten()
        .flatten()
        .filter_map(|e| {
            let name = e.file_name().to_string_lossy().into_owned();
            let day = name
                .strip_prefix("notes-")?
                .strip_suffix(".json")?
                .to_string();
            is_day(&day).then(|| (day, e.path()))
        })
        .collect::<Vec<_>>();
    out.sort();
    out
}
/// What each daily backup holds, from the newest: how many of each thing, and
/// the beginnings of some of its notes.
pub fn list_days(file: &Path) -> Value {
    let mut out = vec![];
    for (day, path) in days(file).into_iter().rev() {
        let Ok(v) = fs::read(&path)
            .map_err(|_| ())
            .and_then(|b| serde_json::from_slice::<Value>(&b).map_err(|_| ()))
        else {
            out.push(json!({"day":day,"damaged":true}));
            continue;
        };
        let count = |k: &str| {
            v[k].as_object()
                .map(|o| o.len())
                .or_else(|| v[k].as_array().map(Vec::len))
                .unwrap_or(0)
        };
        let notes = v["notes"]
            .as_object()
            .map(|o| {
                o.values()
                    .filter_map(|n| Some(json!({"label":n["label"].as_str()?, "text":n["text"].as_str()?.chars().take(160).collect::<String>()})))
                    .collect::<Vec<_>>()
            })
            .unwrap_or_default();
        out.push(json!({"day":day,"notes":count("notes"),"paint":count("paint"),"saved":count("saved"),"sets":count("sets"),"searches":count("searches"),"list":notes}));
    }
    json!({ "days": out })
}
/// One daily backup, as a backup to a file is read.
pub fn read_day(file: &Path, day: &str) -> Result<Value> {
    if !is_day(day) {
        return Err("בקשה לא תקינה".into());
    }
    let bytes = fs::read(days_dir(file).join(format!("notes-{day}.json")))
        .map_err(|_| "הגיבוי הזה אינו קיים עוד")?;
    serde_json::from_slice(&bytes).map_err(|_| "קובץ הגיבוי פגום".into())
}
fn validate(v: &Value) -> Result<()> {
    if !v.is_object()
        || v.get("notes").is_some_and(|v| {
            !v.is_object()
                || v.as_object()
                    .unwrap()
                    .values()
                    .any(|n| !n["text"].is_string())
        })
        || ["saved", "sets", "paint", "history", "searches", "looked"]
            .iter()
            .any(|k| v.get(*k).is_some_and(|v| !v.is_array()))
    {
        return Err(DAMAGED.into());
    }
    Ok(())
}
/// The file as it is. Another window that is writing it, or a program that
/// checks files, may hold it for a moment: a few tries, a moment apart, before
/// it is said that it can not be read.
fn bytes(path: &Path) -> std::io::Result<Vec<u8>> {
    let mut tries = 0;
    loop {
        match fs::read(path) {
            Err(e) if e.kind() != ErrorKind::NotFound && tries < 5 => {
                tries += 1;
                std::thread::sleep(std::time::Duration::from_millis(40));
            }
            done => return done,
        }
    }
}
fn read(path: &Path) -> Result<Value> {
    let data = match bytes(path) {
        Ok(bytes) => bytes,
        // The file is gone, but not what was kept of it.
        Err(e) if e.kind() == ErrorKind::NotFound => match bytes(&path.with_extension("bak")) {
            Ok(bytes) => bytes,
            Err(e) if e.kind() == ErrorKind::NotFound => return Ok(json!({})),
            Err(e) => return Err(e.into()),
        },
        Err(e) => return Err(e.into()),
    };
    let v = serde_json::from_slice(&data).map_err(|_| DAMAGED)?;
    validate(&v)?;
    Ok(v)
}
fn replace(path: &Path, bytes: &[u8]) -> Result<()> {
    let temp = path.with_extension(format!("{}.tmp", std::process::id()));
    let result = (|| -> Result<()> {
        let mut f = File::create(&temp)?;
        f.write_all(bytes)?;
        f.sync_all()?;
        drop(f);
        fs::rename(&temp, path)?;
        Ok(())
    })();
    if result.is_err() {
        let _ = fs::remove_file(temp);
    }
    result
}
fn merge(old: &Value, local: &Value, disk: &Value) -> Result<Value> {
    let mut merged = disk.clone();
    for (k, v) in local.as_object().unwrap() {
        if k == "notes" || k == "noteDrafts" {
            continue;
        }
        if old.get(k) == Some(v) {
            continue;
        }
        if matches!(k.as_str(), "saved" | "sets" | "paint" | "searches")
            && old.get(k) != disk.get(k)
            && disk.get(k) != Some(v)
        {
            if old.get(k).is_none() && v.as_array().is_some_and(Vec::is_empty) {
                continue;
            }
            return Err(CONFLICT.into());
        }
        merged[k] = v.clone();
    }
    merged["notes"] = by_key(old, local, disk, "notes", true)?;
    if [old, local, disk]
        .iter()
        .any(|x| x.get("noteDrafts").is_some())
    {
        merged["noteDrafts"] = by_key(old, local, disk, "noteDrafts", false)?;
    }
    Ok(merged)
}
/// Each note, and each draft of a note, is merged by itself, so that two
/// windows writing about different places keep both. Two windows that change
/// the same note make a conflict; for a draft the later one stands.
fn by_key(old: &Value, local: &Value, disk: &Value, name: &str, strict: bool) -> Result<Value> {
    let empty = json!({});
    let of = |x: &Value| {
        x.get(name)
            .filter(|v| v.is_object())
            .cloned()
            .unwrap_or_else(|| empty.clone())
    };
    let was = of(old);
    let mine = local
        .get(name)
        .filter(|v| v.is_object())
        .cloned()
        .unwrap_or_else(|| was.clone());
    let mut all = of(disk);
    for key in was
        .as_object()
        .unwrap()
        .keys()
        .chain(mine.as_object().unwrap().keys())
    {
        let (before, after) = (was.get(key), mine.get(key));
        if before == after || all.get(key) == after {
            continue;
        }
        if strict && all.get(key) != before {
            return Err(CONFLICT.into());
        }
        if let Some(n) = after {
            all[key] = n.clone()
        } else {
            all.as_object_mut().unwrap().remove(key);
        }
    }
    Ok(all)
}
impl Store {
    pub fn load(&mut self, file: &Path, changed: bool) -> Result<Option<Value>> {
        let data = read(file)?;
        if changed && self.base.as_ref() == Some(&data) {
            return Ok(None);
        }
        self.base = Some(data.clone());
        Ok(Some(data))
    }
    /// `today` is the date of the user's computer, as 2026-12-29.
    pub fn save(&mut self, file: &Path, prefs: &Value, today: &str) -> Result<Value> {
        validate(prefs)?;
        let base = self.base.as_ref().ok_or("יש לטעון את הנתונים לפני שמירה")?;
        fs::create_dir_all(file.parent().unwrap())?;
        let lock = OpenOptions::new()
            .read(true)
            .write(true)
            .create(true)
            .truncate(false)
            .open(file.with_extension("lock"))?;
        lock.lock()?;
        let current = read(file)?;
        let merged = merge(base, prefs, &current)?;
        let bytes = serde_json::to_vec(&merged)?;
        if bytes.len() > MAX {
            return Err("הנתונים חורגים ממגבלת 8 MiB. השמירה לא בוצעה".into());
        }
        if current != merged {
            let kept = file.with_extension("bak");
            // A previous session must not survive clearing history.
            let clear =
                merged["keep"] == false || merged["history"].as_array().is_some_and(Vec::is_empty);
            // Scrolling is saved all the time. If each of these took the place
            // of the backup, a note erased by mistake would be gone from it
            // within a moment. Only a change of the user's own work does.
            let own = ["notes", "paint", "saved", "sets", "searches"]
                .iter()
                .any(|k| current.get(*k) != merged.get(*k));
            if file.exists() && (own || clear || !kept.exists()) {
                let mut backup = current.clone();
                if clear {
                    for key in ["history", "before", "last", "looked"] {
                        backup.as_object_mut().unwrap().remove(key);
                    }
                }
                replace(&kept, &serde_json::to_vec(&backup)?)?
            }
            if file.exists() && own {
                // A backup that can not be written must not stop the saving.
                let _ = daily(file, &current, today);
            }
            replace(file, &bytes)?;
        }
        let mut out = json!({"saved":true});
        if &merged != prefs {
            out["merged"] = merged.clone()
        }
        self.base = Some(merged);
        Ok(out)
    }
    /// Put the last backup in the place of a damaged file, which stays beside it.
    pub fn recover(&mut self, file: &Path) -> Result<Value> {
        let data = fs::read(file.with_extension("bak")).map_err(|_| "אין גיבוי לשחזר ממנו")?;
        let old: Value = serde_json::from_slice(&data).map_err(|_| "גם קובץ הגיבוי אינו תקין")?;
        validate(&old).map_err(|_| "גם קובץ הגיבוי אינו תקין")?;
        if file.exists() && read(file).is_err() {
            let aside = (1..)
                .map(|n| file.with_file_name(format!("preferences.damaged-{n}.json")))
                .find(|p| !p.exists())
                .unwrap();
            fs::rename(file, aside)?;
            replace(file, &data)?;
        }
        self.load(file, false).map(|v| v.unwrap_or(json!({})))
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    /// A file that can not be read for a moment is not taken for a damaged one.
    #[test]
    fn a_file_held_for_a_moment_is_read() {
        let dir = std::env::temp_dir().join(format!("iyun-held-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        let file = dir.join("preferences.json");
        // A folder in its place can not be read as a file, as a held file can not.
        fs::create_dir_all(&file).unwrap();
        let later = file.clone();
        let free = std::thread::spawn(move || {
            std::thread::sleep(std::time::Duration::from_millis(60));
            fs::remove_dir(&later).unwrap();
            fs::write(&later, r#"{"notes":{"x":{"text":"a"}}}"#).unwrap();
        });
        let got = read(&file).map_err(|e| e.to_string());
        free.join().unwrap();
        assert_eq!(got, Ok(json!({"notes":{"x":{"text":"a"}}})));
        fs::remove_dir_all(dir).unwrap();
    }
    #[test]
    fn two_windows_and_damage() -> Result<()> {
        let dir = std::env::temp_dir().join(format!("iyun-store-{}", std::process::id()));
        fs::create_dir_all(&dir)?;
        let file = dir.join("preferences.json");
        let (mut a, mut b) = (Store::default(), Store::default());
        a.load(&file, false)?;
        b.load(&file, false)?;
        a.save(&file, &json!({"notes":{"x":{"text":"a"}}}), "")?;
        b.save(&file, &json!({"notes":{"y":{"text":"b"}}}), "")?;
        assert_eq!(
            read(&file)?["notes"],
            json!({"x":{"text":"a"},"y":{"text":"b"}})
        );
        b.save(
            &file,
            &json!({"notes":{"x":{"text":"c"},"y":{"text":"b"}}}),
            "",
        )?;
        assert!(a
            .save(&file, &json!({"notes":{"x":{"text":"d"}}}), "")
            .is_err());
        assert_eq!(read(&file)?["notes"]["x"]["text"], "c");
        assert_eq!(
            read(&file.with_extension("bak"))?["notes"]["x"]["text"],
            "a"
        );
        fs::write(&file, b"{")?;
        assert!(b.load(&file, false).is_err());
        assert!(b.save(&file, &json!({}), "").is_err());
        assert_eq!(fs::read(&file)?, b"{");
        // The damaged file is kept, and the backup takes its place.
        assert_eq!(b.recover(&file)?["notes"]["x"]["text"], "a");
        assert_eq!(fs::read(dir.join("preferences.damaged-1.json"))?, b"{");
        // Reading on does not push an erased note out of the backup.
        let mut now = read(&file)?;
        now["notes"] = json!({});
        b.save(&file, &now, "")?;
        for y in 1..4 {
            now["last"] = json!({"y":y});
            b.save(&file, &now, "")?;
        }
        assert_eq!(
            read(&file.with_extension("bak"))?["notes"]["x"]["text"],
            "a"
        );
        // Without the file itself the backup is read.
        fs::remove_file(&file)?;
        assert_eq!(read(&file)?["notes"]["x"]["text"], "a");
        fs::remove_dir_all(dir)?;
        Ok(())
    }
}

#[cfg(test)]
mod concurrency {
    use super::*;
    use std::sync::{Arc, Barrier};
    #[test]
    fn simultaneous_writers_keep_distinct_notes() {
        let dir = std::env::temp_dir().join(format!("iyun-concurrent-{}", std::process::id()));
        fs::create_dir_all(&dir).unwrap();
        let path = dir.join("preferences.json");
        let barrier = Arc::new(Barrier::new(4));
        let handles = (0..4)
            .map(|n| {
                let barrier = barrier.clone();
                let path = path.clone();
                std::thread::spawn(move || {
                    let mut store = Store::default();
                    store.load(&path, false).unwrap();
                    barrier.wait();
                    let mut v = json!({"notes":{}});
                    v["notes"][n.to_string()] = json!({"text":format!("note {n}")});
                    store.save(&path, &v, "").unwrap();
                })
            })
            .collect::<Vec<_>>();
        for h in handles {
            h.join().unwrap()
        }
        assert_eq!(read(&path).unwrap()["notes"].as_object().unwrap().len(), 4);
        fs::remove_dir_all(dir).unwrap();
    }
    #[test]
    fn a_backup_for_each_day() -> Result<()> {
        let dir = std::env::temp_dir().join(format!("iyun-days-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir)?;
        let file = dir.join("preferences.json");
        let mut s = Store::default();
        s.load(&file, false)?;
        // No backup of nothing, and none for a change of reading alone.
        s.save(
            &file,
            &json!({"notes":{"a":{"text":"first","label":"שם · א"}}}),
            "2026-01-01",
        )?;
        assert!(days(&file).is_empty());
        let mut now = read(&file)?;
        now["last"] = json!({"y":3});
        s.save(&file, &now, "2026-01-02")?;
        assert!(days(&file).is_empty());
        // The first change of a day keeps what there was before it.
        now["notes"]["b"] = json!({"text":"second","label":"שם · ב"});
        s.save(&file, &now, "2026-01-02")?;
        now["notes"]["c"] = json!({"text":"third","label":"שם · ג"});
        s.save(&file, &now, "2026-01-02")?;
        let kept = read_day(&file, "2026-01-02")?;
        assert_eq!(kept["notes"].as_object().unwrap().len(), 1);
        assert_eq!(kept["iyun"], 1);
        let list = list_days(&file);
        assert_eq!(list["days"][0]["day"], "2026-01-02");
        assert_eq!(list["days"][0]["notes"], 1);
        assert_eq!(list["days"][0]["list"][0]["text"], "first");
        // Only the newest are kept.
        for d in 3..=20 {
            now["notes"]["d"] = json!({"text":format!("day {d}")});
            s.save(&file, &now, &format!("2026-01-{d:02}"))?;
        }
        let all = days(&file);
        assert_eq!(all.len(), DAYS);
        assert_eq!(all.last().unwrap().0, "2026-01-20");
        assert_eq!(all[0].0, format!("2026-01-{:02}", 20 - DAYS + 1));
        assert!(read_day(&file, "2026-01-02").is_err());
        assert!(read_day(&file, "../preferences").is_err());
        fs::remove_dir_all(dir)?;
        Ok(())
    }
    #[test]
    fn drafts_of_two_windows_are_both_kept() {
        let base = json!({"noteDrafts":{}});
        let one = json!({"noteDrafts":{"a":{"text":"first window"}}});
        let two = json!({"noteDrafts":{"b":{"text":"second window"}}});
        // The second window saves after the first, from what it loaded before.
        let disk = merge(&base, &one, &base).unwrap();
        let both = merge(&base, &two, &disk).unwrap();
        assert_eq!(both["noteDrafts"]["a"]["text"], "first window");
        assert_eq!(both["noteDrafts"]["b"]["text"], "second window");
        // A draft given up in one window does not take away the other's.
        let gone = merge(&one, &json!({"noteDrafts":{}}), &both).unwrap();
        assert!(gone["noteDrafts"].get("a").is_none());
        assert_eq!(gone["noteDrafts"]["b"]["text"], "second window");
        // The same draft in both: the later write stands, with no conflict.
        let again = merge(&base, &json!({"noteDrafts":{"a":{"text":"later"}}}), &disk).unwrap();
        assert_eq!(again["noteDrafts"]["a"]["text"], "later");
    }
    #[test]
    fn concurrent_delete_cannot_erase_an_edit() {
        let original = json!({"notes":{"x":{"text":"old"}}});
        let edited = json!({"notes":{"x":{"text":"new"}}});
        let empty = json!({"notes":{}});
        assert!(merge(&original, &empty, &edited).is_err());
        assert!(merge(&original, &edited, &empty).is_err());
        assert_eq!(merge(&original, &original, &empty).unwrap(), empty);
        assert_eq!(
            merge(&original, &json!({"size":22}), &edited).unwrap()["notes"],
            edited["notes"]
        );
    }
}
