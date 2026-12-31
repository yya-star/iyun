"""Small changes of the view, with the real layout of Chromium: the icon of
the sync of each commentator, names on the side strips, all the
commentators in one scroll, a commentator under the source, the classic
top bar with names, the wide page for writing a note, and the menu of the
right button. Run after cargo build, like interface.py."""
import sys, tempfile
from pathlib import Path
from interface import run


def seed(db):
    # Long commentaries, so that each one would need a scroll of its own.
    db.execute("update line set content=content||? where bookId in (10,11)", (" בדיקה ארוכה" * 400,))


def right_menu(page):
    """The menu takes away the choice it made, and leaves the reader's own."""
    page.evaluate("openRef('יוד קי ג-ה')")
    page.wait_for_selector("section p")
    page.evaluate("current().line=null;getSelection().removeAllRanges()")
    line = page.locator("section p").nth(1)
    chosen = lambda: page.evaluate("getSelection().toString().trim()")
    # In the middle of the words, wherever they stand in the line.
    at = page.evaluate("(p=>{const c=rangeIn(p,3,5).getBoundingClientRect();return [c.left+c.width/2,c.top+c.height/2]})(document.querySelectorAll('section p')[1])")
    right = lambda: page.mouse.click(*at, button="right")
    right()
    assert page.locator("#menu").is_visible() and chosen(), "the right button chooses the line"
    page.keyboard.press("Escape")
    assert not page.locator("#menu").is_visible() and not chosen(), "Escape closes the menu and its choice"
    page.mouse.click(*at)
    page.wait_for_timeout(100)
    assert page.evaluate("current().line") == 1, "one click then chooses the line"
    page.evaluate("current().line=null")
    # A press on the same line, on the side that the menu does not cover.
    right()
    box = line.bounding_box()
    page.mouse.move(box["x"] + box["width"] - 4, box["y"] + box["height"] / 2)
    page.mouse.down()
    assert not page.locator("#menu").is_visible() and not chosen(), "so does a press on the line itself"
    page.mouse.up()
    # Words that the reader chose stay, and an action of the menu has them.
    ends = page.evaluate("(p=>{const c=rangeIn(p,0,9).getBoundingClientRect();return [c.right-2,c.left+2,c.top+c.height/2]})(document.querySelectorAll('section p')[1])")
    page.mouse.move(ends[0], ends[2])
    page.mouse.down()
    page.mouse.move((ends[0] + ends[1]) / 2, ends[2], steps=4)
    page.mouse.move(ends[1], ends[2], steps=4)
    page.mouse.up()
    page.wait_for_selector("#acts:not([hidden])")
    own = chosen()
    whole = page.evaluate("bodyText(document.querySelectorAll('section p')[1]).trim()")
    right()
    assert page.locator("#menu").is_visible() and not page.locator("#acts").is_visible(), "the menu stands instead of the bar of words"
    page.keyboard.press("Escape")
    assert not page.locator("#menu").is_visible(), "one Escape closes it"
    assert own and own != whole and chosen() == own, "the reader's own choice stays"
    # The end of an earlier click may come late, on a busy computer. It must not
    # stop the choice that has already begun, or a word is left cut.
    page.evaluate("getSelection().removeAllRanges();window.soon=setTimeout;window.setTimeout=(f,ms,...a)=>soon(f,ms||150,...a)")
    page.mouse.click(ends[0], ends[2])
    page.mouse.down()
    page.mouse.move((ends[0] + ends[1]) / 2, ends[2], steps=4)
    page.wait_for_timeout(300)
    assert not page.locator("#acts").is_visible(), "no bar of words in the middle of a choice"
    page.mouse.move(ends[1], ends[2], steps=4)
    page.mouse.up()
    page.wait_for_selector("#acts:not([hidden])")
    page.evaluate("window.setTimeout=soon")
    assert chosen() == own, "whole words, also after a late end of a click"
    page.evaluate("getSelection().removeAllRanges()")
    right()
    page.locator("#menu button", has_text="הערה על המילים").click()
    page.wait_for_selector(".noteForm .noteField")
    assert page.evaluate("!!draft.base.words"), "an action of the menu still has the words"
    page.evaluate("draft=null;dialog.open&&dialog.close();getSelection().removeAllRanges()")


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
    # Narrower strips, with the names and without them.
    small = lambda on: page.evaluate("on=>setOption(OPTIONS.find(o=>o.key==='smallRails'),on)", on)
    for names in (True, False):
        page.evaluate("on=>setOption(OPTIONS.find(o=>o.key==='railNames'),on)", names)
        small(False)
        page.wait_for_timeout(100)
        usual, text = page.locator("#railR").bounding_box()["width"], page.locator("article").first.bounding_box()
        small(True)
        page.wait_for_timeout(100)
        assert page.locator("#railR").bounding_box()["width"] < usual
        assert page.locator("article").first.bounding_box()["width"] >= text["width"]
        assert page.evaluate("[...document.querySelectorAll('.rail:not([hidden])')].every(r=>r.offsetWidth===stripWidth()&&[...r.querySelectorAll('button')].every(b=>!b.offsetWidth||b.offsetWidth<=r.clientWidth))")
    small(False)
    # The button of all the settings stands at the foot of the right strip.
    strip, last = page.locator("#railR").bounding_box(), page.locator("#railSettings").bounding_box()
    assert strip["y"] + strip["height"] - (last["y"] + last["height"]) < 12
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
    # The names in the editors of the bar and the strips stay whole, one line
    # high, in a wide dialog: the list of sides once pushed them to a letter a row.
    page.evaluate("settings('tools')")
    page.wait_for_selector("#panel .barEditor .railPlace")
    for name in ("books", "words", "search", "notes"):
        row = page.locator(f'#panel .barRow[data-item="{name}"]:has(.railPlace)')
        if row.count():
            item, side = row.locator(".barItem").bounding_box(), row.locator(".railPlace").bounding_box()
            assert item["height"] < 40 and item["width"] > side["width"], (name, item, side)
    page.locator("#panel .railPlace").first.scroll_into_view_if_needed()
    page.keyboard.press("Escape")
    # The wide page for writing a note, from the usual form.
    page.evaluate("prefs.noteWindow=false")
    page.keyboard.press("Control+m")
    page.wait_for_selector(".noteTools")
    page.locator(".noteTools button", has_text="כתיבה רחבה").click()
    page.wait_for_selector("dialog.writing .noteForm.wide .noteField")
    area = page.locator("dialog.writing .noteField").bounding_box()
    assert area["height"] > 300 and area["width"] > 600, area
    page.evaluate("draft=null;dialog.close()")
    # Continuous text: no frame, bar or underline repeated on every row.
    page.evaluate("setOption(OPTIONS.find(o=>o.key==='flow'),true);current().expanded||togglePane();current().line=1;drawPane(current())")
    page.wait_for_selector("section .lineFocus")
    assert page.evaluate("getComputedStyle(document.querySelector('section .lineFocus')).outlineStyle") == "none"
    linked = page.locator("section p.linked")
    if linked.count():
        assert page.evaluate("getComputedStyle(document.querySelector('section p.linked')).borderBottomWidth") == "0px"
    right_menu(page)
    # Words of the Gemara that are marked and copied with the keyboard.
    page.evaluate("openRef('בק כג:')")
    page.wait_for_function("current().kind==='B'")
    copied = page.evaluate("""()=>{const p=document.querySelector('section p');p.textContent='מאי ניהו? — יציאות, הויין!';
        getSelection().selectAllChildren(p);const e=new ClipboardEvent('copy',{clipboardData:new DataTransfer(),bubbles:true,cancelable:true});
        p.dispatchEvent(e);getSelection().removeAllRanges();return e.clipboardData.getData('text/plain')}""")
    assert copied == "מאי ניהו יציאות, הויין", copied
    # What is recognised while a place is typed stands over the text, and the
    # text does not move with every letter.
    page.evaluate("scrollTo(0,0)")
    top = lambda: page.locator("section p").first.bounding_box()["y"]
    before = top()
    page.fill("#q", "יוד קי ד")
    page.wait_for_selector("#info:not(:empty)")
    assert top() == before, ("the text moved while a place was typed", before, top())
    page.fill("#q", "")
    print("Views passed")


if __name__ == "__main__":
    with tempfile.TemporaryDirectory() as t:
        run(Path(t), sys.modules[__name__])
