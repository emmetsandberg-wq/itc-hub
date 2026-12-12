// ITC Hub. Classic scripts share one global scope; index.html loads them in this order: core, list, plan, home, views, brief, control, boot.
function gate(kind, email) {
  $("status").hidden = true;
  const g = $("gate"), h = $("gate-h"), p = $("gate-p"), b = $("gate-btn"); g.hidden = false;
  if (kind === "setup") { h.textContent = "Almost ready"; p.textContent = "The hub isn't connected to its database yet."; b.hidden = true; }
  else if (kind === "notlisted") { h.textContent = "Not on the list"; p.textContent = (email || "This account") + " isn't one of the hub's accounts. Sign out, then sign in with your ITC Google account."; b.textContent = "Sign out"; b.onclick = () => window.HUB.signOut(); }
  else { h.textContent = "ITC Hub"; p.textContent = "Emmet and Roman's to-dos, plan and briefs, in one place."; b.textContent = "Sign in with Google"; b.onclick = () => window.HUB.signIn().catch(showErr); }
}

(async () => {
  const status = $("status");
  let hub;
  try { hub = await window.HUB.start(gate); }
  catch (e) { status.hidden = false; status.textContent = "Couldn't reach the hub. Reload the page to try again."; return; }
  ME = hub.me; const db = hub.db;
  col = db.collection("tasks"); DB = db;
  if (!PEOPLE.includes(ui.person)) ui.person = ME.person;
  $("tabs").hidden = false; $("menu").hidden = false;
  $("who").textContent = "Signed in as " + ME.email;
  const so = $("signout"); so.addEventListener("click", () => hub.signOut());
  db.members().then((list) => { list.forEach((m) => { members[m.email] = m; }); if (ui.view === "home") renderHome(); });
  db.watchTrash((rows) => { trash = rows; if (ui.view === "home") renderHome(); });
  db.collection("plan").onSnapshot((snap) => { plan = snap.docs.map((d) => Object.assign({ id: d.id }, d.data())); if (ui.view === "plan") renderPlan(); }, () => {});
  // Control center: members with can_control only (the database refuses everyone else too).
  if (ME.can_control) {
    ASSETS = hub.assets; canCtl = true; $("v-ctl").hidden = false;
    db.collection("jobs").onSnapshot((snap) => { ctlJobs = snap.docs.map((d) => Object.assign({ id: d.id }, d.data())); if (ui.view === "control") renderControl(); else { render(); renderBrief(lastBrief); } }, () => {});
    db.collection("schedules").onSnapshot((snap) => { ctlScheds = snap.docs.map((d) => Object.assign({ id: d.id }, d.data())); if (ui.view === "control") renderControl(); else if (ui.view === "home") renderHome(); }, () => {});
    db.collection("handles").onSnapshot((snap) => { handles = {}; snap.docs.forEach((d) => { handles[d.id] = d.data(); }); render(); renderBrief(lastBrief); }, () => {});
  }
  db.collection("briefs").onSnapshot((snap) => { briefDocs = {}; snap.docs.forEach((d) => { briefDocs[d.id] = d.data(); }); renderBrief(currentBrief()); if (ui.view === "home") renderHome(); }, () => {});
  db.collection("briefchecks").onSnapshot((snap) => {
    try { allChecks = {}; snap.docs.forEach((d) => { allChecks[d.id] = (d.data() || {}).checked || {}; }); renderBrief(lastBrief); } catch (e) {}
  }, () => {});
  status.hidden = false; status.textContent = "Loading…";
  setView(["home", "list", "week", "month", "plan", "control"].includes(startView) ? startView : "home");
  const timer = setTimeout(() => { status.hidden = false; status.textContent = "Can't reach the hub yet. It'll appear when the connection comes back."; }, 10000);
  col.onSnapshot((snap) => {
    allTasks = snap.docs.map((d) => Object.assign({ id: d.id }, d.data()));
    const have = new Set(allTasks.map((t) => t.id));
    allTasks.forEach((t) => { if (!SECTIONS[t.section]) t.section = "later"; if (t.parent && !have.has(t.parent)) t.parent = null; }); // a sub-item put back without its parent shows at the top level
    clearTimeout(timer); status.hidden = true;
    applyFilter();
    if (addingUnder && !byId(addingUnder)) addingUnder = null;
    if (editingDate) return; // don't pull the picker out from under the viewer
    render();
  }, () => { clearTimeout(timer); status.hidden = false; status.textContent = "The hub stopped updating. Reload the page to reconnect."; });
})();
