/// Resource compiler of the newest installed Windows SDK.
fn sdk_rc() -> Option<std::path::PathBuf> {
    let root = std::env::var_os("ProgramFiles(x86)")?;
    let bin = std::path::Path::new(&root).join("Windows Kits/10/bin");
    let mut found = std::fs::read_dir(bin)
        .ok()?
        .flatten()
        .map(|d| d.path().join("x64/rc.exe"))
        .filter(|p| p.is_file())
        .collect::<Vec<_>>();
    found.sort();
    found.pop()
}
fn main() {
    println!("cargo:rerun-if-changed=icon.ico");
    println!("cargo:rerun-if-changed=icon.rc");
    if std::env::var("TARGET").as_deref() == Ok("x86_64-pc-windows-msvc") {
        let out = std::path::PathBuf::from(std::env::var_os("OUT_DIR").unwrap()).join("icon.res");
        let done = sdk_rc().is_some_and(|rc| {
            std::process::Command::new(rc)
                .arg("/nologo")
                .arg("/fo")
                .arg(&out)
                .arg("icon.rc")
                .status()
                .is_ok_and(|s| s.success())
        });
        if done {
            println!("cargo:rustc-link-arg-bins={}", out.display());
        } else {
            println!("cargo:warning=rc.exe was not found. The program will have no icon");
        }
        return;
    }
    if std::env::var("TARGET").as_deref() != Ok("x86_64-pc-windows-gnu") {
        return;
    }
    let out = std::path::PathBuf::from(std::env::var_os("OUT_DIR").unwrap()).join("icon.o");
    let tool = if cfg!(windows) {
        "windres"
    } else {
        "x86_64-w64-mingw32-windres"
    };
    let status = std::process::Command::new(tool)
        .args(["-i", "icon.rc", "-O", "coff", "-o"])
        .arg(&out)
        .status()
        .expect("windres is required");
    assert!(status.success());
    println!("cargo:rustc-link-arg={}", out.display());
}
