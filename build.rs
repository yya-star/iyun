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
/// The page of the window, from the files listed in src/page.txt.
fn page() {
    let src = std::path::Path::new("src");
    let read = |name: &str| {
        println!("cargo:rerun-if-changed=src/{name}");
        std::fs::read_to_string(src.join(name)).unwrap_or_else(|e| panic!("src/{name}: {e}"))
    };
    let (mut style, mut logic) = (String::new(), String::new());
    for line in read("page.txt").lines() {
        let line = line.split('#').next().unwrap_or("").trim();
        if line.is_empty() {
            continue;
        }
        match line.split_once(':').map(|(k, v)| (k.trim(), v.trim())) {
            Some(("style", name)) => style += &read(name),
            Some(("logic", name)) => logic += &read(name),
            _ => panic!("src/page.txt: unknown line {line}"),
        }
    }
    // The version is written in Cargo.toml only. The page takes it from here.
    let version = format!(
        "{}.{}",
        std::env::var("CARGO_PKG_VERSION_MAJOR").unwrap(),
        std::env::var("CARGO_PKG_VERSION_MINOR").unwrap()
    );
    let logic = format!("const VERSION = \"{version}\";\n{logic}");
    let html = read("ui.html");
    assert!(html.matches("/*STYLE*/").count() == 1 && html.matches("/*LOGIC*/").count() == 1);
    let html = html
        .replace("/*STYLE*/", &style)
        .replace("/*LOGIC*/", &logic);
    // The window is given the page as one text, and WebView2 takes no more
    // than 2MB so. Long before that the page must be given in another way.
    assert!(
        html.len() < 1_500_000,
        "the page is {} bytes; WebView2 takes up to 2MB as one text",
        html.len()
    );
    let out = std::path::PathBuf::from(std::env::var_os("OUT_DIR").unwrap()).join("page.html");
    std::fs::write(out, html).unwrap();
}
fn main() {
    page();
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
