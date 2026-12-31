"""Writing a note in the window like a page of a word processor, with the real
editing of Chromium: bold, underline, lists in letters, and what goes to Word
and comes from it. Run after cargo build, like interface.py."""
import json, sys, tempfile
from pathlib import Path
from interface import run

WORD = """<html xmlns:o="urn:schemas-microsoft-com:office:office"><head><style><!-- p{color:red} --></style></head><body>
<p class=MsoNormal dir=RTL><b>כותרת
מודגשת</b><o:p></o:p></p>
<p class=MsoListParagraphCxSpFirst dir=RTL style='margin-right:36pt;mso-list:l0 level1 lfo1'><![if !supportLists]><span style='mso-list:Ignore'>א.<span>&nbsp;&nbsp; </span></span><![endif]>ראשון</p>
<p class=MsoListParagraphCxSpLast dir=RTL style='mso-list:l0 level2 lfo1'><![if !supportLists]><span style='mso-list:Ignore'>1.<span>&nbsp; </span></span><![endif]><u>פנימי</u></p>
<script>window.bad=1</script><img src=x onerror="window.bad=1"></body></html>"""


def seed(db):
    pass  # The sample library is enough.


def check(page):
    page.set_viewport_size({"width": 1280, "height": 800})
    page.evaluate("openRef('יוד קי ג-ה')")
    page.wait_for_selector("section p")
    field = page.locator("dialog.writing .noteField")
    tool = lambda look: page.locator(f'.richTools [data-look="{look}"]')
    draft = lambda: page.evaluate("({text:draft.text,rich:draft.rich||null})")

    def fresh():
        page.evaluate("draft=null;dialog.open&&dialog.close();prefs.notes={};prefs.noteDrafts={}")
        page.keyboard.press("Control+m")
        field.wait_for()

    fresh()
    # Most of the window is the page, and the page is white.
    area = field.bounding_box()
    assert area["width"] * area["height"] > 0.55 * 1280 * 800, area
    assert field.evaluate("e=>getComputedStyle(e).backgroundColor") == "rgb(255, 255, 255)"
    save = page.locator(".noteForm .primary").bounding_box()
    assert save["y"] + save["height"] < 800, "the buttons stay in the window"
    # Bold and underline, by the button and by the keys.
    page.keyboard.type("רגיל ")
    tool("bold").click()
    page.keyboard.type("מודגש")
    assert tool("bold").get_attribute("aria-pressed") == "true"
    page.keyboard.press("Control+b")
    page.keyboard.type(" ")
    page.keyboard.press("Control+u")
    page.keyboard.type("קו")
    page.keyboard.press("Control+u")
    # A list in letters, a level inside it, and out of it.
    page.keyboard.press("Enter")
    tool("a").click()
    page.keyboard.type("ראשון")
    page.keyboard.press("Enter")
    page.keyboard.type("שני")
    page.keyboard.press("Enter")
    page.keyboard.press("Tab")
    page.keyboard.type("פנימי")
    page.keyboard.press("Enter")
    page.keyboard.press("Shift+Tab")
    page.keyboard.type("שלישי")
    page.keyboard.press("Enter")
    page.keyboard.press("Enter")
    page.keyboard.type("סוף")
    got = draft()
    assert got["text"] == "רגיל מודגש קו\nא. ראשון\nב. שני\n1. פנימי\nג. שלישי\nסוף", got
    assert ["מודגש", "b"] in got["rich"][0]["r"] and ["קו", "u"] in got["rich"][0]["r"], got
    assert [x.get("t") for x in got["rich"]] == [None, "a", "a", "1", "a", None], got
    assert field.locator("ol").first.evaluate("e=>getComputedStyle(e).listStyleType") == "hebrew"
    # What is copied has the list as Word writes one, and comes back the same.
    page.evaluate("""()=>{const f=document.querySelector('.noteField');getSelection().selectAllChildren(f);
        const d=window.held=new DataTransfer();f.dispatchEvent(new ClipboardEvent('copy',{clipboardData:d,bubbles:true,cancelable:true}))}""")
    html = page.evaluate("held.getData('text/html')")
    assert "mso-level-number-format:hebrew-1" in html and "mso-list:l0 level2 lfo1" in html, html
    assert page.evaluate("held.getData('text/plain')") == got["text"]
    page.evaluate("window.back=readRich(new DOMParser().parseFromString(held.getData('text/html'),'text/html').body,true)")
    assert page.evaluate("back") == got["rich"], page.evaluate("back")
    # Saved, opened again and shown in the list of notes with its look.
    page.keyboard.press("Control+Enter")
    page.wait_for_selector("dialog.writing", state="detached")
    page.keyboard.press("Control+m")
    field.wait_for()
    assert page.evaluate("draft.text") == got["text"] and not page.evaluate("dirty()")
    page.keyboard.press("Escape")
    page.evaluate("allNotes()")
    page.wait_for_selector(".noteBody ol li")
    # The page for Word has the list, and not the letters as words.
    items = page.evaluate("noteItems([{n:Object.values(prefs.notes)[0],book:'ספר',part:'',sub:''}],false)")
    assert [i["list"]["mark"] for i in items if i.get("list")] == ["א.", "ב.", "1.", "ג."], items
    # A list from Word is a list here, and nothing in it runs.
    fresh()
    page.evaluate("""h=>{const d=new DataTransfer();d.setData('text/html',h);d.setData('text/plain','x');
        document.querySelector('.noteField').dispatchEvent(new ClipboardEvent('paste',{clipboardData:d,bubbles:true,cancelable:true}))}""", WORD)
    got = draft()
    assert got["text"].strip() == "כותרת מודגשת\nא. ראשון\n1. פנימי", got
    assert got["rich"][0]["r"] == [["כותרת מודגשת", "b"]] and got["rich"][2]["r"] == [["פנימי", "u"]], got
    page.wait_for_timeout(100)
    assert not page.evaluate("window.bad") and not field.locator("img,script,style").count()
    # Letters to digits, a marker on and off, and back with undo.
    fresh()
    page.keyboard.type("אחד")
    tool("a").click()
    tool("1").click()
    assert draft()["rich"][0]["t"] == "1", draft()
    tool("1").click()
    assert not draft()["rich"], draft()
    page.keyboard.press("Control+a")
    tool("mark").click()
    assert draft()["rich"][0]["r"] == [["אחד", "h"]], draft()
    tool("mark").click()
    assert not draft()["rich"], draft()
    page.keyboard.press("Control+z")
    assert draft()["rich"], "undo brings the marker back"
    page.keyboard.press("Control+a")
    page.locator(".richTools button", has_text="ניקוי עיצוב").click()
    assert not draft()["rich"], draft()
    page.keyboard.press("Control+a")
    tool("mark").click()
    # A marker that is turned off while writing: what comes next is not marked.
    fresh()
    for words in ("לפני ", "סימון", " אחרי"):
        page.keyboard.type(words)
        tool("mark").click()
    assert draft()["rich"][0]["r"][:3] == [["לפני ", ""], ["סימון", "h"], [" אחרי", ""]], draft()
    fresh()
    page.keyboard.type("אחד")
    page.keyboard.press("Control+a")
    tool("mark").click()
    # Escape keeps what was written as a draft, with its look.
    page.keyboard.press("Escape")
    page.wait_for_function("()=>Object.values(prefs.noteDrafts)[0]?.rich?.[0].r[0][1]==='h'")
    # Beside the text, with what was written, when there are side panes.
    page.evaluate("draft=null;prefs.noteDrafts={};prefs.rails=true;restoreSides()")
    page.keyboard.press("Control+m")
    field.wait_for()
    page.keyboard.type("המשך")
    page.locator(".noteTools button", has_text="לצד הטקסט").click()
    side = page.locator(".sidePane .noteField")
    side.wait_for()
    assert not page.evaluate("dialog.open") and side.inner_text().strip() == "המשך"
    page.keyboard.type(" כאן")
    assert draft()["text"] == "המשך כאן"
    page.evaluate("draft=null")
    # Without the setting the note opens in the pane at once.
    page.evaluate("setOption(OPTIONS.find(o=>o.key==='noteWindow'),false)")
    page.locator("section p").first.click()
    page.keyboard.press("Control+m")
    side.wait_for()
    assert not page.evaluate("dialog.open")
    print("Notes passed")


if __name__ == "__main__":
    with tempfile.TemporaryDirectory() as t:
        run(Path(t), sys.modules[__name__])
