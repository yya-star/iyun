// The look of a note: bold, underline, italic, a marker, and lists numbered in
// letters (א ב ג), in digits or with dots. The note keeps its plain text in
// `text`, with the letters of the lists written in it, so that searching, the
// backups and older versions read it as always. Beside it `rich` holds the
// same lines with their look:
//   [{ r: [["words", "bu"], …], t: "a" | "1" | "b", d: depth }]
// It is used only while its words are those of `text`. A note that was
// changed or joined elsewhere shows its plain text.
const LOOKS = { b: "b", u: "u", i: "i", h: "mark" };

// The letters or digits before each line of a list, counted anew in each list.
function listMarks(blocks) {
  let counts = [];
  return blocks.map((x) => {
    if (!x.t) {
      counts = [];
      return "";
    }
    const d = x.d || 0,
      at = counts[d]?.t === x.t ? counts[d].n + 1 : 1;
    counts = counts.slice(0, d);
    counts[d] = { t: x.t, n: at };
    return x.t === "b" ? "•" : (x.t === "a" ? hebrew(at).replace(/[׳״]/g, "") : at) + ".";
  });
}
const lineText = (x) => x.r.map((r) => r[0]).join("");
function plainOf(blocks) {
  const marks = listMarks(blocks);
  return blocks.map((x, i) => (marks[i] ? marks[i] + " " : "") + lineText(x)).join("\n");
}
const plainBlocks = (text) =>
  String(text || "")
    .split("\n")
    .map((s) => ({ r: s ? [[s, ""]] : [] }));
const hasLook = (blocks) => blocks.some((x) => x.t || x.r.some((r) => r[1]));
// Only what is known here is taken, as it may come from a file.
function cleanRich(rich) {
  if (!Array.isArray(rich)) return null;
  const out = [];
  for (const x of rich) {
    if (!Array.isArray(x?.r)) return null;
    const line = { r: [] };
    for (const run of x.r) {
      if (typeof run?.[0] !== "string") return null;
      line.r.push([run[0], /^[buih]*$/.test(run[1]) ? String(run[1]) : ""]);
    }
    if (["a", "1", "b"].includes(x.t)) {
      line.t = x.t;
      line.d = Number.isInteger(x.d) ? Math.max(0, Math.min(8, x.d)) : 0;
    }
    out.push(line);
  }
  return out;
}
/** The lines of a note with their look, or null when it has none. */
function richOf(n) {
  const rich = n?.rich && cleanRich(n.rich);
  return rich && hasLook(rich) && plainOf(rich).trim() === String(n.text || "").trim() ? rich : null;
}
const sameRich = (a, b) => JSON.stringify(a || null) === JSON.stringify(b || null);
/** Several notes joined to one text, each with its own look. */
function joinRich(list, between) {
  if (!list.some((n) => richOf(n))) return undefined;
  return list.flatMap((n, i) => [...(i ? plainBlocks(between) : []), ...(richOf(n) || plainBlocks(n.text))]);
}

// From the lines to elements.
function runNodes(r) {
  return r.map(([text, look]) => {
    let out = document.createTextNode(text);
    for (const k of look) {
      const box = node(LOOKS[k]);
      box.append(out);
      out = box;
    }
    return out;
  });
}
function richNodes(blocks) {
  const out = document.createDocumentFragment();
  let open = [];
  for (const x of blocks) {
    if (!x.t) {
      open = [];
      const line = node("div");
      line.append(...(x.r.length ? runNodes(x.r) : [node("br")]));
      out.append(line);
      continue;
    }
    const d = x.d || 0;
    open = open.slice(0, d + 1);
    if (open[d] && open[d].dataset.t !== x.t) open = open.slice(0, d);
    while (open.length <= d) {
      const list = node(x.t === "b" ? "ul" : "ol");
      list.dataset.t = x.t;
      (open.at(-1) || out).append(list);
      open.push(list);
    }
    const line = node("li");
    line.append(...(x.r.length ? runNodes(x.r) : [node("br")]));
    open[d].append(line);
  }
  return out;
}

