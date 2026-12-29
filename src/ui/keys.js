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
    q.focus({ preventScroll: true });
    q.select();
  }
  if (e.ctrlKey && !e.shiftKey && !e.altKey && e.code == "KeyK") {
    e.preventDefault();
    openActions();
    return;
  }
  if (e.ctrlKey && e.shiftKey && e.code == "KeyF") {
    e.preventDefault();
    openSearch();
    return;
  }
  if (tabKeys(e)) return;
  if (!current()) return;
  if (e.ctrlKey && e.code == "KeyE") {
    e.preventDefault();
    openRelated();
    return;
  }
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
  if (e.key === "F9") {
    e.preventDefault();
    setMarkers(prefs.markers === "off" ? "native" : "off");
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
  if (e.altKey && ["PageDown", "PageUp"].includes(e.key)) {
    e.preventDefault();
    id(e.key === "PageDown" ? "next" : "prev").click();
    return;
  }
  if (e.key === "F6") {
    e.preventDefault();
    togglePoints();
    return;
  }
  if (e.ctrlKey && e.shiftKey && ["ArrowLeft", "ArrowRight"].includes(e.key)) {
    e.preventDefault();
    moveTab(active, active + (e.key === "ArrowLeft" ? 1 : -1));
    return;
  }
  if (e.ctrlKey && e.code == "KeyP") {
    e.preventDefault();
    pageSetup();
    return;
  }
  if (e.ctrlKey && e.code == "KeyM") {
    e.preventDefault();
    editNote();
    return;
  }
  if (e.key == "F7") {
    e.preventDefault();
    togglePane();
    return;
  }
  if (e.key == "F8") {
    e.preventDefault();
    id("full").click();
  }
  if (e.ctrlKey && e.code == "KeyF") {
    e.preventDefault();
    id("find").click();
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
  if (e.ctrlKey && e.code == "KeyD") {
    e.preventDefault();
    id("bookmark").click();
  }
};
