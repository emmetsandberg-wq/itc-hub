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

// Home: the main screen. Two columns: left the Today tile (Top 5, then Overdue, Due today, Now, Replies); right Today's meetings and Next two days.
// Below: Everything else (by project), priorities, Control center and Recently deleted. hubOwner (header E / R / All) picks whose.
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
// Mono clock time, fixed width so the titles line up: "10:00", " 1:00" (no am/pm, per Emmet's mockup).
function clockTime(t) {
  const n = mins(t); if (n == null) return "  all";
  const h = Math.floor(n / 60), m = n % 60;
  return (((h % 12) || 12) + ":" + pad2(m)).padStart(5, " ");
}
// One meeting per (time, title) on a day, with who has it: m.who = ["Emmet"], ["Roman"] or both.
function meetingsFor(owners, date) {
  const byKey = {}, out = [];
  owners.forEach((p) => meetingsOf(p).filter((m) => m.date === date).forEach((m) => {
    const k = mins(m.time) + "|" + String(m.title).trim().toLowerCase();
    if (byKey[k]) { if (!byKey[k].who.includes(p)) byKey[k].who.push(p); return; }
    byKey[k] = Object.assign({}, m, { who: [p] }); out.push(byKey[k]);
  }));
  return out.sort((x, y) => (mins(x.time) ?? -1) - (mins(y.time) ?? -1));
}
const whoTag = (m) => PEOPLE.filter((p) => m.who.includes(p)).map((p) => p[0]).join("+");
// Meeting row: mono time and title, blue bar; a link opens the call. In All, an E / R / E+R tag.
function meetRowEl(m, cls, tagged) {
  const r = el(safeLink(m.link) ? "a" : "div", "mrow" + (cls ? " " + cls : ""));
  if (r.tagName === "A") { r.href = m.link; r.target = "_blank"; r.rel = "noopener"; }
  r.title = (m.time || "All day") + " · " + m.title + (m.where ? " · " + m.where : "");
  r.append(el("span", "mtime", clockTime(m.time)), el("span", "mtt", String(m.title)));
  if (tagged) { const w = el("span", "mwho", whoTag(m)); w.title = m.who.join(" and "); r.appendChild(w); }
  return r;
}
const calKnown = (owners) => owners.some((p) => meetingsOf(p).length || weekDoc(p).updatedAt);
// Right column: Today (now line, past dimmed 30 minutes after start: the feed has no end times), then Next two days.
function rightCol(owners, one) {
  const right = el("div", "hright tile"), td = today(), n = now(), nowMin = n.getHours() * 60 + n.getMinutes();
  const sec = el("section", "hsec htoday"); sec.appendChild(headEl("Today", null));
  const l = el("div", "mlist"), list = meetingsFor(owners, td);
  const nowLine = () => { const d = el("div", "mnow"); d.setAttribute("aria-label", "Now"); d.append(el("span", null, clockTime(pad2(n.getHours()) + ":" + pad2(n.getMinutes()))), el("i")); return d; };
  let lined = false;
  list.forEach((m) => {
    const t = mins(m.time);
    if (!lined && t != null && t > nowMin) { l.appendChild(nowLine()); lined = true; }
    l.appendChild(meetRowEl(m, t != null && t + 30 <= nowMin ? "past" : "", !one));
  });
  if (list.length && !lined) l.appendChild(nowLine());
  if (!list.length) l.appendChild(el("div", "none", calKnown(owners) ? "No meetings today." : "Meetings show here once the office sends the calendar."));
  sec.appendChild(l); right.appendChild(sec);

  const nx = el("section", "hsec hnext"); nx.appendChild(headEl("Next two days", null));
  [1, 2].forEach((k) => {
    const d = addDays(td, k), ms = meetingsFor(owners, d);
    const [y, mo, da] = d.split("-").map(Number);
    nx.appendChild(el("div", "hmday", new Date(y, mo - 1, da).toLocaleDateString(undefined, { weekday: "short" }) + " " + da));
    const dl = el("div", "mlist");
    ms.forEach((m) => dl.appendChild(meetRowEl(m, "", !one)));
    if (!ms.length) dl.appendChild(el("div", "none", "Nothing major"));
    nx.appendChild(dl);
  });
  right.appendChild(nx);
  return right;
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
// Pull order: due today, then most days late, then the "now" section (top level, in list order; Emmet 2026-12-17: prefer Now),
// then soonest due, then undated; oldest first within each.
function pullOrder(list) {
  const td = today();
  const bucket = (t) => (t.due === td ? 0 : t.due && t.due < td ? 1 : t.section === "now" && !t.parent ? 2 : t.due ? 3 : 4);
  return list.slice().sort((a, b) => bucket(a) - bucket(b) || (bucket(a) === 2 ? byOrder(a, b) : 0) || String(a.due || "").localeCompare(String(b.due || "")) || String(a.createdAt || "").localeCompare(String(b.createdAt || "")));
}
// Parked ("Later" on a Top 5 row): off the Top 5 and Carried until parkedUntil, the next Monday. Saved on the task, so every device agrees.
const isParked = (t) => !!t.parkedUntil && t.parkedUntil > today();
function parkUntilDate() {
  const d = parse(today()); d.setDate(d.getDate() + ((8 - d.getDay()) % 7 || 7));
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
}
const openOf = (p) => allTasks.filter((t) => !t.done && !isParked(t) && forPerson(p)(t));
// Top 5: picked once a day per person, kept in this browser, so the list doesn't shift as things get done.
const topKey = (p) => "hub-top-" + p + "-" + today();
function topIds(p) {
  let ids = null;
  try { ids = JSON.parse(localStorage.getItem(topKey(p)) || "null"); } catch (e) { ids = null; }
  // Freeze only a real pick: an empty one (tasks not loaded yet) is worked out again next time.
  if (!Array.isArray(ids) || !ids.length) { ids = pullOrder(openOf(p)).slice(0, 5).map((t) => t.id); if (ids.length) setTopIds(p, ids); }
  return ids.filter((id) => allTasks.some((t) => t.id === id && !isParked(t)));
}
// Whose Top 5 today holds this task (read only: doesn't pick a list).
function topOwnerOf(id) {
  return PEOPLE.find((p) => { try { return (JSON.parse(localStorage.getItem(topKey(p)) || "[]") || []).includes(id); } catch (e) { return false; } }) || null;
}
function setTopIds(p, ids) { try { localStorage.setItem(topKey(p), JSON.stringify(ids)); } catch (e) {} }
// Carried: open, overdue or due today, minus the top 5 and the replies (they have their own list).
function carriedList(owners, skip) {
  const td = today();
  const open = allTasks.filter((t) => !t.done && !isParked(t) && owners.some((p) => forPerson(p)(t)));
  return pullOrder(open.filter((t) => t.due && t.due <= td && t.type !== "reply" && !skip.has(t.id)));
}
// Refresh: keep the open ones in order, and fill up to 5 from Carried, then the rest in pull order.
// skipId: a task just parked (the store may not have caught up yet).
function pullNext(p, skipId) {
  const keep = topIds(p).filter((id) => id !== skipId && allTasks.some((t) => t.id === id && !t.done));
  const cur = new Set(topIds(p)); if (skipId) cur.add(skipId);
  const carried = carriedList([p], cur), rest = pullOrder(openOf(p)).filter((t) => !cur.has(t.id) && !carried.includes(t));
  const add = carried.concat(rest).filter((t) => t.id !== skipId).slice(0, Math.max(0, 5 - keep.length)).map((t) => t.id);
  setTopIds(p, keep.concat(add));
  renderHome();
}
async function parkTask(p, t) {
  await write(t.id, { parkedUntil: parkUntilDate() });
  pullNext(p, t.id);
}
function ageStr(iso) {
  const d = new Date(iso); if (isNaN(d)) return "";
  const h = Math.max(0, Math.floor((now() - d) / 3600000));
  return h < 1 ? "now" : h < 24 ? h + "h" : Math.floor(h / 24) + "d";
}
// Task row: hollow checkbox, title, due label in grey; red only for "Due today". The title opens the item.
// n: the Top 5 number before the checkbox. small: Carried's look (small text, days late instead of the date).
function taskRowEl(t, n, small, park) {
  const r = el("div", "trk" + (t.done ? " tdone" : "") + (n ? " tnum" : "") + (small ? " tsm" : "") + (park ? " tpk" : "")); r.dataset.id = t.id;
  const cb = document.createElement("input"); cb.type = "checkbox"; cb.className = "hchk"; cb.checked = !!t.done;
  cb.setAttribute("aria-label", "Done: " + t.title);
  cb.addEventListener("change", () => write(t.id, { done: cb.checked, doneAt: cb.checked ? new Date().toISOString() : null }));
  const dueNow = !t.done && t.due === today();
  const b = el("button", "tt", (t.private ? "🔒 " : "") + t.title); b.type = "button";
  b.addEventListener("click", () => { if (typeof openItem === "function") openItem(t); });
  const lateDays = t.due && t.due < today() ? Math.round((parse(today()) - parse(t.due)) / 86400000) : 0;
  const when = dueNow ? "Due today" : small && lateDays ? lateDays + "d" : fmtWhen(t);
  const d = el("span", "nd" + (dueNow ? " late" : ""), when);
  if (small && lateDays) d.title = lateDays + " day" + (lateDays > 1 ? "s" : "") + " late (due " + fmtWhen(t) + ")";
  if (n) r.appendChild(el("span", "tn", String(n))); // Top 5: number before the checkbox
  r.append(cb, b, d);
  if (park && !t.done) {
    const k = el("button", "tpark", "Later"); k.type = "button";
    k.title = "Off the Top 5 until Monday"; k.setAttribute("aria-label", "Later: take " + t.title + " off until Monday");
    k.addEventListener("click", (e) => { e.stopPropagation(); park(t); });
    r.appendChild(k);
  }
  return r;
}
// Interim sender for a reply task (tasks have no sender field): the first capitalised name after the verb, up to two words.
// "Send Anid the plan for notes" -> "Anid", "Pitch Bo Bayh" -> "Bo Bayh". Step 3 swaps this for the Gmail sender.
const NOT_NAME = new Set(["I", "Maybe", "ASAP", "AM", "PM"]);
function replyWho(title) {
  const w = String(title || "").split(/\s+/), out = [];
  for (let i = 1; i < w.length && out.length < 2; i++) {
    const x = w[i].replace(/[’']s$/, "").replace(/[^\p{L}\p{N}.-]/gu, "");
    if (x && /^\p{Lu}/u.test(x) && !NOT_NAME.has(x)) out.push(x); else if (out.length) break;
  }
  return out.join(" ");
}
// Reply row (interim, until replies come from Gmail): reply arrow; sender in bold, age, Handle it; then the need in grey.
// Handle it opens the item until step 3 wires it to a Gmail draft.
function replyRowEl(t) {
  const r = el("div", "rrow2"); r.dataset.id = t.id;
  const open = () => { if (typeof openItem === "function") openItem(t); };
  const who = replyWho(t.title);
  const main = el("button", "rmain"); main.type = "button"; main.addEventListener("click", open);
  main.append(el("span", "rwho", who || t.title));
  if (who) main.appendChild(el("span", "rneed", t.title));
  const h = el("button", "hbtn", "Handle it"); h.type = "button"; h.setAttribute("aria-label", "Handle it: " + t.title); h.addEventListener("click", open);
  r.append(typeIcon(t), main, el("span", "nd", ageStr(t.createdAt)), h);
  return r;
}
// Section label inside a tile: "TODAY · 14"; right: optional text at the far right ("2 of 5").
const headEl = (txt, n, right) => { const h = el("h3", "nhead"); h.append(el("span", null, txt + (n != null ? " · " + n : ""))); if (right) h.appendChild(el("small", "nright", right)); return h; };
// Today tile (UI review fix 1): the Top 5, numbered, then the rest of today under small labels: Overdue, Due today,
// Now (the list's "now" section, top level) and Replies. A task shows once: the Top 5 first, then the first label it fits.
// Replies keep their own label even when dated. Parked tasks ("Later") show only in Back Monday at the foot.
// Everything shows; past REST_FOLD rows under the Top 5 the tile shows REST_SHOW and a "+N more", trimming the longest
// labels first so every label keeps some rows (foldCaps). One person's tile then holds at most 5 + 20 rows before folding.
const REST_FOLD = 20, REST_SHOW = 15;
let todayAll = false;
function todayGroups(owners, skip) {
  const td = today(), seen = new Set(skip);
  const open = allTasks.filter((t) => !t.done && !isParked(t) && owners.some((p) => forPerson(p)(t)));
  const take = (list) => list.filter((t) => !seen.has(t.id) && seen.add(t.id));
  const nonReply = open.filter((t) => t.type !== "reply");
  return [
    ["Overdue", take(pullOrder(nonReply.filter((t) => t.due && t.due < td)))],
    ["Due today", take(pullOrder(nonReply.filter((t) => t.due === td)))],
    ["Now", take(nonReply.filter((t) => t.section === "now" && !t.parent).sort(byOrder))],
    ["Replies", take(open.filter((t) => t.type === "reply").sort((a, b) => String(a.createdAt || "").localeCompare(String(b.createdAt || ""))))],
  ].filter(([, l]) => l.length);
}
// How many rows each label shows when the tile folds: the same cap for all, as high as fits in room; spare rows go top down.
function foldCaps(lens, room) {
  let c = 0; while (c < Math.max(0, ...lens) && lens.reduce((n, l) => n + Math.min(l, c + 1), 0) <= room) c++;
  const caps = lens.map((l) => Math.min(l, c));
  let spare = room - caps.reduce((a, b) => a + b, 0);
  lens.forEach((l, i) => { if (spare > 0 && l > caps[i]) { caps[i]++; spare--; } });
  return caps;
}
// One person's Top 5 rows and "All done" button; prog ("2 of 5") and refresh() go in the tile's header, or in the small label above it in All view.
function topPart(p, one, list) {
  const wrap = el("div", "ttop");
  const prog = list.length ? list.filter((t) => t.done).length + " of " + list.length : "";
  const refresh = () => {
    if (!list.length || list.every((t) => t.done)) return null;
    const rf = el("button", "trefresh", "↻ Refresh"); rf.type = "button";
    rf.title = "Swap finished tasks for the next ones"; rf.setAttribute("aria-label", "Refresh " + (one ? "the Top 5" : p + "'s top 5") + ": swap finished tasks for the next ones");
    rf.addEventListener("click", () => pullNext(p));
    return rf;
  };
  if (!one) { const lab = el("h4", "tlab"); lab.append(el("span", null, p + "'s top 5")); if (prog) lab.appendChild(el("small", "nright", prog)); const rf = refresh(); if (rf) lab.appendChild(rf); wrap.appendChild(lab); }
  const l = el("div", "needs");
  list.forEach((t, i) => l.appendChild(taskRowEl(t, i + 1, false, (x) => parkTask(p, x))));
  if (!list.length) l.appendChild(el("div", "none", "Nothing open."));
  if (list.length && list.every((t) => t.done)) {
    const m = el("button", "nmore", "All done. Pull next 5"); m.type = "button";
    m.addEventListener("click", () => pullNext(p)); l.appendChild(m);
  }
  wrap.appendChild(l);
  return { wrap, prog, refresh };
}
function leftCol(owners, one) {
  const left = el("div", "hleft"), shown = new Set();
  const sec = el("section", "hsec htop tile");
  const tops = owners.map((p) => { const ids = topIds(p); ids.forEach((id) => shown.add(id)); return { p, list: ids.map((id) => allTasks.find((t) => t.id === id)) }; });
  const groups = todayGroups(owners, shown);
  groups.forEach(([, l]) => l.forEach((t) => shown.add(t.id)));
  const nTop = new Set(tops.flatMap((x) => x.list.filter((t) => !t.done).map((t) => t.id))).size;
  const nRest = groups.reduce((n, [, l]) => n + l.length, 0);
  const parts = tops.map((x) => topPart(x.p, one, x.list));
  const h = headEl("Today", nTop + nRest, one ? parts[0].prog : "");
  if (one) { const rf = parts[0].refresh(); if (rf) h.appendChild(rf); }
  sec.appendChild(h);
  if (one) sec.appendChild(parts[0].wrap);
  else { const both = el("div", "htops"); parts.forEach((x) => both.appendChild(x.wrap)); sec.appendChild(both); } // All: the two Top 5s side by side

  const fold = !todayAll && nRest > REST_FOLD;
  const caps = fold ? foldCaps(groups.map(([, l]) => l.length), REST_SHOW) : groups.map(([, l]) => l.length);
  if (groups.length) {
    const rest = el("div", "trest");
    groups.forEach(([name, list], i) => {
      const show = list.slice(0, caps[i]);
      rest.appendChild(el("h4", "tlab", name + " · " + list.length));
      const l = el("div", "needs");
      show.forEach((t) => l.appendChild(name === "Replies" ? replyRowEl(t) : taskRowEl(t, 0, true)));
      rest.appendChild(l);
    });
    if (nRest > REST_FOLD) {
      const m = el("button", "nmore", todayAll ? "Show fewer" : "+" + (nRest - caps.reduce((a, b) => a + b, 0)) + " more"); m.type = "button"; m.setAttribute("aria-expanded", String(todayAll));
      m.addEventListener("click", () => { todayAll = !todayAll; renderHome(); const b = $("home").querySelector(".htop .trest > .nmore"); if (b) b.focus(); });
      rest.appendChild(m);
    }
    sec.appendChild(rest);
  }
  const parked = allTasks.filter((t) => !t.done && isParked(t) && owners.some((p) => forPerson(p)(t)));
  if (parked.length) {
    const f = el("div", "tparked");
    f.appendChild(el("span", null, "Back Monday:"));
    parked.forEach((t) => {
      const b = el("button", "tunpark", t.title); b.type = "button";
      b.title = "Bring back now"; b.setAttribute("aria-label", "Bring back now: " + t.title);
      b.addEventListener("click", () => write(t.id, { parkedUntil: null }));
      f.appendChild(b);
    });
    sec.appendChild(f);
  }
  left.appendChild(sec);
  return { left, shown };
}
// Below the columns (UI review fix 3): "Everything else · N", every open task not in the Today tile, by project (PROJECT_ORDER,
// list.js), one line each, sub-items indented under their parent. Open by default; the section and each project fold, and
// this browser remembers it (ui.allOpen, ui.projFold). Parked tasks stay in Back Monday.
function restEl(owners, one, shown) {
  const rest = allTasks.filter((t) => !t.done && !isParked(t) && !shown.has(t.id) && owners.some((p) => forPerson(p)(t)));
  const inRest = new Set(rest.map((t) => t.id));
  const groups = {};
  rest.filter((t) => !t.parent || !inRest.has(t.parent)).forEach((t) => { const p = t.project || "Other"; (groups[p] = groups[p] || []).push(t); });
  const rank = (p) => { const i = PROJECT_ORDER.indexOf(p); return i < 0 ? PROJECT_ORDER.length : i; };
  const names = Object.keys(groups).sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));
  const byDue = (a, b) => String(a.due || "9").localeCompare(String(b.due || "9")) || byOrder(a, b);
  ui.projFold = ui.projFold || {};

  const d = document.createElement("details"); d.className = "hall"; d.open = ui.allOpen !== false;
  d.addEventListener("toggle", () => { if (ui.allOpen !== d.open) { ui.allOpen = d.open; saveUi(); } });
  const sm = el("summary"); sm.appendChild(el("span", null, "Everything else · " + rest.length)); d.appendChild(sm);
  const body = el("div", "hallbody");
  const grid = el("div", "hgroups");
  if (!names.length) grid.appendChild(el("div", "none", "Nothing else open."));
  names.forEach((p) => {
    const g = document.createElement("details"); g.className = "hgroup"; g.open = !ui.projFold[p];
    g.addEventListener("toggle", () => { if (!g.open === !!ui.projFold[p]) return; if (g.open) delete ui.projFold[p]; else ui.projFold[p] = true; saveUi(); });
    const l = el("div", "needs");
    let n = 0;
    const walk = (t, depth) => {
      const r = taskRowEl(t, 0, true); n++;
      if (depth) { r.classList.add("tsub"); r.style.setProperty("--d", String(depth)); }
      l.appendChild(r);
      rest.filter((c) => c.parent === t.id).sort(byOrder).forEach((c) => walk(c, depth + 1));
    };
    groups[p].sort(byDue).forEach((t) => walk(t, 0));
    const gs = el("summary"); gs.append(el("span", null, p), el("small", null, String(n))); g.append(gs, l);
    grid.appendChild(g);
  });
  body.appendChild(grid);
  const foot = el("div", "hallfoot");
  const go = el("button", "nmore", "Open the full task list →"); go.type = "button";
  go.addEventListener("click", () => setView("list", one || undefined)); foot.appendChild(go);
  if (one && !(Array.isArray(weekDoc(one).priorities) && weekDoc(one).priorities.length)) {
    const pw = el("div", "hmprio"); pw.appendChild(el("h3", "nhead", "Priorities this week")); pw.appendChild(prioritiesEl(one)); foot.appendChild(pw);
  }
  body.appendChild(foot);
  d.appendChild(body);
  return d;
}
function renderHome() {
  const box = $("home"); box.textContent = "";
  const owners = homeOwners(), one = owners.length === 1 ? owners[0] : null;
  const dayName = now().toLocaleDateString(undefined, { weekday: "long", month: "short", day: "numeric" });

  const top = el("section", "hmain");
  const hd = el("div", "hday"); hd.append(el("h2", null, "Today"), el("span", null, dayName)); top.appendChild(hd);
  const cols = el("div", "hcols");
  const { left, shown } = leftCol(owners, one);
  const right = rightCol(owners, one);
  cols.append(left, right); top.appendChild(cols);
  box.appendChild(top);
  box.appendChild(restEl(owners, one, shown));

  const prios = one && Array.isArray(weekDoc(one).priorities) ? weekDoc(one).priorities : [];
  if (prios.length) { // hidden when empty; the add box then sits inside the collapsed row
    const pc = el("section", "hcol");
    pc.appendChild(el("h3", "", "Priorities this week")); pc.appendChild(prioritiesEl(one));
    const up = weekDoc(one).updatedAt;
    if (up) { const u = new Date(up); if (!isNaN(u)) pc.appendChild(el("div", "stamp", "Calendar updated " + whenStr(up))); }
    box.appendChild(pc);
  }
  const jNeed = canCtl ? ctlJobs.filter((j) => j.status === "needs_you") : [], going = canCtl ? ctlJobs.filter((j) => j.status === "queued" || j.status === "running") : [];
  if (jNeed.length || going.length) { // hidden when nothing needs you or is waiting
    const c = el("section", "hcol hctl");
    const h = el("h2"); const hb = el("button"); hb.type = "button"; hb.append(el("span", null, "Control center"));
    hb.addEventListener("click", () => setView("control")); h.appendChild(hb); c.appendChild(h);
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
