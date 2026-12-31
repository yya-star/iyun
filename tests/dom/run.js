// Interface tests in a simulated page. Run after `cargo build`:
//   node tests/dom/run.js            all tests
//   node tests/dom/run.js menus      only tests whose name has "menus"
// Each test gets a fresh page and a fresh profile. A test fails on its own
// checks and on any error that the page throws while it runs.
"use strict";
const { open, profile, ownFolder } = require("./page");
const tests = [];
const test = (name, fn, options = {}) => tests.push({ name, fn, options });
const eq = (v, want, what) => ok(v === want, what + " (" + v + ", not " + want + ")");
const ok = (v, what) => {
  if (!v) throw new Error("expected: " + what);
};

// The page is one script made of many files. A second function of the same
// name silently takes the place of the first, so no name may come twice.
test("no two functions of the page have the same name", async (p) => {
  const seen = new Map(),
    twice = [];
  for (const s of p.$$("script")) {
    for (const m of s.textContent.matchAll(/^(?:async )?function\*? *([\w$]+)/gm)) {
      if (seen.has(m[1])) twice.push(m[1]);
      seen.set(m[1], true);
    }
  }
  ok(seen.size > 200, "the functions are found");
  ok(!twice.length, "names that come twice: " + twice.join(", "));
});

// The catalog of features (docs/catalog.md) names every command of the list
// of all commands and every setting, so that it can not fall behind the code.
test("the catalog names every command and every setting", async (p) => {
  const fs = require("fs"),
    path = require("path");
  const catalog = fs.readFileSync(path.join(__dirname, "..", "..", "docs", "catalog.md"), "utf8");
  await p.openRef("יוד קי ג-ה");
  const names = p.eval("actions().map(a=>a[0]).filter(n=>!/^(לשונית|ממשק|צבע|הגדרה|הפעלה|כיבוי): /.test(n))");
  const keys = p.eval("OPTIONS.map(o=>o.key)");
  const ids = p.eval("COMMANDS.map(c=>c.id)");
  const missing = [
    ...names.filter((n) => !catalog.includes("| " + n + " |")),
    ...[...keys, ...ids].filter((k) => !catalog.includes("`" + k + "`")),
  ];
  ok(!missing.length, "not in docs/catalog.md: " + missing.join(", "));
});

test("the page connects to the sample library", async (p) => {
  ok(p.$("#connect.on"), "the library button is lit");
  ok(!p.$("#home").hidden, "the home button is there");
});

test("a reference opens its lines", async (p) => {
  await p.openRef("יוד קי ג-ה");
  ok(p.$$("section p").length === 3, "three paragraphs, ג to ה");
  ok(p.$("article h2").textContent.includes("שולחן ערוך"), "the heading names the book");
  ok(!p.$("#reader").hidden, "the reader is shown");
});

test("F6 hides the vowels and brings them back", async (p) => {
  await p.openRef("יוד קי ג-ה");
  const has = () => /[\u05B0-\u05BC]/.test(p.$("section").textContent);
  ok(has(), "vowels at first");
  p.key("F6");
  await p.settle();
  ok(!has(), "no vowels after F6");
  p.key("F6");
  await p.settle();
  ok(has(), "vowels again after a second F6");
});

test("F9 hides the commentators' marks and brings them back", async (p) => {
  await p.openRef("יוד קי ג-ה");
  const marks = () => p.$$("section .cue").length;
  const before = marks();
  ok(before > 0, "marks at first");
  p.key("F9");
  await p.settle();
  ok(marks() === 0, "no marks after F9");
  p.key("F9");
  await p.settle();
  ok(marks() === before, "the same marks again");
});

test("a note is written and kept", async (p) => {
  await p.openRef("יוד קי ג-ה");
  p.key("m", { ctrlKey: true });
  await p.settle();
  const field = p.$(".noteForm .noteField");
  ok(field, "the note form is open");
  field.value = "הערה לבדיקה";
  field.dispatchEvent(new p.w.Event("input", { bubbles: true }));
  p.click(".noteForm .primary");
  await p.settle();
  const notes = p.eval("Object.values(prefs.notes).map(n=>n.text)");
  ok(notes.includes("הערה לבדיקה"), "the note is in the settings");
  ok(p.$("#note.marked"), "the pencil shows that there is a note");
});

const noteField = (p) => p.$(".noteForm .noteField");
const typeNote = (p, text) => {
  noteField(p).value = text;
  noteField(p).dispatchEvent(new p.w.Event("input", { bubbles: true }));
};
const noteButton = (p, label) => p.$$(".noteForm .row button").find((b) => b.textContent === label);

test("a note that was left with Escape is not saved over the note, and is not lost", async (p) => {
  await p.openRef("יוד קי ג-ה");
  p.key("m", { ctrlKey: true });
  await p.settle();
  typeNote(p, "ההערה כפי שנשמרה");
  p.click(".noteForm .primary");
  await p.settle();
  p.key("m", { ctrlKey: true });
  await p.settle();
  typeNote(p, "ההערה כפי שנשמרה ותוספת שנעזבה");
  p.eval("dialog.close()");
  await p.settle();
  p.eval("editNote(current().ids[1])");
  await p.settle();
  ok(noteField(p) && noteField(p).value === "", "the form of another note is open");
  const texts = p.eval("JSON.stringify(Object.values(prefs.notes).map(n=>n.text))");
  eq(texts, JSON.stringify(["ההערה כפי שנשמרה"]), "the saved note is as it was");
  const drafts = p.eval("JSON.stringify(Object.values(prefs.noteDrafts).map(d=>d.text))");
  eq(drafts, JSON.stringify(["ההערה כפי שנשמרה ותוספת שנעזבה"]), "what was written waits as a draft");
  p.eval("draft=null;dialog.close();allNotes()");
  await p.settle();
  ok(p.$(".noteDraft"), "and the list of notes shows the draft");
});

test("cancelling what was written, and saving an emptied note, ask first", async (p) => {
  await p.openRef("יוד קי ג-ה");
  let asked = 0,
    answer = false;
  p.w.confirm = () => (asked++, answer);
  p.key("m", { ctrlKey: true });
  await p.settle();
  typeNote(p, "חידוש ארוך שלא כדאי לאבד");
  p.click(noteButton(p, "ביטול"));
  await p.settle();
  eq(asked, 1, "cancel asked");
  ok(noteField(p) && noteField(p).value === "חידוש ארוך שלא כדאי לאבד", "the text is still there after a no");
  p.click(".noteForm .primary");
  await p.settle();
  p.key("m", { ctrlKey: true });
  await p.settle();
  typeNote(p, "");
  p.click(".noteForm .primary");
  await p.settle();
  eq(asked, 2, "saving an empty note asked");
  eq(p.eval("Object.keys(prefs.notes).length"), 1, "the note is still there after a no");
  answer = true;
  p.click(".noteForm .primary");
  await p.settle();
  eq(p.eval("Object.keys(prefs.notes).length"), 0, "and it is deleted after a yes");
});

test("a note being written when the window closes waits as a draft, with or without the writing page", async (p) => {
  await p.openRef("יוד קי ג-ה");
  p.eval("prefs.noteRoom=false");
  p.key("m", { ctrlKey: true });
  await p.settle();
  typeNote(p, "נכתב רגע לפני הסגירה");
  await p.eval("finishReading()");
  await p.settle();
  const drafts = p.eval("JSON.stringify(Object.values(prefs.noteDrafts).map(d=>d.text))");
  eq(drafts, JSON.stringify(["נכתב רגע לפני הסגירה"]), "the draft was kept");
  p.eval("draft=null;dialog.close()");
  p.key("m", { ctrlKey: true });
  await p.settle();
  eq(noteField(p).value, "נכתב רגע לפני הסגירה", "and it comes back with its note");
});

test("a draft that is cancelled while it is being kept does not come back", async (p) => {
  await p.openRef("יוד קי ג-ה");
  p.w.confirm = () => true;
  p.key("m", { ctrlKey: true });
  await p.settle();
  typeNote(p, "טיוטה שבוטלה");
  p.eval("keepDraft(draft)");
  p.click(noteButton(p, "ביטול"));
  await p.settle();
  eq(p.eval("Object.keys(prefs.noteDrafts || {}).length"), 0, "no draft is left");
});

test("a backup that is restored twice adds nothing the second time, and keeps the place of a note", async (p) => {
  await p.openRef("יוד קי ג-ה");
  const sep = "\n———\n";
  p.eval(`prefs.notes = { k: { q: "יוד קי ג", label: "מקום", text: "ג", bid: 1, lid: 1, snip: "שורת", words: "שורת בדיקה", first: "שורת", from: 0, to: 2 } }`);
  const backup = { iyun: 1, notes: { k: { q: "יוד קי ג", label: "מקום", text: "ב" + sep + "א" }, line: { q: "יוד קי ג", label: "שורה", text: "חדשה", bid: 1, lid: 2, snip: "שורת" } } };
  p.w.backup = backup;
  await p.eval("mergeBackup(backup)");
  await p.settle();
  eq(p.eval("prefs.notes.k.text"), ["ג", "ב", "א"].join(sep), "the texts are joined");
  await p.eval("mergeBackup(backup)");
  await p.settle();
  eq(p.eval("prefs.notes.k.text"), ["ג", "ב", "א"].join(sep), "a second restore adds nothing");
  eq(p.eval("JSON.stringify([prefs.notes.k.bid, prefs.notes.k.words, prefs.notes.k.from, prefs.notes.k.to])"), JSON.stringify([1, "שורת בדיקה", 0, 2]), "the note here keeps its words and its book");
  eq(p.eval("prefs.notes.line.bid"), 1, "a note on a line comes with its book");
});

test("a note goes to print as it was written: vowels and paragraphs", async (p) => {
  await p.openRef("יוד קי ג-ה");
  p.eval(`prefs.notes[current().label] = { q: current().q, label: current().label, text: "קֻשְׁיָא\\nתירוץ" }; prefs.marks = "plain"`);
  const texts = await p.eval(`pageItems(current(), { note: true, groups: [] }).then((r) => JSON.stringify(r.items.map((i) => i.text)))`);
  ok(JSON.parse(texts).includes("קֻשְׁיָא") && JSON.parse(texts).includes("תירוץ"), "two paragraphs with their vowels: " + texts);
});

