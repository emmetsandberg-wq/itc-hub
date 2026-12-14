// ITC Hub. Classic scripts share one global scope; index.html loads them in this order: core, list, plan, home, views, brief, control, boot.
// A date control: shows the date (or "+ date"); click opens a date picker that saves on change.
function dateEl(t) {
  if (editingDate === t.id) {
    const inp = document.createElement("input"); inp.type = "date"; inp.className = "dpick"; inp.id = "d-" + t.id; inp.value = t.due || "";
    inp.setAttribute("aria-label", "Due date for " + t.title);
    let saved = false;
    const save = () => { if (saved) return; saved = true; const v = inp.value || null; editingDate = null; if (v !== (t.due || null)) write(t.id, { due: v }); else render(); };
    inp.addEventListener("change", save);
    inp.addEventListener("blur", save);
    inp.addEventListener("keydown", (e) => { if (e.key === "Escape") { saved = true; editingDate = null; render(); } if (e.key === "Enter") save(); });
    setTimeout(() => { inp.focus(); try { inp.showPicker && inp.showPicker(); } catch (e) {} }, 0);
    return inp;
  }
  const b = document.createElement("button"); b.type = "button";
  const label = fmtWhen(t);
  b.className = "date" + (label ? "" : " empty") + (!t.done && t.due && t.due < today() ? " late" : "");
  b.textContent = label || "+ date";
  b.setAttribute("aria-label", (t.due ? "Change date for " : "Add a date to ") + t.title);
  b.addEventListener("click", (e) => { e.stopPropagation(); editingDate = t.id; render(); });
  return b;
}

function addInput(section, parent) {
  const row = document.createElement("li"); row.className = "addrow";
  const plus = document.createElement("span"); plus.textContent = "+";
  const inp = document.createElement("input");
  inp.id = "add-" + (parent || section); inp.placeholder = parent ? "Add a sub-item" : "Add to " + SECTIONS[section];
  inp.setAttribute("aria-label", inp.placeholder); inp.maxLength = 200;
  inp.addEventListener("keydown", async (e) => {
    if (e.key === "Escape") { addingUnder = null; render(); return; }
    if (e.key !== "Enter") return;
    const title = inp.value.trim(); if (!title || !col) return;
    inp.value = "";
    const doc = Object.assign({ title, notes: "", section, parent: parent || null, due: null, time: null, done: false, doneAt: null, createdAt: new Date().toISOString(), order: Date.now() }, newOwnership(section, parent));
    try { await col.add(doc); } catch (err) { showErr(err); }
  });
  row.append(plus, inp);
  return row;
}

function checkbox(t) {
  const cb = document.createElement("input"); cb.type = "checkbox"; cb.className = "chk"; cb.checked = !!t.done;
  cb.setAttribute("aria-label", "Done: " + t.title);
  cb.addEventListener("change", () => write(t.id, { done: cb.checked, doneAt: cb.checked ? new Date().toISOString() : null }));
  return cb;
}

function itemEl(t) {
  const li = document.createElement("li"); if (t.done) li.className = "done";
  const children = kids(t.id).filter((c) => !c.done || showDone[t.section]);
  const expandable = children.length > 0 || !!t.notes || addingUnder === t.id;
  const open = isOpen(t) || addingUnder === t.id;
  const row = document.createElement("div"); row.className = "row";
  const tog = document.createElement("button"); tog.type = "button"; tog.className = "tog" + (open ? "" : " shut"); tog.textContent = "▾";
  tog.setAttribute("aria-label", (open ? "Collapse " : "Expand ") + t.title); tog.setAttribute("aria-expanded", String(open));
  if (!expandable) tog.disabled = true;
  const flip = () => { ui.item[t.id] = !open; saveUi(); render(); };
  tog.addEventListener("click", flip);
  const cb = checkbox(t); cb.id = "c-" + t.id;
  const title = document.createElement("span"); title.className = "t" + (expandable ? " click" : ""); title.textContent = (t.private ? "🔒 " : "") + t.title; title.title = t.title + (t.private ? " (private: only " + ownerOf(t) + " sees it)" : "");
  if (expandable) title.addEventListener("click", flip);
  const acts = document.createElement("span"); acts.className = "acts";
  const add = document.createElement("button"); add.type = "button"; add.textContent = "＋"; add.setAttribute("aria-label", "Add a sub-item under " + t.title);
  add.addEventListener("click", () => { addingUnder = t.id; ui.item[t.id] = true; saveUi(); render(); const i = $("add-" + t.id); if (i) i.focus(); });
  const del = document.createElement("button"); del.type = "button"; del.className = "x"; del.textContent = "×"; del.setAttribute("aria-label", "Remove " + t.title);
  del.addEventListener("click", () => remove(t.id));
  const hb = handleBtn({ key: "t-" + t.id, taskId: t.id, title: t.title, details: [t.notes, t.due ? "Due " + t.due + (t.time ? " " + t.time : "") : "", "Section: " + (SECTIONS[t.section] || "")].filter(Boolean).join("\n") });
  if (hb && !t.done) acts.append(hb);
  acts.append(...[ownerBtn(t), lockBtn(t), add, del].filter(Boolean));
  row.append(tog, cb); if (t.type) { row.classList.add("typed"); row.appendChild(typeIcon(t)); }
  row.append(title, dateEl(t), acts);
  li.appendChild(row);
  if (open && expandable) {
    if (t.notes) { const n = document.createElement("div"); n.className = "note"; n.textContent = t.notes; li.appendChild(n); }
    const ul = document.createElement("ul");
    children.forEach((c) => ul.appendChild(itemEl(c)));
    if (addingUnder === t.id) ul.appendChild(addInput(t.section, t.id));
    if (ul.childNodes.length) li.appendChild(ul);
  }
  return li;
}

