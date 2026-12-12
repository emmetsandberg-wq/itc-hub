// ITC Hub. Classic scripts share one global scope; index.html loads them in this order: core, list, plan, home, views, brief, control, boot.
// Owners: Emmet | Roman | Both. A task without one is Emmet's (the database agrees). Private: only its owner sees it.
const ownerOf = (t) => t.owner || "Emmet";
const forPerson = (p) => (t) => ownerOf(t) === p || ownerOf(t) === "Both";
const inPerson = () => PERSON_VIEWS.includes(ui.view);
const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
function applyFilter() { tasks = inPerson() ? allTasks.filter(forPerson(ui.person)) : allTasks.slice(); }
function subtree(id) { const all = []; const walk = (x) => { all.push(x); allTasks.filter((c) => c.parent === x).forEach((c) => walk(c.id)); }; walk(id); return all; }
function newOwnership(section, parent) {
  const p = parent && allTasks.find((t) => t.id === parent);
  const owner = p ? ownerOf(p) : (inPerson() ? ui.person : ME.person);
  const priv = p ? !!p.private : section === "personal";
  return { owner, private: priv && owner === ME.person };
}
function ownerBtn(t) {
  const o = ownerOf(t);
  const b = el("button", "own o-" + o, o === "Both" ? "Both" : o[0]); b.type = "button";
  const next = o === "Emmet" ? "Roman" : o === "Roman" ? "Both" : "Emmet";
  b.title = "Owner: " + o + ". Click to make it " + (next === "Both" ? "both of yours" : next + "'s") + ".";
  b.setAttribute("aria-label", b.title);
  b.addEventListener("click", async (e) => {
    e.stopPropagation();
    // A private to-do can't go to someone else: handing it over makes it shared.
    for (const id of subtree(t.id)) await write(id, next === ME.person ? { owner: next } : { owner: next, private: false });
  });
  return b;
}
function lockBtn(t) {
  if (ownerOf(t) !== ME.person || t.parent) return null;
  const b = el("button", "lock", t.private ? "🔒" : "🔓"); b.type = "button";
  b.title = t.private ? "Private: only you see it. Click to share it." : "Shared. Click to make it private (only you will see it).";
  b.setAttribute("aria-label", b.title);
  b.addEventListener("click", async (e) => { e.stopPropagation(); for (const id of subtree(t.id)) await write(id, { private: !t.private }); });
  return b;
}