test("writing a long note: place, count, a kept draft, the wide page", async (p) => {
  await p.openRef("יוד קי ג-ה");
  // In the pane first, and from it to the window.
  p.eval("prefs.noteWindow=false");
  p.key("m", { ctrlKey: true });
  await p.settle();
  const field = () => p.$(".noteForm .noteField"),
    tool = (label) => p.$$(".noteTools button").find((b) => b.textContent.includes(label)),
    typeIn = (text) => {
      field().value = text;
      field().dispatchEvent(new p.w.Event("input", { bubbles: true }));
    };
  ok(p.$(".noteTools"), "the writing tools are there");
  typeIn("קשה לי בדברי המחבר ");
  field().setSelectionRange(field().value.length, field().value.length);
  p.click(tool("מראה מקום"));
  const label = p.eval("current().label");
  ok(field().value === "קשה לי בדברי המחבר (" + label + ") ", "the place is put in: " + field().value);
  ok(/^\d+ מילים$/.test(p.$(".noteCount").textContent), "the words are counted: " + p.$(".noteCount").textContent);
  await p.wait(1800);
  await p.settle();
  const kept = p.eval("JSON.stringify(Object.values(prefs.noteDrafts).map(d=>d.text))");
  ok(kept === JSON.stringify([field().value]), "the draft is kept while writing: " + kept);
  ok(p.$(".noteState").textContent.includes("נשמרה"), "and it says so");
  const text = field().value;
  p.eval("draft=null;dialog.open&&dialog.close()");
  p.key("m", { ctrlKey: true });
  await p.settle();
  ok(field().value === text, "the draft comes back with its note");
  ok(p.$(".noteState").textContent.includes("חזרה"), "and it says that it came back");
  p.click(tool("כתיבה רחבה"));
  await p.settle();
  ok(p.$("dialog.writing .noteForm.wide .noteField"), "the wide page is open");
  ok(field().value === text, "with the same text");
  typeIn(text + "\nותירוץ.");
  p.click(".noteForm .primary");
  await p.settle();
  ok(p.eval("Object.values(prefs.notes).some(n=>n.text.endsWith('ותירוץ.'))"), "the note is saved");
  ok(p.eval("Object.keys(prefs.noteDrafts).length") === 0, "and its draft is gone");
  ok(!p.eval("dialog.classList.contains('writing')"), "the wide page is closed");
  p.eval("prefs.noteRoom=false");
  p.key("m", { ctrlKey: true });
  await p.settle();
  ok(field() && !p.$(".noteTools"), "without the setting the note is as before");
});

test("a note opens in the window for writing, and its look is kept beside its plain text", async (p) => {
  await p.openRef("יוד קי ג-ה");
  p.key("m", { ctrlKey: true });
  await p.settle();
  ok(p.$("dialog.writing .noteForm.wide .noteField"), "the window is open at once");
  ok(p.$(".richTools"), "with the buttons of the look");
  noteField(p).innerHTML = "<div>פתיחה <b>מודגשת</b></div><ol><li>ראשון</li><li><u>שני</u></li></ol>";
  noteField(p).dispatchEvent(new p.w.Event("input", { bubbles: true }));
  p.click(".noteForm .primary");
  await p.settle();
  const n = () => JSON.parse(p.eval("JSON.stringify(prefs.notes[current().label])"));
  eq(n().text, "פתיחה מודגשת\nא. ראשון\nב. שני", "the text has the letters in it");
  eq(JSON.stringify(n().rich), JSON.stringify([{ r: [["פתיחה ", ""], ["מודגשת", "b"]] }, { r: [["ראשון", ""]], t: "a", d: 0 }, { r: [["שני", "u"]], t: "a", d: 0 }]), "and the look is beside it");
  p.key("m", { ctrlKey: true });
  await p.settle();
  ok(noteField(p).querySelector("b") && noteField(p).querySelectorAll("ol > li").length === 2, "it comes back with its look");
  ok(!p.eval("dirty()"), "and opening it changes nothing");
  // Only the look is changed: it is a change, and it is saved.
  noteField(p).querySelector("b").replaceWith("מודגשת");
  noteField(p).dispatchEvent(new p.w.Event("input", { bubbles: true }));
  ok(p.eval("dirty()"), "a change of the look is a change");
  p.click(".noteForm .primary");
  await p.settle();
  ok(!n().rich[0].r.some((r) => r[1]) && n().rich.length === 3, "saved without the bold");
  // To print, with the letters.
  const items = JSON.parse(await p.eval("pageItems(current(),{note:true,groups:[]}).then(r=>JSON.stringify(r.items))"));
  ok(items.some((i) => i.list?.mark === "ב." && i.runs[0][1] === "u"), "the lists go to print and to Word");
  // Words that were changed elsewhere are shown as they are, without the look.
  p.eval("prefs.notes[current().label].text='אחר'");
  eq(p.eval("richOf(prefs.notes[current().label])"), null, "a look of other words is not used");
});

test("a backup brings the look of its notes, and only what is known", async (p) => {
  await p.openRef("יוד קי ג-ה");
  const base = { q: "יוד קי ג", label: "מקום" };
  p.eval("prefs.notes={k:{q:'יוד קי ג',label:'מקום',text:'רגיל'}}");
  p.w.backup = { iyun: 1, notes: {
    k: { ...base, text: "א. בדיקה", rich: [{ r: [["בדיקה", "b"]], t: "a", d: 0 }] },
    x: { ...base, text: "מילה", rich: [{ r: [["מילה", "b"]], t: "evil", on: 1 }] },
    y: { ...base, text: "מילה", rich: "<img src=x>" },
  } };
  await p.eval("mergeBackup(backup)");
  await p.settle();
  const n = JSON.parse(p.eval("JSON.stringify(prefs.notes)"));
  eq(n.k.text, "רגיל\n———\nא. בדיקה", "the texts are joined");
  ok(p.eval("richOf(prefs.notes.k)?.[2].t") === "a", "with the look of the one that has it");
  eq(JSON.stringify(n.x.rich), JSON.stringify([{ r: [["מילה", "b"]] }]), "nothing else comes in");
  ok(!("rich" in n.y), "and what is not lines is left out");
});

test("restoring a backup keeps the look of joined notes, and brings back one that was lost", async (p) => {
  await p.openRef("יוד קי ג-ה");
  const base = { q: "יוד קי ג", label: "מקום" },
    bold = (s) => [{ r: [[s, "b"]] }],
    restore = async (n) => {
      p.w.backup = { iyun: 1, notes: { k: { ...base, ...n } } };
      await p.eval("mergeBackup(backup)");
      await p.settle();
    },
    set = (n) => p.eval("prefs.notes={k:" + JSON.stringify({ ...base, ...n }) + "}"),
    looks = () => JSON.parse(p.eval("JSON.stringify((richOf(prefs.notes.k)||[]).map(x=>x.r.map(r=>r[1]).join()))"));
  // An empty line at the end, as after a list.
  set({ text: "כאן", rich: [...bold("כאן"), { r: [] }] });
  await restore({ text: "שם", rich: bold("שם") });
  eq(JSON.stringify(looks()), JSON.stringify(["b", "", "b"]), "both keep their look");
  // An empty item at the end of a list.
  set({ text: "א. כאן\nב.", rich: [{ ...bold("כאן")[0], t: "a", d: 0 }, { r: [], t: "a", d: 0 }] });
  await restore({ text: "שם", rich: bold("שם") });
  eq(JSON.stringify(looks()), JSON.stringify(["b", "", "", "b"]), "also after an empty item");
  set({ text: "כאן", rich: [...bold("כאן"), { r: [] }] });
  await restore({ text: "שם", rich: bold("שם") });
  // That note, already joined, comes to another one.
  const joined = JSON.parse(p.eval("JSON.stringify(prefs.notes.k)"));
  set({ text: "אחר" });
  await restore(joined);
  eq(JSON.stringify(looks()), JSON.stringify(["", "", "b", "", "b"]), "each part comes with its own");
  set({ text: "כאן" });
  await restore({ text: "כאן", rich: bold("כאן") });
  eq(JSON.stringify(looks()), JSON.stringify(["b"]), "the same words get back their look");
});

test("a note brings only the opening words, and finds the sources named in it", async (p) => {
  await p.openRef("יוד קי ג-ה");
  p.eval(`write({ key: "test", base: { label: "בדיקה", q: current().q, words: "אחת שתיים שלוש ארבע חמש שש שבע" }, text: "" })`);
  await p.settle();
  const field = () => p.$(".noteForm .noteField"),
    tool = (label) => p.$$(".noteTools button").find((b) => b.textContent.includes(label));
  ok(p.$(".noteForm .noteWords").textContent === "אחת שתיים שלוש ארבע חמש וכו'", "the form shows the opening words: " + p.$(".noteForm .noteWords").textContent);
  p.click(tool("ציטוט"));
  ok(field().value === "״אחת שתיים שלוש ארבע חמש וכו'״ ", "the quote is the opening words: " + field().value);
  field().value += 'וקשה (שו"ע יו"ד קי ג) ועוד (סתם דברים) ';
  field().setSelectionRange(field().value.length, field().value.length);
  field().dispatchEvent(new p.w.Event("input", { bubbles: true }));
  await p.wait(900);
  await p.settle();
  const chips = p.$$(".noteRefs .noteRef");
  ok(chips.length === 1, "one source is found, the other words are not: " + chips.map((c) => c.textContent));
  ok(chips[0].textContent.includes("סימן ק״י"), "by its name: " + chips[0].textContent);
  const before = field().value;
  p.click([...chips[0].querySelectorAll("button")].find((b) => b.textContent === "ציטוט"));
  await p.settle();
  const added = field().value.slice(before.length);
  ok(/^״שורת .*״ $/.test(added), "its opening words are quoted: " + added);
  const tabs = p.$$(".tab").length;
  p.eval("draft=null;dialog.open&&dialog.close()");
  p.eval(`refChip({ q: 'שו"ע יו"ד קי ג', label: "" }, () => {}).querySelector("button").click()`);
  await p.settle();
  ok(p.$$(".tab").length === tabs + 1, "and it opens in a new tab");
});
test("the export of the notes: opening words, letters, and the choice kept", async (p) => {
  const places = JSON.stringify([
    { n: { words: "(א) אחת שתיים שלוש ארבע חמש שש", text: "הערה ראשונה" }, book: "ספר", part: "סימן א", sub: "" },
    { n: { words: "", text: "הערה שנייה" }, book: "ספר", part: "סימן א", sub: "" },
    { n: { words: "מילה", text: "בספר אחר" }, book: "ספר אחר", part: "", sub: "" },
  ]);
  const leads = (...a) => p.eval(`JSON.stringify(noteItems(${places}, ${a.map((x) => JSON.stringify(x)).join(",")}).filter(i=>i.style==="").map(i=>i.lead))`);
  ok(leads(false, "opening", false) === JSON.stringify(["אחת שתיים שלוש ארבע חמש וכו'.", "", "מילה."]), "opening words: " + leads(false, "opening", false));
  ok(leads(false, "all", false) === JSON.stringify(["אחת שתיים שלוש ארבע חמש שש.", "", "מילה."]), "all the words: " + leads(false, "all", false));
  ok(leads(false, "opening", true) === JSON.stringify(["א. אחת שתיים שלוש ארבע חמש וכו'.", "ב.", "א. מילה."]), "letters, from א in each book: " + leads(false, "opening", true));
  ok(leads(false, "none", false) === JSON.stringify(["", "", ""]), "nothing from the source");
  await p.openRef("יוד קי ג-ה");
  p.eval(`prefs.notes={x:{label:current().label,q:current().q,book:current().book,text:"הערה",words:"אחת שתיים שלוש ארבע חמש שש"}};exportForm()`);
  await p.settle();
  ok(p.$("#panel select.exportLead").value === "opening", "the export brings the opening words at first");
  ok(p.$("#panel .paper").textContent.includes("וכו'"), "and shows them: " + p.$("#panel .paper").textContent);
  const numbers = p.$("#panel input.exportNumbers");
  numbers.checked = true;
  numbers.dispatchEvent(new p.w.Event("change"));
  await p.settle();
  ok(p.eval("prefs.noteNumbers") === true && p.$("#panel .paper b").textContent.startsWith("א."), "the letters are shown and kept");
});
test("the white page for writing has a setting", async (p) => {
  ok(p.eval("document.body.classList.contains('notePaper')"), "on at first");
  p.eval("setOption(OPTIONS.find(o=>o.key==='notePaper'),false)");
  ok(!p.eval("document.body.classList.contains('notePaper')"), "and off by the setting");
});

