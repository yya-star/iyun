// Interface tests in a simulated page. Run after `cargo build`:
//   node tests/dom/run.js            all tests
//   node tests/dom/run.js menus      only tests whose name has "menus"
// Each test gets a fresh page and a fresh profile. A test fails on its own
// checks and on any error that the page throws while it runs.
"use strict";
const { open, profile, ownFolder } = require("./page");
const tests = [];
const test = (name, fn, options = {}) => tests.push({ name, fn, options });
const ok = (v, what) => {
  if (!v) throw new Error("expected: " + what);
};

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
  const field = p.$(".noteForm textarea");
  ok(field, "the note form is open");
  field.value = "הערה לבדיקה";
  field.dispatchEvent(new p.w.Event("input", { bubbles: true }));
  p.click(".noteForm .primary");
  await p.settle();
  const notes = p.eval("Object.values(prefs.notes).map(n=>n.text)");
  ok(notes.includes("הערה לבדיקה"), "the note is in the settings");
  ok(p.$("#note.marked"), "the pencil shows that there is a note");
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
    const field = p.$(".noteForm textarea");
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

function withFiles(files) {
  const tmp = profile();
  ownFolder(tmp, files);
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
      p = await open(t.options.files ? { ...t.options, tmp: withFiles(t.options.files) } : t.options);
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
