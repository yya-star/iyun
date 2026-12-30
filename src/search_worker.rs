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

/// A new search takes the place of the one before it. More results of a
/// search that was already answered (`from`) take the place of nothing, and
/// nothing takes theirs, so that going on in a list of results does not stop
/// a search, and a search does not stop it. A change of library stops all.
type Asked = (usize, Option<usize>, PathBuf, Value);
pub struct SearchWorker {
    sender: mpsc::Sender<Option<Asked>>,
    latest: Arc<AtomicUsize>,
    library: Arc<AtomicUsize>,
}
impl SearchWorker {
    pub fn new(reply: impl Fn(Value) + Send + 'static) -> Self {
        let (sender, rx) = mpsc::channel::<Option<Asked>>();
        let latest = Arc::new(AtomicUsize::new(0));
        let library = Arc::new(AtomicUsize::new(0));
        let (generation, current) = (latest.clone(), library.clone());
        std::thread::spawn(move || {
            let mut app = App::default();
            for request in rx {
                let Some((of, token, path, msg)) = request else {
                    app = App::default();
                    continue;
                };
                let seq = msg["seq"].clone();
                let active = || {
                    current.load(Ordering::Acquire) == of
                        && token.is_none_or(|t| generation.load(Ordering::Acquire) == t)
                };
                let mut result = if active() {
                    crate::guarded(|| {
                        (|| {
                            if path.as_os_str().is_empty() {
                                return Err("יש לחבר מאגר".into());
                            }
                            if app.lib.is_none() || path != app.path {
                                app.load(path, false)?;
                            }
                            app.request(msg)
                        })()
                        .unwrap_or_else(failure)
                    })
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
        Self {
            sender,
            latest,
            library,
        }
    }
    pub fn submit(&self, path: PathBuf, msg: Value) -> bool {
        let token = msg["from"]
            .is_null()
            .then(|| self.latest.fetch_add(1, Ordering::AcqRel) + 1);
        let of = self.library.load(Ordering::Acquire);
        self.sender.send(Some((of, token, path, msg))).is_ok()
    }
    pub fn invalidate(&self) {
        self.library.fetch_add(1, Ordering::AcqRel);
        let _ = self.sender.send(None);
    }
}