test("the status line: off at first, put away by its button, parts also from Ctrl+K", async (p) => {
  await p.openRef("יוד קי ג-ה");
  ok(p.$("#status").hidden, "no status line at first");
  p.eval("setOption(OPTIONS.find(o=>o.key==='status'),true)");
  await p.settle();
  ok(!p.$("#status").hidden, "the setting shows it");
  p.click("#statusOff");
  await p.settle();
  ok(p.$("#status").hidden && p.eval("prefs.status") === false, "its button puts it away");
  ok(p.eval("runCommand('goToPart')"), "going to a part runs without the status line");
  await p.settle();
  const parts = p.$$("#panel button");
  ok(p.eval("dialog.open") && parts.length >= 2, "the parts are listed: " + parts.length);
  p.click(parts[1]);
  ok(!p.eval("dialog.open"), "a press goes there and closes the list");
});
test("lines with a commentary are marked only by the setting", async (p) => {
  ok(!p.eval("document.body.classList.contains('linkMarks')"), "off at first");
  p.eval("setOption(OPTIONS.find(o=>o.key==='linkMarks'),true)");
  ok(p.eval("document.body.classList.contains('linkMarks')"), "on by the setting");
});
test("commentators with nothing on the line go to the end, or are hidden", async (p) => {
  await p.openRef("יוד קי ג-ה");
  p.key("F7");
  await p.settle();
  // A line where some commentator has nothing.
  const at = p.eval(`(()=>{const v=current();for(let i=0;i<v.ids.length;i++){const c=v.groups.map(g=>g.entries.filter(e=>e.src.includes(v.ids[i])).length);if(c.some(n=>n)&&c.some(n=>!n))return i}return -1})()`);
  ok(at >= 0, "the sample has such a line");
  p.eval(`current().line=${at};current().which="all";drawPane(current())`);
  await p.settle();
  const tabs = () => p.$$("#commentTabs button").filter((b) => b.textContent !== "הכול").map((b) => b.textContent);
  const counts = tabs().map((t) => Number(t.split(" · ").pop()));
  ok(counts.includes(0), "one has nothing: " + tabs());
  ok(counts.indexOf(0) > counts.findLastIndex((n) => n > 0), "and it stands after the others: " + tabs());
  ok(p.$("#commentTabs button.emptyHere"), "looking fainter");
  p.eval("setOption(OPTIONS.find(o=>o.key==='emptyComments'),'hide')");
  await p.settle();
  ok(!tabs().some((t) => t.endsWith(" · 0")), "hidden by the setting: " + tabs());
  p.eval("setOption(OPTIONS.find(o=>o.key==='emptyComments'),'keep')");
  await p.settle();
  ok(tabs().some((t) => t.endsWith(" · 0")), "and in its place by the other choice");
});
test("a commentator opens as the text itself, in a new tab", async (p) => {
  await p.openRef("יוד קי ג-ה");
  p.key("F7");
  await p.settle();
  const b = p.$("#glosses .openAsMain");
  ok(b, "each commentator has the button");
  const tabs = p.$$(".tab").length,
    title = b.closest(".readingBook").querySelector("h4").textContent;
  p.click(b);
  await p.settle();
  ok(p.$$(".tab").length === tabs + 1, "a new tab");
  ok(p.eval("current().label").startsWith(title.split(" ")[0]), "with the commentator: " + p.eval("current().label") + " / " + title);
});
test("the copy button stands beside the book in the heading of a commentator", async (p) => {
  await p.openRef("יוד קי ג-ה");
  p.eval("window.copied=[];copyText=(t,l)=>copied.push(t)");
  const set = async (on) => { p.eval("setOption(OPTIONS.find(o=>o.key==='headCopy')," + on + ")"); await p.settle(); };
  p.key("F7");
  await p.settle();
  p.eval("current().which='all';drawGlosses(current())");
  await p.settle();
  const books = () => p.$$("#glosses .readingBook"),
    own = (b) => b.querySelectorAll(".gloss .row button").length;
  ok(books().length > 1, "several commentators");
  for (const b of books()) {
    const copy = b.querySelector(".readingHead .headCopy"),
      cards = [...b.querySelectorAll(".gloss")];
    ok(copy?.nextElementSibling?.classList.contains("openAsMain"), "beside the book");
    p.eval("copied.length=0");
    p.click(copy);
    const got = p.eval("copied[0]");
    ok(cards.every((c) => got.includes(c.querySelector(".row").title)), "with the place of each comment");
    ok(got.split("\n\n").length === cards.length, "all that is shown: " + cards.length);
    ok(own(b) === (cards.length > 1 ? cards.length : 0), "one of several can still be copied alone");
  }
  await set(false);
  ok(!p.$(".headCopy") && books().every((b) => own(b) === b.querySelectorAll(".gloss").length), "off: by each comment, as before");
  await set(true);
  p.eval("layout(current()).below=[selected(current())[0].title];drawGlosses(current())");
  await p.settle();
  ok(p.$("#belowSource .belowGroup .headCopy + .openAsMain"), "also under the source");
});
test("the button of the left strip writes a note on the line being read", async (p) => {
  await p.openRef("יוד קי ג-ה");
  ok(p.$("#railL #railNote"), "the button stands in the left strip");
  p.click("#railNote");
  await p.settle();
  ok(p.$(".noteForm .noteField"), "the note opens");
  ok(p.eval("draft.base.lid") === p.eval("current().ids[0]"), "on the line at the top: " + p.eval("draft.base.label"));
  p.eval("draft=null;dialog.open&&dialog.close();current().line=1");
  ok(p.eval("runCommand('noteOnPart')"), "also as a command, for the bars");
  await p.settle();
  ok(p.eval("draft.base.lid") === p.eval("current().ids[1]"), "on the line chosen");
  p.eval("draft=null;dialog.open&&dialog.close()");
  p.eval("prefs.tools.push('rail-note');apply()");
  ok(p.$("#railNote").classList.contains("off"), "and it can be put away");
});
test("all the settings open from the foot of the right strip", async (p) => {
  await p.openRef("יוד קי ג-ה");
  p.eval("prefs.rails=true;restoreSides()");
  ok(p.$("#railR").lastElementChild.id === "railSettings", "the last button of the right strip");
  p.click("#railSettings");
  await p.settle();
  ok(p.eval("dialog.open") && p.$("#panel .opt"), "the settings open");
  p.eval("settings('tools')");
  const row = p.$('.barRow[data-item="settings"] input');
  row.checked = false;
  row.dispatchEvent(new p.w.Event("change", { bubbles: true }));
  ok(p.$("#railSettings").classList.contains("off"), "and it can be put away");
  p.eval("dialog.close()");
});
test("the right button opens a menu for the words and their line", async (p) => {
  await p.openRef("יוד קי ג-ה");
  const line = p.$$("section p")[1],
    choose = () => p.eval("(p=>{const s=getSelection();s.removeAllRanges();const r=document.createRange();r.selectNodeContents(p);s.addRange(r)})(document.querySelectorAll('section p')[1])"),
    items = () => p.$$("#menu button").map((b) => b.textContent);
  choose();
  line.dispatchEvent(new p.w.MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: 50, clientY: 50 }));
  ok(!p.$("#menu").hidden, "a menu opens");
  for (const want of ["העתקה עם מראה מקום", "חיפוש המילים", "הערה על המילים", "מפרשים על השורה", "הערה על השורה", "פתיחת השורה בלשונית"])
    ok(items().some((t) => t.startsWith(want)), "with " + want + ": " + items());
  p.click(p.$$("#menu button").find((b) => b.textContent.startsWith("מפרשים על השורה")));
  await p.settle();
  ok(p.eval("current().expanded") && p.eval("current().line") === 1, "the commentaries on that line");
  choose();
  p.eval("showActs()");
  p.click("#actsMore");
  ok(items().some((t) => t.startsWith("הערה על השורה")), "the bar of words has them under ״עוד״");
  p.eval("hideMenu();hideActs()");
  p.eval("setOption(OPTIONS.find(o=>o.key==='rightMenu'),false);acts.replaceChildren()");
  choose();
  line.dispatchEvent(new p.w.MouseEvent("contextmenu", { bubbles: true, cancelable: true }));
  ok(p.$("#menu").hidden && p.$("#acts .ink") && !p.$("#actsMore"), "without the setting the bar of words, as before");
});

test("a second reference opens in a new tab with Ctrl+Enter", async (p) => {
  await p.openRef("יוד קי ג-ה");
  p.type("#q", "בק כג:");
  await p.wait(30);
  p.$("#q").dispatchEvent(new p.w.KeyboardEvent("keydown", { key: "Enter", code: "Enter", ctrlKey: true, bubbles: true, cancelable: true }));
  await p.settle();
  ok(p.$$(".tab").length === 2, "two tabs");
  ok(p.$("article h2").textContent.includes("בבא קמא"), "the new tab shows the Gemara");
});

const twoTabs = async (p) => {
  await p.openRef("יוד קי ג-ה");
  p.eval('openRef("בק כג:", true)');
  await p.settle();
  eq(p.eval("tabs.length"), 2, "two tabs are open");
};

test("a pinned tab stays pinned when it moves to the source beside it", async (p) => {
  await p.openRef("יוד קי ג-ה");
  p.eval("pinTab(0)");
  // The sample library has the whole siman, not the seif after these.
  const beside = p.eval("current().parent");
  ok(beside, "the sample source has a source beside it");
  const before = p.eval("current().label");
  p.eval("openRef(" + JSON.stringify(beside) + ")");
  await p.settle();
  ok(p.eval("current().label") !== before, "the tab moved");
  eq(p.eval("tabs.length"), 1, "in the same tab");
  ok(p.eval("tabs[0].pinned === true"), "and it is still pinned");
});

test("a pinned tab whose source does not open stays, and no other tab is pinned for it", async (p) => {
  p.eval('bringPinned([{ label: "ספר שאיננו", q: "ספר שאיננו במאגר כלל א" }])');
  p.eval('openRef("בק כג:", true)');
  await p.settle();
  eq(p.eval("tabs.length"), 2, "the pinned one and another");
  p.eval("show(0)");
  await p.settle();
  eq(p.eval("tabs.length"), 2, "both tabs are still there");
  ok(p.eval("tabs[0].pinned && !!tabs[0].stub"), "the pinned one waits as it was");
  ok(p.eval("!tabs[1].pinned"), "the other tab was not pinned");
});

test("typing while the tabs of last time come back does not lose one of them", async (p) => {
  await twoTabs(p);
  p.eval("window.kept = { tabs: openTabs(), at: 0 }; window.back = openSet(window.kept)");
  // The reader starts to type at once, as the field invites.
  p.type("#q", "ב");
  await p.wait(5);
  p.type("#q", "בר");
  await p.eval("window.back");
  await p.settle();
  eq(p.eval("tabs.length"), 2, "both tabs came back");
});

test("stepping past the end and leaving the tab does not choose a line in another tab", async (p) => {
  await twoTabs(p);
  p.eval("show(0)");
  await p.settle();
  ok(p.eval("!!current().next"), "the source has a next one");
  p.eval("chooseLine(current(), current().ids.length - 1)");
  await p.settle();
  p.eval("document.activeElement?.blur?.()");
  p.key("ArrowDown");
  p.key("ArrowDown");
  p.eval("show(1)");
  await p.settle();
  ok(p.eval("tabs[1].data.line == null"), "no line was chosen in the tab that was entered");
});

