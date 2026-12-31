"""The two columns of source and commentaries, with the real layout of Chromium.
Run after cargo build, like interface.py."""
import sys, tempfile
from pathlib import Path
from interface import run


def seed(db):
    db.executescript("""insert into book values(40,'מפרש בדיקה על שולחן ערוך');
      insert into line values(400,40,1,'מפרש בדיקה, קי, ג','<b>שורת בדיקה</b> פירוש של המילים האלה'),
        (401,40,2,'מפרש בדיקה, קי, ד','שורת בדיקה שנייה - הסבר בלי הדגשה');
      insert into link values(1,400,3),(2,401,3);
      insert into line values(402,40,3,'מפרש בדיקה, קי, ה','פתיחה - ');insert into link values(3,402,3);""")
    db.execute("update line set content=content||? where id=402", ("עוד הסבר אָרוֹךְ של דברים רבים מאוד. " * 60,))


def until(page, done, why):
    for _ in range(60):
        if done():
            return
        page.wait_for_timeout(50)
    raise AssertionError(why)


def search(page):
    """What is looked for in the comments is marked, with a way between the places."""
    page.click("#findComment")
    page.fill("#filterComments", "ארוך")
    bar = page.locator(".hitBar")
    size = lambda name: page.evaluate("n=>CSS.highlights.get(n)?.size||0", name)
    until(page, lambda: size("hit") == 59, "all the places are marked but the present one")
    assert size("hitHere") == 1 and "1 מתוך 60" in bar.inner_text(), bar.inner_text()
    here = "(()=>{const r=[...CSS.highlights.get('hitHere')][0];return {text:letters(r.toString()),y:r.getBoundingClientRect().top}})()"
    assert page.evaluate(here)["text"] == "ארוך"
    # The first place is shown first, when it is not in view.
    page.evaluate("document.querySelectorAll('#glosses, #glosses .readingText').forEach(e=>e.scrollTop=1e6)")
    if not 0 < page.evaluate(here)["y"] < 790:
        page.keyboard.press("Enter")
        assert "1 מתוך 60" in bar.inner_text() and 0 < page.evaluate(here)["y"] < 790, bar.inner_text()
    # Enter goes on, Shift+Enter back, and from the first to the last.
    page.keyboard.press("Enter")
    assert "2 מתוך 60" in bar.inner_text()
    page.keyboard.press("Shift+Enter")
    page.keyboard.press("Shift+Enter")
    assert "60 מתוך 60" in bar.inner_text()
    assert 0 < page.evaluate(here)["y"] < 790, "the place comes into view"
    bar.locator("button").last.click()
    assert "1 מתוך 60" in bar.inner_text()
    page.wait_for_timeout(50)
    assert 0 < page.evaluate(here)["y"] < 790, "and so does the first"
    assert page.evaluate("document.activeElement===document.querySelector('.hitBar button:last-child')"), "the arrow keeps the keyboard"
    # One place alone can be reached too.
    page.fill("#filterComments", "פתיחה")
    until(page, lambda: "1 מתוך 1" in bar.inner_text(), "one place")
    assert bar.locator("button").last.is_enabled()
    # A long comment does not hold the window: a letter that is everywhere.
    took = page.evaluate("""()=>{const p=document.querySelector('#glosses .gloss > p'),was=p.textContent;p.textContent='אבג דהו '.repeat(25000);
        const t=performance.now();markHits('א');stepHit(1);stepHit(1);const d=performance.now()-t;p.textContent=was;return [d,hits.length]}""")
    assert took[1] > 24000 and took[0] < 1500, took
    # Vowels in the text do not hide a place, and are marked with it.
    page.fill("#filterComments", "קטע בדיקה")
    until(page, lambda: "מתוך 2" in bar.inner_text(), "with vowels and without: " + bar.inner_text())
    page.fill("#filterComments", "אין מילה כזאת")
    until(page, lambda: "אין תוצאות" in bar.inner_text(), "nothing is found")
    page.click("#findComment")
    until(page, lambda: not bar.is_visible() and size("hit") + size("hitHere") == 0, "closed, nothing is marked")


