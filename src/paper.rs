// Writing the print sheet of the page as a PDF file, without a printer.
use webview2_com::{
    Microsoft::Web::WebView2::Win32::{
        ICoreWebView2Environment6, ICoreWebView2PrintSettings, ICoreWebView2_2, ICoreWebView2_7,
    },
    PrintToPdfCompletedHandler,
};
use windows_core::{Interface, HSTRING};
use wry::WebViewExtWindows;

pub fn write(
    web: &wry::WebView,
    path: String,
    done: impl Fn(Result<(), String>) + Clone + 'static,
) {
    let after = done.clone();
    let handler = PrintToPdfCompletedHandler::create(Box::new(move |r, ok| {
        after(match r {
            Ok(()) if ok => Ok(()),
            Ok(()) => Err("הקובץ לא נכתב. ייתכן שהוא פתוח בתוכנה אחרת".into()),
            Err(e) => Err(e.message()),
        });
        Ok(())
    }));
    // SAFETY: called on the thread that made the view, with live objects.
    let r = unsafe {
        (|| -> windows_core::Result<()> {
            let view = web.controller().CoreWebView2()?;
            let env: ICoreWebView2Environment6 =
                view.cast::<ICoreWebView2_2>()?.Environment()?.cast()?;
            let set: ICoreWebView2PrintSettings = env.CreatePrintSettings()?;
            // A4, in inches. The margins are those of the print style.
            set.SetPageWidth(8.27)?;
            set.SetPageHeight(11.69)?;
            set.SetShouldPrintHeaderAndFooter(false)?;
            set.SetShouldPrintBackgrounds(false)?;
            view.cast::<ICoreWebView2_7>()?
                .PrintToPdf(&HSTRING::from(path), &set, &handler)
        })()
    };
    if let Err(e) = r {
        done(Err(e.message()));
    }
}