test("the word search without an index says what is missing", async (p) => {
  p.key("f", { ctrlKey: true, shiftKey: true });
  await p.settle();
  const field = p.$("#searchField");
  ok(field, "the search is open");
  p.click('[data-mode="words"]');
  field.value = "בדיקה";
  field.form.dispatchEvent(new p.w.Event("submit", { bubbles: true, cancelable: true }));
  await p.settle();
  const text = (p.$("dialog[open]") || p.d.body).textContent;
  ok(text.includes("אינדקס"), "the search says that the index is missing");
});

// Without the index of Otzaria the user's own books are still searched, and
// the list says that only they were. The setting brings back the old way.
async function searchWords(p, q) {
  p.key("f", { ctrlKey: true, shiftKey: true });
  await p.settle();
  p.click('[data-mode="words"]');
  const field = p.$("#searchField");
  field.value = q;
  field.form.dispatchEvent(new p.w.Event("submit", { bubbles: true, cancelable: true }));
  await p.settle();
  return p.$("dialog[open]") || p.d.body;
}
test("own books are searched without an index", async (p) => {
  const box = await searchWords(p, "הנאה");
  ok(box.querySelector(".ownOnly"), "the list says that only the own books were searched");
  const results = [...box.querySelectorAll(".entry")].map((e) => e.textContent);
  ok(results.some((t) => t.includes("שיעורים")), "the line of the own book is found: " + results);
}, { files: { "שיעורים.txt": "# פתיחה\nדין הנאה מאיסורין\nשורה אחרת" } });
test("the setting turns the search without an index off", async (p) => {
  p.eval("prefs.ownSearch=false");
  const box = await searchWords(p, "הנאה");
  ok(!box.querySelector(".ownOnly"), "no list of own books");
  ok(box.textContent.includes("אינדקס"), "the index is asked for, as before");
}, { files: { "שיעורים.txt": "# פתיחה\nדין הנאה מאיסורין" } });

// The search stands in the side pane, in a window or in the middle, and only
// one of them is open at a time.
test("the tabs stand where the reader wants them, and are pinned by their own pin", async (p) => {
  p.eval("prefs.rails=true;innerWidth=1300;chooseShell('classic');placeSides()");
  await p.openRef("יוד קי ג-ה");
  await p.eval("openRef('בק כג:',true)");
  await p.settle();
  const set = async (v) => { p.eval(`setOption(OPTIONS.find(o=>o.key==='tabsAt'),'${v}')`); await p.settle(); };
  const at = () => p.d.body.dataset.tabs;
  eq(at(), "bottom", "as the classic dress has them");
  await set("top");
  eq(at(), "top", "over the text");
  await set("side");
  const rows = () => p.$$(".sideTabs .tab");
  eq(rows().length, 2, "a list at the side");
  p.click(rows()[0].querySelector("button"));
  await p.settle();
  ok(p.eval("active") === 0 && rows()[0].classList.contains("active"), "a press opens the tab");
  p.click(rows()[1].querySelector(".pinTab"));
  await p.settle();
  ok(p.eval("tabs[0].pinned") && rows()[0].classList.contains("pinned"), "the pin holds it, first in the list");
  p.click(rows()[0].querySelector("button:last-child"));
  await p.settle();
  ok(!p.eval("tabs.some(t=>t.pinned)"), "and lets it go");
  p.click('#railR [data-view="tabs"]');
  await p.settle();
  ok(!rows().length || p.$("#dock").hidden, "the button closes the list");
  p.eval("innerWidth=600;placeSides()");
  eq(at(), "bottom", "without the strips, in the usual place");
  p.eval("innerWidth=1300;placeSides()");
  await set("auto");
  eq(p.$$("#tabs .tab").length, 2, "the row is whole");
});
test("the search opens in each of its places, and closes there", async (p) => {
  await p.openRef("יוד קי");
  const label = p.eval("current().label");
  const press = async () => {
    p.key("f", { ctrlKey: true, shiftKey: true });
    await p.settle();
  };
  const where = () => {
    const at = p.$("#searchField");
    return !at ? "" : at.closest("#searchPage") ? "main" : at.closest("dialog") ? "dialog" : at.closest(".sidePane") ? "side" : "?";
  };
  p.eval("prefs.rails=true;innerWidth=1300;placeSides()");
  await press();
  eq(where(), "side", "as before: the side pane");
  for (const to of ["main", "dialog", "main", "side"]) {
    const c = p.$("select.searchPlace");
    c.value = to;
    c.dispatchEvent(new p.w.Event("change", { bubbles: true }));
    await p.settle();
    eq(where(), to, "the choice inside the search moves it");
    eq(p.$$("#searchField").length, 1, "one search at a time: " + to);
    eq(!!p.$("dialog[open]"), to === "dialog", "the window: " + to);
    eq(p.eval("searchPageOpen()"), to === "main", "the middle: " + to);
  }
  p.eval("prefs.searchPlace='main';leaveSearch()");
  await p.settle();
  ok(!p.eval("viewing('search')"), "the old place closes");
  await press();
  p.key("Escape");
  await p.settle();
  ok(!p.eval("searchPageOpen()"), "Esc brings the source back");
  ok(!p.$("#reader").hidden && p.eval("current().label") === label, "the same source");
});
test("a result of the search in the middle opens the source, and the list comes back", async (p) => {
  p.eval("prefs.searchPlace='main'");
  await searchWords(p, "הנאה");
  ok(p.eval("searchPageOpen()"), "the search is in the middle");
  p.$("#searchPage .entry.result").click();
  await p.settle();
  ok(!p.eval("searchPageOpen()"), "the page of the search gives way");
  ok(p.eval("current().book").includes("שיעורים"), "the source of the result is open");
  p.eval("openSearch()");
  await p.settle();
  ok(p.$("#searchPage .entry.result"), "the results are still there");
}, { files: { "שיעורים.txt": "# פתיחה\nדין הנאה מאיסורין\nשורה אחרת" } });
test("the results stand in the place of the commentaries, and the words at the side", async (p) => {
  await p.openRef("יוד קי ג-ה");
  p.eval("prefs.rails=true;innerWidth=1300;prefs.searchPlace='pane';current().expanded||togglePane()");
  await p.settle();
  await searchWords(p, "הנאה");
  const shown = () => !p.$("#foundPane").hidden && p.d.body.classList.contains("foundOpen");
  ok(p.$("#searchField").closest(".sidePane"), "the words are typed at the side");
  ok(shown() && p.$("#foundPane .entry.result"), "the results are beside the source");
  ok(!p.$(".sidePane .entry.result"), "and not under the words");
  p.$("#foundPane .entry.result").click();
  await p.settle();
  ok(p.eval("current().book").includes("שיעורים"), "the source of the result is open");
  ok(shown() && p.$("#foundPane .entry.result"), "the list stays");
  p.eval("closeSide(sideOf('search'))");
  await p.settle();
  ok(shown(), "also when the side pane is closed");
  await p.openRef("יוד קי ג-ה");
  p.key("F7");
  await p.settle();
  ok(!shown() && !p.$("#commentPane").hidden, "F7 brings the commentaries back");
  p.eval("openSearch()");
  await p.settle();
  ok(shown(), "the search shows the results again");
  p.eval("innerWidth=800;placeSides()");
  ok(!shown(), "no place for them in a narrow window");
  p.eval("innerWidth=1300;prefs.searchPlace='side';leaveSearch();openSearch()");
  await p.settle();
  ok(!shown() && p.$(".sidePane .entry.result"), "at the side again");
}, { files: { "שיעורים.txt": "# פתיחה\nדין הנאה מאיסורין\nשורה אחרת" } });
test("the search is limited to the books that were chosen", async (p) => {
  const names = (box) => [...box.querySelectorAll(".entry.result small:first-child")].map((e) => e.textContent).join("|");
  let box = await searchWords(p, "הנאה");
  ok(/ראשון/.test(names(box)) && /שני/.test(names(box)), "first in all the books: " + names(box));
  p.click('[data-key="choose"]');
  await p.settle();
  const field = p.$('.scopePicker > input');
  field.value = "ספר שני";
  field.dispatchEvent(new p.w.Event("input", { bubbles: true }));
  await p.settle();
  p.$('.scopeBook input').click();
  await p.settle();
  ok(p.$(".chosenRow label").textContent.includes("ספר שני"), "the line above names the choice at once");
  [...p.$$(".scopePicker button")].at(-1).click();
  await p.settle();
  ok(!/ראשון/.test(names(box)) && /שני/.test(names(box)), "only the chosen book: " + names(box));
  p.$('[data-key="chosen"]').click();
  await p.settle();
  ok(/ראשון/.test(names(box)), "without the tick again in all of them");
  // The choice is kept, by name, and what is not in the library is said.
  p.eval("prefs.searchIn=[...prefs.searchIn,{id:987654,title:'ספר שאיננו'}];chosenSettled=null");
  await p.eval("settleChosen()");
  eq(p.eval("prefs.searchIn.map(x=>!!x.gone).join()"), "false,true", "a book that is gone is known as such");
  eq(p.eval("chosenScope().books.length"), 1, "and is not searched");
}, { files: { "ספר ראשון.txt": "# פתיחה\nדין הנאה מאיסורין", "ספר שני.txt": "# פתיחה\nעוד בדין הנאה" } });
test("a chosen category takes in the books under it", async (p) => {
  // The sample library has no categories, so they are answered here.
  p.eval(`{ const real = call; call = async (op, more) => op !== "browse" ? real(op, more) :
    more.cat === 1 ? { cats: [[2, "נשים"]], books: [[11, "ברכות"], [12, "שבת"]] } : { cats: [[1, "תלמוד"]], books: [] }; }`);
  p.eval("openSearch()");
  await p.settle();
  p.click('[data-key="choose"]');
  await p.settle();
  const d = p.$(".scopeTree details"),
    box = d.querySelector("summary > input");
  box.click();
  await p.settle();
  eq(p.eval("prefs.searchIn[0].cat"), true, "the category is kept as one");
  d.open = true;
  await d.load();
  await p.settle();
  const under = [...d.querySelectorAll("input")].slice(1);
  ok(under.length && under.every((c) => c.checked && c.disabled), "what is under it shows as chosen");
  box.click();
  await p.settle();
  ok(under.every((c) => !c.checked && !c.disabled), "and is free again without it");
}, { files: { "ספר ראשון.txt": "# פתיחה\nדין הנאה מאיסורין" } });