def check(page):
    page.set_viewport_size({"width": 1280, "height": 800})
    page.evaluate("openRef('יוד קי ג-ה')")
    page.wait_for_selector("section p")
    page.evaluate("setOption(OPTIONS.find(o=>o.key==='columns'),true)")
    page.wait_for_selector("#glosses .gloss")
    page.evaluate("current().which='all';drawGlosses(current())")
    page.wait_for_selector('#glosses .gloss[data-place="400"] .opening')
    source = page.locator("article").bounding_box()
    notes = page.locator("#commentPane").bounding_box()
    # The source on the right and the commentaries on the left, side by side,
    # in columns of about the same width.
    assert source["x"] > notes["x"] + notes["width"] - 1, (source, notes)
    assert abs(source["y"] - notes["y"]) < 60, (source, notes)
    assert 0.8 < source["width"] / notes["width"] < 1.25, (source, notes)
    size = lambda sel, prop: page.locator(sel).first.evaluate(f"e=>parseFloat(getComputedStyle(e).{prop})")
    opening = '#glosses .gloss[data-place="400"] .opening'
    para = '#glosses .gloss[data-place="400"] p'
    assert size(opening, "fontSize") > size(para, "fontSize")
    assert size(opening, "fontWeight") > size(para, "fontWeight")
    # The font of the commentaries is theirs alone.
    family = lambda sel: page.locator(sel).first.evaluate("e=>getComputedStyle(e).fontFamily")
    page.evaluate("setOption(OPTIONS.find(o=>o.key==='glossFont'),'Arial')")
    assert family(para).startswith("Arial") and family(opening).startswith("Arial"), family(para)
    assert not family("section p").startswith("Arial"), family("section p")
    page.evaluate("setOption(OPTIONS.find(o=>o.key==='glossFont'),'')")
    assert family(para) == family("section p"), "without a choice, as the source"
    # The dash after the opening words, drawn without changing the text.
    dash = page.locator(opening).evaluate("e=>getComputedStyle(e,'::after').content")
    assert "–" in dash, dash
    assert page.locator(para).inner_text().startswith("שורת בדיקה")
    # The opening words are marked in the source.
    assert page.evaluate("CSS.highlights.get('commented').size") >= 2
    # The title line is one low line, also with a long name.
    head = page.locator("#columnsHead")
    page.evaluate("document.querySelector('#columnsHead strong').textContent='שם ארוך מאוד של מקור '.repeat(12)")
    assert head.bounding_box()["height"] < 34, head.bounding_box()
    # The blue lines are taken away and brought back from the menu of the marks.
    marks = lambda: page.evaluate("CSS.highlights.get('commented').size")
    page.evaluate("runCommand('openingMarks')")
    until(page, lambda: marks() == 0, "the lines under the words are gone")
    page.evaluate("markerItems().find(([t])=>t.includes('קו כחול'))[1]()")
    until(page, lambda: marks() >= 2, "and are back")
    page.evaluate("prefs.openingMarks=null;save()")
    search(page)
    # The choice of commentators is folded, and opens.
    assert not page.locator("#commentTabs").is_visible()
    page.click("#columnsChoose")
    assert page.locator("#commentTabs").is_visible()
    # Narrow windows have no room for two columns: nothing runs out of the window.
    page.set_viewport_size({"width": 550, "height": 475})
    assert page.evaluate("document.documentElement.scrollWidth<=innerWidth")
    page.set_viewport_size({"width": 1280, "height": 800})
    page.evaluate("setOption(OPTIONS.find(o=>o.key==='columns'),false)")
    page.wait_for_function("!document.body.classList.contains('columns')")
    # The usual view: neither, and each of the two switches by itself.
    page.wait_for_selector('#glosses .gloss[data-place="400"]')
    assert page.locator(opening).count() == 0
    page.evaluate("setOption(OPTIONS.find(o=>o.key==='openingBold'),true)")
    page.wait_for_selector(opening)
    assert size(opening, "fontWeight") > size(para, "fontWeight")
    assert page.evaluate("CSS.highlights.get('commented').size") == 0
    page.evaluate("setOption(OPTIONS.find(o=>o.key==='openingBold'),false)")
    page.evaluate("setOption(OPTIONS.find(o=>o.key==='openingMarks'),true)")
    for _ in range(60):
        if page.evaluate("CSS.highlights.get('commented').size") >= 2:
            break
        page.wait_for_timeout(50)
    else:
        raise AssertionError("the opening words are not marked in the source")
    assert page.locator(opening).count() == 0
    # A press of the mouse on marked words shows their comment.
    spot = page.evaluate("(()=>{const r=columnLinks.find(l=>l.place===400).range.getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2]})()")
    page.mouse.click(*spot)
    page.wait_for_selector('#glosses .gloss[data-place="400"].flash')
    # Once more on the same words: the line stays chosen, and the comment shows.
    page.wait_for_selector(".gloss.flash", state="detached")
    line = page.evaluate("current().line")
    assert line is not None
    spot = page.evaluate("(()=>{const r=columnLinks.find(l=>l.place===400).range.getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2]})()")
    page.mouse.click(*spot)
    page.wait_for_selector('#glosses .gloss[data-place="400"].flash')
    assert page.evaluate("current().line") == line
    print("Columns passed")


if __name__ == "__main__":
    with tempfile.TemporaryDirectory() as t:
        run(Path(t), sys.modules[__name__])
