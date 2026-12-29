"""Run next to Iyun/ or inside it. Isolated synthetic data only."""
from pathlib import Path
import sqlite3,os,subprocess,json,tempfile
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[1]
src=root/'src'
def ui(tmp):
 html=(src/'ui.html').read_text().replace('/*STYLE*/',(src/'style.css').read_text()+(src/'shells.css').read_text()).replace('/*LOGIC*/',''.join((src/x).read_text() for x in ('ui.js','reading.js','look.js','shells.js','roshem.js','week.js','more.js')))
 (tmp/'index.html').write_text(html)
 with sync_playwright() as p:
  b=p.chromium.launch(executable_path=os.getenv('CHROMIUM','/usr/bin/chromium'),args=['--no-sandbox'])
  t=b.new_page(viewport={'width':1080,'height':760})
  errors=[];t.on('pageerror',lambda e:errors.append(str(e)))
  t.add_init_script("""window.ipc={postMessage:s=>{const {seq,op}=JSON.parse(s);setTimeout(()=>window.receive({seq,prefs:{rails:false,daily:false,right:null,left:null},books:[],itemsList:[],path:"db1",groups:[{id:8,ids:[13]}],items:[{id:13,text:window.dbText}],pins:[]}),0)}}""")
  t.goto((tmp/'index.html').as_uri());t.wait_for_selector('#connect.on')
  result=t.evaluate("""async()=>{
  const n={book:"ספר א",lid:1,label:"ספר א · שורה 1",snip:snippet("שורה זהה"),text:"הערה מספר א"};
  prefs.notes={a:n};
  const v={book:"ספר ב",ids:[2],lines:["שורה זהה"],label:"ספר ב · סימן ב",bid:7};
  const other=pageNotes(v).length;
  const b=id("connect"),m={raw:4,book:8,label:"א",at:4,number:1};
  window.dbText="old";await peek(b,7,2,m,"test");const before=tip.innerText;
  window.dbText="new";connect({path:"db2"});await peek(b,7,2,m,"test");const after=tip.innerText;
  const g={id:8,title:"פירוש",entries:[{id:3,src:[2]},{id:4,src:[2]}],texts:new Map([[3,{text:"first",label:"פירוש, קי, א, א"}],[4,{text:"second",label:"פירוש, קי, א, ב"}]])};
  v.markers=[[m,{...m,at:6,number:2,label:"ב"}]];
  const anchors=await tieComments(v,[{group:g,slot:0}],[0],-1);
  const chapter=await tieComments({...v,markers:[]},[{group:{...g,chapter:true,entries:[{id:3,src:[2]},{id:4,src:[]}]},slot:0}],[0],-1);
  const selected={book:"ספר א",ids:[1,2],lines:["first","second"],label:"A",bid:7,line:0};
  prefs.notes={x:{book:"ספר א",label:"A2",text:"other line",snip:"second",lid:2}};
  const output=await pageItems(selected,{line:true,source:true,note:true,groups:[]});
  const group={...g,chapter:true,entries:[{id:3,src:[2]},{id:4,src:[]}]};
  const opts={chosen:[{group,slot:0}],plan:"sa",paper:"A4",lines:[0],appendix:true};
  const full=await ktavOf({...v,kind:"U",groups:[group],markers:[]},opts);
  const part=await ktavOf({...v,kind:"U",groups:[group],markers:[],ids:[2,5],lines:["first","another"]},opts);
  const repeated={...v,lines:["same","same"],ids:[51,52],q:"test"};
  const lost=noteLine(repeated,{q:"test",book:v.book,snip:"same",lid:54});
  const ambiguous=await tieComments(v,[{group:{...g,texts:new Map([[3,{text:"one",label:"פירוש, קי, א, א"}],[4,{text:"two",label:"פירוש, קי, א, א"}]])},slot:0}],[0],-1);
  return {notesFromOtherBook:other,before,after,anchors,selectedOnly:output.items.map(i=>i.text),
    unlinked:chapter.appendix[0].items[0].text,full:full.extraCount,part:part.extraCount,inFile:JSON.parse(full.text).doc.content.some(p=>p.content.some(n=>n.text==="second")),lost,ambiguous:ambiguous.uncertain};
  }""")
  assert result['notesFromOtherBook']==0 and result['lost']==-1,result
  assert 'old' in result['before'] and 'new' in result['after'],result
  assert [a['text'] for a in result['anchors'][0]]==['first','second'],result
  assert result['ambiguous']==1,result
  assert result['unlinked']=='second' and result['full']==1 and result['part']==0 and result['inFile'],result
  assert result['selectedOnly']==['A','first'],result
  assert not errors,errors
  print("UI and KTAV regressions passed")
  b.close()
def storage(tmp):
 def launch():
  return subprocess.Popen([root.resolve()/'target/debug/iyun','--ipc'],env=dict(os.environ,APPDATA=str(tmp)),stdin=subprocess.PIPE,stdout=subprocess.PIPE,text=True)
 def request(p,op,**params):
  p.stdin.write(json.dumps(dict(op=op,**params))+'\n');p.stdin.flush();return json.loads(p.stdout.readline())
 a=launch();b=launch()
 try:
  p1=request(a,'preferences')['prefs'];p2=request(b,'preferences')['prefs']
  p1['notes']={'a':{'text':'a'}};p2['notes']={'b':{'text':'b'}}
  request(a,'save',prefs=p1);request(b,'save',prefs=p2)
  assert set(request(a,'preferences')['prefs']['notes'])=={'a','b'}
  f=tmp/'Iyun/preferences.json';f.write_text('{"notes":')
  r=request(a,'preferences');assert r.get('error')
  assert request(a,'save',prefs={'size':22}).get('error') and f.read_text()=='{"notes":'
  db=tmp/'seforim.db'
  with sqlite3.connect(db) as conn:
   conn.executescript("""create table book(id,title);insert into book values(1,'טור');
    create table line(id,bookId,lineIndex,heRef,content);
    insert into line values(1,1,1,'טור, יורה דעה, קי, א','YD1'),(2,1,2,null,'YD2'),(3,1,3,'טור, יורה דעה, קיא, א','NEXT');
    create table tocEntry(bookId,lineId,textId,level);create table tocText(id,text);
    insert into tocText values(1,'יורה דעה'),(2,'סימן קי'),(3,'סימן קיא');
    insert into tocEntry values(1,1,1,1),(1,1,2,2),(1,3,3,2);""")
  (tmp/'Iyun/library.txt').write_text(str(db))
  for state in ['partial','toc only','full']:
   with sqlite3.connect(db) as conn:
    if state=='toc only':conn.execute("update line set heRef=null")
    if state=='full':conn.execute("update line set heRef=case id when 1 then 'טור, יורה דעה, קי, א' when 2 then 'טור, יורה דעה, קי, ב' else 'טור, יורה דעה, קיא, א' end")
   request(a,'start')
   out=request(a,'open',q='טור יוד קי')
   assert out.get('lines')==['YD1','YD2'],(state,out)
  print('Storage and Tur regressions passed')
 finally:a.terminate();b.terminate()
with tempfile.TemporaryDirectory() as folder:
 tmp=Path(folder);ui(tmp)
 storage(tmp)