// A PDF file with text is searched, and a line found in it is named by its
// page. A scanned file is counted as having no text, and noted in the tree.
const pdfs = { "mixed.pdf": { copy: "tests/data/pdf/mixed.pdf" }, "scanned.pdf": { copy: "tests/data/pdf/scanned.pdf" } };
test("PDF files are searched by page", async (p) => {
  const box = await searchWords(p, "בדף");
  const results = [...box.querySelectorAll(".entry")].map((e) => e.textContent);
  ok(results.length === 1 && results[0].includes("עמוד 3"), "one line, on page 3: " + results);
  ok(box.textContent.includes("1 קובצי PDF סרוקים"), "the scanned file is counted");
  p.eval("dialog.open&&dialog.close()");
  // The tree as it lists books by name.
  const r = await p.eval("call('titles',{q:'scanned'})");
  const scanned = (r.books || []).find((b) => b[1] === "scanned");
  ok(scanned, "the scanned file is found by its name");
  const branch = p.eval("bookBranch")(scanned[0], scanned[1], scanned[2]);
  ok(branch.querySelector(".bookNote")?.textContent === "ללא טקסט", "the tree notes the scanned file");
}, { files: pdfs });
// A damaged file that would bring down whoever reads it is read in another
// run of the program, so the search goes on and finds the other files.
test("a damaged PDF file does not stop the search", async (p) => {
  const box = await searchWords(p, "בדף");
  const results = [...box.querySelectorAll(".entry")].map((e) => e.textContent);
  ok(results.length === 1 && results[0].includes("עמוד 3"), "the good file is still found: " + results);
  ok(!p.proc.exitCode && p.proc.exitCode !== 0, "the program is still running");
}, { files: { ...pdfs, "loop.pdf": { copy: "tests/data/pdf/cycle_xobject.pdf" }, "parent.pdf": { copy: "tests/data/pdf/cycle_parent.pdf" } } });
test("the setting turns the reading of PDF files off", async (p) => {
  p.eval("prefs.pdfText=false;save()");
  await p.settle();
  const box = await searchWords(p, "בדף");
  ok(!box.querySelectorAll(".entry").length, "nothing is found in PDF files");
}, { files: pdfs });

// Each day the notes are kept as they were before the first change of that
// day. The list shows what each backup holds, and bringing one back joins it
// to the notes that are here.
test("daily backups of the notes are listed and restored", async (p) => {
  await p.openRef("יוד קי ג-ה");
  const write = async (text) => {
    p.eval("dialog.open&&dialog.close()");
    p.key("m", { ctrlKey: true });
    await p.settle();
    const field = p.$(".noteForm .noteField");
    field.value = text;
    field.dispatchEvent(new p.w.Event("input", { bubbles: true }));
    p.click(".noteForm .primary");
    await p.settle();
  };
  p.eval("localDay=()=>'2026-01-01'");
  await write("הערה של אתמול");
  p.eval("localDay=()=>'2026-01-02'");
  await write("הערה של היום");
  ok(p.eval("Object.values(prefs.notes)[0].text") === "הערה של היום", "the note was changed");
  p.eval("allNotes()");
  await p.settle();
  const days = p.$$("button").find((b) => b.textContent.includes("גיבויים יומיים"));
  ok(days, "the notes have a button for the daily backups");
  p.click(days);
  await p.settle();
  const box = p.$('.dayBackup[data-day="2026-01-02"]');
  ok(box, "the backup of the day is listed");
  ok(box.textContent.includes("הערה של אתמול"), "it shows the note as it was");
  ok(box.textContent.includes("2.1.2026"), "it is named by its day");
  p.click([...box.querySelectorAll("button")].find((b) => b.textContent.includes("שחזור")));
  await p.settle();
  const text = p.eval("Object.values(prefs.notes)[0].text");
  ok(text.includes("הערה של היום") && text.includes("הערה של אתמול"), "both texts are kept: " + text);
});
test("the setting hides the daily backups", async (p) => {
  p.eval("prefs.dailyBackups=false;allNotes()");
  await p.settle();
  ok(!p.$$("button").some((b) => b.textContent.includes("גיבויים יומיים")), "no button");
});

// The source and its commentaries in two columns, as another way to read.
// The opening words of a comment stand out, with a dash after them when the
// text has none, and are marked where they stand in the source.
const commented = `insert into book values(40,'מפרש בדיקה על שולחן ערוך');
  insert into line values(400,40,1,'מפרש בדיקה, קי, ג','<b>שורת בדיקה</b> פירוש של המילים האלה'),
    (401,40,2,'מפרש בדיקה, קי, ד','שורת בדיקה שנייה - הסבר בלי הדגשה');
  insert into link values(1,400,3),(2,401,3);`;
test("two columns: opening words stand out and are marked in the source", async (p) => {
  await p.openRef("יוד קי ג-ה");
  p.eval("setOption(OPTIONS.find(o=>o.key==='columns'),true)");
  await p.settle();
  p.eval("current().which='all';drawGlosses(current())");
  await p.settle();
  ok(p.d.body.classList.contains("columns") && p.d.body.classList.contains("side"), "the columns stand side by side");
  ok(!p.$("#commentPane").hidden, "the commentaries are shown");
  const head = p.$("#columnsHead");
  ok(head && !head.hidden && head.textContent.includes("כל המפרשים ל"), "the commentaries have a title line");
  const card = p.$('#glosses .gloss[data-place="400"]');
  ok(card, "the comment is shown");
  const opening = card.querySelector(".opening");
  ok(opening && opening.textContent === "שורת בדיקה", "the bold opening words are set apart: " + opening?.textContent);
  ok(opening.hasAttribute("data-dash"), "a dash follows them");
  const style = p.w.getComputedStyle(opening),
    rest = p.w.getComputedStyle(card.querySelector("p"));
  ok(style.fontWeight !== rest.fontWeight && style.fontSize !== rest.fontSize, "the opening words look different from the explanation");
  ok(card.querySelector("p").textContent.startsWith("שורת בדיקה פירוש"), "the text itself is not changed");
  const second = p.$('#glosses .gloss[data-place="401"] .opening');
  ok(second && second.textContent === "שורת בדיקה שנייה" && !second.hasAttribute("data-dash"), "an opening before a dash, without a second dash");
  const links = p.eval("columnLinks.map(l=>[l.place,l.p.dataset.lid??[...l.p.parentNode.children].indexOf(l.p),l.to-l.from])");
  ok(links.some((l) => l[0] === 400) && links.some((l) => l[0] === 401), "the opening words are marked in the source: " + JSON.stringify(links));
  ok(p.eval("goToComment(401)"), "the comment of marked words can be brought into view");
  ok(p.$("#columnsChoose") && p.$("#choose"), "the choice of commentators stays");
  p.click("#columnsChoose");
  ok(p.$("#commentPane").classList.contains("chooseOpen"), "it opens from its folded button");
  p.eval("setOption(OPTIONS.find(o=>o.key==='columns'),false)");
  await p.settle();
  ok(!p.d.body.classList.contains("columns"), "switched off");
  ok(!p.$("#glosses .opening") && !p.eval("columnLinks.length"), "the usual way again, nothing marked");
}, { sql: commented });

test("finding in the passage keeps the marks of the opening words in the source", async (p) => {
  await p.openRef("יוד קי ג-ה");
  p.eval("setOption(OPTIONS.find(o=>o.key==='columns'),true)");
  await p.settle();
  p.eval("current().which='all';drawGlosses(current())");
  await p.settle();
  ok(p.eval("columnLinks.length") > 0, "the opening words are marked in the source");
  p.click("#find");
  p.type("#needle", "בדיקה");
  await p.settle();
  ok(p.$$("section mark").length > 0, "the word is found");
  ok(p.eval("columnLinks.length > 0 && columnLinks.every(l => l.p.isConnected)"), "and the marks stand on the lines that are shown");
}, { sql: commented });

// The panel that opens from a mark, and the comparison of the Tur, show the
// opening words like the pane does, and lead to the commentary as a book.
test("the panel of a line: opening words, and the commentary as a book", async (p) => {
  await p.openRef("יוד קי ג-ה");
  p.eval("setOption(OPTIONS.find(o=>o.key==='openingBold'),true)");
  p.eval("linkedPopup(current().bid,current().ids[0],null)");
  await p.settle();
  const book = p.$$("#panel .linkedBook").find((b) => b.textContent.includes("מפרש בדיקה"));
  book.open = true;
  book.dispatchEvent(new p.w.Event("toggle"));
  await p.settle();
  eq(book.querySelector(".linkedItem .opening")?.textContent, "שורת בדיקה", "the opening words stand out");
  const open = book.querySelector(".linkedItem .openAsMain");
  ok(open?.textContent.includes("פתיחה כספר"), "the button is there at once");
  p.click(open);
  await p.settle();
  eq(p.eval("current().bid"), 40, "the commentary itself is opened");
  ok(!p.eval("current().direct"), "as a book, not beside its source");
}, { sql: commented });

test("a commentary that was found is not hidden behind the results", async (p) => {
  await p.openRef("יוד קי ג-ה");
  p.eval("prefs.rails=true;innerWidth=1300;prefs.searchPlace='pane'");
  const beside = "current().pairMode==='direct'&&!!current().direct.beside",
    rashi = "'מקור::רש״י על בבא קמא::1'";
  await p.eval(`openRef(${rashi},true)`);
  await p.settle();
  ok(p.eval(beside), "elsewhere it opens beside its source");
  // The sample library has no index, so the list is of the reader's own books.
  await searchWords(p, "הנאה");
  ok(p.$("#foundPane .entry.result"), "the results are shown");
  await p.eval(`openPlace(${rashi},{target:document.querySelector("#foundPane .entry.result"),ctrlKey:false,detail:0})`);
  await p.settle();
  ok(!p.eval(beside) && !p.$("#foundPane").hidden, "beside the results it opens as a book");
  ok(p.$("section").textContent.includes("בדיקת רש״י"), "and its words are seen");
}, {
  sql: "create table book_base_text(bookId,baseBookId);insert into book_base_text values(30,2);",
  files: { "שיעורים.txt": "# פתיחה\nדין הנאה מאיסורין" },
});

test("a press on a line leaves the commentaries closed when it is set so", async (p) => {
  await p.openRef("יוד קי ג-ה");
  p.eval("current().expanded&&closePane()");
  p.eval("setOption(OPTIONS.find(o=>o.key==='clickComments'),false)");
  await p.settle();
  const line = () => p.$$("section p")[1];
  p.click(line());
  await p.settle();
  ok(p.$("#commentPane").hidden && !p.eval("current().expanded"), "the pane stays closed");
  ok(line().classList.contains("lineFocus"), "the line is marked");
  p.eval("step(1,false)");
  await p.settle();
  ok(p.$("#commentPane").hidden && p.eval("current().line") === 2, "the arrows go on without the pane");
  const item = p.eval("lineItems({p:document.querySelectorAll('section p')[1],bid:current().bid,lid:current().ids[1]}).find(i=>i[0]==='מפרשים על השורה הזאת')");
  item[1]();
  await p.settle();
  ok(!p.$("#commentPane").hidden && p.eval("current().line") === 1, "the right button shows them");
  p.click(p.$$("section p")[0]);
  await p.settle();
  eq(p.eval("current().line"), 1, "a press does not change what is shown");
  p.eval("setOption(OPTIONS.find(o=>o.key==='clickComments'),true)");
  p.click(p.$$("section p")[0]);
  await p.settle();
  eq(p.eval("current().line"), 0, "switched on again, a press chooses the line");
});

