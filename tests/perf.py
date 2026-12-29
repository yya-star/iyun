"""How much memory and time twelve open tabs take.

    python tests/perf.py [--out results.json]

A library of Shulchan Aruch, Tur and three commentaries is made in a
temporary folder, with as many words in a siman as in the real books. Then
twelve simanim are opened in twelve tabs, each with its commentaries shown,
and the program is opened again with the same tabs, as "the tabs of last
time" does. Measured:

- the time to open each tab, and to open all twelve again at start;
- the memory of the engine (the program's own process);
- the memory of the page: the JavaScript heap, the elements of the page, and
  all the processes of the browser together.

The page runs in Chromium, the engine of WebView2, and not in the window of
the program itself, so the numbers of the browser are close to those of the
program but not the same. Nothing is changed by this script; it only measures.
Needs Playwright and psutil.
"""
import json, os, sqlite3, sys, tempfile, time
from pathlib import Path

import psutil
from playwright.sync_api import sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
import sample

TABS = 12
SEIFIM = 30  # seifim in a siman
WORDS = 70  # words in a seif of the Shulchan Aruch
COMMENT = 45  # words in a comment
ONES = "אבגדהוזחט"
TENS = "יכלמנסעפצ"


def hebrew(n):
    """A number in Hebrew letters, as the library writes simanim and seifim."""
    out = ""
    if n >= 100:
        out += "קרשת"[n // 100 - 1]
        n %= 100
    if n in (15, 16):
        return out + {15: "טו", 16: "טז"}[n]
    if n >= 10:
        out += TENS[n // 10 - 1]
        n %= 10
    if n:
        out += ONES[n - 1]
    return out


def text(words, seed):
    """Hebrew words, many of them with vowels, like the real books."""
    base = ["וְהַמְּבַשֵּׁל", "בַּשַּׁבָּת", "שׁוֹגֵג", "יֹאכַל", "לְמוֹצָאֵי", "שַׁבָּת", "לַאֲחֵרִים", "מֵזִיד", "לֹא", "יֹאכַל", "עוֹלָמִית", "וְכֵן", "הַדִּין", "בְּכָל", "מְלָאכָה"]
    return " ".join(base[(seed + i * 7) % len(base)] for i in range(words))


def library(tmp):
    path = Path(tmp) / "otzaria" / "books" / "seforim.db"
    path.parent.mkdir(parents=True)
    db = sqlite3.connect(path)
    db.executescript("""create table book(id,title);create table line(id,bookId,lineIndex,heRef,content);
      create table connection_type(id,name);insert into connection_type values(3,'COMMENTARY');
      create table link(sourceLineId,targetLineId,connectionTypeId);
      create table default_commentator(bookId,commentatorBookId,position);
      create table tocEntry(bookId,lineId,textId);create table tocText(id,text);""")
    books = {1: "שולחן ערוך, יורה דעה", 2: "טור, יורה דעה", 10: "מגן אברהם על שולחן ערוך יורה דעה",
             11: "שפתי כהן על שולחן ערוך יורה דעה", 12: "טורי זהב על שולחן ערוך יורה דעה"}
    db.executemany("insert into book values(?,?)", books.items())
    db.executemany("insert into default_commentator values(1,?,?)", [(10, 1), (11, 2), (12, 3)])
    lid = 0
    for siman in range(1, TABS + 1):
        db.execute("insert into tocText values(?,?)", (siman, "סימן " + hebrew(siman)))
        for seif in range(1, SEIFIM + 1):
            lid += 1
            ref = f"שולחן ערוך, יורה דעה סימן {hebrew(siman)} סעיף {hebrew(seif)}"
            db.execute("insert into line values(?,1,?,?,?)", (lid, lid, ref, text(WORDS, lid)))
            if seif == 1:
                db.execute("insert into tocEntry values(1,?,?)", (lid, siman))
            for book in (10, 11, 12):
                cid = 100000 * book + lid
                db.execute("insert into line values(?,?,?,?,?)",
                           (cid, book, lid, f"{books[book]}, {hebrew(siman)}, {hebrew(seif)}", text(COMMENT, cid)))
                db.execute("insert into link values(?,?,3)", (lid, cid))
    db.commit()
    db.close()


def browser_memory():
    """Resident memory of all the processes of the browser, in MB."""
    total = 0
    for p in psutil.Process().children(recursive=True):
        try:
            if any(k in p.name().lower() for k in ("chrome", "headless", "chromium")):
                total += p.memory_info().rss
        except psutil.Error:
            pass
    return total / 2**20


def engine_memory(engine):
    return psutil.Process(engine.proc.pid).memory_info().rss / 2**20


def page_metrics(cdp):
    m = {x["name"]: x["value"] for x in cdp.send("Performance.getMetrics")["metrics"]}
    return {"js_heap_mb": round(m["JSHeapUsedSize"] / 2**20, 1), "elements": int(m["Nodes"])}


def until(page, expression, seconds=60):
    """Waits for an expression of the page. (wait_for_function would need
    eval, which the page's security policy does not allow.)"""
    end = time.perf_counter() + seconds
    while not page.evaluate(expression):
        if time.perf_counter() > end:
            raise TimeoutError(expression)
        time.sleep(0.01)


result = {}


def main():
    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as tmp:
        tmp = Path(tmp)
        library(tmp)
        page_file = sample.page(tmp)
        engine = sample.Engine(tmp)
        result.update({"tabs": TABS, "seifim_in_a_tab": SEIFIM, "commentaries": 3})
        errors = []
        try:
            with sync_playwright() as p:
                browser = sample.launch(p)
                page = browser.new_page(viewport={"width": 1280, "height": 800})
                page.set_default_timeout(60000)
                page.on("pageerror", lambda e: errors.append(str(e)))
                page.expose_function("bridge", engine.line)
                page.add_init_script("window.ipc={postMessage:s=>s==='reading-saved'||window.bridge(s).then(window.receive)}")
                cdp = page.context.new_cdp_session(page)
                cdp.send("Performance.enable")
                page.goto(page_file.as_uri())
                page.wait_for_selector("#connect.on")
                page.evaluate("prefs.resume=true;prefs.keep=true;save()")
                time.sleep(0.5)
                result["empty"] = {**page_metrics(cdp), "engine_mb": round(engine_memory(engine), 1),
                                   "browser_mb": round(browser_memory(), 1)}
                opened = []
                for siman in range(1, TABS + 1):
                    start = time.perf_counter()
                    page.evaluate(f"openRef('יוד {hebrew(siman)}', {str(siman > 1).lower()})")
                    until(page, f"document.querySelectorAll('section p').length>={SEIFIM}")
                    page.evaluate("current().expanded||togglePane()")
                    page.wait_for_selector(".gloss")
                    until(page, "!requests.size")
                    opened.append(round((time.perf_counter() - start) * 1000))
                assert page.locator(".tab").count() == TABS, page.locator(".tab").count()
                time.sleep(1)
                result["open_each_ms"] = opened
                result["twelve_open"] = {**page_metrics(cdp), "engine_mb": round(engine_memory(engine), 1),
                                         "browser_mb": round(browser_memory(), 1)}
                page.evaluate("flushSession&&flushSession()")
                until(page, "!requests.size")
                time.sleep(1)
                start = time.perf_counter()
                page.reload()
                page.wait_for_selector("#connect.on")
                until(page, f"document.querySelectorAll('.tab').length>={TABS}")
                until(page, f"document.querySelectorAll('section p').length>={SEIFIM}")
                until(page, "!requests.size")
                result["start_with_twelve_ms"] = round((time.perf_counter() - start) * 1000)
                time.sleep(1)
                result["after_start"] = {**page_metrics(cdp), "engine_mb": round(engine_memory(engine), 1),
                                         "browser_mb": round(browser_memory(), 1)}
                browser.close()
        finally:
            result["page_errors"] = errors
            engine.close()
    return 1 if result["page_errors"] else 0


if __name__ == "__main__":
    try:
        code = main()
    except Exception as e:
        # What was measured before the stop is still written.
        result["stopped"] = repr(e)[:400]
        code = 1
    result["machine"] = {"memory_gb": round(psutil.virtual_memory().total / 2**30, 1),
                         "cpus": psutil.cpu_count(), "system": sys.platform}
    print(json.dumps(result, ensure_ascii=False, indent=1))
    if "--out" in sys.argv:
        Path(sys.argv[sys.argv.index("--out") + 1]).write_text(json.dumps(result, ensure_ascii=False, indent=1), encoding="utf-8")
    sys.exit(code)
