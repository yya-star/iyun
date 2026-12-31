"""Run after cargo build, on Windows or Linux. Requires Playwright and Chromium
(Playwright's own, or the one in $CHROMIUM)."""
from playwright.sync_api import sync_playwright
import tempfile
from pathlib import Path
import sample
def run(tmp, scenario=None):
 sample.sample_library(tmp,scenario)
 page_file=sample.page(tmp)
 engine=sample.Engine(tmp)
 ipc=engine.line
 try:
  checks(tmp,scenario,page_file,ipc)
 finally:
  engine.close()
def checks(tmp,scenario,page_file,ipc):
 with sync_playwright() as p:
  browser=sample.launch(p)
  page=browser.new_page(viewport={'width':1080,'height':760});page.set_default_timeout(3000)
  errors=[]
  page.on('pageerror',lambda e:errors.append(str(e)))
  page.expose_function('bridge',ipc)
  page.add_init_script("window.ipc={postMessage:s=>window.bridge(s).then(window.receive)}")
  page.goto(page_file.as_uri());page.wait_for_selector('#connect.on')
  # These tests were written for the interface style "עיון", whose buttons
  # stand in the reading bar. The lists are checked in dialogs, as they are
  # without the side strips.
  page.evaluate("chooseShell('iyun');prefs.rails=false;prefs.right=null;restoreSides();save()")
  if scenario:
   try:
    scenario.check(page)
    assert not errors,errors
   finally:
    browser.close()
   return
  page.screenshot(path=str(tmp/'iy-home.png'))
  page.fill('#q','יוד קי ג-ה');page.wait_for_selector('#info:not(:empty)');page.press('#q','Enter')
  page.wait_for_selector('article p');assert page.locator('section p').count()==3
  page.click('section .cue');page.wait_for_selector('.linkedItem.exact');page.click('#close')
  page.keyboard.press('F9');assert page.locator('section .cue').count()==0
  page.keyboard.press('F9')
  page.click('#markers');page.click('#menu button:has-text("בסוף השורה")')
  page.wait_for_selector('section .endCue');assert page.locator('section .endCue').count()==3
  page.click('section p:first-child .endCue');page.wait_for_selector('.linkedBook');page.click('#close')
  page.click('#markers');page.click('#menu button:has-text("ציונים בתוך")')
  page.click('#comments');page.click('#menu button:first-child')
  page.wait_for_selector('.gloss');assert 'פירוש ב' in page.inner_text('#glosses')
  page.click('#commentTabs button:first-child');page.wait_for_selector('.gloss:nth-of-type(2)')
  assert page.locator('.gloss').count()==4 and page.locator('.refs button').count()==5
  assert 'לא שייך' not in page.inner_text('#glosses')
  assert page.locator('section p').first.bounding_box()['y']<160
  assert page.locator('section p').nth(1).bounding_box()['y']-page.locator('section p').first.bounding_box()['y']<40
  page.click('#viewMenu');page.click('#menu button:has-text("טקסט רציף")')
  assert page.locator('section p').first.evaluate("e=>getComputedStyle(e).display")=='inline'
  page.click('#viewMenu');page.click('#menu button:has-text("טקסט רציף")')
  page.screenshot(path=str(tmp/'iy-comments.png'))
  page.click('#points');page.click('#menu button:nth-child(2)')
  assert '֑' not in page.inner_text('section') and 'ְ' in page.inner_text('section')
  page.keyboard.press('F6');assert 'ְ' not in page.inner_text('section') and '־' in page.inner_text('section') and '׃' in page.inner_text('section')
  assert 'קֶ' not in page.inner_text('#glosses')
  # Since 1.7 a second F6 brings back what was shown before: vowels without cantillation.
  page.keyboard.press('F6');assert '֑' not in page.inner_text('section') and 'ְ' in page.inner_text('section') and 'קֶ' in page.inner_text('#glosses')
  page.hover('section p:first-child');assert page.locator('.gloss.related').count()==2
  page.focus('#divider');page.keyboard.press('ArrowRight');assert page.get_attribute('#divider','aria-valuenow')=='48'
  page.click('section p:nth-child(2)');page.wait_for_selector('#scope:not([hidden])')
  assert page.locator('.gloss').count()==2
  page.click('#scope button');page.click('#findComment');page.fill('#filterComments','משותף');assert page.locator('.gloss').count()==1
  page.fill('#filterComments','');page.click('#choose')
  [c.uncheck() for c in page.locator('#panel input[type=checkbox]').all() if 'פירוש א' not in c.locator('..').inner_text()];page.click('#panel .primary')
  page.wait_for_selector('#commentTabs button:nth-child(2)');assert page.locator('#commentTabs button').count()==2
  page.click('#mode');assert not page.locator('body.side').count()
  page.click('#note');page.fill('.noteField','הערה לבדיקה');page.click('#panel .primary');page.wait_for_selector('#note.marked')
  page.click('#bookmark');page.click('#find');page.fill('#needle','בדיקה');assert page.locator('mark').count()==3
  page.click('#closeFind');page.click('#parent');page.wait_for_selector('#parent',state='hidden')
  page.fill('#q','בק כג:');page.press('#q','Control+Enter');page.wait_for_selector('.tab:nth-child(2)')
  page.click('section .cue');page.wait_for_selector('.linkedItem:has-text("בדיקת רש״י")');page.click('#close')
  page.click('#tabMenu');page.click('#menu button:has-text("הזזה ימינה")')
  assert 'בבא קמא' in page.locator('.tab').first.inner_text()
  page.keyboard.press('Control+Shift+ArrowLeft');assert 'בבא קמא' in page.locator('.tab').last.inner_text()
  page.click('.tab button:first-child');page.click('#settings');page.click('.swatch[data-name=dark]');assert page.evaluate('prefs.theme')=='dark';page.click('#close')
  page.set_viewport_size({'width':550,'height':475});page.screenshot(path=str(tmp/'iy-reader.png'))
  assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
  page.reload();page.wait_for_selector('#connect.on');page.click('#shelfMenu');page.click('#menu button:has-text("מקורות שמורים")');page.click('#panel .entry')
  page.wait_for_selector('article p');assert page.locator('section p').count()==3
  page.wait_for_selector('#note.marked');page.wait_for_selector('.gloss')
  assert 'משותף' in page.inner_text('#glosses')
  assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
  page.click('#home');page.fill('#q','hus eh');page.wait_for_selector('#options button')
  page.press('#q','ArrowDown');page.press('#q','Enter');assert page.input_value('#q')=='יוד קי'
  page.set_viewport_size({'width':1080,'height':760})
  page.fill('#q','שך יוד קי כג');page.press('#q','Enter')
  page.wait_for_selector('#parallel:not([hidden])')
  assert 'כ״ג' in page.inner_text('#pairBody') and 'שנייה' in page.inner_text('.targetLine')
  page.screenshot(path=str(tmp/'direct4.png'))
  page.keyboard.press('F6');assert 'טקסט' in page.inner_text('#pairBody')
  page.fill('#q','ס״ק כד');page.press('#q','Enter');page.wait_for_selector('#pairBody:has-text("כ״ד")')
  page.click('#prev');page.wait_for_selector('#pairBody:has-text("כ״ג")')
  page.click('#next');page.wait_for_selector('#pairBody:has-text("כ״ד")')
  assert 'שלישית' in page.inner_text('.targetLine')
  page.click('#parallelBtn');page.wait_for_selector('#pairBody:has-text("בדיקת הטור")')
  page.wait_for_selector('.study[data-kind=U] p:has-text("בדיקת בית יוסף")')
  page.wait_for_selector('.study[data-kind=S] p:has-text("כ״ד")')
  page.select_option('.study[data-kind=U] select',label='ב״ח')
  page.wait_for_selector('.study[data-kind=U] p:has-text("בדיקת בית חדש")')
  assert 'כ״ד' in page.inner_text('.study[data-kind=S]')
  page.screenshot(path=str(tmp/'compare7.png'))
  page.click('section p:nth-child(2)');page.wait_for_selector('.study[data-kind=S] p:has-text("כ״ג")')
  assert 'כ״ד' not in page.inner_text('.study[data-kind=S]')
  page.click('section p:nth-child(2)')
  page.click('#pairBody .cue');page.wait_for_selector('.linkedItem:has-text("בדיקת בית יוסף")');page.click('#close')
  assert 'בסימן' in page.inner_text('#pairBody')
  page.keyboard.press('F6');assert 'בַּסִּימָן' in page.inner_text('#pairBody')
  page.click('#pairTools button:first-child');page.wait_for_selector('article h2:has-text("טור")')
  page.click('#parallelBtn');page.wait_for_selector('#pairHeading:has-text("שולחן")')
  page.keyboard.press('F4');page.click('#dockAll');page.wait_for_selector('#openBook + .tree > details');assert page.locator('.tree').nth(2).locator('> details').count()==5  # since 1.9 the search in the table of contents is the first .tree
  page.wait_for_selector('.tree:last-child > details:has-text("כל הספרייה")')
  page.click('#openBook + .tree > details:first-child > summary');page.click('#openBook + .tree details details > summary >> nth=0')
  page.wait_for_selector('#openBook + .tree .treeRows button');page.screenshot(path=str(tmp/'tree4.png'))
  page.click('#openBook + .tree .treeRows button');page.wait_for_selector('article h2:has-text("שולחן")')
  page.set_viewport_size({'width':550,'height':475});assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
  page.click('#settings');page.click('#panel button:has-text("איפוס")');page.click('#close')
  # The reset brings back the classic dress of a new profile. The checks that follow were written for the other one.
  assert page.evaluate('prefs.shell')=='classic'
  page.evaluate("chooseShell('iyun');prefs.rails=false;prefs.right=null;restoreSides();save()")
  assert page.evaluate('Object.keys(prefs.notes).length')>0
  page.evaluate("document.querySelector('section').style.minHeight='2400px';scrollTo(0,1500)")
  page.keyboard.press('F8');page.keyboard.press('Control+l')
  assert 0<=page.locator('#q').bounding_box()['y']<80
  page.keyboard.press('F8')
  page.fill('#q','סעיף ה');page.press('#q','Enter');page.wait_for_selector('section p:has-text("שלישית")')
  assert page.locator('section p').count()==1
  page.set_viewport_size({'width':1080,'height':760})
  for query,expected in [('בית יוסף יוד קי','בדיקת בית יוסף'),('בח יוד קי','בדיקת בית חדש')]:
   page.fill('#q',query);page.press('#q','Enter')
   page.wait_for_selector(f'#pairBody:has-text("{expected}")')
   page.click('#parallelBtn');page.wait_for_selector(f'.study[data-kind=U] p:has-text("{expected}")')
   page.wait_for_selector('.study[data-kind=S] p:has-text("כ״ג")')
   assert page.locator('article').bounding_box()['x']>page.locator('#parallel').bounding_box()['x']
  page.fill('#q','טור ושוע יוד קי');page.press('#q','Enter')
  page.wait_for_selector('.tab.active:has-text("טור ושו״ע")')
  page.wait_for_selector('.study[data-kind=U] p:has-text("בדיקת בית חדש")')
  page.select_option('.study[data-kind=U] select',label='כל המפרשים')
  page.wait_for_selector('.study[data-kind=U] p:has-text("בדיקת בית יוסף")')
  page.click('.study[data-kind=S] .studyBar button:first-child')
  assert page.locator('.study[data-kind=U] .studyList').is_visible()
  assert not page.locator('.study[data-kind=S] .studyList').is_visible()
  page.click('.study[data-kind=S] .studyBar button:first-child')
  page.evaluate('''for(let el of document.querySelectorAll("section,#pairBody,.studyList")){el.append(document.createTextNode(" טקסט בדיקה ".repeat(500)));el.scrollTop=200}''')
  assert page.evaluate('''[...document.querySelectorAll("section,#pairBody,.studyList")].every(el=>el.scrollTop>0)''')
  page.set_viewport_size({'width':550,'height':475});assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
  page.set_viewport_size({'width':1080,'height':760})
  page.click('#connect');page.click('#panel button:has-text("בדיקת זיהוי הטור")');page.wait_for_selector('#panel:has-text("ספר נפרד")')
  assert not errors,errors
  browser.close()
 print('Interface passed')
if __name__=='__main__':
 with tempfile.TemporaryDirectory() as t:run(Path(t))
