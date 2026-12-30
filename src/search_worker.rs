// A search can touch the whole Tantivy index. Keep it off the thread
// handling navigation and personal data. The read-only connection and
// the index stay entirely on this thread.
use crate::{failure, App};
use serde_json::{json, Value};
use std::{
    path::PathBuf,
    sync::{
        atomic::{AtomicUsize, Ordering},
        mpsc, Arc,
    },
};

pub struct SearchWorker {
    sender: mpsc::Sender<Option<(usize, PathBuf, Value)>>,
    latest: Arc<AtomicUsize>,
}
impl SearchWorker {
    pub fn new(reply: impl Fn(Value) + Send + 'static) -> Self {
        let (sender, rx) = mpsc::channel::<Option<(usize, PathBuf, Value)>>();
        let latest = Arc::new(AtomicUsize::new(0));
        let generation = latest.clone();
        std::thread::spawn(move || {
            let mut app = App::default();
            for request in rx {
                let Some((token, path, msg)) = request else {
                    app = App::default();
                    continue;
                };
                let seq = msg["seq"].clone();
                let active = || generation.load(Ordering::Acquire) == token;
                let mut result = if active() {
                    crate::guarded(|| (|| {
                        if path.as_os_str().is_empty() {
                            return Err("יש לחבר מאגר".into());
                        }
                        if app.lib.is_none() || path != app.path {
                            app.load(path, false)?;
                        }
                        app.request(msg)
                    })()
                    .unwrap_or_else(failure))
                } else {
                    Value::Null
                };
                if !active() {
                    result = json!({"error":"החיפוש הוחלף בבקשה חדשה","cancelled":true})
                }
                result["seq"] = seq;
                reply(result)
            }
        });
        Self { sender, latest }
    }
    pub fn submit(&self, path: PathBuf, msg: Value) -> bool {
        let token = self.latest.fetch_add(1, Ordering::AcqRel) + 1;
        self.sender.send(Some((token, path, msg))).is_ok()
    }
    pub fn invalidate(&self) {
        self.latest.fetch_add(1, Ordering::AcqRel);
        let _ = self.sender.send(None);
    }
}