test("the Gemara is copied without question marks, exclamation marks and dashes", async (p) => {
  await p.openRef("בק כג:");
  const copy = (t) => p.eval("copyWords(" + JSON.stringify(t) + ",current())");
  eq(copy("אף הכא נמי לחיובא! אלא אמר רב פפא: חיובי מאי ניהו? — יציאות, תרתי הויין! — שתים"),
    "אף הכא נמי לחיובא אלא אמר רב פפא: חיובי מאי ניהו יציאות, תרתי הויין שתים", "the marks are left out");
  eq(copy("המוציא — חייב. ״יציאות״ קתני!\nאבן־העזר, בין־השמשות?"), "המוציא חייב. ״יציאות״ קתני\nאבן־העזר, בין־השמשות", "the rest stays, line by line");
  p.eval("setOption(OPTIONS.find(o=>o.key==='copyPlain'),false)");
  eq(copy("ניהו? — כן!"), "ניהו? — כן!", "as it is when switched off");
  p.eval("setOption(OPTIONS.find(o=>o.key==='copyPlain'),true)");
  await p.openRef("יוד קי ג-ה");
  eq(copy("ניהו? — כן!"), "ניהו? — כן!", "other books as they are");
});

test("turning the wheel on at the end opens the next source", async (p) => {
  await p.openRef("יוד קי ג-ה");
  p.eval("current().next='בק כג:';current().prev=''");
  const wheel = (y, at) => p.eval(`wheelOn({deltaY:${y},deltaMode:0,target:document.querySelector('section p')},${at})`);
  const label = p.eval("current().label");
  p.eval("setOption(OPTIONS.find(o=>o.key==='wheelNext'),false)");
  for (const at of [1000, 1300, 1400, 1500]) wheel(100, at);
  await p.settle();
  eq(p.eval("current().label"), label, "nothing when it is switched off");
  p.eval("setOption(OPTIONS.find(o=>o.key==='wheelNext'),true)");
  wheel(100, 5000);
  wheel(100, 5100);
  wheel(100, 5300);
  await p.settle();
  eq(p.eval("current().label"), label, "the turn that came to the end does not count");
  wheel(100, 5400);
  await p.settle();
  ok(p.eval("current().label").includes("בבא קמא"), "turning on opens the next: " + p.eval("current().label"));
});

// The opening words have two switches of their own, in the usual view too.
test("the opening words: emphasis and marking, each by its own switch", async (p) => {
  await p.openRef("יוד קי ג-ה");
  const set = async (key, on) => {
    p.eval(`setOption(OPTIONS.find(o=>o.key==='${key}'),${on})`);
    await p.settle();
  };
  p.eval("current().expanded||togglePane()");
  await p.settle();
  p.eval("current().which='all';drawGlosses(current())");
  await p.settle();
  const now = () => (p.$("#glosses .opening") ? "bold" : "") + "|" + (p.eval("columnLinks.length") ? "marked" : "");
  eq(now(), "|", "the usual view as it was");
  await set("openingBold", true);
  eq(now(), "bold|", "only the emphasis");
  await set("openingBold", false);
  await set("openingMarks", true);
  eq(now(), "|marked", "only the marking");
  ok(!p.d.body.classList.contains("columns"), "without the two columns");
  p.eval("closePane()");
  await p.settle();
  eq(now().split("|")[1], "", "nothing is marked when the commentaries are closed");
  p.eval("togglePane()");
  await p.settle();
  p.eval("current().which='all';drawGlosses(current())");
  await p.settle();
  await set("openingMarks", false);
  await set("columns", true);
  eq(now(), "|", "the columns without either of them");
  // Until they are set they go with the columns, and the settings show it.
  p.eval("prefs.openingBold=prefs.openingMarks=null;repaint()");
  await p.settle();
  eq(now(), "bold|marked", "never set: with the columns");
  p.eval("settings('marks')");
  await p.settle();
  ok(p.$('.opt[data-key="openingBold"] input').checked, "and the switch says so");
  p.eval("dialog.close()");
  await set("columns", false);
  eq(now(), "|", "and without them");
}, { sql: commented });

// The clean reading of the commentaries is on by default, and its setting
// takes it away. (Its look is checked in Chromium, in tests/quiet.py.)
test("two columns: the heading names the commentators that are shown", async (p) => {
  await p.openRef("יוד קי ג-ה");
  p.eval("setOption(OPTIONS.find(o=>o.key==='columns'),true)");
  await p.settle();
  const head = () => p.$("#columnsHead strong").textContent,
    tabs = () => p.$$("#commentTabs button").filter((b) => b.textContent !== "הכול");
  p.click(p.$$("#commentTabs button").find((b) => b.textContent === "הכול"));
  await p.settle();
  ok(head().startsWith("כל המפרשים"), "all of them: " + head());
  p.click(tabs()[0]);
  await p.settle();
  const one = p.eval("shortName(selected(current())[0],current())");
  ok(!head().includes("כל המפרשים") && head().startsWith(one + " · "), "one by name: " + head());
  tabs()[1].dispatchEvent(new p.w.MouseEvent("click", { bubbles: true, ctrlKey: true }));
  await p.settle();
  ok(head().split(" · ")[0].split(", ").length === 2, "two by name: " + head());
});
test("the cross references are a list of kinds, each with its count and the name of each book", async (p) => {
  await p.openRef("יוד קי ג-ה");
  p.eval("openRelated()");
  await p.settle();
  const kind = p.$(".refKind"),
    items = [...kind.querySelectorAll(".refItem")];
  ok(items.length, "there are references");
  eq(kind.querySelector("summary small").textContent, String(items.length), "the count stands by the name of the kind");
  const name = items[0].querySelector("summary b").textContent;
  ok(name && items[0].querySelector("summary").textContent.startsWith(name), "the book stands first: " + name);
  const field = p.$(".siftBox");
  field.value = name;
  field.dispatchEvent(new p.w.Event("input", { bubbles: true }));
  ok(!items[0].hidden, "it is found by its name");
  field.value = "אין ספר כזה";
  field.dispatchEvent(new p.w.Event("input", { bubbles: true }));
  ok(items[0].hidden && kind.hidden, "and a kind with nothing left is not shown");
}, { sql: "insert into connection_type values(11,'EIN_MISHPAT');insert into link values(1,300,11),(1,4,11);" });

test("the clean reading of the commentaries has a setting", async (p) => {
  await p.openRef("יוד קי ג-ה");
  ok(p.d.body.classList.contains("quietGlosses"), "on by default");
  p.eval("setOption(OPTIONS.find(o=>o.key==='quietGlosses'),false)");
  await p.settle();
  ok(!p.d.body.classList.contains("quietGlosses"), "off with the setting");
  p.key("F7");
  await p.settle();
  ok(p.$("#glosses .gloss .refs button"), "the links to the lines are still made");
});

// Three settings of the view: the word beside the sync icon, names on the
// side strips, and one scroll for all the commentators. (Their look is
// checked in Chromium, in tests/views.py.)
test("settings of the view: sync word, strip names, one scroll", async (p) => {
  await p.openRef("יוד קי ג-ה");
  p.key("F7");
  await p.settle();
  const toggle = p.$("#glosses .followToggle");
  ok(toggle && toggle.querySelector(".followWord"), "the sync word is kept beside the icon");
  ok(toggle.title, "the icon has its title");
  const set = (k, v) => p.eval(`setOption(OPTIONS.find(o=>o.key==='${k}'),${v})`);
  ok(!p.d.body.classList.contains("followWords"), "only the icon by default");
  set("followWords", true);
  ok(p.d.body.classList.contains("followWords"), "the word with the setting");
  const narrow = p.eval("stripWidth()");
  set("railNames", true);
  ok(p.d.body.classList.contains("railNames") && p.eval("stripWidth()") > narrow, "wider strips with names");
  set("oneScroll", true);
  ok(p.d.body.classList.contains("oneScroll"), "one scroll for all the commentators");
});

// Several commentators at once, as Shach and Taz: Ctrl with a press adds one
// to those shown, and the setting makes a plain press do it. A commentator
// can stand under the source instead of in the pane.
test("several commentators at once, and one under the source", async (p) => {
  await p.openRef("יוד קי ג-ה");
  p.key("F7");
  await p.settle();
  const tabs = () => p.$$("#commentTabs button").filter((b) => b.textContent !== "הכול");
  ok(tabs().length >= 2, "two commentators: " + tabs().map((b) => b.textContent));
  const titles = () => [...new Set(p.$$("#glosses h4").map((h) => h.textContent))];
  p.click(tabs()[0]);
  await p.settle();
  ok(titles().length === 1, "one commentator: " + titles());
  tabs()[1].dispatchEvent(new p.w.MouseEvent("click", { bubbles: true, ctrlKey: true }));
  await p.settle();
  ok(titles().length === 2, "Ctrl adds the second: " + titles());
  ok(tabs().filter((b) => b.classList.contains("chosen")).length === 2, "both tabs are marked");
  tabs()[1].dispatchEvent(new p.w.MouseEvent("click", { bubbles: true, ctrlKey: true }));
  await p.settle();
  ok(titles().length === 1, "Ctrl again takes it away");
  p.eval("prefs.multiComments=true");
  p.click(tabs()[1]);
  await p.settle();
  ok(titles().length === 2, "with the setting a plain press adds");
  const first = p.eval("selected(current())[0].title");
  p.eval(`layout(current()).below=[${JSON.stringify(first)}];drawGlosses(current())`);
  await p.settle();
  ok(p.$("#belowSource .belowGroup h4")?.textContent === first, "it stands under the source");
  ok(!titles().includes(first), "and not in the pane");
  ok(p.$("#belowSource .gloss p"), "with its comments");
  p.eval("layout(current()).below=[];drawGlosses(current())");
  await p.settle();
  ok(!p.$("#belowSource .belowGroup"), "back in the pane");
});
test("the choice of commentators sets where each one stands", async (p) => {
  await p.openRef("יוד קי ג-ה");
  p.key("F7");
  await p.settle();
  p.click("#choose");
  await p.settle();
  const places = p.$$("#panel select.commentPlace");
  ok(places.length >= 2, "a place for each commentator");
  places[0].value = "below";
  places[0].dispatchEvent(new p.w.Event("change"));
  p.click("#panel .primary");
  await p.settle();
  ok(p.eval("layout(current()).below.length") === 1, "the place is kept for the book");
  ok(p.$("#belowSource .belowGroup"), "and the commentator stands under the source");
});

test("commentators are not moved while only some of them are listed", async (p) => {
  await p.openRef("יוד קי ג-ה");
  p.key("F7");
  await p.settle();
  p.click("#choose");
  await p.settle();
  const arrows = () => p.$$("#panel button").filter((b) => "↑↓".includes(b.textContent));
  ok(arrows().some((b) => !b.disabled), "with all of them listed they move");
  const filter = p.$('#panel input[placeholder^="סינון"]');
  filter.value = "פירוש ב";
  filter.dispatchEvent(new p.w.Event("input", { bubbles: true }));
  await p.settle();
  ok(arrows().length && arrows().every((b) => b.disabled), "with a filter the arrows are put out");
});

// Every command that the list of all commands (Ctrl+K) offers runs without an
// error, with a source open, with the side strips (as most people have them)
// and without them. A command may open a dialog or a pane; it is closed again
// before the next one.
for (const rails of [false, true])
  test("every command in the list of all commands runs" + (rails ? ", with side strips" : ""), async (p) => {
    await p.openRef("יוד קי ג-ה");
    const names = p.eval("actions().map(a=>a[0])");
    ok(names.length > 30, "the list has the commands");
    const failed = [];
    for (const name of names) {
      // This one moves the tab out to a window of its own.
      if (/לשונית לחלון נפרד/.test(name)) continue;
      const before = p.errors.length;
      try {
        p.eval(`actions().find(a=>a[0]===${JSON.stringify(name)})?.[1]()`);
        await p.settle();
      } catch (e) {
        failed.push(name + ": " + e.message);
      }
      if (p.errors.length > before) failed.push(name + ": " + p.errors.splice(before).join(" | "));
      p.eval("dialog.open&&dialog.close();hideMenu()");
      if (!p.eval("current()")) await p.openRef("יוד קי ג-ה");
    }
    ok(!failed.length, "no command fails:\n" + failed.join("\n"));
  }, { rails });