// From elements to the lines. `pasted`: from another program, whose spaces and
// ends of lines are not its text, and whose lists may be written as in Word.
function readRich(root, pasted = false) {
  const out = [];
  let line = null;
  const start = (list) => out.push((line = { r: [], ...(list ? { t: list.t, d: Math.min(8, list.d) } : {}) })),
    put = (text, look, list) => {
      if (!line) start(list);
      const last = line.r.at(-1);
      if (last && last[1] === look) last[0] += text;
      else line.r.push([text, look]);
    },
    kindOf = (el, d) =>
      el.tagName === "UL"
        ? "b"
        : el.dataset.t || (/hebrew/.test(el.getAttribute("style") || "") ? "a" : pasted ? "1" : d % 2 ? "1" : "a");
  const walk = (el, look, list) => {
    for (const n of el.childNodes) {
      if (n.nodeType === 3) {
        let text = n.data.replace(/\u200b/g, "").replace(/\u00a0/g, " ");
        if (pasted) {
          text = text.replace(/\s+/g, " ");
          if (!line || !lineText(line)) text = text.trimStart();
        }
        // An end of line that is typed as a letter, inside a paragraph.
        const parts = text.split("\n");
        parts.forEach((s, i) => {
          if (i) list ? put("\n", look, list) : (line || start(list), (line = null));
          if (s) put(s, look, list);
        });
        continue;
      }
      if (n.nodeType !== 1) continue;
      const tag = n.tagName,
        css = n.getAttribute("style") || "";
      if (/^(SCRIPT|STYLE|META|TITLE|LINK|XML|BUTTON|SELECT|TEXTAREA)$/.test(tag) || /mso-list:\s*Ignore/i.test(css)) continue;
      if (tag === "BR") {
        if (list && line) put("\n", look, list);
        else {
          if (!line) start(list);
          line = null;
        }
        continue;
      }
      const s = n.style,
        weight = s?.fontWeight || "",
        under = s?.textDecorationLine || s?.textDecoration || "",
        back = s?.backgroundColor || "",
        has = new Set(look);
      if (/^(B|STRONG|H[1-6])$/.test(tag) || /^bold/.test(weight) || Number(weight) >= 600) has.add("b");
      if (weight === "normal" || weight === "400") has.delete("b");
      if (tag === "U" || /underline/.test(under)) has.add("u");
      if (/^(I|EM)$/.test(tag) || s?.fontStyle === "italic") has.add("i");
      if (tag === "MARK") has.add("h");
      else if (back)
        /transparent|initial|rgba\(.*, 0\)/.test(back) || /^(white|#fff(fff)?|rgb\(255, 255, 255\))$/i.test(back) ? has.delete("h") : !pasted && has.add("h");
      const next = Object.keys(LOOKS).filter((k) => has.has(k)).join("");
      if (/^(OL|UL)$/.test(tag)) {
        const d = list ? list.d + 1 : 0;
        line = null;
        walk(n, look, { t: kindOf(n, d), d });
        line = null;
        continue;
      }
      if (!/^(P|DIV|LI|H[1-6]|TR|BLOCKQUOTE|SECTION|ARTICLE|PRE|TABLE|DT|DD)$/.test(tag)) {
        walk(n, next, list);
        continue;
      }
      if (tag === "TR" && line === null) start(list);
      // A paragraph of a list, as Word writes it: the level is in its style, and
      // the letter itself in a span that is passed over.
      const word = pasted && css.match(/mso-list:\s*l\d+\s+level(\d+)/i);
      let own = list;
      if (word) {
        const said = [...n.querySelectorAll("span")].find((x) => /mso-list:\s*Ignore/i.test(x.getAttribute("style") || ""))?.textContent || "";
        own = { t: /\d/.test(said) ? "1" : /[א-ת]/.test(said) ? "a" : "b", d: Number(word[1]) - 1 };
      }
      // A block in the line of a list, as <li><p>, does not begin a new one.
      const inLine = tag !== "LI" && list && line && !lineText(line);
      if (!inLine) line = null;
      if (tag === "LI" || word) start(own);
      const at = out.length;
      walk(n, next, own);
      if (pasted && tag === "P" && out.length === at && !line) start(own);
      line = null;
    }
  };
  walk(root, "", null);
  for (const x of out) {
    // The break that holds an empty line open is not a part of it.
    const last = x.r.at(-1);
    if (last && x.t) last[0] = last[0].replace(/\n$/, "");
    if (last && pasted) last[0] = last[0].trimEnd();
    x.r = x.r.filter((r) => r[0]);
  }
  return out;
}

// For Word and for other programs. The lists are written as Word writes them,
// with the letters also in the text, for programs that do not know of this.
function officeHtml(blocks) {
  const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/\n/g, "<br>"),
    marks = listMarks(blocks),
    runs = (r) =>
      r
        .map(([text, look]) => {
          let s = esc(text);
          for (const k of look) s = k === "h" ? "<span style='background:yellow;mso-highlight:yellow'>" + s + "</span>" : `<${k}>${s}</${k}>`;
          return s;
        })
        .join("");
  let list = 0,
    inside = false;
  const kinds = [];
  const body = blocks.map((x, i) => {
    if (!x.t) {
      inside = false;
      return "<p class=MsoNormal dir=RTL style='text-align:right;direction:rtl'>" + (runs(x.r) || "&nbsp;") + "</p>";
    }
    const d = x.d || 0;
    if (!inside) kinds[list++] = {};
    inside = true;
    kinds[list - 1][d] ??= x.t;
    const side = 36 * (d + 1);
    return (
      `<p class=MsoListParagraph dir=RTL style='margin-right:${side}.0pt;text-align:right;text-indent:-18.0pt;direction:rtl;mso-list:l${list - 1} level${d + 1} lfo${list}'>` +
      `<![if !supportLists]><span style='mso-list:Ignore'>${marks[i]}<span style='font:7.0pt "Times New Roman"'>&nbsp;&nbsp; </span></span><![endif]>` +
      runs(x.r) +
      "</p>"
    );
  });
  const format = { a: "mso-level-number-format:hebrew-1;", 1: "", b: "mso-level-number-format:bullet;mso-level-text:•;" };
  const css = kinds
    .map(
      (levels, i) =>
        `@list l${i}{mso-list-id:${7001 + i};mso-list-type:hybrid;mso-list-template-ids:${9001 + i};}` +
        Object.entries(levels)
          .map(([d, t]) => `@list l${i}:level${Number(d) + 1}{${format[t]}mso-level-tab-stop:none;mso-level-number-position:left;text-indent:-18.0pt;}`)
          .join(""),
    )
    .join("");
  return (
    '<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word"><head><meta charset="utf-8"><style><!--' +
    css +
    "--></style></head><body dir=RTL>" +
    body.join("") +
    "</body></html>"
  );
}