function sectionEl(key) {
  const s = document.createElement("section"); s.className = "sec " + key + (ui.sec[key] ? " closed" : "");
  const top = tasks.filter((t) => t.section === key && !t.parent).sort(byOrder);
  const openCount = tasks.filter((t) => t.section === key && !t.done).length;
  const h = document.createElement("h2"); const b = document.createElement("button"); b.type = "button";
  b.setAttribute("aria-expanded", String(!ui.sec[key]));
  const car = document.createElement("span"); car.className = "car"; car.textContent = "▾";
  const name = document.createElement("span"); name.textContent = SECTIONS[key];
  const n = document.createElement("span"); n.className = "n"; n.textContent = openCount ? String(openCount) : "";
  b.append(car, name, n); b.addEventListener("click", () => { ui.sec[key] = !ui.sec[key]; saveUi(); render(); });
  h.appendChild(b); s.appendChild(h);
  const body = document.createElement("div"); body.className = "body";
  const ul = document.createElement("ul");
  top.filter((t) => !t.done).forEach((t) => ul.appendChild(itemEl(t)));
  if (showDone[key]) top.filter((t) => t.done).forEach((t) => ul.appendChild(itemEl(t)));
  ul.appendChild(addInput(key, null));
  body.appendChild(ul);
  const doneCount = tasks.filter((t) => t.section === key && t.done).length;
  if (doneCount) {
    const db = document.createElement("button"); db.type = "button"; db.className = "donebtn";
    db.textContent = showDone[key] ? "Hide done" : "Show " + doneCount + " done";
    db.addEventListener("click", () => { showDone[key] = !showDone[key]; render(); });
    body.appendChild(db);
  }
  s.appendChild(body);
  return s;
}

function cardEl(t) {
  const c = document.createElement("div"); c.className = "card " + (SECTIONS[t.section] ? t.section : "later");
  const cb = checkbox(t);
  const tt = document.createElement("div"); tt.className = "ct"; tt.textContent = (t.private ? "🔒 " : "") + t.title;
  const meta = document.createElement("div"); meta.className = "cm";
  const tag = document.createElement("span"); tag.className = "tag"; tag.textContent = SECTIONS[t.section] || "Everything else";
  meta.appendChild(tag);
  if (ownerOf(t) === "Both") { const b = document.createElement("span"); b.className = "own o-Both"; b.textContent = "Both"; meta.appendChild(b); }
  const p = t.parent && byId(t.parent); if (p) { const ps = document.createElement("span"); ps.textContent = "in " + p.title; meta.appendChild(ps); }
  if (t.time) { const ti = document.createElement("span"); ti.textContent = t.time; meta.appendChild(ti); }
  meta.appendChild(dateEl(t));
  if (t.type) { c.classList.add("typed"); c.append(cb, typeIcon(t), tt, meta); } else c.append(cb, tt, meta);
  return c;
}

