// ITC Hub. Classic scripts share one global scope; index.html loads them in this order: core, list, plan, home, views, brief, control, boot.
// Calendar: a month of the person's to-dos by due date. Drag a to-do onto a day to date it, or onto the tray to clear it.
function renderMonth() {
  const td = today();
  const base = /^\d{4}-\d{2}$/.test(ui.month || "") ? ui.month : td.slice(0, 7);
  const [y, m] = base.split("-").map(Number);
  const first = new Date(y, m - 1, 1), last = new Date(y, m, 0);
  $("m-title").textContent = first.toLocaleDateString(undefined, { month: "long", year: "numeric" });
  const start = new Date(y, m - 1, 1 - ((first.getDay() + 6) % 7));
  const weeks = Math.ceil((((first.getDay() + 6) % 7) + last.getDate()) / 7);
  const box = $("month"); box.textContent = "";
  for (let i = 0; i < 7; i++) box.appendChild(el("div", "mdow", new Date(2024, 0, 1 + i).toLocaleDateString(undefined, { weekday: "short" })));
  const chip = (t) => {
    const c = el("div", "mchip " + (SECTIONS[t.section] ? t.section : "later") + (t.done ? " done" : "") + (!t.done && t.due && t.due < td ? " late" : ""));
    c.draggable = true; c.title = t.title + (t.time ? " (" + t.time + ")" : "") + (t.notes ? "\n" + t.notes : "");
    c.addEventListener("dragstart", (e) => { e.dataTransfer.setData("text/plain", t.id); e.dataTransfer.effectAllowed = "move"; });
    c.append(checkbox(t), el("span", null, (t.private ? "🔒 " : "") + (t.time ? t.time + " " : "") + t.title));
    return c;
  };
  const dropOn = (node, due) => {
    node.addEventListener("dragover", (e) => { e.preventDefault(); node.classList.add("over"); });
    node.addEventListener("dragleave", () => node.classList.remove("over"));
    node.addEventListener("drop", (e) => { e.preventDefault(); node.classList.remove("over"); const id = e.dataTransfer.getData("text/plain"); const t = byId(id); if (t && (t.due || null) !== due) write(id, { due }); });
  };
  for (let i = 0; i < weeks * 7; i++) {
    const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i), ds = ymd(d);
    const cell = el("div", "mday" + (d.getMonth() !== m - 1 ? " out" : "") + (ds === td ? " today" : ""));
    cell.appendChild(el("span", "mnum", String(d.getDate())));
    tasks.filter((t) => t.due === ds && (!t.done || ds >= addDays(td, -14))).sort((a, b) => (a.done - b.done) || String(a.time || "").localeCompare(String(b.time || "")) || byOrder(a, b)).forEach((t) => cell.appendChild(chip(t)));
    dropOn(cell, ds); box.appendChild(cell);
  }
  const tray = $("mtray"); tray.textContent = "";
  const undated = tasks.filter((t) => !t.done && !t.due).sort(byOrder);
  tray.appendChild(el("b", null, undated.length ? "No date yet (" + undated.length + "): drag onto a day" : "Everything open has a date. Drag here to clear one."));
  undated.slice(0, 60).forEach((t) => tray.appendChild(chip(t)));
  dropOn(tray, null);
}
const shiftMonth = (n) => { const base = /^\d{4}-\d{2}$/.test(ui.month || "") ? ui.month : today().slice(0, 7); const [y, m] = base.split("-").map(Number); const d = new Date(y, m - 1 + n, 1); ui.month = d.getFullYear() + "-" + pad2(d.getMonth() + 1); saveUi(); renderMonth(); };
$("m-prev").addEventListener("click", () => shiftMonth(-1));
$("m-next").addEventListener("click", () => shiftMonth(1));
$("m-today").addEventListener("click", () => { ui.month = null; saveUi(); renderMonth(); });