/** Lines for print and for Word: each with its text, its look and its place in a
 *  list. Empty lines are left out. */
let listSeq = 0;
function noteLines(n) {
  const rich = richOf(n);
  if (!rich) return n.text.split(/\n+/).filter((s) => s.trim()).map((text) => ({ text }));
  const marks = listMarks(rich);
  let inside = false;
  return rich
    .map((x, i) => {
      if (x.t && !inside) listSeq++;
      inside = !!x.t;
      return {
        text: (marks[i] ? marks[i] + " " : "") + lineText(x),
        runs: x.r,
        ...(x.t ? { list: { id: listSeq, kind: x.t, depth: x.d || 0, mark: marks[i] } } : {}),
      };
    })
    .filter((x) => x.runs.some((r) => r[0].trim()));
}
/** A note in the lists of notes. */
function noteBody(n) {
  const rich = richOf(n);
  if (!rich) return node("p", n.text, "noteBody");
  const box = node("div", "", "noteBody richText");
  box.append(richNodes(rich));
  return box;
}

/** The field for writing. It has `value`, as a text field has, and `rich`. */
function richField() {
  const area = node("div", "", "noteField richText");
  area.contentEditable = "true";
  area.setAttribute("contenteditable", "true");
  area.setAttribute("role", "textbox");
  area.setAttribute("aria-multiline", "true");
  area.spellcheck = false;
  let last = null;
  const inside = () => {
      const s = getSelection();
      return s.rangeCount && area.contains(s.anchorNode) && area.contains(s.focusNode) ? s.getRangeAt(0) : null;
    },
    choose = (r) => {
      const s = getSelection();
      s.removeAllRanges();
      s.addRange(r);
    },
    changed = () => area.dispatchEvent(new Event("input", { bubbles: true })),
    fill = (blocks) => {
      area.replaceChildren(richNodes(blocks));
      last = null;
    },
    act = (name, value = null) => {
      area.ready();
      document.execCommand("styleWithCSS", false, name === "hiliteColor");
      document.execCommand(name, false, value);
      document.execCommand("styleWithCSS", false, false);
    };
  const empty = () => area.classList.toggle("empty", !area.textContent && !area.querySelector("li"));
  Object.defineProperty(area, "value", {
    get: () => plainOf(readRich(area)),
    set: (text) => {
      fill(text ? plainBlocks(text) : []);
      empty();
    },
  });
  Object.defineProperty(area, "rich", {
    get: () => {
      const blocks = readRich(area);
      return hasLook(blocks) ? blocks : undefined;
    },
    set: (blocks) => {
      fill(blocks);
      empty();
    },
  });
  area.toEnd = area.setSelectionRange = () => {
    const r = document.createRange();
    let end = area;
    while (end.lastChild?.nodeType === 1 && end.lastChild.tagName !== "BR") end = end.lastChild;
    r.selectNodeContents(end);
    r.collapse(false);
    choose(r);
    last = r.cloneRange();
  };
  // The keyboard goes back to the place where it was.
  area.ready = () => {
    if (inside()) return;
    area.focus({ preventScroll: true });
    if (last && area.contains(last.startContainer)) choose(last);
    else area.toEnd();
  };
  area.put = (text) => {
    area.ready();
    const before = area.textContent;
    document.execCommand("insertText", false, text);
    if (area.textContent === before) {
      const r = inside(),
        words = document.createTextNode(text);
      r.deleteContents();
      r.insertNode(words);
      r.setStartAfter(words);
      r.collapse(true);
    }
    changed();
  };
  const listOf = (n) => (n?.nodeType === 1 ? n : n?.parentElement)?.closest("ol, ul"),
    here = () => {
      const l = listOf(inside()?.startContainer);
      return l && area.contains(l) ? l : null;
    },
    depthOf = (l) => {
      let d = -1;
      for (let x = l; x && x !== area; x = x.parentElement) if (/^(OL|UL)$/.test(x.tagName)) d++;
      return d;
    },
    kindHere = () => {
      const l = here();
      return !l ? null : l.tagName === "UL" ? "b" : l.dataset.t || (depthOf(l) % 2 ? "1" : "a");
    };
  // Whether the first of the chosen words, or the place of the keyboard, is
  // marked in colour.
  const markHere = () => {
    const r = inside();
    let n = r.startContainer;
    if (!r.collapsed)
      n = textNodes(area).find((x) => {
        if (!r.intersectsNode(x.n)) return false;
        return (x.n === r.startContainer ? r.startOffset : 0) < (x.n === r.endContainer ? r.endOffset : x.n.length);
      })?.n;
    const at = (n?.nodeType === 3 ? n.parentElement : n)?.closest('mark, [style*="background"]');
    return at && area.contains(at) && at !== area && !/transparent|, 0\)/.test(at.style.backgroundColor) ? at : null;
  };
  area.is = (what) => {
    if (!inside()) return false;
    if (what in KINDS) return kindHere() === what;
    if (what === "mark") return !!markHere();
    return !!document.queryCommandState?.(what);
  };
  const KINDS = { a: "insertOrderedList", 1: "insertOrderedList", b: "insertUnorderedList" };
  area.list = (kind) => {
    area.ready();
    const now = kindHere();
    // From letters to digits only the look of the list changes.
    if (now && now !== kind && now !== "b" && kind !== "b") here().dataset.t = kind;
    else {
      act(KINDS[kind]);
      const l = here();
      if (l && now !== kind) l.dataset.t = kind;
    }
    changed();
  };
  area.look = (name) => {
    const on = area.is(name);
    const r = inside();
    if (name === "mark" && on && r.collapsed) {
      // While writing: what comes next is after the marked words. The letter
      // without a width holds the place, and is no part of the note.
      const next = document.createTextNode("\u200b");
      markHere().after(next);
      r.setStart(next, 1);
      r.collapse(true);
      choose(r);
    } else if (name === "mark") act("hiliteColor", on ? "transparent" : "#fff08a");
    else act(name);
    changed();
  };
  area.plain = () => {
    if (area.is("mark")) act("hiliteColor", "transparent");
    act("removeFormat");
    changed();
  };
  const keepPlace = () => {
    const r = inside();
    if (r) last = r.cloneRange();
  };
  area.addEventListener("focusout", keepPlace);
  area.addEventListener("focus", () => document.execCommand("defaultParagraphSeparator", false, "div"));
  area.addEventListener("input", empty);
  area.addEventListener("keydown", (e) => {
    if (e.key === "Tab" && here() && !e.ctrlKey && !e.altKey) {
      e.preventDefault();
      act(e.shiftKey ? "outdent" : "indent");
      return changed();
    }
    if (!e.ctrlKey || e.altKey) return;
    const name = { KeyB: "bold", KeyU: "underline", KeyI: "italic" }[e.code];
    if (name && !e.shiftKey) {
      e.preventDefault();
      e.stopPropagation();
      area.look(name);
    } else if (/^Key[ZYAXCV]$/.test(e.code)) e.stopPropagation();
  });
  area.addEventListener("paste", (e) => {
    const html = e.clipboardData?.getData("text/html"),
      text = e.clipboardData?.getData("text/plain");
    if (!html && !text) return e.preventDefault();
    if (!html) return;
    e.preventDefault();
    const page = new DOMParser().parseFromString(html, "text/html"),
      blocks = readRich(page.body, true);
    if (!blocks.length) return;
    const box = node("div");
    if (blocks.length === 1 && !blocks[0].t) box.append(...runNodes(blocks[0].r));
    else box.append(richNodes(blocks));
    document.execCommand("insertHTML", false, box.innerHTML);
    changed();
  });
  const take = (e) => {
    const r = inside();
    if (!r || r.collapsed || !e.clipboardData) return false;
    // The list or the bold that the chosen words are in goes with them, but a
    // part of one line is only words.
    let part = r.cloneContents(),
      el = r.commonAncestorContainer;
    if (el.nodeType !== 1) el = el.parentElement;
    const inLine = el.closest("li");
    for (; el !== area; el = el.parentElement) {
      if (/^(DIV|LI)$/.test(el.tagName) || (inLine && area.contains(inLine) && /^(OL|UL)$/.test(el.tagName))) continue;
      const around = el.cloneNode(false);
      around.append(part);
      part = around;
    }
    const box = node("div");
    box.append(part);
    const blocks = readRich(box);
    e.clipboardData.setData("text/plain", plainOf(blocks));
    e.clipboardData.setData("text/html", officeHtml(blocks));
    e.preventDefault();
    return true;
  };
  area.addEventListener("copy", take);
  area.addEventListener("cut", (e) => {
    if (!take(e)) return;
    document.execCommand("delete");
    changed();
  });
  // A picture or a file that is dropped is not a part of a note.
  area.addEventListener("drop", (e) => e.dataTransfer?.files?.length && e.preventDefault());
  return area;
}
/** The row of buttons over the field. */
function richTools(area) {
  const row = node("div", "", "row richTools"),
    list = [];
  row.setAttribute("role", "toolbar");
  row.setAttribute("aria-label", "עיצוב ההערה");
  const add = (look, title, run, what = null) => {
    const b = button("", run, null, title);
    b.setAttribute("aria-label", title);
    b.append(look);
    // The words that are chosen stay chosen.
    b.onmousedown = (e) => e.preventDefault();
    if (what) {
      b.dataset.look = what;
      list.push([b, what]);
    }
    row.append(b);
  };
  const line = () => row.append(node("i", "", "bar"));
  add(node("b", "ב"), "הדגשה (Ctrl+B)", () => area.look("bold"), "bold");
  add(node("u", "ק"), "קו תחתון (Ctrl+U)", () => area.look("underline"), "underline");
  add(node("em", "נ"), "נטוי (Ctrl+I)", () => area.look("italic"), "italic");
  add(node("span", "מ", "inkSample"), "סימון בצבע", () => area.look("mark"), "mark");
  line();
  add("א. ב.", "מספור באותיות. Tab מכניס רמה פנימה, Shift+Tab מחזיר", () => area.list("a"), "a");
  add("1. 2.", "מספור במספרים", () => area.list("1"), "1");
  add("•", "רשימת נקודות", () => area.list("b"), "b");
  line();
  const step = (name) => () => {
    area.ready();
    document.execCommand(name);
    area.dispatchEvent(new Event("input", { bubbles: true }));
  };
  add(icon("undo"), "ביטול הפעולה (Ctrl+Z)", step("undo"));
  add(icon("redo"), "ביצוע מחדש (Ctrl+Y)", step("redo"));
  add("ניקוי עיצוב", "הסרת ההדגשה, הקו והצבע מהמילים שנבחרו", () => area.plain());
  const show = () => {
    if (!area.isConnected) return document.removeEventListener("selectionchange", show);
    if (!area.contains(getSelection().anchorNode)) return;
    for (const [b, what] of list) {
      const on = area.is(what);
      b.classList.toggle("chosen", on);
      b.setAttribute("aria-pressed", String(on));
    }
  };
  setTimeout(() => document.addEventListener("selectionchange", show));
  area.addEventListener("input", show);
  return row;
}
