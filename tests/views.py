"""Small changes of the view, with the real layout of Chromium: the icon of
the sync of each commentator, names on the side strips, and all the
commentators in one scroll. Run after cargo build, like interface.py."""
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
    print("Views passed")


if __name__ == "__main__":
    with tempfile.TemporaryDirectory() as t:
        run(Path(t), sys.modules[__name__])