// Home: the signed-in person's own day and week. Left: today (meetings, overdue, due today, Now).
// Right: the week (priorities they keep here, meetings ahead, to-dos due). Meetings come from the office,
// which writes briefs/week-<Person> = { updatedAt, meetings: [{ date, time, title, where, link }], priorities: [{ id, text, done }] }.
function weekDoc(p) { return briefDocs["week-" + p] || {}; }
function meetingsOf(p) { const m = weekDoc(p).meetings; return Array.isArray(m) ? m.filter((x) => x && x.date && x.title) : []; }
function mtgEl(m, withDay) {
  const r = el("div", withDay ? "mtg wide" : "mtg");
  const when = (withDay ? fmtWhen({ due: m.date }) + (m.time ? ", " : "") : "") + (m.time || (withDay ? "" : "All day"));
  r.appendChild(el("span", "mt", when));
  const t = el("span", "mn");
  if (safeLink(m.link)) t.appendChild(linkEl(m.link, String(m.title))); else t.textContent = String(m.title);
  if (m.where) t.appendChild(el("small", null, " · " + String(m.where)));
  r.appendChild(t);
  return r;
}
async function savePriorities(p, list) {
  const cur = weekDoc(p);
  briefDocs["week-" + p] = Object.assign({}, cur, { priorities: list });
  renderHome();
  try { await DB.collection("briefs").doc("week-" + p).set(Object.assign({}, cur, { priorities: list, prioritiesAt: new Date().toISOString() })); } catch (e) { showErr(e); }
}
function prioritiesEl(p) {
  const wrap = el("div", "prios");
  const list = Array.isArray(weekDoc(p).priorities) ? weekDoc(p).priorities.slice() : [];
  if (!list.length) wrap.appendChild(el("div", "none", "No priorities set for this week."));
  list.forEach((it, i) => {
    const r = el("div", "prio" + (it.done ? " pdone" : ""));
    const cb = document.createElement("input"); cb.type = "checkbox"; cb.className = "chk"; cb.checked = !!it.done;
    cb.setAttribute("aria-label", "Done: " + it.text);
    cb.addEventListener("change", () => { const l = list.slice(); l[i] = Object.assign({}, it, { done: cb.checked }); savePriorities(p, l); });
    const x = el("button", "x", "×"); x.type = "button"; x.setAttribute("aria-label", "Remove " + it.text);
    x.addEventListener("click", () => savePriorities(p, list.filter((_, j) => j !== i)));
    r.append(cb, el("span", "pt", (i + 1) + ". " + it.text), x);
    wrap.appendChild(r);
  });
  const inp = document.createElement("input"); inp.type = "text"; inp.className = "padd"; inp.id = "prio-add"; inp.placeholder = "+ Add a priority for this week";
  inp.addEventListener("keydown", (e) => { if (e.key === "Enter" && inp.value.trim()) { const v = inp.value.trim(); inp.value = ""; savePriorities(p, list.concat([{ id: "p" + Date.now(), text: v, done: false }])); } });
  wrap.appendChild(inp);
  return wrap;
}
function renderHome() {
  const box = $("home"); box.textContent = "";
  const p = ME.person, td = today(), weekEnd = addDays(td, 7);
  const open = allTasks.filter(forPerson(p)).filter((t) => !t.done);
  const late = open.filter((t) => t.due && t.due < td).sort((a, b) => a.due.localeCompare(b.due));
  const due = open.filter((t) => t.due === td).sort((a, b) => String(a.time || "").localeCompare(String(b.time || "")) || byOrder(a, b));
  const now = open.filter((t) => t.section === "now" && !t.parent && !(t.due && t.due <= td)).sort(byOrder);
  const week = open.filter((t) => t.due && t.due > td && t.due <= weekEnd).sort((a, b) => a.due.localeCompare(b.due) || byOrder(a, b));
  const mtgs = meetingsOf(p).filter((m) => m.date >= td && m.date <= weekEnd).sort((a, b) => a.date.localeCompare(b.date) || String(a.time || "").localeCompare(String(b.time || "")));
  const mToday = mtgs.filter((m) => m.date === td), mAhead = mtgs.filter((m) => m.date > td);

  const col = (cls, title, sub, onClick) => {
    const c = el("section", "hcol " + cls);
    const h = el("h2"); const hb = el("button"); hb.type = "button";
    hb.append(el("span", null, title)); if (sub) hb.append(el("small", null, sub));
    if (onClick) hb.addEventListener("click", onClick); else hb.disabled = true;
    h.appendChild(hb); c.appendChild(h); return c;
  };
  const group = (c, label, list, cls, cap) => {
    if (!list.length) return;
    c.appendChild(el("h3", cls || "", label));
    list.slice(0, cap || 12).forEach((t) => c.appendChild(cardEl(t)));
    if (list.length > (cap || 12)) { const m = el("button", "more", "+ " + (list.length - (cap || 12)) + " more in your list"); m.type = "button"; m.addEventListener("click", () => setView("list", p)); c.appendChild(m); }
  };
  const d = new Date();
  const dayName = d.toLocaleDateString(undefined, { weekday: "long", month: "short", day: "numeric" });

  const left = col("o-" + p, "Today", dayName, () => setView("week", p));
  left.appendChild(el("h3", "", "Meetings"));
  if (mToday.length) mToday.forEach((m) => left.appendChild(mtgEl(m, false)));
  else left.appendChild(el("div", "none", meetingsOf(p).length || weekDoc(p).updatedAt ? "No meetings today." : "Meetings show here once the office sends your calendar."));
  group(left, "Overdue", late, "late");
  group(left, "Due today", due);
  group(left, "Now", now, "", 8);
  if (!late.length && !due.length && !now.length) left.appendChild(el("div", "none", "No to-dos pressing today."));
  box.appendChild(left);

  const right = col("o-week", "This week", open.length + " open", () => setView("list", p));
  right.appendChild(el("h3", "", "Priorities"));
  right.appendChild(prioritiesEl(p));
  if (mAhead.length) { right.appendChild(el("h3", "", "Meetings ahead")); mAhead.slice(0, 14).forEach((m) => right.appendChild(mtgEl(m, true))); }
  group(right, "Due in the next 7 days", week, "", 10);
  const up = weekDoc(p).updatedAt;
  if (up) { const u = new Date(up); if (!isNaN(u)) right.appendChild(el("div", "stamp", "Calendar updated " + whenStr(up))); }
  box.appendChild(right);

  const other = PEOPLE.filter((x) => x !== p)[0];
  if (other) {
    const n = allTasks.filter(forPerson(other)).filter((t) => !t.done && ownerOf(t) === other).length;
    const a = el("button", "peek", "See " + other + "'s list (" + n + " open) →"); a.type = "button";
    a.addEventListener("click", () => setView(ui.pview, other));
    const w = el("div", "hpeek"); w.appendChild(a); box.appendChild(w);
  }
  if (canCtl) {
    const c = el("section", "hcol hctl");
    const h = el("h2"); const hb = el("button"); hb.type = "button"; hb.append(el("span", null, "Control center"));
    hb.addEventListener("click", () => setView("control")); h.appendChild(hb); c.appendChild(h);
    const need = ctlJobs.filter((j) => j.status === "needs_you"), going = ctlJobs.filter((j) => j.status === "queued" || j.status === "running");
    const next = ctlScheds.filter((x) => x.enabled !== false && x.nextRun).sort(bySoon)[0];
    const row = el("div", "hrow");
    const stat = (n, label) => { const s = el("span"); s.append(el("b", null, String(n)), document.createTextNode(" " + label)); return s; };
    row.append(stat(need.length, "need you"), stat(going.length, "waiting or working"));
    if (next) row.append(el("span", null, "Next scheduled: " + (next.title || next.kind) + ", " + whenStr(next.nextRun)));
    c.appendChild(row);
    need.sort(byNewest).slice(0, 4).forEach((j) => { const d = el("div", null, "⚠️ " + (j.title || j.kind) + (j.result ? ": " + String(j.result).slice(0, 160) : "")); c.appendChild(d); });
    box.appendChild(c);
  }
  renderTrash(box);
}

