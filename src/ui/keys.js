// Keys of the browser inside the window: reloading the page would close the
// tabs and lose what is being written, and printing with no source open would
// print an empty page.
window.addEventListener(
  "keydown",
  (e) => {
    const reload = e.key === "F5" || (e.ctrlKey && e.code === "KeyR"),
      emptyPrint = e.ctrlKey && e.code === "KeyP" && !current();
    if (reload || emptyPrint) e.preventDefault();
  },
  true,
);
document.onkeydown = (e) => {
  if (dialog.open || menuKeys(e)) return;
  if (e.key === "F4" && !e.altKey) {
    e.preventDefault();
    // First to the tree, and once more to close it.
    if (viewing("books") && !dockEl.contains(document.activeElement)) {
      id("dockFilter").focus();
      id("dockFilter").select();
    } else toggleTree();
    return;
  }
  if (e.key == "Escape") {
    if (closeSearchPage()) return;
    if (document.activeElement === id("filterComments")) {
      id("findComment").click();
      return;
    }
    if (!id("finder").hidden) {
      closeFind();
      return;
    }
    if (!document.body.classList.contains("focus") && unpick()) return;
    document.body.classList.remove("focus");
    dismiss();
    q.focus();
    q.select();
    return;
  }
  if (e.ctrlKey && e.code == "KeyL") {
    e.preventDefault();
    if (!current()) closeSearchPage();
    q.focus({ preventScroll: true });
    q.select();
    return;
  }
  if (e.ctrlKey && !e.shiftKey && !e.altKey && e.code == "KeyK") {
    e.preventDefault();
    openActions();
    return;
  }
  if (tabKeys(e)) return;
  // The keys of the list of commands (commands.js).
  const command = keyCommand(e);
  if (command) {
    e.preventDefault();
    if (!BESIDE_SEARCH.includes(command.id)) closeSearchPage();
    command.run();
    return;
  }
  if (!current() || searchPageOpen()) return;
  if (
    e.ctrlKey &&
    ["Equal", "Minus", "NumpadAdd", "NumpadSubtract"].includes(e.code)
  ) {
    e.preventDefault();
    prefs.size = Math.max(
      15,
      Math.min(
        48,
        Number(prefs.size) + (["Equal", "NumpadAdd"].includes(e.code) ? 1 : -1),
      ),
    );
    apply();
    save();
    return;
  }
  if (
    prefs.arrows &&
    ["ArrowDown", "ArrowUp"].includes(e.key) &&
    !e.ctrlKey &&
    !e.altKey &&
    !e.shiftKey &&
    !e.metaKey &&
    !e.target.closest("input,textarea,select,[contenteditable]") &&
    step(e.key === "ArrowDown" ? 1 : -1, e.repeat)
  ) {
    e.preventDefault();
    return;
  }
  if (e.key === "F3" && !walkBar.hidden && id("finder").hidden) {
    e.preventDefault();
    const to = walk.i + (e.shiftKey ? -1 : 1);
    if (to >= 0 && to < walk.found.total) openFound(walk.found, to);
    return;
  }
  if (
    e.altKey &&
    !e.ctrlKey &&
    !e.shiftKey &&
    ["ArrowLeft", "ArrowRight"].includes(e.key)
  ) {
    e.preventDefault();
    travel(e.key === "ArrowLeft" ? -1 : 1);
    return;
  }
  if (e.ctrlKey && !e.shiftKey && e.code == "KeyH") {
    e.preventDefault();
    brush();
    return;
  }
  if (e.ctrlKey && e.shiftKey && e.code == "KeyC") {
    e.preventDefault();
    copyChosen(true);
    return;
  }
  // In a field these keys choose words, as everywhere.
  if (
    e.ctrlKey &&
    e.shiftKey &&
    ["ArrowLeft", "ArrowRight"].includes(e.key) &&
    !e.target.closest("input,textarea,select,[contenteditable]")
  ) {
    e.preventDefault();
    moveTab(active, active + (e.key === "ArrowLeft" ? 1 : -1));
    return;
  }
  if (
    !e.ctrlKey &&
    !e.altKey &&
    !e.metaKey &&
    !e.isComposing &&
    !e.target.closest("input,textarea,select,[contenteditable]") &&
    window.getSelection().isCollapsed &&
    /^[א-תa-zA-Z0-9]$/.test(e.key)
  ) {
    e.preventDefault();
    fill(e.key);
    return;
  }
};
