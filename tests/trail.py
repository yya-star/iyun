"""The way above the source, whose lists are menus one beside the other that
the mouse opens by passing over them. With the real layout of Chromium. Run
after cargo build, like interface.py."""
import sys, tempfile
from pathlib import Path
from interface import run


def seed(db):
    db.executescript("""alter table book add categoryId integer;
    create table category(id integer primary key,parentId integer,title text);
    insert into category values(1,null,'תלמוד'),(2,null,'הלכה'),(3,1,'סדר נזיקין'),(4,1,'סדר מועד'),(5,2,'שולחן ערוך');
    update book set categoryId=3 where id=2;update book set categoryId=5 where id=1;""")
    db.executemany("insert into category values(?,null,?)", [(100 + i, f"מדף {i}") for i in range(14)])
    db.executemany("insert into book(id,title,categoryId) values(?,?,4)", [(200 + i, f"ספר {i}") for i in range(40)])


def check(page):
    page.set_viewport_size({"width": 1280, "height": 800})
    page.evaluate("openRef('בק כג:')")
    page.wait_for_selector("#trail button")
    lists = page.locator("#steps .stepPanel")
    step = lambda name: page.locator("#trail button", has_text=name).first
    row = lambda n, name: lists.nth(n).locator("button", has_text=name).first
    away = lambda: page.mouse.move(640, 700, steps=3)
    box = lambda x: x.bounding_box()

    def over(x):
        b = box(x)
        page.mouse.move(b["x"] + b["width"] / 2, b["y"] + b["height"] / 2, steps=5)

    # The mouse alone opens the list, and what is on a shelf beside it.
    away()
    over(step("תלמוד"))
    row(0, "הלכה").wait_for()
    assert step("תלמוד").get_attribute("aria-expanded") == "true"
    assert row(0, "תלמוד").evaluate("b=>b.classList.contains('chosen')"), "the open shelf is marked"
    assert lists.first.locator("input").count(), "a long list has a filter"
    over(row(0, "הלכה"))
    row(1, "שולחן ערוך").wait_for()
    first, second = box(lists.nth(0)), box(lists.nth(1))
    apart = second["x"] + second["width"] <= first["x"] + 4 or second["x"] >= first["x"] + first["width"] - 4
    assert apart, "beside it, and not over it"
    assert abs(second["y"] - box(row(0, "הלכה"))["y"]) < 8, "at the height of its row"
    # Another row takes the place of the first, and goes deeper.
    over(row(0, "תלמוד"))
    row(1, "סדר מועד").wait_for()
    assert lists.count() == 2
    over(row(1, "סדר מועד"))
    row(2, "ספר 7").wait_for()
    assert lists.count() == 3
    page.wait_for_timeout(700)
    assert lists.count() == 3, "it stays while the mouse is in it"
    for i in range(3):
        b = box(lists.nth(i))
        assert b["x"] >= 0 and b["y"] >= 0 and b["x"] + b["width"] <= 1280 and b["y"] + b["height"] <= 800, b
    # A row with nothing in it closes what is deeper.
    over(row(1, "סדר נזיקין"))
    row(2, "בבא קמא").wait_for()
    # Away from it all, it closes by itself.
    away()
    page.wait_for_selector("#steps", state="hidden")
    # Along the steps, with no press.
    over(step("תלמוד"))
    row(0, "הלכה").wait_for()
    over(step("סדר נזיקין"))
    row(0, "סדר מועד").wait_for()
    assert lists.count() == 1
    # A press on the step keeps the list open, and one more closes it.
    step("סדר נזיקין").click()
    away()
    page.wait_for_timeout(700)
    assert lists.count() == 1, "a list that was pressed stays"
    step("סדר נזיקין").click()
    assert page.locator("#steps").is_hidden()
    # Closed on purpose, it does not open again while the mouse is on it.
    b = box(step("סדר נזיקין"))
    page.mouse.move(b["x"] + 6, b["y"] + 6, steps=3)
    page.wait_for_timeout(450)
    assert page.locator("#steps").is_hidden()
    # Who stands in the filter keeps the list, before anything is typed.
    away()
    over(step("תלמוד"))
    row(0, "הלכה").wait_for()
    lists.first.locator("input").click()
    away()
    page.wait_for_timeout(700)
    assert lists.count() == 1
    page.keyboard.press("Escape")
    assert page.locator("#steps").is_hidden()
    # A shelf that is slow to read does not open after the mouse has left it.
    page.evaluate("window.fast=call;call=async(op,x)=>{const r=await fast(op,x);if(op==='browse'&&x.cat===2)await new Promise(f=>setTimeout(f,500));return r}")
    over(step("תלמוד"))
    row(0, "הלכה").wait_for()
    over(row(0, "הלכה"))
    page.wait_for_timeout(300)
    over(row(0, "מדף 0"))
    page.wait_for_timeout(700)
    assert not row(1, "שולחן ערוך").count(), "the late list stays closed"
    page.evaluate("call=fast")
    page.mouse.click(640, 700)
    # The keyboard: into the shelf with the left arrow, back with the right.
    away()
    step("תלמוד").focus()
    page.keyboard.press("Enter")
    row(0, "הלכה").wait_for()
    page.keyboard.type("הלכה")
    page.wait_for_timeout(100)
    assert lists.first.locator("button").all_text_contents() == ["הלכה"], lists.first.locator("button").all_text_contents()
    page.keyboard.press("ArrowDown")
    page.keyboard.press("ArrowLeft")
    row(1, "שולחן ערוך").wait_for()
    page.wait_for_selector("#steps .stepPanel:nth-child(2) button:focus")
    page.keyboard.press("ArrowRight")
    assert lists.count() == 1 and page.evaluate("document.activeElement.textContent") == "הלכה"
    page.keyboard.press("Escape")
    assert page.locator("#steps").is_hidden()
    # The page scrolled under a mouse at rest opens nothing.
    b = box(step("תלמוד"))
    page.evaluate("document.querySelector('article').style.minHeight='3000px'")
    page.mouse.move(b["x"] + 5, b["y"] - 25)
    page.wait_for_timeout(300)
    page.mouse.wheel(0, 200)
    page.wait_for_timeout(300)
    page.mouse.wheel(0, -400)
    page.wait_for_timeout(500)
    assert page.locator("#steps").is_hidden()
    # A book that is chosen opens, and the list goes away.
    over(step("תלמוד"))
    row(0, "הלכה").wait_for()
    over(row(0, "הלכה"))
    over(row(1, "שולחן ערוך"))
    over(row(2, "יורה דעה"))
    row(2, "יורה דעה").click()
    page.wait_for_selector("section p:has-text(\"שורת\")")
    page.wait_for_timeout(500)
    assert page.locator("#steps").is_hidden()
    # Without the setting, only a press opens, at every depth.
    page.evaluate("setOption(OPTIONS.find(o=>o.key==='trailHover'),false)")
    away()
    over(step("הלכה"))
    page.wait_for_timeout(500)
    assert page.locator("#steps").is_hidden()
    step("הלכה").click()
    over(row(0, "תלמוד"))
    page.wait_for_timeout(500)
    assert lists.count() == 1
    row(0, "תלמוד").click()
    row(1, "סדר מועד").wait_for()
    page.mouse.click(640, 700)
    assert page.locator("#steps").is_hidden()
    print("Trail passed")


if __name__ == "__main__":
    with tempfile.TemporaryDirectory() as t:
        run(Path(t), sys.modules[__name__])