// Recently deleted: everything anyone (or either chief of staff) deleted in the last 30 days, with who and when, and a Restore button.
let trash = [], members = {}, trashAll = false;
const KIND = { tasks: "to-do", plan: "plan item", schedules: "schedule" };
function whoDid(email) {
  if (ME && email === ME.email) return "you";
  const m = members[email];
  if (!m) return email ? "someone else" : "someone";
  return m.role === "agent" ? (m.label || m.person + "'s chief of staff") : m.person;
}
function ago(iso) {
  const d = new Date(iso), mins = Math.round((Date.now() - d) / 60000);
  if (isNaN(d)) return "";
  if (mins < 1) return "just now";
  if (mins < 60) return mins + " min ago";
  if (mins < 60 * 24 && d.toDateString() === new Date().toDateString()) return "today, " + d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  return whenStr(iso);
}
function renderTrash(box) {
  if (!trash.length) return;
  const groups = [], byBatch = {};
  trash.forEach((r) => { let g = byBatch[r.batch]; if (!g) { g = byBatch[r.batch] = { batch: r.batch, rows: [], at: r.deleted_at, by: r.deleted_by }; groups.push(g); } g.rows.push(r); });
  const c = el("section", "hcol htrash");
  const h = el("h2"); h.append(el("span", null, "Recently deleted")); c.appendChild(h);
  const cap = trashAll ? groups.length : 5;
  groups.slice(0, cap).forEach((g) => {
    const ids = new Set(g.rows.map((r) => r.doc_id));
    const top = g.rows.find((r) => !(r.data && r.data.parent && ids.has(r.data.parent))) || g.rows[0];
    const d = top.data || {}, n = g.rows.length - 1;
    const row = el("div", "trow");
    row.append(el("span", "tname", (d.private ? "🔒 " : "") + (d.title || d.kind || "(untitled)")));
    row.append(el("small", null, (KIND[top.tbl] || "item") + (n ? " + " + n + " sub-item" + (n > 1 ? "s" : "") : "") + " · deleted by " + whoDid(g.by) + ", " + ago(g.at)));
    const b = el("button", "tbtn", "Restore"); b.type = "button"; b.addEventListener("click", () => undo(g.batch, b));
    row.append(b); c.appendChild(row);
  });
  if (groups.length > 5) {
    const m = el("button", "more", trashAll ? "Show fewer" : "Show all " + groups.length); m.type = "button";
    m.addEventListener("click", () => { trashAll = !trashAll; renderHome(); }); c.appendChild(m);
  }
  c.appendChild(el("div", "none", "Kept for 30 days, then gone for good."));
  box.appendChild(c);
}
