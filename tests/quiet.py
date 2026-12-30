"""The clean reading of the commentaries, with the real layout of Chromium.
Run after cargo build, like interface.py."""
import sys, tempfile
from pathlib import Path
from interface import run


def seed(db):
    pass


def check(page):
    page.set_viewport_size({"width": 1280, "height": 800})
    page.evaluate("openRef('יוד קי ג-ה')")
    page.wait_for_selector("section p")
    page.evaluate("current().expanded||togglePane()")
    page.wait_for_selector("#glosses .gloss")
    page.evaluate("current().which='all';drawGlosses(current())")
    page.wait_for_selector("#glosses .gloss .refs button")
    gloss = page.locator("#glosses .gloss").first
    shown = lambda sel: gloss.locator(sel).evaluate("e=>getComputedStyle(e).opacity") == "1"
    # On by default: the place, the number, the lines and the copy button are
    # not seen while reading.
    assert page.evaluate("prefs.quietGlosses") is True
    page.mouse.move(5, 5)
    assert not shown(":scope > .row") and not shown(":scope > .refs")
    before = gloss.locator("p").bounding_box()
    # The mouse on the comment brings them, without moving the text.
    gloss.hover()
    page.wait_for_timeout(250)
    assert shown(":scope > .row") and shown(":scope > .refs")
    after = gloss.locator("p").bounding_box()
    assert abs(before["y"] - after["y"]) < 1 and abs(before["x"] - after["x"]) < 1, (before, after)
    # And they stand under its words, not over them.
    for sel in (":scope > .row", ":scope > .refs"):
        box = gloss.locator(sel).bounding_box()
        assert box["y"] >= after["y"] + after["height"] - 1, (sel, box, after)
    # The link to the line still works.
    gloss.locator(".refs button").first.click()
    # Switched off: everything is seen, as before.
    page.mouse.move(5, 5)
    page.evaluate("setOption(OPTIONS.find(o=>o.key==='quietGlosses'),false)")
    page.wait_for_timeout(250)
    assert shown(":scope > .row") and shown(":scope > .refs")
    print("Clean commentaries passed")


if __name__ == "__main__":
    with tempfile.TemporaryDirectory() as t:
        run(Path(t), sys.modules[__name__])