// With the legend of the marks open in a side strip, opening again a source
// whose commentaries were shown used to stop half way: the legend counted the
// commentaries before they had been read again.
test("the classic top bar: hide, move, add a command, names", async (p) => {
  p.eval("chooseShell('classic')");
  await p.openRef("יוד קי ג-ה");
  const bars = () => p.$$("#bar > button").map((b) => b.dataset.bar),
    editor = () => p.$$("#panel .barEditor")[0],
    row = (k) => editor().querySelector(`[data-item="${k}"]`),
    change = (el, value) => {
      if (value !== undefined) el.value = value;
      el.dispatchEvent(new p.w.Event("change"));
    };
  ok(bars()[0] === "tree", "the bar begins with the tree: " + bars().slice(0, 3));
  p.eval('settings("tools")');
  await p.settle();
  p.click(row("words").querySelector(".barMove"));
  await p.settle();
  ok(bars()[0] === "words" && bars()[1] === "tree", "the search moved before the tree: " + bars().slice(0, 3));
  const show = row("tree").querySelector("input.switch");
  show.checked = false;
  change(show);
  await p.settle();
  ok(p.$('#bar [data-bar="tree"]').classList.contains("off"), "the tree button is put away");
  change(editor().querySelector("select.barAdd"), "cmd:studySets");
  p.click([...editor().querySelectorAll("button")].find((b) => b.textContent === "הוספה לסרגל"));
  await p.settle();
  const added = p.$('#bar [data-bar="cmd:studySets"]');
  ok(added && added.textContent.includes("סדרי לימוד"), "a command became a button with its name");
  p.eval("window.ran=[];const r0=runCommand;runCommand=(n)=>{ran.push(n);return true}");
  p.click(added);
  ok(p.eval("ran.join()") === "studySets", "the button runs its command");
  p.eval("dialog.open&&dialog.close()");
  ok(p.eval("JSON.stringify(prefs.barOrder.slice(0,2))") === '["words","tree"]', "the order is kept in the settings");
  p.eval("prefs.barNames=true;apply()");
  ok(p.eval("document.body.classList.contains('barNames')") && p.$('#bar [data-bar="copy"] .barName')?.textContent === "העתקה", "names beside the icons");
  p.eval('settings("tools")');
  await p.settle();
  p.click(row("cmd:studySets").querySelector("button"));
  await p.settle();
  ok(!p.$('#bar [data-bar="cmd:studySets"]'), "the command is taken off the bar");
  p.eval('resetOptions("tools");dialog.open&&dialog.close()');
  await p.settle();
  ok(bars()[0] === "tree" && !p.$('#bar [data-bar="tree"]').classList.contains("off"), "the reset brings the bar back");
});
// The work desk is the classic window with five parts turned on. Each part is
// a switch of its own, any dress may take it, and each dress keeps its own.
test("the work desk: a dress of five parts, each a switch that any dress may take", async (p) => {
  const has = (k) => p.eval(`document.body.classList.contains('${k}')`),
    parts = p.eval("PARTS");
  p.eval("chooseShell('classic')");
  await p.settle();
  ok(!parts.some(has) && !p.$("#deskStart"), "the classic window has none of the parts");
  const landing = p.$("#search").parentNode.id;
  p.eval("chooseShell('desk')");
  await p.settle();
  ok(parts.every(has), "the work desk turns every part on: " + parts.filter((k) => !has(k)));
  eq(p.eval("document.body.dataset.shell"), "classic", "it is built on the classic window");
  ok(p.$("#menubar") && p.$("#bar"), "with its menus and its tool bar");
  ok(p.$('#bar [data-bar="tree"] > .hue svg') && p.$('#bar [data-bar="tree"] > i[data-i]'), "a tool has its picture, and keeps its line icon");
  ok(p.$('.rail [data-view="books"] > .hue'), "so has a button of the side strips");
  eq(p.$("#search").parentNode.id, "searchDock", "with no source open, the place field stands in the top bar");
  ok(p.$$("#deskStart .deskList").length === 2, "two lists stand where the home page stood");
  await p.openRef("יוד קי ג-ה");
  p.eval("show(-1)");
  await p.settle();
  const first = p.$("#deskStart .deskList button");
  ok(first && first.textContent.includes("יורה דעה"), "what was open is in the first list: " + first?.textContent);
  p.click(first);
  await p.settle();
  ok(p.eval("!!current()"), "a press on it opens the source again");
  // A source that is saved while reading is in the second list on the way back.
  p.click(p.$("#bookmark"));
  p.eval("show(-1)");
  await p.settle();
  ok(p.$$("#deskStart .deskList")[1].querySelector("button"), "a saved source is in the second list");
  // One part is put away at the desk, and another is taken by the classic window.
  p.eval("setOption(option('deskGround'),false);save()");
  ok(!has("deskGround") && has("hueIcons"), "a part is a switch of its own");
  p.eval("chooseShell('classic')");
  await p.settle();
  ok(!parts.some(has), "going back to the classic window takes the parts away");
  p.eval("show(-1)");
  await p.settle();
  ok(!p.$("#deskStart") && p.$("#search").parentNode.id === landing, "and brings its home page back");
  p.eval("setOption(option('hueIcons'),true);save()");
  ok(has("hueIcons") && !has("workStart"), "the classic window takes one part alone");
  p.eval("chooseShell('desk')");
  await p.settle();
  ok(!has("deskGround") && has("workStart"), "the desk remembers what was put away");
  p.eval("chooseShell('iyun')");
  await p.settle();
  ok(!parts.some(has), "the usual dress has none of them");
  p.eval("chooseShell('classic')");
  await p.settle();
  ok(has("hueIcons") && !has("denseLists"), "and the classic window remembers the one it took");
  p.eval("settings('look')");
  await p.settle();
  eq(p.$$("#panel .opt").filter((r) => parts.includes(r.dataset.key)).length, parts.length, "each part has one row in the settings");
  p.eval("resetOptions('look');dialog.open&&dialog.close()");
  ok(!parts.some(has), "the reset of the page puts the parts away");
});
test("the side strips: a pane moves to the other side and changes its place", async (p) => {
  const strip = (el) => p.$$(`#${el} [data-view]`).map((b) => b.dataset.view),
    editor = () => p.$$("#panel .barEditor")[1],
    row = (v) => editor().querySelector(`[data-item="${v}"]`);
  ok(strip("railL").includes("notes"), "the notes stand at the left: " + strip("railL"));
  p.eval('settings("tools")');
  await p.settle();
  const where = row("notes").querySelector("select.railPlace");
  where.value = "right";
  where.dispatchEvent(new p.w.Event("change"));
  await p.settle();
  ok(strip("railR").includes("notes") && !strip("railL").includes("notes"), "now at the right: " + strip("railR"));
  ok(p.eval('sideOf("notes")') === "right", "and its pane opens there");
  p.click(row("search").querySelector(".barMove"));
  await p.settle();
  ok(strip("railR")[0] === "search", "the search comes first: " + strip("railR"));
  const show = row("ink").querySelector("input.switch");
  show.checked = false;
  show.dispatchEvent(new p.w.Event("change"));
  await p.settle();
  ok(p.$('.rail [data-view="ink"]').classList.contains("off"), "a pane's icon is put away");
  p.eval("dialog.open&&dialog.close();prefs.rails=true;apply();placeSides();pressView('notes')");
  await p.settle();
  ok(p.eval("openView('right')") === "notes", "the notes pane opens at the right");
  p.eval('resetOptions("tools");dialog.open&&dialog.close()');
  await p.settle();
  ok(strip("railL").includes("notes") && strip("railR")[0] === "books", "the reset puts them back");
  ok(p.eval("openView('right')") !== "notes", "and the pane that moved is closed");
});
test("a pane that moved to the other strip opens, closes and takes the keyboard there", async (p) => {
  p.eval('settings("tools")');
  await p.settle();
  const where = p.$$("#panel .barEditor")[1].querySelector('[data-item="books"] select.railPlace');
  where.value = "left";
  where.dispatchEvent(new p.w.Event("change"));
  await p.settle();
  p.eval("dialog.open&&dialog.close();prefs.rails=true;innerWidth=1300;apply();placeSides()");
  eq(p.eval('sideOf("books")'), "left", "the tree of books stands at the left");
  p.eval("toggleTree(true)");
  await p.settle();
  eq(p.eval("openView('left')"), "books", "it opens there");
  ok(p.eval('viewing("books")'), "and is known to be open");
  p.eval("toggleTree()");
  await p.settle();
  ok(!p.eval('viewing("books")'), "the same button closes it");
}, { rails: true });

test("Ctrl+Shift with an arrow chooses words in a field, and does not move the tab", async (p) => {
  await twoTabs(p);
  const order = () => p.eval("tabs.map(t=>t.data.label).join('|')"),
    before = order();
  p.key("m", { ctrlKey: true });
  await p.settle();
  const press = (target, key = "ArrowLeft") => {
    const e = new p.w.KeyboardEvent("keydown", { key, code: key, ctrlKey: true, shiftKey: true, bubbles: true, cancelable: true });
    target.dispatchEvent(e);
    return e.defaultPrevented;
  };
  ok(!press(p.$(".noteForm .noteField")), "the key is left to the note being written");
  p.eval("draft=null;dialog.close()");
  ok(!press(p.$("#q")), "and to the field of the source");
  eq(order(), before, "the tabs stand as they stood");
  ok(press(p.d.body, "ArrowRight"), "outside a field it moves the tab");
  ok(order() !== before, "and the tab moved");
});

test("the commentaries button of the top bar works at the last passage, and the menus name no key that does something else", async (p) => {
  await p.openRef("יוד קי ג-ה");
  p.eval("id('next').disabled = true; drawBar()");
  const comments = p.$('#bar [data-bar="comments"]');
  ok(comments && !comments.disabled, "the button is not put out with the next source");
  const script = p.$$("script").map((s) => s.textContent).join("\n");
  ok(!/"הדגשות",[^\n]*Ctrl\+H/.test(script), "the list of highlights is not shown with the key that paints");
});

test("a commentator under the source has one heading for all its comments", async (p) => {
  await p.openRef("יוד קי ג-ה");
  p.key("F7");
  await p.settle();
  const many = p.eval("current().groups.find(g=>g.entries.length>1)?.title");
  ok(many, "a commentator of the sample has two comments here");
  p.eval(`chooseTab(current(), current().groups.find(g=>g.title===${JSON.stringify(many)}))`);
  await p.settle();
  p.eval(`layout(current()).below=[${JSON.stringify(many)}];drawGlosses(current())`);
  await p.settle();
  ok(p.$$("#belowSource .gloss").length > 1, "its comments are under the source: " + p.$$("#belowSource .gloss").length);
  eq(p.$$("#belowSource .belowGroup").length, 1, "in one group");
  eq(p.$$("#belowSource h4").length, 1, "with one heading");
});

