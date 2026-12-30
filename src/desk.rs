// Opening a saved document in the program the user chooses.
use crate::db::Result;
use serde_json::{json, Value};
use std::path::{Path, PathBuf};

#[cfg(windows)]
mod sys {
    use std::os::windows::ffi::OsStrExt;
    #[link(name = "advapi32")]
    extern "system" {
        fn RegGetValueW(
            root: isize,
            key: *const u16,
            name: *const u16,
            flags: u32,
            kind: *mut u32,
            data: *mut u16,
            bytes: *mut u32,
        ) -> i32;
    }
    #[link(name = "shell32")]
    extern "system" {
        fn ShellExecuteW(
            window: isize,
            verb: *const u16,
            file: *const u16,
            args: *const u16,
            folder: *const u16,
            show: i32,
        ) -> isize;
    }
    fn wide(s: &std::ffi::OsStr) -> Vec<u16> {
        s.encode_wide().chain([0]).collect()
    }
    /// The default text value of a key under the user's or the machine's classes.
    pub fn class(key: &str) -> Option<String> {
        const CLASSES: isize = 0x8000_0000u32 as i32 as isize;
        const TEXT: u32 = 2;
        let key = wide(key.as_ref());
        let mut buf = [0u16; 1024];
        let mut bytes = std::mem::size_of_val(&buf) as u32;
        // SAFETY: the size given is that of the buffer, and the strings end in zero.
        let r = unsafe {
            RegGetValueW(
                CLASSES,
                key.as_ptr(),
                std::ptr::null(),
                TEXT,
                std::ptr::null_mut(),
                buf.as_mut_ptr(),
                &mut bytes,
            )
        };
        let end = buf.iter().position(|c| *c == 0)?;
        (r == 0).then(|| String::from_utf16_lossy(&buf[..end]))
    }
    pub fn show(file: &std::path::Path) -> bool {
        let file = wide(file.as_os_str());
        // SAFETY: the path ends in zero and the empty arguments are allowed.
        unsafe {
            ShellExecuteW(
                0,
                std::ptr::null(),
                file.as_ptr(),
                std::ptr::null(),
                std::ptr::null(),
                1,
            ) > 32
        }
    }
}
/// The names under which the Roshem programs register that they open Word files.
const ROSHEM: [(&str, &str); 2] = [("Ktavya.Docx", "רושם"), ("RoshemOffice.Docx", "רושם אופיס")];
/// And the one for Roshem's own files, which only Roshem reads.
const OWN: (&str, &str) = ("Ktavya.Document", "רושם");
/// The program in a command such as `"C:\\x\\y.exe" "%1"`.
fn program(command: &str) -> Option<PathBuf> {
    let c = command.trim();
    let path = match c.strip_prefix('"') {
        Some(rest) => rest.split('"').next()?,
        None => c.split(" \"%1").next()?.split(" %1").next()?,
    };
    let lower = path.to_lowercase();
    lower.ends_with(".exe").then(|| PathBuf::from(path))
}
fn find(id: &str) -> Option<PathBuf> {
    #[cfg(windows)]
    return program(&sys::class(&format!("{id}\\shell\\open\\command"))?).filter(|p| p.is_file());
    #[cfg(not(windows))]
    {
        let _ = (id, program(""));
        None
    }
}
pub fn programs(own: bool) -> Vec<Value> {
    let list: &[(&str, &str)] = if own { &[OWN] } else { &ROSHEM };
    list.iter()
        .filter(|(id, _)| find(id).is_some())
        .map(|(id, name)| json!({"id":id,"name":name}))
        .collect()
}
pub fn open(file: &Path, with: Option<&str>) -> Result<()> {
    if crate::TESTING.load(std::sync::atomic::Ordering::Relaxed) {
        return Ok(());
    }
    if let Some(id) = with {
        let (id, _) = ROSHEM
            .iter()
            .chain([&OWN])
            .find(|r| r.0 == id)
            .ok_or("בקשה לא תקינה")?;
        let exe = find(id).ok_or("התוכנה אינה מותקנת")?;
        std::process::Command::new(exe).arg(file).spawn()?;
        return Ok(());
    }
    #[cfg(windows)]
    if sys::show(file) {
        return Ok(());
    }
    Err("אין במחשב תוכנה שפותחת את הקובץ".into())
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn commands() {
        let p = |s: &str| program(s).map(|p| p.to_string_lossy().into_owned());
        assert_eq!(
            p(r#""C:\a b\c.exe" "%1""#).as_deref(),
            Some(r"C:\a b\c.exe")
        );
        assert_eq!(p(r#"C:\a b\c.exe "%1""#).as_deref(), Some(r"C:\a b\c.exe"));
        assert_eq!(p(""), None);
        assert_eq!(p("rundll32 x.dll,Y %1"), None);
    }
}
