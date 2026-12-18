// ITC Hub. Classic scripts share one global scope; index.html loads them in this order: core, list, plan, home, views, brief, control, boot.
// Brief: { date: "YYYY-MM-DD", updatedAt, sections: [{ heading, numbered, items: [{ id, kind, title, summary, link, taskId, handle }] }] }
// kind: meeting | todo | email | deadline | fyi. Older items { text, link } still show. Check marks live in db briefchecks/<date>.
const ICONS = { meeting: "📅", todo: "📝", email: "✉️", deadline: "⏰", fyi: "ℹ️" };
const KIND_NAMES = { meeting: "Meeting", todo: "To-do", email: "Reply", deadline: "Deadline", fyi: "FYI" };
const brief = $("brief");
brief.open = ui.brief !== false;
brief.addEventListener("toggle", () => { ui.brief = brief.open; saveUi(); });
const safeLink = (u) => (typeof u === "string" && /^https:\/\//.test(u)) ? u : "";
function linkEl(href, text) { const a = document.createElement("a"); a.href = href; a.target = "_blank"; a.rel = "noopener"; a.textContent = text; return a; }
function normItem(it, si, ii) {
  if (typeof it === "string") it = { title: it };
  if (!it || typeof it !== "object") it = {};
  const title = String(it.title || it.text || "");
  return { id: String(it.id || ("s" + si + "i" + ii)), kind: ICONS[it.kind] ? it.kind : "fyi", title, summary: String(it.summary || ""), link: safeLink(it.link), taskId: typeof it.taskId === "string" ? it.taskId : null, handle: it.handle !== false };
}
async function setBriefCheck(date, it, on) {
  allChecks[date] = Object.assign({}, allChecks[date] || {}, { [it.id]: on });
  renderBrief(lastBrief);
  if (!DB) return;
  try { await DB.collection("briefchecks").doc(date).set({ date, checked: allChecks[date] }); } catch (e) { showErr(e); }
  if (it.taskId && byId(it.taskId)) write(it.taskId, { done: on, doneAt: on ? new Date().toISOString() : null });
}
// Emmet's office still writes briefs/latest until /evening-brief moves to latest-Emmet.
function currentBrief() { if (!inPerson()) return null; return briefDocs["latest-" + ui.person] || (ui.person === "Emmet" ? briefDocs.latest : null) || null; }
const ckey = (b) => ui.person + "-" + (b.date || today());
function renderBrief(b) {
  if (!inPerson()) b = null;
  lastBrief = b;
  if (!b || !Array.isArray(b.sections)) { brief.hidden = true; return; }
  brief.hidden = false;
  const when = $("brief-when");
  let label = b.date ? (b.date === today() ? "Today" : fmtWhen({ due: b.date })) : "";
  if (b.updatedAt) { const u = new Date(b.updatedAt); if (!isNaN(u)) label += (label ? ", written " : "") + u.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }); }
  when.textContent = label; when.className = b.date && b.date < addDays(today(), 0) ? "old" : "";
  const body = $("brief-body"); body.textContent = "";
  b.sections.forEach((s, si) => {
    if (!s || !Array.isArray(s.items) || !s.items.length) return;
    const sec = document.createElement("div"); sec.className = "bsec";
    const h = document.createElement("h3"); h.textContent = String(s.heading || ""); sec.appendChild(h);
    const list = document.createElement("ul"); list.className = "bitems";
    s.items.forEach((raw, ii) => {
      const it = normItem(raw, si, ii);
      const done = !!(allChecks[ckey(b)] || {})[it.id] || (it.taskId && byId(it.taskId) && byId(it.taskId).done);
      const li = document.createElement("li"); if (done) li.className = "bdone";
      const row = document.createElement("div"); row.className = "bi";
      const cb = document.createElement("input"); cb.type = "checkbox"; cb.className = "chk"; cb.checked = !!done;
      cb.setAttribute("aria-label", "Done: " + it.title);
      cb.addEventListener("change", () => setBriefCheck(ckey(b), it, cb.checked));
      const ico = document.createElement("span"); ico.className = "ico"; ico.textContent = ICONS[it.kind]; ico.title = KIND_NAMES[it.kind]; ico.setAttribute("aria-label", KIND_NAMES[it.kind]);
      const bt = document.createElement("span"); bt.className = "bt";
      if (s.numbered) { const n = document.createElement("span"); n.className = "num"; n.textContent = (ii + 1) + "."; bt.appendChild(n); }
      bt.appendChild(document.createTextNode(it.title));
      const hasMore = !!(it.summary || it.link);
      const open = !!briefOpen[it.id];
      if (hasMore) {
        const car = document.createElement("span"); car.className = "car" + (open ? "" : " shut"); car.textContent = "▾"; bt.appendChild(car);
        bt.setAttribute("role", "button"); bt.tabIndex = 0; bt.setAttribute("aria-expanded", String(open));
        const flip = () => { briefOpen[it.id] = !open; renderBrief(lastBrief); };
        bt.addEventListener("click", flip);
        bt.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); flip(); } });
      }
      const tail = document.createElement("span");
      const key = it.taskId ? "t-" + it.taskId : "b-" + (b.date || "") + "-" + it.id;
      if (it.handle && !done && it.kind !== "fyi") {
        const hb = handleBtn({ key, taskId: it.taskId, title: it.title, details: [KIND_NAMES[it.kind], it.summary, it.link ? "Link: " + it.link : ""].filter(Boolean).join("\n") });
        if (hb) tail.appendChild(hb);
      }
      row.append(cb, ico, bt, tail);
      li.appendChild(row);
      if (hasMore && open) {
        const sm = document.createElement("div"); sm.className = "bsum";
        if (it.summary) { const p = document.createElement("div"); p.textContent = it.summary; sm.appendChild(p); }
        if (it.link) sm.appendChild(linkEl(it.link, "Open ↗"));
        li.appendChild(sm);
      }
      list.appendChild(li);
    });
    sec.appendChild(list); body.appendChild(sec);
  });
}

