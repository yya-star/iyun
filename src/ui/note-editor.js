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
  // An empty item is its letter alone, with no space that trimming would take.
  return blocks.map((x, i) => [marks[i], lineText(x)].filter(Boolean).join(" ")).join("\n");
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
const JOINT = "———";
/** Several notes joined to one text, with JOINT between them, each with its own
 *  look. The text of a note is kept without empty ends, and so are its lines. */
function joinRich(list) {
  if (!list.some((n) => richOf(n))) return undefined;
  return list.flatMap((n, i) => [...(i ? plainBlocks(JOINT) : []), ...trimLines(richOf(n) || plainBlocks(n.text))]);
}
function trimLines(blocks) {
  const blank = (x) => !x.t && !lineText(x).trim(),
    out = blocks.map((x) => ({ ...x, r: x.r.map((r) => [...r]) }));
  while (out.length && blank(out[0])) out.shift();
  while (out.length && blank(out.at(-1))) out.pop();
  const trim = (x, side) => {
    while (x?.r.length) {
      const run = x.r.at(side === "trimStart" ? 0 : -1);
      run[0] = run[0][side]();
      if (run[0]) break;
      side === "trimStart" ? x.r.shift() : x.r.pop();
    }
  };
  if (out.length && !out[0].t) trim(out[0], "trimStart");
  trim(out.at(-1), "trimEnd");
  return out;
}
/** The look of each part of a note that was joined, or null. */
function richParts(n, count) {
  const rich = richOf(n);
  if (!rich) return null;
  const parts = [[]];
  for (const x of rich) !x.t && lineText(x) === JOINT ? parts.push([]) : parts.at(-1).push(x);
  return parts.length === count ? parts : null;
}

