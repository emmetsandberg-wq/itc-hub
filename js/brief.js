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
function closeSheet() { const s = $("sheet"); s.hidden = true; s.textContent = ""; }
