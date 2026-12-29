// Study sets: the open tabs, kept under a name.
function openTabs() {
  reading.snapshot();
  if (active >= 0) tabs[active].y = window.scrollY;
  return tabs.map((t) => ({
    q: t.data.q,
    label: t.data.label,
    y: Math.round(t.y || 0),
    reading: t.stub ? t.stub.reading : reading.pack(t.data),
    ...(t.pinned ? { pinned: true } : {}),
  }));
}
let restoringSet = false;
async function openSet(set, add = false) {
  if (restoringSet) return;
  restoringSet = true;
  try {
    await restoreSet(set, add);
  } finally {
    restoringSet = false;
    remember();
  }
}
async function restoreSet(set, add) {
  dialog.close();
  if (!add && tabs.length) {
    // The tabs which are put away can be brought back.
    if (set !== prefs.before)
      prefs.before = { tabs: openTabs(), at: Math.max(0, active) };
    else prefs.before = null;
    tabs = [];
    active = -1;
  }
  let failed = 0;
  for (let t of set.tabs) await openRef(t.q, true);
  // Opening a tab notes where the one before it stood, so the places are
  // put back only when all of them are open.
  for (let t of set.tabs) {
    let i = tabs.findIndex((x) => x.data.label === t.label);
    if (i < 0) failed++;
    else {
      tabs[i].y = t.y || 0;
      reading.unpack(tabs[i].data, t.reading);
      if (t.pinned) tabs[i].pinned = true;
    }
  }
  if (tabs.length) {
    reading.unbind();
    tidyTabs();
    const want = set.tabs[set.at] || set.tabs[0];
    let first = tabs.findIndex((x) => x.data.label === want.label);
    active = -1;
    show(Math.max(0, first));
  }
  save();
  if (failed) notice(failed + " מקורות לא נפתחו");
}
function studySets() {
  modal("סדרי לימוד");
  let form = node("form", "", "row"),
    field = node("input"),
    keep = node("button", "שמירת הלשוניות הפתוחות", "primary");
  field.placeholder = "שם הסדר, למשל חבורה בתערובות";
  field.setAttribute("aria-label", "שם הסדר");
  field.maxLength = 60;
  field.className = "grow";
  keep.type = "submit";
  form.append(field, keep);
  form.onsubmit = async (e) => {
    e.preventDefault();
    let name = field.value.trim();
    if (!name) {
      field.focus();
      return;
    }
    let old = prefs.sets.find((s) => s.name === name);
    if (old && !confirm("כבר יש סדר בשם הזה. להחליף אותו?")) return;
    prefs.sets = [
      { name, tabs: openTabs(), at: Math.max(0, active) },
      ...prefs.sets.filter((s) => s !== old),
    ];
    await save();
    studySets();
  };
  if (tabs.length) panel.append(form);
  else if (!prefs.sets.length)
    panel.append(node("p", "פתח כמה מקורות בלשוניות, ואז שמור אותם כאן בשם."));
  if (prefs.before?.tabs.length)
    panel.append(button("חזרה ללשוניות הקודמות", () => openSet(prefs.before)));
  for (let s of prefs.sets) {
    let row = node("div", "", "row"),
      b = button("", () => openSet(s), "shelf");
    b.className = "entry result";
    b.append(
      node("strong", s.name),
      node("small", s.tabs.map((t) => t.label).join(" · ")),
    );
    row.append(b);
    if (tabs.length)
      row.append(
        button("", () => openSet(s, true), "plus", "הוספה ללשוניות הפתוחות"),
      );
    row.append(
      button(
        "",
        () => {
          if (!confirm("למחוק את הסדר ״" + s.name + "״?")) return;
          prefs.sets = prefs.sets.filter((x) => x !== s);
          save();
          studySets();
        },
        "x",
        "מחיקה",
      ),
    );
    panel.append(row);
  }
}

