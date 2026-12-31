// The window's page in a simulated browser (jsdom), with the program's engine
// behind it over standard input, as the tests in Python do with Chromium.
// There is no layout here: sizes and places are not checked by these tests.
// Everything is made in a temporary folder that stands for %APPDATA%, so the
// notes and settings of whoever runs the tests are never touched.
"use strict";
const { JSDOM, VirtualConsole } = require("jsdom");
const fs = require("fs");
const os = require("os");
const path = require("path");
const cp = require("child_process");
const readline = require("readline");

const root = path.resolve(__dirname, "..", "..");
// $IYUN_ENGINE names another build, for when the usual one is open and Windows
// does not let it be built again.
const engine = process.env.IYUN_ENGINE || path.join(root, "target", "debug", process.platform === "win32" ? "iyun.exe" : "iyun");
// A promise of the page that fails with nobody waiting reaches Node itself;
// it is an error of the page that is open.
let sink = null;
process.on("unhandledRejection", (e) => {
  if (sink) sink.push("unhandled: " + ((e && e.stack) || e));
  else throw e;
});
const python = process.env.PYTHON || (process.platform === "win32" ? "python" : "python3");

/** A fresh profile folder with the sample library of tests/sample.py, and
 *  more of it when a test gives SQL to run on it. */
function profile(sql = "") {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "iyun-dom-"));
  const more = "class S:\n def seed(db): db.executescript(sys.argv[3])\n";
  cp.execFileSync(python, ["-c", "import sys;sys.path.insert(0,sys.argv[1]);import sample\n" + more + "sample.sample_library(sys.argv[2],S if sys.argv[3] else None)", path.join(root, "tests"), tmp, sql]);
  return tmp;
}

/** A folder of books of the user's own, chosen in the settings of the profile. */
function ownFolder(tmp, files) {
  const dir = path.join(tmp, "mine");
  fs.mkdirSync(dir, { recursive: true });
  // A file is given by its text, or as { copy: "tests/data/..." }.
  for (const [name, text] of Object.entries(files))
    if (text.copy) fs.copyFileSync(path.join(root, text.copy), path.join(dir, name));
    else fs.writeFileSync(path.join(dir, name), text);
  fs.mkdirSync(path.join(tmp, "Iyun"), { recursive: true });
  fs.writeFileSync(path.join(tmp, "Iyun", "own.txt"), dir);
  return dir;
}

/** What jsdom does not have, in the smallest form the page can live with. */
function fill(w) {
  const none = class { observe() {} unobserve() {} disconnect() {} };
  w.ResizeObserver = none;
  w.Range.prototype.getClientRects ??= () => [];
  w.Range.prototype.getBoundingClientRect ??= () => ({ top: 0, left: 0, right: 0, bottom: 0, width: 0, height: 0 });
  w.IntersectionObserver = none;
  w.structuredClone = globalThis.structuredClone;
  w.TextEncoder = globalThis.TextEncoder;
  w.TextDecoder = globalThis.TextDecoder;
  w.matchMedia = (q) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
  w.CSS = w.CSS || { escape: (s) => String(s).replace(/[^\w-]/g, (c) => "\\" + c), supports: () => false };
  w.scrollTo = w.scrollBy = () => {};
  w.Element.prototype.scrollIntoView = function () {};
  w.Element.prototype.scrollTo = function () {};
  w.Element.prototype.scrollBy = function () {};
  w.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  w.HTMLDialogElement.prototype.show = function () { this.open = true; };
  w.HTMLDialogElement.prototype.close = function () {
    if (!this.open) return;
    this.open = false;
    this.dispatchEvent(new w.Event("close"));
  };
  w.HTMLCanvasElement.prototype.getContext = function () {
    return { canvas: this, font: "", measureText: (t) => ({ width: String(t).length * 8 }), fillText() {}, fillRect() {}, clearRect() {}, drawImage() {}, getImageData: () => ({ data: [] }) };
  };
  w.HTMLCanvasElement.prototype.toDataURL = () => "data:,";
  Object.defineProperty(w.document, "scrollingElement", { get: () => w.document.documentElement });
  w.print = () => {};
  w.open = () => null;
  Object.defineProperty(w.navigator, "clipboard", { value: { writeText: async () => {}, readText: async () => "" } });
  w.document.execCommand = () => true;
}