// From the lines to elements.
// In the field the marker is a colour of the words, as the browser itself
// writes it: only so can its own commands take the marker away again.
const MARKER = "#fff08a";
function runNodes(r, writing = false) {
  return r.map(([text, look]) => {
    let out = document.createTextNode(text);
    for (const k of look) {
      const box = node(k === "h" && writing ? "span" : LOOKS[k]);
      if (k === "h" && writing) box.style.backgroundColor = MARKER;
      box.append(out);
      out = box;
    }
    return out;
  });
}
function richNodes(blocks, writing = false) {
  const out = document.createDocumentFragment();
  let open = [];
  for (const x of blocks) {
    if (!x.t) {
      open = [];
      const line = node("div");
      line.append(...(x.r.length ? runNodes(x.r, writing) : [node("br")]));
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
    line.append(...(x.r.length ? runNodes(x.r, writing) : [node("br")]));
    open[d].append(line);
  }
  return out;
}

// From elements to the lines. `pasted`: from another program, whose spaces and
// ends of lines are not its text, and whose lists may be written as in Word.
function readRich(root, pasted = false) {
  const out = [],
    // Lines whose spaces are their text, as in <pre>.
    exact = new Set();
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
  const walk = (el, look, list, keep) => {
    for (const n of el.childNodes) {
      if (n.nodeType === 3) {
        let text = n.data.replace(/\u200b/g, "").replace(/\u00a0/g, " ");
        // Between the parts of a table or of a list there are no words.
        if (pasted && /^(TABLE|TBODY|THEAD|TFOOT|TR|OL|UL)$/.test(el.tagName) && !text.trim()) continue;
        if (!keep) {
          text = text.replace(/\s+/g, " ");
          if (!line || !lineText(line)) text = text.trimStart();
        }
        // An end of line that is typed as a letter, inside a paragraph.
        const parts = text.split("\n");
        parts.forEach((s, i) => {
          if (i) list ? put("\n", look, list) : (line || start(list), (line = null));
          if (s) put(s, look, list);
          if (keep && line) exact.add(line);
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
      if (tag === "MARK" || /mso-highlight:\s*(?!none)\w/i.test(css)) has.add("h");
      else if (back)
        /transparent|initial|rgba\(.*, 0\)/.test(back) || /^(white|#fff(fff)?|rgb\(255, 255, 255\))$/i.test(back) ? has.delete("h") : !pasted && has.add("h");
      const next = Object.keys(LOOKS).filter((k) => has.has(k)).join("");
      const exactly = keep || tag === "PRE" || /^(pre|pre-wrap|pre-line|break-spaces)$/.test(s?.whiteSpace || "");
      // A row of a table is one line, with a tab between its cells. A table that
      // only sets out a page, with several lines in a cell, is read by lines.
      if (pasted && tag === "TR" && n.children.length > 1) {
        const cells = [...n.children].map((c) => readRich(c, true).filter((x) => lineText(x)));
        if (cells.every((c) => c.length < 2)) {
          line = null;
          start(list);
          cells.forEach((c, i) => {
            if (i) put("\t", "", list);
            for (const [text, mine] of c[0]?.r || []) put(text, mine, list);
          });
          line = null;
          continue;
        }
      }
      if (/^(OL|UL)$/.test(tag)) {
        const d = list ? list.d + 1 : 0;
        line = null;
        walk(n, look, { t: kindOf(n, d), d }, exactly);
        line = null;
        continue;
      }
      if (!/^(P|DIV|LI|H[1-6]|TR|TD|TH|BLOCKQUOTE|SECTION|ARTICLE|PRE|TABLE|DT|DD)$/.test(tag)) {
        walk(n, next, list, exactly);
        continue;
      }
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
      walk(n, next, own, exactly);
      if (pasted && tag === "P" && out.length === at && !line) start(own);
      line = null;
    }
  };
  walk(root, "", null, !pasted);
  for (const x of out) {
    // The break that holds an empty line open is not a part of it.
    const last = x.r.at(-1);
    if (last && x.t) last[0] = last[0].replace(/\n$/, "");
    if (last && pasted && !exact.has(x)) last[0] = last[0].trimEnd();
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
        text: [marks[i], lineText(x)].filter(Boolean).join(" "),
        runs: x.r,
        ...(x.t ? { list: { id: listSeq, kind: x.t, depth: x.d || 0, mark: marks[i] } } : {}),
      };
    })
    // A line of a list that is empty still has its letter.
    .filter((x) => x.list || x.runs.some((r) => r[0].trim()));
}
/** A note in the lists of notes. */
function noteBody(n) {
  const rich = richOf(n);
  if (!rich) return node("p", n.text, "noteBody");
  const box = node("div", "", "noteBody richText");
  box.append(richNodes(rich));
  return box;
}

// The type of the clipboard for words that go from a note to a note.
const OWN = "application/x-iyun-note";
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
      area.replaceChildren(richNodes(blocks, true));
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
    // A list with no words in it is nothing written.
    get: () => {
      const blocks = readRich(area);
      return blocks.some((x) => lineText(x).trim()) ? plainOf(blocks) : "";
    },
    set: (text) => {
      fill(text ? plainBlocks(text) : []);
      empty();
    },
  });
  Object.defineProperty(area, "rich", {
    get: () => {
      const blocks = readRich(area);
      return hasLook(blocks) && blocks.some((x) => lineText(x).trim()) ? blocks : undefined;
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
      // The browser moves the keyboard to the start of the line. It goes back
      // to its place among the letters.
      const r = inside(),
        line = (r.startContainer.nodeType === 1 ? r.startContainer : r.startContainer.parentElement).closest("li, div"),
        words = r.collapsed && line.textContent;
      let at = -1;
      if (words) {
        const before = document.createRange();
        before.selectNodeContents(area);
        before.setEnd(r.startContainer, r.startOffset);
        at = before.toString().length;
      }
      const first = !r.startOffset;
      act(KINDS[kind]);
      if (at >= 0) {
        const to = textNodes(area).find((x) => (first ? x.start + x.n.length > at : x.start + x.n.length >= at));
        if (to) {
          const again = document.createRange();
          again.setStart(to.n, at - to.start);
          choose(again);
        }
      } else if (!here() && inside()?.startContainer === area) {
        // In an empty field it stays before the new list.
        const li = area.querySelector("li"),
          again = document.createRange();
        if (li) {
          again.setStart(li, 0);
          choose(again);
        }
      }
      const l = here();
      if (l && now !== kind) l.dataset.t = kind;
    }
    changed();
  };
  area.look = (name) => {
    const on = area.is(name);
    const r = inside();
    if (name === "mark" && on && r.collapsed) {
      // While writing: what comes next is not marked. A letter without a width
      // holds the place, and is no part of the note. All by commands of the
      // browser, so that undo and redo know of them.
      document.execCommand("insertText", false, "\u200b");
      const at = inside(),
        one = document.createRange();
      one.setStart(at.startContainer, at.startOffset - 1);
      one.setEnd(at.startContainer, at.startOffset);
      choose(one);
      act("hiliteColor", "transparent");
      getSelection().collapseToEnd();
    } else if (name === "mark") act("hiliteColor", on ? "transparent" : MARKER);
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
      const l = here();
      if (l?.tagName === "OL") l.dataset.t ||= kindHere();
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
    e.preventDefault();
    const get = (type) => e.clipboardData?.getData(type) || "",
      html = get("text/html"),
      text = get("text/plain").replace(/\r\n?/g, "\n");
    let blocks = null;
    // From a note, exactly as it was there.
    try {
      blocks = cleanRich(JSON.parse(get(OWN) || "null"));
    } catch {}
    if (!blocks && html) {
      blocks = readRich(new DOMParser().parseFromString(html, "text/html").body, true);
      // Without a look the plain text is better: its lines and its spaces are
      // those that were copied.
      if (text && !hasLook(blocks)) blocks = null;
      else if (blocks.length === 1 && !blocks[0].t && blocks[0].r.length) {
        const r = blocks[0].r;
        if (/^\s/.test(text)) r[0][0] = " " + r[0][0].trimStart();
        if (/\s$/.test(text)) r.at(-1)[0] = r.at(-1)[0].trimEnd() + " ";
      }
    }
    if (!blocks && text) blocks = plainBlocks(text);
    if (!blocks?.length) return;
    // Into a line of a list: the lines stay together in it.
    if (here() && !blocks.some((x) => x.t)) blocks = [{ r: blocks.flatMap((x, i) => (i ? [["\n", ""], ...x.r] : x.r)) }];
    // Plain items into an item that has words: the ends join those around them.
    const item = here() && inside().startContainer.parentElement?.closest("li");
    if (item?.textContent && blocks.every((x) => x.t && !x.d && !x.r.some((r) => r[1])) && depthOf(here()) === 0) {
      document.execCommand("insertText", false, blocks.map(lineText).join("\n"));
      return changed();
    }
    const box = node("div");
    if (blocks.length === 1 && !blocks[0].t) box.append(...runNodes(blocks[0].r, true));
    else box.append(richNodes(blocks, true));
    // An empty line at the edge is only the end of the line beside it.
    if (blocks.length > 1)
      for (const [x, line] of [
        [blocks[0], box.firstChild],
        [blocks.at(-1), box.lastChild],
      ])
        if (!x.t && !lineText(x)) line.replaceWith(node("br", "", "Apple-interchange-newline"));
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
    const blocks = readRich(box),
      said = getSelection().toString(),
      words = (x) => x && !x.t && lineText(x);
    // An end of line that was chosen at the edge goes with the words, and an
    // item of a list of which nothing was chosen does not.
    if (/\n$/.test(said) && words(blocks.at(-1))) blocks.push({ r: [] });
    if (/^\n/.test(said) && words(blocks[0])) blocks.unshift({ r: [] });
    if (blocks.length > 1 && blocks.at(-1).t && !lineText(blocks.at(-1))) blocks.pop();
    e.clipboardData.setData("text/plain", plainOf(blocks));
    e.clipboardData.setData("text/html", officeHtml(blocks));
    e.clipboardData.setData(OWN, JSON.stringify(blocks));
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
