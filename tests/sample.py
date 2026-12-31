"""What the interface tests share: a small sample library, the engine behind
the page, the page itself and a browser.

Everything is made in a temporary folder that stands for %APPDATA%, so the
tests never touch the notes and settings of the person who runs them, and never
write to a library of Otzaria.
"""
import json, os, sqlite3, subprocess, sys
from pathlib import Path

root = Path(__file__).resolve().parents[1]


def engine_path():
    """The debug build of the program, which can answer over standard input.
    $IYUN_ENGINE names another build, for when the usual one is open and
    Windows does not let it be built again."""
    if os.getenv("IYUN_ENGINE"):
        return Path(os.environ["IYUN_ENGINE"])
    name = "iyun.exe" if sys.platform == "win32" else "iyun"
    return root / "target" / "debug" / name


def sample_library(tmp, scenario=None):
    """seforim.db with a few lines of Shulchan Aruch, Tur and Gemara, where the
    program finds it in a fresh profile: %APPDATA%/otzaria/books."""
    path = Path(tmp) / "otzaria" / "books" / "seforim.db"
    path.parent.mkdir(parents=True)
    db = sqlite3.connect(path)
    db.executescript("""create table book(id,title);insert into book values(1,'שולחן ערוך, יורה דעה'),(2,'בבא קמא');
    create table line(id,bookId,lineIndex,heRef,content);insert into line values(1,1,1,'שולחן ערוך, יורה דעה סימן קי סעיף ג','שורת בְּדִיקָ֑ה ראשונה־שנייה׃'),(2,1,2,'שולחן ערוך, יורה דעה סימן קי סעיף ד','שורת בדיקה שנייה'),(3,1,3,'שולחן ערוך, יורה דעה סימן קי סעיף ה','שורת בדיקה שלישית'),(4,2,1,'בבא קמא, כג:','בדיקת עמוד');""")
    db.executescript("""insert into book values(10,'פירוש א על שולחן ערוך'),(11,'פירוש ב על שולחן ערוך');
    insert into line values(10,10,1,'פירוש א · א','קֶטַע בדיקה משותף לשתי שורות.'),(11,11,1,'פירוש ב · א','קטע בדיקה נוסף.'),(12,11,2,null,'לא שייך');
    create table connection_type(id,name);insert into connection_type values(3,'COMMENTARY'),(7,'SUPER_COMMENTARY'),(9,'REFERENCE');
    create table link(sourceLineId,targetLineId,connectionTypeId);
    insert into link values(1,10,3),(10,1,3),(2,10,3),(11,1,7),(1,12,9);
    create table default_commentator(bookId,commentatorBookId,position);insert into default_commentator values(1,11,1);""")
    db.executescript("""insert into book values(20,'שפתי כהן על שולחן ערוך יורה דעה'),(21,'טור, יורה דעה'),(22,'בראשית'),(23,'משנה תורה, הלכות שבת');
    insert into line values(201,20,1,'שפתי כהן על שולחן ערוך יורה דעה, קי, כג','טֶקְסְט בדיקה · ס״ק כ״ג'),(202,20,2,'שפתי כהן על שולחן ערוך יורה דעה, קי, כד','טקסט בדיקה · ס״ק כ״ד'),(300,21,1,'טור, יורה דעה קי','בדיקת הטור בַּסִּימָן המתאים');
    create table tocEntry(bookId,lineId,textId);create table tocText(id,text);
    insert into tocEntry values(1,1,1),(21,300,1),(2,4,2);
    insert into tocText values(1,'סימן קי'),(2,'דף כג:');
    insert into link values(2,201,3),(202,3,3);""")
    db.executescript("""insert into book values(30,'רש״י על בבא קמא'),(31,'בית יוסף על הטור');
    insert into line values(310,30,1,'רש״י על בבא קמא, כג:','בדיקת רש״י'),(311,31,1,'בית יוסף על הטור קי','בדיקת בית יוסף');
    insert into link values(310,4,3),(300,311,3);""")
    for lid,name in [(2,'Siftei Kohen'),(4,'Rashi'),(300,'Beit Yosef')]:
        db.execute('update line set content=content||? where id=?',(f'<i data-commentator="{name}" data-label="כג" data-order="23"></i>',lid))
    db.executescript("""insert into book values(32,'ב״ח, יורה דעה');
    insert into line values(312,32,1,'ב״ח, יורה דעה, קי, א','בדיקת בית חדש');""")
    if scenario:
        scenario.seed(db)
    db.commit()
    db.close()
    return path


def page(tmp):
    """The page exactly as the window shows it, written to index.html."""
    html = subprocess.run([engine_path(), "--page"], capture_output=True, check=True).stdout
    out = Path(tmp) / "index.html"
    out.write_bytes(html)
    return out


class Engine:
    """The program's engine, answering one request per line, with %APPDATA%
    pointing at the temporary folder."""

    def __init__(self, tmp):
        env = dict(os.environ, APPDATA=str(tmp))
        self.proc = subprocess.Popen(
            [engine_path(), "--ipc"], env=env, stdin=subprocess.PIPE,
            stdout=subprocess.PIPE, text=True, encoding="utf-8")

    def line(self, s):
        self.proc.stdin.write(s + "\n")
        self.proc.stdin.flush()
        return json.loads(self.proc.stdout.readline())

    def request(self, op, **params):
        return self.line(json.dumps(dict(op=op, **params), ensure_ascii=False))

    def close(self):
        self.proc.terminate()
        self.proc.wait()


def launch(p):
    """Chromium from $CHROMIUM when it is set, otherwise Playwright's own."""
    path = os.getenv("CHROMIUM") or None
    return p.chromium.launch(executable_path=path, args=["--no-sandbox"])
