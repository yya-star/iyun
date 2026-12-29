"""Run with a Rust IPC process against a temporary library and a fresh profile."""
import sys, tempfile
from pathlib import Path
from interface import run

def seed(db):
    for book in [10,11]:
        for i in range(1,4):
            lid = book*100+i
            db.execute("insert into line values(?,?,?,?,?)",(lid,book,i+3,str(i),"בדיקה "*170))
            db.execute("insert into link values(?,?,3)",(i,lid))
    db.execute("update line set content=content||? where bookId in (1,20,21,31)",(" בדיקה"*300,))

def check(page):
    page.set_default_timeout(12000)
    page.on("pageerror",lambda e:print(e,flush=True))
    page.evaluate("openRef('יוד קי ג-ה')")
    page.evaluate("openPane(current())")
    page.click('#commentTabs button:first-child')
    a='[data-reading="main-11"]'
    b='[data-reading="main-10"]'
    def y(sel):
        return page.locator(sel).evaluate("e=>e.scrollTop")
    def move(sel,n):
        page.locator(sel).evaluate("(e,y)=>e.scrollTop=y",n)
    def lock(sel):
        page.locator(sel).locator('..').locator('.followToggle').click()
    page.wait_for_selector(a)
    page.screenshot(path=str(Path(tempfile.gettempdir())/'iyun-long.png'))
    lock(a)
    move(a,87)
    page.evaluate('window.scrollBy(0,document.querySelector("section p:nth-child(2)").getBoundingClientRect().top-10)')
    page.wait_for_timeout(350)
    print('after scroll',y(a),y(b),flush=True)
    assert y(a)==87 and y(b)>150
    move(b,119)
    page.locator(b).locator('..').locator('.readingLocate').click()
    assert y(b)>150 and y(a)==87
    move(b,119)
    page.evaluate('show(-1);show(0)')
    page.wait_for_selector(b)
    assert (y(a),y(b))==(87,119)
    page.wait_for_timeout(500)
    page.evaluate("writes")
    old=page.evaluate("scrollY")
    page.reload()
    page.wait_for_selector('#connect.on')
    page.evaluate('openSet(session)')
    page.wait_for_selector(a)
    page.wait_for_timeout(300)
    print("restored",old,page.evaluate("scrollY"),y(a),y(b),flush=True)
    assert abs(page.evaluate("scrollY")-old)<=1 and (y(a),y(b))==(87,119)
    assert page.locator(a).locator('..').locator('.followToggle').get_attribute('aria-pressed')=='true'
    lock(a)
    assert y(a)>150
    page.click("#parallelBtn")
    page.wait_for_selector('.study[data-kind=U] .readingText')
    page.select_option('.study[data-kind=U] select',label='כל המפרשים')
    page.wait_for_selector('[data-reading=peer-31]')
    page.select_option('.study[data-kind=S] select',label='כל המפרשים')
    page.wait_for_selector(a)
    lock(a)
    places={'section':111,'#pairBody':96,a:76,b:82,'[data-reading=peer-31]':60}
    for sel,n in places.items():move(sel,n)
    page.wait_for_timeout(450)
    print('comparison', [y(sel) for sel in places],flush=True)
    assert all(y(sel)==n for sel,n in places.items())
    page.evaluate('writes')
    page.reload()
    page.wait_for_selector('#connect.on')
    page.evaluate('openSet(session)')
    page.wait_for_selector('[data-reading=peer-31]')
    page.wait_for_timeout(300)
    print("restored comparison",[y(sel) for sel in places],flush=True)
    assert all(abs(y(sel)-n)<=1 for sel,n in places.items())
    page.evaluate("openRef('בית יוסף יוד קי',true)")
    page.wait_for_selector('#pairTools .followToggle')
    assert page.evaluate("current().direct.items[0].src")==[300]
    page.click('#pairTools .followToggle')
    move('#pairBody',139)
    page.evaluate("show(0);show(1)")
    page.wait_for_selector('#pairTools .followToggle[aria-pressed=true]')
    assert y('#pairBody')==139
    page.evaluate("window.namedSet={tabs:openTabs(),at:active}")
    page.evaluate("openSet(window.namedSet)")
    page.wait_for_selector('#pairTools .followToggle[aria-pressed=true]')
    assert y('#pairBody')==139 and page.evaluate('active')==1
    page.evaluate("prefs.keep=false;window.savedLast=JSON.stringify(prefs.last)")
    move('#pairBody',251)
    page.evaluate('flushSession()')
    assert page.evaluate('JSON.stringify(prefs.last)===window.savedLast')
    print('Reading passed')

if __name__=='__main__':
    with tempfile.TemporaryDirectory() as t:
        run(Path(t),sys.modules[__name__])
