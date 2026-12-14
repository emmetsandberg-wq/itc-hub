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

// Home: the main screen. Top to bottom: the Today strip (today's meetings), Needs me (what's pressing, ranked),
// then Reference, priorities, Control center and Recently deleted below the fold. hubOwner (header E / R / All) picks whose.
// Meetings come from the office, which writes briefs/week-<Person> = { updatedAt, meetings: [{ date, time, title, where, link }], priorities: [{ id, text, done }] }.
function weekDoc(p) { return briefDocs["week-" + p] || {}; }
function meetingsOf(p) { const m = weekDoc(p).meetings; return Array.isArray(m) ? m.filter((x) => x && x.date && x.title) : []; }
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
const homeOwners = () => (hubOwner && hubOwner !== "All" ? [hubOwner] : PEOPLE.slice());
// "10:00 AM", "5:30 PM" or "13:00" -> minutes after midnight (null if there's no time).
function mins(t) {
  const m = /^(\d{1,2})(?::(\d{2}))?\s*([ap])?/i.exec(String(t || "").trim()); if (!m) return null;
  let h = +m[1] % (m[3] ? 12 : 24); if (m[3] && m[3].toLowerCase() === "p") h += 12;
  return h * 60 + (+m[2] || 0);
}
function shortTime(t) {
  const n = mins(t); if (n == null) return "All day";
  const h = Math.floor(n / 60), m = n % 60;
  return ((h % 12) || 12) + (m ? ":" + pad2(m) : "") + (h < 12 ? "a" : "p");
}
// Both people's meetings, with the same one (date, time, title) only once.
function meetingsFor(owners, date) {
  const seen = {}, out = [];
  owners.forEach((p) => meetingsOf(p).filter((m) => m.date === date).forEach((m) => {
    const k = m.date + "|" + mins(m.time) + "|" + String(m.title).toLowerCase(); if (!seen[k]) { seen[k] = 1; out.push(m); }
  }));
  return out.sort((x, y) => (mins(x.time) ?? -1) - (mins(y.time) ?? -1));
}
function stripEl(owners) {
  const td = today(), n = now(), nowMin = n.getHours() * 60 + n.getMinutes();
  const strip = el("div", "strip"); strip.setAttribute("aria-label", "Today's meetings");
  const pill = (m, cls, pre) => {
    const c = el(safeLink(m.link) ? "a" : "div", "smt" + (cls ? " " + cls : ""));
    if (c.tagName === "A") { c.href = m.link; c.target = "_blank"; c.rel = "noopener"; }
    c.title = (pre ? pre + " " : "") + (m.time || "All day") + " · " + m.title + (m.where ? " · " + m.where : "");
    c.append(el("span", "st", (pre ? pre + " " : "") + shortTime(m.time)), el("span", "sn", String(m.title)));
    return c;
  };
  const list = meetingsFor(owners, td);
  // A meeting counts as past 30 minutes after it starts (the calendar feed has no end times).
  let nextDone = false;
  list.forEach((m) => {
    const t = mins(m.time), past = t != null && t + 30 <= nowMin;
    let cls = past ? "past" : "";
    if (!past && !nextDone && t != null) { cls = "next"; nextDone = true; }
    strip.appendChild(pill(m, cls));
  });
  if (!list.length) strip.appendChild(el("div", "snone", owners.some((p) => meetingsOf(p).length || weekDoc(p).updatedAt) ? "No meetings today." : "Meetings show here once the office sends the calendar."));
  const tm = meetingsFor(owners, addDays(td, 1))[0];
  if (tm) strip.appendChild(pill(tm, "past tmrw", "Tomorrow"));
  return strip;
}
// Type icons: small outline glyphs, the only colour on the main screen besides the overdue ember.
const TYPE_LABEL = { meeting: "Meeting", todo: "To-do", reply: "Reply", personal: "Personal" };
const TYPE_SVG = {
  meeting: '<circle cx="8" cy="8" r="6"/><path d="M8 4.5V8l2.5 1.5"/>',
  todo: '<rect x="2.5" y="2.5" width="11" height="11" rx="2"/>',
  reply: '<path d="M6.5 3.5 2.5 7.5l4 4"/><path d="M2.5 7.5h6.5a4.5 4.5 0 0 1 4.5 4.5v1"/>',
  personal: '<path d="M2.5 7.5 8 3l5.5 4.5"/><path d="M4 6.5v6.5h8V6.5"/>',
};
function typeIcon(t) {
  const k = TYPE_SVG[t.type] ? t.type : "todo";
  const s = el("span", "ti ti-" + k); s.title = TYPE_LABEL[k]; s.setAttribute("aria-label", TYPE_LABEL[k]);
  s.innerHTML = '<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + TYPE_SVG[k] + "</svg>";
  return s;
}
// One line: type icon, title, owner chip (E / R / E+R), date on the right. Tapping it opens the item (the drawer, once it's built).
function rowEl(t, dim) {
  const r = el("button", "nrow" + (dim ? " dim" : "")); r.type = "button"; r.dataset.id = t.id;
  const o = ownerOf(t), late = t.due && t.due < today();
  r.append(typeIcon(t), el("span", "nt", (t.private ? "🔒 " : "") + t.title), el("span", "nown", o === "Both" ? "E+R" : o[0]), el("span", "nd" + (late ? " late" : ""), fmtWhen(t)));
  r.setAttribute("aria-label", (TYPE_LABEL[t.type] || "To-do") + ": " + t.title + (t.due ? ", " + fmtWhen(t) + (late ? ", overdue" : "") : "") + ". Open.");
  r.addEventListener("click", () => { if (typeof openItem === "function") openItem(t); });
  return r;
}
// Front page, left column (projects/itc-hub/FRONT-PAGE-SPEC.md). Until the morning brief job ships, Top tasks = the first 5 in pull order.
// Pull order: due today, then most days late, then soonest due, then undated; oldest first within each.
function pullOrder(list) {
  const td = today();
  const bucket = (t) => (t.due === td ? 0 : t.due && t.due < td ? 1 : t.due ? 2 : 3);
  return list.slice().sort((a, b) => bucket(a) - bucket(b) || String(a.due || "").localeCompare(String(b.due || "")) || String(a.createdAt || "").localeCompare(String(b.createdAt || "")));
}
const openOf = (p) => allTasks.filter((t) => !t.done && forPerson(p)(t));
// Top 5: picked once a day per person, kept in this browser, so the list doesn't shift as things get done.
const topKey = (p) => "hub-top-" + p + "-" + today();
function topIds(p) {
  let ids = null;
  try { ids = JSON.parse(localStorage.getItem(topKey(p)) || "null"); } catch (e) { ids = null; }
  // Freeze only a real pick: an empty one (tasks not loaded yet) is worked out again next time.
  if (!Array.isArray(ids) || !ids.length) { ids = pullOrder(openOf(p)).slice(0, 5).map((t) => t.id); if (ids.length) setTopIds(p, ids); }
  return ids.filter((id) => allTasks.some((t) => t.id === id));
}
function setTopIds(p, ids) { try { localStorage.setItem(topKey(p), JSON.stringify(ids)); } catch (e) {} }
// Carried: open, overdue or due today, minus the top 5 and the replies (they have their own list).
function carriedList(owners, skip) {
  const td = today();
  const open = allTasks.filter((t) => !t.done && owners.some((p) => forPerson(p)(t)));
  return pullOrder(open.filter((t) => t.due && t.due <= td && t.type !== "reply" && !skip.has(t.id)));
}
function pullNext(p) {
  const cur = new Set(topIds(p));
  const carried = carriedList([p], cur), rest = pullOrder(openOf(p)).filter((t) => !cur.has(t.id) && !carried.includes(t));
  setTopIds(p, carried.concat(rest).slice(0, 5).map((t) => t.id));
  renderHome();
}
function ageStr(iso) {
  const d = new Date(iso); if (isNaN(d)) return "";
  const h = Math.max(0, Math.floor((now() - d) / 3600000));
  return h < 1 ? "now" : h < 24 ? h + "h" : Math.floor(h / 24) + "d";
}
// Task row: hollow checkbox, title, due label in grey (red only when late). The title opens the item.
function taskRowEl(t) {
  const r = el("div", "trk" + (t.done ? " tdone" : "")); r.dataset.id = t.id;
  const cb = document.createElement("input"); cb.type = "checkbox"; cb.className = "hchk"; cb.checked = !!t.done;
  cb.setAttribute("aria-label", "Done: " + t.title);
  cb.addEventListener("change", () => write(t.id, { done: cb.checked, doneAt: cb.checked ? new Date().toISOString() : null }));
  const late = !t.done && t.due && t.due < today();
  const b = el("button", "tt", (t.private ? "🔒 " : "") + t.title); b.type = "button";
  b.addEventListener("click", () => { if (typeof openItem === "function") openItem(t); });
  r.append(cb, b, el("span", "nd" + (late ? " late" : ""), fmtWhen(t)));
  return r;
}
// Reply row (interim, until replies come from Gmail): reply arrow, title, age; red after 48 hours.
function replyRowEl(t) {
  const r = el("button", "nrow rrow"); r.type = "button"; r.dataset.id = t.id;
  const old = t.createdAt && now() - new Date(t.createdAt) > 48 * 3600000;
  r.append(typeIcon(t), el("span", "nt", t.title), el("span", "nd" + (old ? " late" : ""), ageStr(t.createdAt)));
  r.addEventListener("click", () => { if (typeof openItem === "function") openItem(t); });
  return r;
}
const headEl = (txt, n) => { const h = el("h3", "nhead"); h.append(el("span", null, txt)); if (n != null) h.appendChild(el("small", null, String(n))); return h; };
let carriedAll = false, repliesAll = false;
function leftCol(owners, one) {
  const left = el("div", "hleft"), shown = new Set();
  owners.forEach((p) => {
    const ids = topIds(p), list = ids.map((id) => allTasks.find((t) => t.id === id));
    ids.forEach((id) => shown.add(id));
    const sec = el("section", "hsec htop");
    sec.appendChild(headEl(one ? "Top tasks today" : p + "'s top tasks", null));
    const l = el("div", "needs");
    list.forEach((t) => l.appendChild(taskRowEl(t)));
    if (!list.length) l.appendChild(el("div", "none", "Nothing open."));
    if (list.length && list.every((t) => t.done)) {
      const m = el("button", "nmore", "All done. Pull next 5"); m.type = "button";
      m.addEventListener("click", () => pullNext(p)); l.appendChild(m);
    }
    sec.appendChild(l); left.appendChild(sec);
  });
  const replies = allTasks.filter((t) => !t.done && t.type === "reply" && !shown.has(t.id) && owners.some((p) => forPerson(p)(t)))
    .sort((a, b) => String(a.createdAt || "").localeCompare(String(b.createdAt || "")));
  if (replies.length) {
    const sec = el("section", "hsec hrep"); sec.appendChild(headEl("Replies", replies.length));
    const l = el("div", "needs"); (repliesAll ? replies : replies.slice(0, 5)).forEach((t) => l.appendChild(replyRowEl(t)));
    if (replies.length > 5) {
      const m = el("button", "nmore", repliesAll ? "Show fewer" : "+" + (replies.length - 5) + " more"); m.type = "button"; m.setAttribute("aria-expanded", String(repliesAll));
      m.addEventListener("click", () => { repliesAll = !repliesAll; renderHome(); const b = $("home").querySelector(".hrep .nmore"); if (b) b.focus(); });
      l.appendChild(m);
    }
    sec.appendChild(l); left.appendChild(sec);
    replies.forEach((t) => shown.add(t.id));
  }
  const carried = carriedList(owners, shown);
  const sec = el("section", "hsec hcar"); sec.appendChild(headEl(one && one !== ME.person ? "Needs " + one + " (carried)" : "Needs you (carried)", carried.length));
  const l = el("div", "needs");
  (carriedAll ? carried : carried.slice(0, 4)).forEach((t) => { l.appendChild(taskRowEl(t)); });
  if (!carried.length) l.appendChild(el("div", "none", "Nothing else overdue or due today."));
  if (carried.length > 4) {
    const m = el("button", "nmore", carriedAll ? "Show fewer" : "+" + (carried.length - 4) + " more"); m.type = "button"; m.setAttribute("aria-expanded", String(carriedAll));
    m.addEventListener("click", () => { carriedAll = !carriedAll; renderHome(); const b = $("home").querySelector(".hcar .nmore"); if (b) b.focus(); });
    l.appendChild(m);
  }
  sec.appendChild(l); left.appendChild(sec);
  carried.forEach((t) => shown.add(t.id));
  return { left, shown };
}
function renderHome() {
  const box = $("home"); box.textContent = "";
  const owners = homeOwners(), one = owners.length === 1 ? owners[0] : null;
  const dayName = now().toLocaleDateString(undefined, { weekday: "long", month: "short", day: "numeric" });

  const top = el("section", "hmain");
  const hd = el("div", "hday"); hd.append(el("h2", null, "Today"), el("span", null, dayName)); top.appendChild(hd);
  const cols = el("div", "hcols");
  const { left, shown } = leftCol(owners, one);
  const right = el("div", "hright"); // Today and Next two days (piece 2)
  cols.append(left, right); top.appendChild(cols);
  top.appendChild(refEl(owners, allTasks.filter((t) => shown.has(t.id)))); // Reference: project chips (list.js)
  box.appendChild(top);

  if (one) {
    const pc = el("section", "hcol");
    pc.appendChild(el("h3", "", "Priorities this week")); pc.appendChild(prioritiesEl(one));
    const up = weekDoc(one).updatedAt;
    if (up) { const u = new Date(up); if (!isNaN(u)) pc.appendChild(el("div", "stamp", "Calendar updated " + whenStr(up))); }
    box.appendChild(pc);
  }
  if (canCtl) {
    const c = el("section", "hcol hctl");
    const h = el("h2"); const hb = el("button"); hb.type = "button"; hb.append(el("span", null, "Control center"));
    hb.addEventListener("click", () => setView("control")); h.appendChild(hb); c.appendChild(h);
    const jNeed = ctlJobs.filter((j) => j.status === "needs_you"), going = ctlJobs.filter((j) => j.status === "queued" || j.status === "running");
    const next = ctlScheds.filter((x) => x.enabled !== false && x.nextRun).sort(bySoon)[0];
    const row = el("div", "hrow");
    const stat = (n, label) => { const s = el("span"); s.append(el("b", null, String(n)), document.createTextNode(" " + label)); return s; };
    row.append(stat(jNeed.length, "need you"), stat(going.length, "waiting or working"));
    if (next) row.append(el("span", null, "Next scheduled: " + (next.title || next.kind) + ", " + whenStr(next.nextRun)));
    c.appendChild(row);
    jNeed.sort(byNewest).slice(0, 4).forEach((j) => { const d = el("div", null, "⚠️ " + (j.title || j.kind) + (j.result ? ": " + String(j.result).slice(0, 160) : "")); c.appendChild(d); });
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
