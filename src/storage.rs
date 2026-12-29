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
fn read(path: &Path) -> Result<Value> {
    let data = match fs::read(path) {
        Ok(bytes) => bytes,
        // The file is gone, but not what was kept of it.
        Err(e) if e.kind() == ErrorKind::NotFound => match fs::read(path.with_extension("bak")) {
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
        if k == "notes" {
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
    let empty = json!({});
    let notes = |x: &Value| x.get("notes").cloned().unwrap_or_else(|| empty.clone());
    let was = notes(old);
    let mine = local.get("notes").cloned().unwrap_or_else(|| was.clone());
    let mut all = notes(disk);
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
        if all.get(key) != before {
            return Err(CONFLICT.into());
        }
        if let Some(n) = after {
            all[key] = n.clone()
        } else {
            all.as_object_mut().unwrap().remove(key);
        }
    }
    merged["notes"] = all;
    Ok(merged)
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
    pub fn save(&mut self, file: &Path, prefs: &Value) -> Result<Value> {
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
            let clear = merged["keep"] == false
                || merged["history"].as_array().is_some_and(Vec::is_empty);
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
    #[test]
    fn two_windows_and_damage() -> Result<()> {
        let dir = std::env::temp_dir().join(format!("iyun-store-{}", std::process::id()));
        fs::create_dir_all(&dir)?;
        let file = dir.join("preferences.json");
        let (mut a, mut b) = (Store::default(), Store::default());
        a.load(&file, false)?;
        b.load(&file, false)?;
        a.save(&file, &json!({"notes":{"x":{"text":"a"}}}))?;
        b.save(&file, &json!({"notes":{"y":{"text":"b"}}}))?;
        assert_eq!(
            read(&file)?["notes"],
            json!({"x":{"text":"a"},"y":{"text":"b"}})
        );
        b.save(&file, &json!({"notes":{"x":{"text":"c"},"y":{"text":"b"}}}))?;
        assert!(a.save(&file, &json!({"notes":{"x":{"text":"d"}}})).is_err());
        assert_eq!(read(&file)?["notes"]["x"]["text"], "c");
        assert_eq!(
            read(&file.with_extension("bak"))?["notes"]["x"]["text"],
            "a"
        );
        fs::write(&file, b"{")?;
        assert!(b.load(&file, false).is_err());
        assert!(b.save(&file, &json!({})).is_err());
        assert_eq!(fs::read(&file)?, b"{");
        // The damaged file is kept, and the backup takes its place.
        assert_eq!(b.recover(&file)?["notes"]["x"]["text"], "a");
        assert_eq!(fs::read(dir.join("preferences.damaged-1.json"))?, b"{");
        // Reading on does not push an erased note out of the backup.
        let mut now = read(&file)?;
        now["notes"] = json!({});
        b.save(&file, &now)?;
        for y in 1..4 {
            now["last"] = json!({"y":y});
            b.save(&file, &now)?;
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
                    store.save(&path, &v).unwrap();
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
