"""Small changes of the view, with the real layout of Chromium: the icon of
the sync of each commentator, names on the side strips, all the
commentators in one scroll, a commentator under the source, the classic
top bar with names, and the wide page for writing a note. Run after cargo build, like interface.py."""
import sys, tempfile
from pathlib import Path
from interface import run


def seed(db):
    # Long commentaries, so that each one would need a scroll of its own.
    db.execute("update line set content=content||? where bookId in (10,11)", (" בדיקה ארוכה" * 400,))


def check(page):
    page.set_viewport_size({"width": 1280, "height": 800})
    page.evaluate("openRef('יוד קי ג-ה')")
    page.wait_for_selector("section p")
    page.evaluate("current().expanded||togglePane()")
    page.evaluate("current().which='all';drawGlosses(current())")
    page.wait_for_selector("#glosses .readingText")
    # The sync of each commentator: a small icon, the word only by the setting.
    toggle = page.locator("#glosses .followToggle").first
    assert not toggle.locator(".followWord").is_visible()
    assert "מסונכרן" in (toggle.get_attribute("title") or "") or toggle.get_attribute("title")
    small = toggle.bounding_box()["width"]
    page.evaluate("setOption(OPTIONS.find(o=>o.key==='followWords'),true)")
    assert toggle.locator(".followWord").is_visible()
    assert toggle.bounding_box()["width"] > small + 10
    # Each commentator scrolls by itself, until one scroll is chosen for all.
    own = "[...document.querySelectorAll('#glosses .readingText')].some(e=>e.scrollHeight>e.clientHeight+2)"
    assert page.evaluate(own)
    page.evaluate("setOption(OPTIONS.find(o=>o.key==='oneScroll'),true)")
    page.wait_for_timeout(100)
    assert not page.evaluate(own)
    assert page.evaluate("(e=>e.scrollHeight>e.clientHeight)(document.querySelector('#glosses'))")
    # Names under the icons of the side strips.
    page.evaluate("prefs.rails=true;restoreSides();setOption(OPTIONS.find(o=>o.key==='railNames'),false)")
    page.wait_for_selector("#railR button")
    narrow = page.locator("#railR").bounding_box()["width"]
    assert not page.locator("#railR .railName").first.is_visible()
    page.evaluate("setOption(OPTIONS.find(o=>o.key==='railNames'),true)")
    page.wait_for_timeout(100)
    assert page.locator("#railR .railName").first.is_visible()
    assert page.locator("#railR").bounding_box()["width"] > narrow
    assert page.evaluate("document.documentElement.scrollWidth<=innerWidth")
    # A commentator under the source, the other in the pane.
    page.evaluate("current().which='all';drawGlosses(current())")
    first = page.evaluate("selected(current())[0].title")
    page.evaluate("t=>{layout(current()).below=[t];drawGlosses(current())}", first)
    page.wait_for_selector("#belowSource .belowGroup")
    assert page.locator("#belowSource .belowGroup").is_visible()
    src = page.locator("article section").last.bounding_box()
    below = page.locator("#belowSource").bounding_box()
    assert below["y"] >= src["y"] + src["height"] - 2
    page.evaluate("layout(current()).below=[];drawGlosses(current())")
    # The classic top bar with names, and a command added to it.
    page.evaluate("chooseShell('classic')")
    page.wait_for_selector("#bar button")
    icon = page.locator('#bar [data-bar="copy"]').bounding_box()["width"]
    page.evaluate("prefs.barOrder=[...barOrder(),'cmd:studySets'];setOption(OPTIONS.find(o=>o.key==='barNames'),true)")
    page.wait_for_timeout(100)
    assert page.locator('#bar [data-bar="copy"] .barName').is_visible()
    assert page.locator('#bar [data-bar="copy"]').bounding_box()["width"] > icon + 10
    assert page.locator('#bar [data-bar="cmd:studySets"]').is_visible()
    # The wide page for writing a note.
    page.keyboard.press("Control+m")
    page.wait_for_selector(".noteTools")
    page.locator(".noteTools button", has_text="כתיבה רחבה").click()
    page.wait_for_selector("dialog.writing .noteForm.wide textarea")
    area = page.locator("dialog.writing textarea").bounding_box()
    assert area["height"] > 300 and area["width"] > 600, area
    page.evaluate("draft=null;dialog.close()")
    # Continuous text: no frame, bar or underline repeated on every row.
    page.evaluate("setOption(OPTIONS.find(o=>o.key==='flow'),true);current().expanded||togglePane();current().line=1;drawPane(current())")
    page.wait_for_selector("section .lineFocus")
    assert page.evaluate("getComputedStyle(document.querySelector('section .lineFocus')).outlineStyle") == "none"
    linked = page.locator("section p.linked")
    if linked.count():
        assert page.evaluate("getComputedStyle(document.querySelector('section p.linked')).borderBottomWidth") == "0px"
    print("Views passed")


if __name__ == "__main__":
    with tempfile.TemporaryDirectory() as t:
        run(Path(t), sys.modules[__name__])