/** Opens the page. Resolves when the library is connected. */
async function open(options = {}) {
  const tmp = options.tmp || profile();
  const html = cp.execFileSync(engine, ["--page"]).toString("utf8");
  const proc = cp.spawn(engine, ["--ipc"], { env: { ...process.env, APPDATA: tmp }, stdio: ["pipe", "pipe", "inherit"] });
  const waiting = [];
  readline.createInterface({ input: proc.stdout }).on("line", (l) => waiting.shift()?.(JSON.parse(l)));
  const errors = [];
  sink = errors;
  const vc = new VirtualConsole();
  vc.on("jsdomError", (e) => {
    // jsdom names what it does not do; these are not errors of the page.
    if (/^Not implemented/.test(e.message)) return;
    errors.push(e.message + "\n" + ((e.detail && e.detail.stack) || ""));
  });
  const dom = new JSDOM(html, {
    runScripts: "dangerously",
    pretendToBeVisual: true,
    url: "file://" + tmp.replace(/\\/g, "/") + "/index.html",
    virtualConsole: vc,
    beforeParse(w) {
      fill(w);
      w.ipc = {
        postMessage(s) {
          if (s === "reading-saved") return;
          new Promise((r) => {
            waiting.push(r);
            proc.stdin.write(s + "\n");
          }).then((v) => {
            try {
              w.receive(v);
            } catch (e) {
              errors.push("receive: " + e.stack);
            }
          });
        },
      };
      w.addEventListener("unhandledrejection", (e) => errors.push("unhandled: " + (e.reason && e.reason.stack)));
      w.addEventListener("error", (e) => errors.push("error: " + (e.error && e.error.stack)));
    },
  });
  const w = dom.window;
  const p = new Page(w, proc, errors, tmp);
  await p.until(() => w.document.querySelector("#connect.on"), "the library is connected");
  // As in the tests in Python: lists in dialogs, unless the test asks for the
  // side strips.
  if (!options.rails) p.eval("prefs.rails=false;prefs.right=null;restoreSides();save()");
  await p.settle();
  return p;
}

class Page {
  constructor(w, proc, errors, tmp) {
    Object.assign(this, { w, d: w.document, proc, errors, tmp });
  }
  $(s) {
    return this.d.querySelector(s);
  }
  $$(s) {
    return [...this.d.querySelectorAll(s)];
  }
  /** The value of an expression in the page's own scope. */
  eval(code) {
    return this.w.eval(code);
  }
  wait(ms) {
    return new Promise((r) => setTimeout(r, ms));
  }
  async until(test, what, ms = 4000) {
    const end = Date.now() + ms;
    for (;;) {
      const v = test();
      if (v) return v;
      if (Date.now() > end) throw new Error("waited in vain for: " + what);
      await this.wait(15);
    }
  }
  /** Waits until the engine has answered everything asked of it. An answer
   *  that does not come in 8 seconds fails the test. */
  async settle() {
    for (let i = 0; i < 2; i++) {
      await this.wait(30);
      await this.until(() => this.eval("!requests.size"), "the engine to answer", 8000);
    }
  }
  click(s) {
    const el = typeof s === "string" ? this.$(s) : s;
    if (!el) throw new Error("no element " + s);
    el.dispatchEvent(new this.w.MouseEvent("mousedown", { bubbles: true, cancelable: true }));
    el.dispatchEvent(new this.w.MouseEvent("mouseup", { bubbles: true, cancelable: true }));
    el.click();
  }
  key(key, mods = {}) {
    const code = mods.code || (/^[a-z]$/i.test(key) ? "Key" + key.toUpperCase() : key);
    const target = this.d.activeElement || this.d.body;
    target.dispatchEvent(new this.w.KeyboardEvent("keydown", { key, code, bubbles: true, cancelable: true, ...mods }));
  }
  type(s, text) {
    const el = this.$(s);
    el.focus();
    el.value = text;
    el.dispatchEvent(new this.w.Event("input", { bubbles: true }));
  }
  /** Opens a reference from the home page's field, as Enter would. */
  async openRef(text) {
    this.type("#q", text);
    await this.wait(30);
    this.$("#q").form.dispatchEvent(new this.w.Event("submit", { bubbles: true, cancelable: true }));
    await this.settle();
  }
  /** The items of a dropdown in the header or the reading bar. */
  async menu(trigger) {
    this.click(trigger);
    await this.wait(10);
    return this.$$("#menu button");
  }
  close() {
    this.proc.stdin.end();
    this.proc.kill();
    this.w.close();
  }
}

module.exports = { open, profile, ownFolder, root };