function render() {
  if (!ME) return;
  applyFilter();
  const focusId = document.activeElement && document.activeElement.id;
  if (ui.view === "control") { if (canCtl) renderControl(); }
  else if (ui.view === "home") renderHome();
  else if (ui.view === "week") renderWeek();
  else if (ui.view === "month") renderMonth();
  else if (ui.view === "plan") renderPlan();
  else document.querySelectorAll(".col").forEach((c) => { c.textContent = ""; c.dataset.secs.split(" ").forEach((k) => c.appendChild(sectionEl(k))); });
  $("count").textContent = inPerson() ? tasks.filter((t) => !t.done).length + " open" : "";
  if (focusId && !focusId.startsWith("d-")) { const e = $(focusId); if (e) e.focus(); }
}

function setView(v, person) {
  if (person) ui.person = person;
  if (v === "control" && !canCtl) v = "home";
  ui.view = v; if (PERSON_VIEWS.includes(v)) ui.pview = v; saveUi();
  const ids = { home: "homeview", list: "listview", week: "weekview", month: "monthview", plan: "planview", control: "ctlview" };
  Object.keys(ids).forEach((k) => { $(ids[k]).hidden = k !== v; });
  const pv = inPerson();
  $("v-home").setAttribute("aria-pressed", String(v === "home"));
  PEOPLE.forEach((p) => $("p-" + p).setAttribute("aria-pressed", String(pv && ui.person === p)));
  $("v-plan").setAttribute("aria-pressed", String(v === "plan")); $("v-ctl").setAttribute("aria-pressed", String(v === "control"));
  $("toolbar").hidden = !pv;
  PERSON_VIEWS.forEach((k) => $("v-" + k).setAttribute("aria-pressed", String(v === k)));
  $("expand").hidden = $("collapse").hidden = v !== "list";
  render(); renderBrief(currentBrief());
}
$("v-home").addEventListener("click", () => setView("home"));
PEOPLE.forEach((p) => $("p-" + p).addEventListener("click", () => setView(ui.pview, p)));
$("v-list").addEventListener("click", () => setView("list"));
$("v-week").addEventListener("click", () => setView("week"));
$("v-month").addEventListener("click", () => setView("month"));
$("v-ctl").addEventListener("click", () => setView("control"));
$("v-plan").addEventListener("click", () => setView("plan"));

function showErr(e) { const s = $("status"); s.hidden = false; s.textContent = (e && e.code === "quota_exceeded") ? "The list is full. Remove some done items and try again." : "That change didn't save. Check your connection and try again."; }
async function write(id, patch) { if (!col) return; try { await col.doc(id).update(patch); } catch (e) { showErr(e); render(); } }
// Delete a to-do and everything under it in one go. The database keeps a copy for 30 days, so Undo can put it all back.
async function remove(id) {
  if (!col) return;
  const all = []; const walk = (x) => { all.push(x); allTasks.filter((t) => t.parent === x).forEach((c) => walk(c.id)); }; walk(id);
  const t = allTasks.find((x) => x.id === id), n = all.length - 1;
  try {
    const batch = await col.deleteMany(all);
    toast("Deleted “" + clip((t && t.title) || "to-do") + "”" + (n ? " and " + n + " sub-item" + (n > 1 ? "s" : "") : "") + ".", batch);
  } catch (e) { showErr(e); }
}

// The Undo pop-up: shows for 10 seconds after a delete. After that, Home's "Recently deleted" has it for 30 days.
let toastTimer = null;
const clip = (s) => { s = String(s); return s.length > 60 ? s.slice(0, 57) + "…" : s; };
function toast(msg, batch) {
  const box = $("toast"), u = $("toast-undo");
  $("toast-t").textContent = msg; u.hidden = !batch; u.disabled = false;
  u.onclick = () => undo(batch, u);
  box.hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => { box.hidden = true; }, batch ? 10000 : 4000);
}
async function undo(batch, btn) {
  if (btn) btn.disabled = true;
  try {
    const n = await DB.restore(batch);
    toast(n ? "Put back." : "Nothing to put back: it's already there, or it's not yours to see.");
  } catch (e) { if (btn) btn.disabled = false; showErr(e); }
}
function setAll(open) { tasks.forEach((t) => { ui.item[t.id] = open; }); Object.keys(SECTIONS).forEach((k) => { ui.sec[k] = false; }); saveUi(); render(); }
$("expand").addEventListener("click", () => setAll(true));
$("collapse").addEventListener("click", () => setAll(false));