// Handle it: queues a "handle" job in the Control center. The office (on Emmet's Mac) proposes a Gmail draft or an event there.
// Only members who can use the Control center see the button. Nothing is sent from this page.
function handleBtn(ctx) {
  if (!canCtl) return null;
  const j = ctlJobs.filter((x) => x.kind === "handle" && x.key === ctx.key).sort(byNewest)[0];
  const h = handles[ctx.key];
  const st = h && h.status === "done" ? "done" : j ? j.status : null;
  const b = document.createElement("button"); b.type = "button"; b.className = "hbtn" + (st === "done" ? " done" : "");
  b.textContent = st === "done" ? "✓ Handled" : st === "queued" || st === "running" ? "⏳ Handling" : st === "needs_you" ? "⚡ Needs you" : "⚡ Handle it";
  b.setAttribute("aria-label", b.textContent + ": " + ctx.title);
  b.title = st ? "See it in the Control center" : "The office proposes a draft or an event in the Control center. Nothing is sent without your yes.";
  b.addEventListener("click", (e) => {
    e.stopPropagation();
    if (st && st !== "failed" && st !== "cancelled") { setView("control"); return; }
    queueHandle(ctx);
  });
  return b;
}
async function queueHandle(ctx) {
  const doc = { kind: "handle", title: "Handle: " + ctx.title, key: ctx.key, taskId: ctx.taskId || null, input: [ctx.title, ctx.details].filter(Boolean).join("\n"), status: "queued", createdAt: new Date().toISOString() };
  try { await DB.collection("jobs").doc("handle-" + Date.now()).set(doc); } catch (e) { showErr(e); }
}
// The drawer: tapping a row opens the item on the right (full screen on phone). It holds the full title, the note, its links,
// the due date and the actions. It lives in #sheet and refreshes itself on every render(), unless you're typing in it.
const TITLE_MAX = 35;
let drawerId = null, drawerFrom = null;
const findTask = (id) => allTasks.find((x) => x.id === id);
const urlsIn = (s) => Array.from(new Set((String(s || "").match(/https:\/\/[^\s<>()"']+/g) || []).map((u) => u.replace(/[.,;:!?]+$/, ""))));
const hostOf = (u) => { try { return new URL(u).hostname.replace(/^www\./, ""); } catch (e) { return u; } };
function nextMonday() { const d = parse(today()); d.setDate(d.getDate() + (((8 - d.getDay()) % 7) || 7)); return ymd(d); }
function openItem(t) {
  if (!t) return;
  if (!drawerId) drawerFrom = document.activeElement;
  drawerId = t.id; renderDrawer(true);
}
function closeDrawer() {
  const s = $("sheet"), id = drawerId; s.hidden = true; s.textContent = ""; drawerId = null; document.body.classList.remove("drawer-open");
  // Home redraws after an edit, so the row you came from may be a new element: find it again by id.
  const back = drawerFrom && document.contains(drawerFrom) ? drawerFrom : document.querySelector('.nrow[data-id="' + CSS.escape(id || "") + '"], .trk[data-id="' + CSS.escape(id || "") + '"] .tt');
  if (back) back.focus(); drawerFrom = null;
}
const closeSheet = closeDrawer; // control.js's Escape handler
function renderDrawer(focus) {
  const s = $("sheet");
  if (!drawerId) return;
  const t = findTask(drawerId);
  if (!t) { closeDrawer(); return; }
  if (!focus && s.contains(document.activeElement) && /^(INPUT|TEXTAREA)$/.test(document.activeElement.tagName) && document.activeElement.type !== "checkbox") return;
  s.textContent = ""; s.hidden = false; s.className = "drawerback"; document.body.classList.add("drawer-open");
  s.onclick = (e) => { if (e.target === s) closeDrawer(); };
  const d = el("aside", "drawer"); d.setAttribute("role", "dialog"); d.setAttribute("aria-modal", "true"); d.setAttribute("aria-label", t.title);
  const o = ownerOf(t);

  const head = el("div", "dhead");
  const kind = el("span", "dkind"); kind.append(typeIcon(t), el("span", null, (TYPE_LABEL[t.type] || "To-do") + (t.project ? " · " + t.project : "")));
  const x = el("button", "dclose", "×"); x.type = "button"; x.setAttribute("aria-label", "Close"); x.addEventListener("click", closeDrawer);
  head.append(kind, x); d.appendChild(head);

  const par = t.parent && findTask(t.parent);
  if (par) { const pb = el("button", "dparent", "↑ " + par.title); pb.type = "button"; pb.addEventListener("click", () => openItem(par)); d.appendChild(pb); }

  const ti = el("textarea", "dtitle"); ti.id = "dr-title"; ti.rows = 1; ti.value = t.title; ti.setAttribute("aria-label", "Title");
  const cnt = el("div", "dcount");
  const paintCnt = () => { const n = ti.value.trim().length; cnt.textContent = n + " / " + TITLE_MAX + (n > TITLE_MAX ? ": keep titles short, put the rest in the note" : ""); cnt.classList.toggle("over", n > TITLE_MAX); ti.style.height = "auto"; ti.style.height = ti.scrollHeight + "px"; };
  ti.addEventListener("input", paintCnt);
  ti.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); ti.blur(); } });
  ti.addEventListener("blur", () => { const v = ti.value.replace(/\s+/g, " ").trim(); if (v && v !== t.title) write(t.id, { title: v }); else if (!v) ti.value = t.title; });
  d.append(ti, cnt);

  const meta = el("div", "dmeta");
  const dl = el("label", null, "Due"); const di = el("input"); di.type = "date"; di.id = "dr-due"; di.value = t.due || ""; dl.appendChild(di);
  di.addEventListener("change", () => { const v = di.value || null; if (v !== (t.due || null)) write(t.id, { due: v }); });
  if (t.due && !t.done && t.due < today()) dl.classList.add("late");
  const ol = el("label", null, "Owner"); const os = el("select"); os.id = "dr-owner";
  ["Emmet", "Roman", "Both"].forEach((p) => { const op = el("option", null, p === "Both" ? "Both of us" : p); op.value = p; if (p === o) op.selected = true; os.appendChild(op); });
  os.addEventListener("change", async () => { const next = os.value; for (const id of subtree(t.id)) await write(id, next === ME.person ? { owner: next } : { owner: next, private: false }); });
  ol.appendChild(os);
  meta.append(dl, ol);
  const lk = lockBtn(t); if (lk) { const ll = el("label", null, "Who sees it"); lk.textContent = t.private ? "🔒 Only you" : "🔓 Shared"; ll.appendChild(lk); meta.appendChild(ll); }
  d.appendChild(meta);

  const acts = el("div", "dacts");
  const done = el("button", "go", t.done ? "Mark not done" : "✓ Done"); done.type = "button";
  done.addEventListener("click", () => { write(t.id, { done: !t.done, doneAt: t.done ? null : new Date().toISOString() }); if (!t.done) closeDrawer(); });
  acts.appendChild(done);
  if (!t.done) {
    // Later: same as the Top 5 row's button. Off the Top 5 until Monday, the next task moves up, and the drawer closes.
    const tp = !isParked(t) && topOwnerOf(t.id);
    if (tp) {
      const lb = el("button", null, "Later: off Top 5 till Monday"); lb.type = "button"; lb.title = "Off the Top 5 until Monday; the due date stays";
      lb.addEventListener("click", () => { closeDrawer(); parkTask(tp, t); }); acts.appendChild(lb);
    }
    [["Tomorrow", addDays(today(), 1)], ["Next week", nextMonday()]].forEach(([lab, v]) => {
      const b = el("button", null, "Snooze: " + lab); b.type = "button"; b.title = "Move the due date to " + fmtWhen({ due: v });
      b.addEventListener("click", () => write(t.id, { due: v })); acts.appendChild(b);
    });
    const hb = handleBtn({ key: "t-" + t.id, taskId: t.id, title: t.title, details: [t.notes, t.due ? "Due " + t.due + (t.time ? " " + t.time : "") : "", "Section: " + (SECTIONS[t.section] || "")].filter(Boolean).join("\n") });
    if (hb) acts.appendChild(hb);
  }
  d.appendChild(acts);

  const nl = el("label", "dlab", "Note"); nl.htmlFor = "dr-note"; d.appendChild(nl);
  const nt = el("textarea", "dnote"); nt.id = "dr-note"; nt.value = t.notes || ""; nt.placeholder = "Context, instructions and links go here.";
  nt.addEventListener("blur", () => { if (nt.value !== (t.notes || "")) write(t.id, { notes: nt.value }); });
  d.appendChild(nt);
  const urls = urlsIn(t.notes);
  if (urls.length) { const ul = el("div", "dlinks"); urls.forEach((u) => ul.appendChild(linkEl(u, hostOf(u) + " ↗"))); d.appendChild(ul); }

  const ks = allTasks.filter((c) => c.parent === t.id).sort(byOrder);
  if (ks.length) {
    d.appendChild(el("div", "dlab", "Sub-items " + ks.filter((c) => !c.done).length + " open"));
    ks.forEach((c) => { const r = rowEl(c, c.done); if (c.done) r.classList.add("ddone"); d.appendChild(r); });
  }

  const foot = el("div", "dfoot");
  const del = el("button", "ddel", "Delete"); del.type = "button"; del.addEventListener("click", () => { closeDrawer(); remove(t.id); });
  foot.append(el("span", null, t.createdAt ? "Added " + fmtWhen({ due: ymd(new Date(t.createdAt)) }) : ""), del);
  d.appendChild(foot);

  s.appendChild(d); paintCnt();
  if (focus) x.focus();
}
document.addEventListener("keydown", (e) => {
  if (!drawerId || e.key !== "Tab") return;
  const f = Array.from($("sheet").querySelectorAll("button, a[href], input, select, textarea")).filter((n) => !n.disabled && n.offsetParent);
  if (!f.length) return;
  if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus(); }
  else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
});