test("a branch of the library that could not be read is read again when opened again", async (p) => {
  let fail = true,
    asked = 0;
  p.w.fillNow = async () => {
    asked++;
    return fail ? Object.assign([p.eval('node("small","תקלה")')], { failed: true }) : [p.eval('node("p","נקרא")')];
  };
  const d = p.eval('window.branch = lazyBranch("ענף", fillNow)');
  p.d.body.append(d);
  await d.load();
  ok(d.textContent.includes("תקלה"), "the reason is shown");
  fail = false;
  d.dispatchEvent(new p.w.Event("toggle"));
  await d.load();
  eq(asked, 2, "it was read a second time");
  ok(d.textContent.includes("נקרא") && !d.textContent.includes("תקלה"), "and shows what was read: " + d.textContent);
});

test("saved settings with values of the wrong kind do not stop the program from opening", async (p) => {
  eq(p.eval("JSON.stringify([prefs.history, prefs.last && prefs.last.tabs, prefs.layouts])"), JSON.stringify([[], [], {}]), "the bad values went back to those of a fresh profile");
  await p.openRef("יוד קי ג-ה");
  ok(p.$$("section p").length === 3, "and a source opens");
}, { prefs: { history: [null], last: { tabs: [null], at: 0 }, left: "a pane that is no more", layouts: null, saved: [7], keep: true } });

test("while the personal file is protected, the reason is said once and not at every change", async (p) => {
  await p.openRef("יוד קי ג-ה");
  p.eval("window.said = 0; const say = notice; notice = (s) => { said++; say(s); }; storageError = 'הקובץ מוגן'");
  await p.eval("save().then(save).then(save)");
  p.eval("tabs[active].y = 77; flushSession()");
  await p.settle();
  eq(p.eval("said"), 1, "said once");
});

test("the reset of the settings goes back to what a new profile has", async (p) => {
  const now = () => p.eval("JSON.stringify([prefs.shell, prefs.theme, prefs.font])"),
    fresh = now();
  p.eval('chooseShell("iyun"); prefs.theme = "dark"; prefs.font = "Frank Ruhl Libre"; apply()');
  ok(now() !== fresh, "the look was changed");
  p.eval('resetOptions("look"); resetOptions("text")');
  await p.settle();
  eq(now(), fresh, "the reset brings back the dress, the colours and the font of a new profile");
});

test("the keys of the browser that reload the page are stopped, and the date follows a new day", async (p) => {
  const press = (key, mods = {}) => {
    const e = new p.w.KeyboardEvent("keydown", { key, code: mods.code || key, bubbles: true, cancelable: true, ...mods });
    p.d.body.dispatchEvent(e);
    return e.defaultPrevented;
  };
  ok(press("F5"), "F5 does not reload");
  ok(press("r", { code: "KeyR", ctrlKey: true }), "nor does Ctrl+R");
  ok(press("p", { code: "KeyP", ctrlKey: true }), "Ctrl+P with no source does not print an empty page");
  p.eval("window.drawn = 0; const draw = drawToday; drawToday = () => { drawn++; draw(); }");
  ok(!p.eval("newDay(new Date())"), "the same day changes nothing");
  ok(p.eval("newDay(new Date(Date.now() + 864e5))"), "a new day is noticed");
  eq(p.eval("drawn"), 1, "and the date of the home page is drawn again");
});

test("two books of one name are offered apart, and each one opens", async (p) => {
  await p.openRef("ספר כפול");
  const offered = () => p.$$("#options button");
  eq(offered().length, 2, "two books are offered");
  const names = offered().map((b) => b.textContent);
  ok(names[0] !== names[1] && names.every((n) => n.startsWith("ספר כפול") && !n.includes("::")), "by the name and which of them: " + names);
  const texts = [];
  for (const i of [0, 1]) {
    p.click(offered()[i]);
    await p.settle();
    texts.push(p.$("section").textContent.trim());
    p.eval("tabs = []; active = -1; show(-1)");
    await p.openRef("ספר כפול");
  }
  eq(texts.sort().join("|"), "של הראשון|של השני", "each choice opens its own book");
}, { sql: "insert into book values(40,'ספר כפול'),(41,'ספר כפול');insert into line values(400,40,1,null,'של הראשון'),(401,41,1,null,'של השני');" });

test("a scroll does not write the personal file at once, and leaving the window does", async (p) => {
  await p.openRef("יוד קי ג-ה");
  p.eval("flushSession()");
  await p.settle();
  p.eval("window.saves = 0; const ask = call; call = (op, m) => { if (op === 'save') saves++; return ask(op, m); }");
  p.eval("Object.defineProperty(window, 'scrollY', { value: 500, configurable: true })");
  p.w.dispatchEvent(new p.w.Event("scroll"));
  await p.wait(700);
  await p.settle();
  eq(p.eval("saves"), 0, "nothing was written while reading on");
  p.w.dispatchEvent(new p.w.Event("blur"));
  await p.settle();
  eq(p.eval("saves"), 1, "the place is kept when the window is left");
  eq(p.eval("prefs.last.tabs[0].y"), 500, "with where the reading stood");
});

test("the legend in a side strip follows a source opened again", async (p) => {
  await p.openRef("יוד קי ג-ה");
  p.key("F7");
  await p.settle();
  ok(p.eval("current().expanded"), "the commentaries are shown");
  p.eval("legend()");
  await p.settle();
  ok(p.eval("viewing('legend')"), "the legend is open beside the text");
  p.eval("show(-1)");
  await p.settle();
  await p.openRef("יוד קי ג-ה");
  ok(p.$$("section p").length === 3, "the source is open again");
  ok(p.eval("viewing('legend')"), "the legend is still open");
  ok(!p.$("#commentPane").hidden, "the commentaries are shown again");
}, { rails: true });

// Every command can be run by its id, without the interface, and the list of
// all commands is built from the same list.
test("every command runs by its id", async (p) => {
  await p.openRef("יוד קי ג-ה");
  const ids = p.eval("COMMANDS.map(c=>c.id)");
  ok(new Set(ids).size === ids.length, "each id once");
  ok(p.eval("actions().filter(a=>COMMANDS.some(c=>c.label===a[0])).length") === p.eval("commandsNow().length"), "the list of all commands holds them");
  const failed = [];
  for (const name of ids) {
    if (name === "toWindow") continue;
    const before = p.errors.length;
    try {
      ok(p.eval(`runCommand(${JSON.stringify(name)})`), name + " can run with a source open");
      await p.settle();
    } catch (e) {
      failed.push(name + ": " + e.message);
    }
    if (p.errors.length > before) failed.push(name + ": " + p.errors.splice(before).join(" | "));
    p.eval("dialog.open&&dialog.close();hideMenu()");
    if (!p.eval("current()")) await p.openRef("יוד קי ג-ה");
  }
  ok(!failed.length, "no command fails:\n" + failed.join("\n"));
  p.eval("show(-1)");
  await p.settle();
  ok(p.eval("runCommand('togglePane')") === false, "a command of a source does not run without one");
});

// The key shown beside a command in the list of all commands is the key that
// runs it: each bound command is run by pressing its key.
test("the key of each command runs that command", async (p) => {
  await p.openRef("יוד קי ג-ה");
  const bound = p.eval("COMMANDS.filter(c=>c.bound).map(c=>[c.id,c.keys])");
  ok(bound.length >= 10, "the commands have their keys");
  const wrong = [];
  for (const [name, keys] of bound) {
    p.eval(`window.ran=null;COMMANDS.find(c=>c.id==='${name}').realRun??=COMMANDS.find(c=>c.id==='${name}').run;COMMANDS.find(c=>c.id==='${name}').run=()=>window.ran='${name}'`);
    const parts = keys.split("+"),
      key = parts.pop();
    p.$("article").focus?.();
    p.d.body.dispatchEvent(new p.w.KeyboardEvent("keydown", {
      key, code: key.length === 1 ? "Key" + key.toUpperCase() : key,
      ctrlKey: parts.includes("Ctrl"), shiftKey: parts.includes("Shift"), altKey: parts.includes("Alt"),
      bubbles: true, cancelable: true,
    }));
    if (p.eval("window.ran") !== name) wrong.push(keys + " → " + p.eval("window.ran") + " instead of " + name);
    p.eval(`COMMANDS.find(c=>c.id==='${name}').run=COMMANDS.find(c=>c.id==='${name}').realRun`);
  }
  ok(!wrong.length, wrong.join(", "));
});

// The same for the menus in the header: each item is pressed once.
test("every item of the header menus runs", async (p) => {
  await p.openRef("יוד קי ג-ה");
  const failed = [];
  for (const trigger of ["#shelfMenu", "#tabMenu", "#viewMenu"]) {
    const count = (await p.menu(trigger)).length;
    p.eval("hideMenu()");
    ok(count > 2, trigger + " has items");
    for (let i = 0; i < count; i++) {
      const items = await p.menu(trigger);
      const item = items[i];
      if (!item) continue;
      const label = item.textContent;
      if (/לחלון נפרד/.test(label)) continue;
      const before = p.errors.length;
      try {
        p.click(item);
        await p.settle();
      } catch (e) {
        failed.push(trigger + " " + label + ": " + e.message);
      }
      if (p.errors.length > before) failed.push(trigger + " " + label + ": " + p.errors.splice(before).join(" | "));
      p.eval("dialog.open&&dialog.close();hideMenu()");
      if (!p.eval("current()")) await p.openRef("יוד קי ג-ה");
    }
  }
  ok(!failed.length, "no menu item fails:\n" + failed.join("\n"));
});

test("the settings open on every page of theirs", async (p) => {
  const tabs = p.eval("[...new Set(OPTIONS.map(o=>o.tab).filter(Boolean))]");
  ok(tabs.length > 2, "settings have pages");
  for (const t of tabs) {
    p.eval(`settings(${JSON.stringify(t)})`);
    await p.settle();
    ok(p.eval("dialog.open") || p.$("#rightBody:not([hidden]), #leftBody:not([hidden])"), "settings " + t + " are shown");
    p.eval("dialog.open&&dialog.close()");
  }
});

function withFiles(files, sql) {
  const tmp = profile(sql);
  if (Object.keys(files).length) ownFolder(tmp, files);
  return tmp;
}
/** A profile with settings saved in it before the program opens. */
function withPrefs(tmp, prefs) {
  const fs = require("fs"),
    path = require("path");
  fs.mkdirSync(path.join(tmp, "Iyun"), { recursive: true });
  fs.writeFileSync(path.join(tmp, "Iyun", "preferences.json"), JSON.stringify(prefs));
  return tmp;
}

(async () => {
  const only = process.argv[2];
  let failed = 0,
    ran = 0;
  for (const t of tests) {
    if (only && !t.name.includes(only)) continue;
    ran++;
    let p;
    try {
      const made = t.options.files || t.options.sql || t.options.prefs ? withFiles(t.options.files || {}, t.options.sql) : null;
      if (t.options.prefs) withPrefs(made, t.options.prefs);
      p = await open(made ? { ...t.options, tmp: made } : t.options);
      await t.fn(p);
      await p.settle();
      if (p.errors.length) throw new Error("the page threw:\n" + p.errors.join("\n"));
      console.log("ok   " + t.name);
    } catch (e) {
      failed++;
      console.log("FAIL " + t.name + "\n     " + String(e.message).split("\n").join("\n     "));
    } finally {
      p?.close();
    }
  }
  console.log(`${ran - failed} of ${ran} interface tests passed in the simulated page`);
  process.exit(failed || !ran ? 1 : 0);
})();
