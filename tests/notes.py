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


def edges(page, fresh, field, tool, draft):
    """What a review found before 2.4."""
    look = lambda: [[r[1] for r in x["r"]] for x in draft()["rich"] or []]
    html = lambda h, t: page.evaluate("""([h,t])=>{const d=new DataTransfer();if(h)d.setData('text/html',h);if(t)d.setData('text/plain',t);
        document.querySelector('.noteField').dispatchEvent(new ClipboardEvent('paste',{clipboardData:d,bubbles:true,cancelable:true}))}""", [h, t])
    # A cut and a paste with the real keys keep the spaces, the tab and the look.
    page.context.grant_permissions(["clipboard-read", "clipboard-write"])
    fresh()
    page.keyboard.type("אחד שתים שלוש")
    page.keyboard.press("Home")
    for _ in range(4):
        page.keyboard.press("Shift+ArrowLeft")
    page.keyboard.press("Control+x")
    assert draft()["text"] == "שתים שלוש", draft()
    page.keyboard.press("Home")
    page.keyboard.press("Control+v")
    assert draft()["text"] == "אחד שתים שלוש", draft()
    fresh()
    tool("mark").click()
    page.keyboard.type("מסומן")
    tool("mark").click()
    page.keyboard.type("  כפול")
    before = draft()
    page.keyboard.press("Control+a")
    page.keyboard.press("Control+x")
    assert draft()["text"] == ""
    page.keyboard.press("Control+v")
    assert draft() == before, (draft(), before)
    # The marker comes off also after the note was saved and opened again.
    for button in (lambda: tool("mark").click(), lambda: page.locator(".richTools button", has_text="ניקוי עיצוב").click()):
        fresh()
        page.keyboard.type("אחד")
        page.keyboard.press("Control+a")
        tool("mark").click()
        page.keyboard.press("Control+Enter")
        page.wait_for_selector("dialog.writing", state="detached")
        page.keyboard.press("Control+m")
        field.wait_for()
        assert look() == [["h"]], draft()
        page.keyboard.press("Control+a")
        button()
        assert not draft()["rich"], draft()
    # In the middle of marked words, only from there on.
    fresh()
    tool("mark").click()
    page.keyboard.type("אבגד")
    page.keyboard.press("ArrowRight")
    page.keyboard.press("ArrowRight")
    tool("mark").click()
    page.keyboard.type("ZZ")
    assert draft()["rich"][0]["r"] == [["אב", "h"], ["ZZ", ""], ["גד", "h"]], draft()
    # Undo and redo go over a marker that was turned off, and lose nothing.
    fresh()
    for words in ("לפני ", "אחד", " עוד"):
        page.keyboard.type(words)
        tool("mark").click()
    before = draft()
    for key in ("Control+z", "Control+y"):
        for _ in range(16):
            page.keyboard.press(key)
        assert key != "Control+z" or draft()["text"] == "", draft()
    assert draft()["text"] == before["text"], (draft(), before)
    # A line that is cut whole takes its end with it.
    fresh()
    for i, words in enumerate(("אחד", "שתים", "שלוש")):
        page.keyboard.type(words)
        if i < 2:
            page.keyboard.press("Enter")
    page.keyboard.press("Home")
    page.keyboard.press("Shift+ArrowUp")
    page.keyboard.press("Control+x")
    assert draft()["text"] == "אחד\nשלוש", draft()
    page.keyboard.press("Control+Home")
    page.keyboard.press("Control+v")
    assert draft()["text"] == "שתים\nאחד\nשלוש", draft()
    page.keyboard.press("Control+Home")
    html(None, "שורה\n")
    assert draft()["text"] == "שורה\nשתים\nאחד\nשלוש", draft()
    # Part of a list that is cut and put back is as it was.
    fresh()
    tool("a").click()
    for i, words in enumerate(("אחד שתים", "שלוש", "חמש שש")):
        page.keyboard.type(words)
        if i < 2:
            page.keyboard.press("Enter")
    before = draft()
    page.evaluate("""()=>{const l=document.querySelectorAll('.noteField li'),r=document.createRange();
        r.setStart(textNodes(l[0])[0].n,4);r.setEnd(textNodes(l[2])[0].n,3);getSelection().removeAllRanges();getSelection().addRange(r)}""")
    page.keyboard.press("Control+x")
    page.keyboard.press("Control+v")
    assert draft()["text"] == before["text"], (draft(), before)
    # An item that is chosen by three presses comes alone.
    field.locator("li").nth(1).click(click_count=3)
    page.keyboard.press("Control+c")
    page.keyboard.press("Control+End")
    page.keyboard.press("Enter")
    page.keyboard.press("Control+v")
    assert draft()["text"] == before["text"] + "\nד. שלוש", draft()
    # A list button leaves the keyboard where it was, on every line.
    fresh()
    page.keyboard.type("אחד")
    tool("a").click()
    page.keyboard.type("המשך")
    page.keyboard.press("Enter")
    page.keyboard.type("שני")
    assert draft()["text"] == "א. אחדהמשך\nב. שני", draft()
    fresh()
    tool("1").click()
    page.keyboard.type("אחד")
    page.keyboard.press("Enter")
    page.keyboard.type("שני")
    assert draft()["text"] == "1. אחד\n2. שני", draft()
    # Four levels are shown as they are saved.
    fresh()
    tool("a").click()
    for i in range(4):
        page.keyboard.type("רמה")
        page.keyboard.press("Enter")
        page.keyboard.press("Tab")
    shown = page.evaluate("[...document.querySelectorAll('.noteField ol')].map(o=>getComputedStyle(o).listStyleType)")
    assert shown[:4] == ["hebrew", "decimal", "hebrew", "decimal"], shown
    assert [x["t"] for x in draft()["rich"]][:4] == ["a", "1", "a", "1"], draft()
    # A list with no words is an empty note.
    fresh()
    tool("a").click()
    assert draft()["text"] == "" and not page.evaluate("dirty()"), draft()
    # Lines of plain text stay lines, and each gets its letter.
    fresh()
    html(None, "פ1\r\nפ2\r\nפ3")
    assert draft()["text"] == "פ1\nפ2\nפ3", draft()
    page.keyboard.press("Control+a")
    tool("a").click()
    assert draft()["text"] == "א. פ1\nב. פ2\nג. פ3", draft()
    # Into a line of a list they stay in it, on the screen and in the note.
    fresh()
    tool("a").click()
    page.keyboard.type("שורה ")
    html("<p>פ1</p><p>פ2</p>", "פ1\n\nפ2")
    assert field.locator("li").count() == 1 and draft()["rich"][0]["t"] == "a" and len(draft()["rich"]) == 1, draft()
    # A table, and words whose lines are letters in them.
    fresh()
    html("<table>\n<tr>\n<td><b>א</b></td>\n<td><p>ב</p></td></tr>\n<tr><td>ג</td><td>ד</td></tr></table>", "א\tב\nג\tד")
    assert draft()["text"] == "א\tב\nג\tד", draft()
    fresh()
    html("<div style='white-space:pre-wrap'><b>א</b>  ב\nג</div>", "א  ב\nג")
    assert draft()["text"] == "א  ב\nג", draft()
    fresh()
    page.keyboard.type("מלה")
    html("<!--StartFragment--><b> ועוד </b><!--EndFragment-->", " ועוד ")
    page.keyboard.type("סוף")
    assert draft()["text"] == "מלה ועוד סוף", draft()
    # Many sources do not push the buttons out of a small window.
    page.set_viewport_size({"width": 550, "height": 475})
    page.evaluate("document.querySelector('.noteRefs').append(...Array.from({length:14},(_,i)=>refChip({q:'x',label:'מקור ארוך מספר '+i},()=>{})))")
    save = page.locator(".noteForm .primary").bounding_box()
    assert save["y"] + save["height"] <= 475, save
    page.set_viewport_size({"width": 1280, "height": 800})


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
    edges(page, fresh, field, tool, draft)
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