function renderWeek() {
  const td = today();
  const open = tasks.filter((t) => !t.done);
  const overdue = open.filter((t) => t.due && t.due < td).sort((a, b) => a.due.localeCompare(b.due));
  const wk = $("week"); wk.textContent = "";
  const days = [];
  if (overdue.length) days.push({ key: "overdue", label: "Overdue", sub: String(overdue.length), items: overdue });
  for (let i = 0; i < 7; i++) {
    const d = addDays(td, i), dt = parse(d);
    days.push({ key: d, label: i === 0 ? "Today" : i === 1 ? "Tomorrow" : dt.toLocaleDateString(undefined, { weekday: "long" }), sub: (dt.getMonth() + 1) + "/" + dt.getDate(), items: open.filter((t) => t.due === d).sort(byOrder), today: i === 0 });
  }
  wk.style.setProperty("--days", String(days.length));
  days.forEach((d) => {
    const el = document.createElement("div"); el.className = "day" + (d.today ? " today" : "") + (d.key === "overdue" ? " overdue" : "");
    const h = document.createElement("h3"); h.textContent = d.label; const sm = document.createElement("small"); sm.textContent = d.sub; h.appendChild(sm);
    el.appendChild(h);
    if (d.items.length) d.items.forEach((t) => el.appendChild(cardEl(t)));
    else { const n = document.createElement("div"); n.className = "none"; n.textContent = "Nothing due"; el.appendChild(n); }
    wk.appendChild(el);
  });
  const later = open.filter((t) => t.due && t.due > addDays(td, 6)).length;
  const nod = open.filter((t) => !t.due).length;
  const nd = $("nodate"); nd.textContent = "";
  nd.append(document.createTextNode(later + " due later, " + nod + " without a date. "));
  const go = document.createElement("button"); go.type = "button"; go.textContent = "Add dates in the list";
  go.addEventListener("click", () => setView("list"));
  nd.appendChild(go);
}

// Reference (Home): every open item that isn't in Needs me, as collapsed project chips with counts.
// One chip opens at a time; its items show below as dimmed one-line rows (rowEl, home.js).
const PROJECT_ORDER = ["The show", "AI infra", "Business", "Consulting", "Civic Action", "Texas", "Marshall", "Pages", "Retreat", "Outreach", "Personal"];
let refOpen = null;
function refEl(owners, need) {
  const skip = new Set(need.map((t) => t.id));
  const mine = (t) => owners.some((p) => forPerson(p)(t));
  const open = allTasks.filter((t) => !t.done && mine(t));
  const parents = new Set(open.map((t) => t.parent).filter(Boolean));
  const groups = {};
  open.filter((t) => !skip.has(t.id) && !parents.has(t.id)).forEach((t) => { const p = t.project || "Other"; (groups[p] = groups[p] || []).push(t); });
  const rank = (p) => { const i = PROJECT_ORDER.indexOf(p); return i < 0 ? PROJECT_ORDER.length : i; };
  const names = Object.keys(groups).sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));

  const box = el("div", "href"); box.id = "home-ref";
  const total = names.reduce((n, p) => n + groups[p].length, 0); box.dataset.n = String(total);
  const h = el("h3", "nhead"); h.append(el("span", null, "Reference"), el("small", null, String(total))); box.appendChild(h);
  if (!names.length) { box.appendChild(el("div", "none", "Nothing else open.")); return box; }
  const chips = el("div", "rchips"); chips.setAttribute("role", "group"); chips.setAttribute("aria-label", "Reference by project");
  names.forEach((p) => {
    const c = el("button", "rchip" + (refOpen === p ? " on" : ""), p + " · " + groups[p].length); c.type = "button";
    c.setAttribute("aria-expanded", String(refOpen === p)); c.setAttribute("aria-controls", "home-ref-list");
    c.addEventListener("click", () => {
      refOpen = refOpen === p ? null : p;
      const n = refEl(owners, need); box.replaceWith(n);
      const b = [...n.querySelectorAll(".rchip")].find((x) => x.textContent.startsWith(p + " · ")); if (b) b.focus();
    });
    chips.appendChild(c);
  });
  box.appendChild(chips);
  if (refOpen && groups[refOpen]) {
    const l = el("div", "needs rlist"); l.id = "home-ref-list";
    groups[refOpen].slice().sort((a, b) => String(a.due || "9").localeCompare(String(b.due || "9")) || byOrder(a, b)).forEach((t) => l.appendChild(rowEl(t, true)));
    box.appendChild(l);
  }
  return box;
}
