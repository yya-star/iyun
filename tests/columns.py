"""The two columns of source and commentaries, with the real layout of Chromium.
Run after cargo build, like interface.py."""
import sys, tempfile
from pathlib import Path
from interface import run


def seed(db):
    db.executescript("""insert into book values(40,'מפרש בדיקה על שולחן ערוך');
      insert into line values(400,40,1,'מפרש בדיקה, קי, ג','<b>שורת בדיקה</b> פירוש של המילים האלה'),
        (401,40,2,'מפרש בדיקה, קי, ד','שורת בדיקה שנייה - הסבר בלי הדגשה');
      insert into link values(1,400,3),(2,401,3);""")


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
    # The dash after the opening words, drawn without changing the text.
    dash = page.locator(opening).evaluate("e=>getComputedStyle(e,'::after').content")
    assert "–" in dash, dash
    assert page.locator(para).inner_text().startswith("שורת בדיקה")
    # The opening words are marked in the source.
    assert page.evaluate("CSS.highlights.get('commented').size") >= 2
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
    print("Columns passed")


if __name__ == "__main__":
    with tempfile.TemporaryDirectory() as t:
        run(Path(t), sys.modules[__name__])
