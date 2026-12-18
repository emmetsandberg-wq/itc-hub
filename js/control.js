// ITC Hub. Classic scripts share one global scope; index.html loads them in this order: core, list, plan, home, views, brief, control, boot.
// Control center: Emmet queues a job (jobs table, Control center members only). The office's runner on his Mac (/control-center) picks it up and writes the result back.
const CTL = [
  { name: "Frontrunner", c: "var(--now)", jobs: [
    { kind: "fr-script-copy", title: "Draft clip copy from the script", desc: "Reads this week's clip list in the scripting doc and writes copy for each clip, in your order, into the posting sheet." },
    { kind: "fr-audio-copy", title: "Finalize copy from the clip audio", desc: "Checks each new cut in the episode's Clips folder against its copy, fixes it, makes the thumbnail, and pings you when all are done." },
    { kind: "fr-queue-week", title: "Queue this week's posts", desc: "Goes through the posting sheet: schedules every clip you've ticked at its slot, and lists the ones still waiting on your tick." },
    { kind: "fr-episode-copy", title: "Write the full-episode copy", desc: "X post, IG caption, YouTube title options and description with hashtags, from this week's script, in the posting sheet." },
    { kind: "fr-research", title: "Build Research for Edit", desc: "Adds the episode's Research for Edit tab: sources for each segment and a script check at the bottom. Never edits the script." },
    { kind: "fr-cut-review", title: "Review a cut", desc: "Goes through a cut against the review notes and lists what to fix.", input: { label: "Link to the cut", ph: "Drive link to the cut", req: true } },
    { kind: "fr-carousel", title: "Make an X carousel", desc: "Add screenshots of X posts (light mode) and/or paste their links. One post per slide, on the Frontrunner template, saved to IG Carousels in Drive, with the caption and IG tags in the posting sheet.", input: { label: "Topic, links and notes", ph: "e.g. AOC runs for Senate. Paste X links here, one per line (optional if you add screenshots)", multi: true }, files: true, noSched: true },
    { kind: "fr-finish-posted", title: "Finish posted clips", desc: "Sets X thumbnails on clips that went out, marks them Posted in the sheet, and clears their files from Downloads." },
  ] },
  { name: "Inbox and calendar", c: "var(--meetings)", jobs: [
    { kind: "triage", title: "Triage my inbox", desc: "Both accounts: what needs you, with replies saved as Gmail drafts. Nothing is sent." },
    { kind: "todo-sync", title: "Pull to-dos from email", desc: "Suggests to-dos from new mail on this list (delete any you don't want), and refreshes your meetings on Home. Also runs by itself every evening at 6." },
    { kind: "brief", title: "Build tomorrow's brief now", desc: "Updates the brief panel on this list. By hand only: there's no evening brief any more." },
    { kind: "reply", title: "Draft a reply", desc: "Finds the thread and saves a draft in your voice. Nothing is sent.", input: { label: "Who and what", ph: "e.g. Ari about the thumbnail comps: yes to Thursday", req: true } },
    { kind: "rejig", title: "Rearrange my calendar", desc: "Works out a new layout and brings it back here before anything moves.", input: { label: "What should change", ph: "e.g. Clear Thursday afternoon for the shoot", req: true } },
    { kind: "meeting", title: "File meeting notes", desc: "Leave the box empty to sweep new Granola meetings, or paste a transcript or notes. Each is filed with a summary, its to-dos are suggested on this list (delete any you don't want), and follow-ups are saved as drafts.", input: { label: "Transcript or notes (optional)", ph: "Paste a transcript, or leave empty to sweep Granola", multi: true, req: false } },
  ] },
  { name: "ITC and home", c: "var(--outreach)", jobs: [
    { kind: "civic-report", title: "Update the client report draft", desc: "Collects the videos posted since the last report and updates the next report's draft." },
    { kind: "airbnb", title: "Refresh rental pricing", desc: "Re-reads the comparable listings and updates the pricing dashboard. Never changes the listing." },
  ] },
  { name: "Anything else", c: "var(--personal)", jobs: [
    { kind: "ask", title: "Ask the office", desc: "Anything you'd type in the terminal. If it needs your yes, it comes back here as Needs you.", input: { label: "What do you need?", ph: "e.g. Find three comps for Frontrunner's thumbnails", multi: true, req: true } },
  ] },
];
const ST = { queued: "Waiting", running: "Working", done: "Done", needs_you: "Needs you", failed: "Didn't work", cancelled: "Cancelled" };
const KINDS = {}; CTL.forEach((g) => g.jobs.forEach((j) => { KINDS[j.kind] = j; }));
const whenStr = (iso) => { const d = new Date(iso); return isNaN(d) ? "" : d.toLocaleDateString(undefined, { month: "short", day: "numeric" }) + ", " + d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" }); };
const byNewest = (a, b) => String(b.createdAt || "").localeCompare(String(a.createdAt || ""));
const chipEl = (s) => { const c = document.createElement("span"); c.className = "chip " + String(s || ""); c.textContent = ST[s] || String(s || ""); return c; };
async function queueJob(j, inp, btn, fin) {
  const input = inp ? inp.value.trim() : "";
  if (j.input && j.input.req && !input) { inp.focus(); return; }
  const picked = fin ? Array.from(fin.files || []) : [];
  const st = $("st-" + j.kind);
  if (j.files && !picked.length && !input) { if (st) st.textContent = "Add screenshots or paste links first."; return; }
  btn.disabled = true;
  try {
    // Upload the chosen files first (owner only); the job keeps each file's asset id, in the order chosen.
    const files = [];
    if (picked.length) {
      if (!ASSETS) throw new Error("Uploads aren't available right now.");
      for (let i = 0; i < picked.length; i++) {
        if (st) st.textContent = "Uploading " + (i + 1) + " of " + picked.length + "…";
        const a = await ASSETS.upload(picked[i]);
        files.push({ id: a.id, name: String(picked[i].name || "file " + (i + 1)) });
      }
    }
    const doc = { kind: j.kind, title: j.title, input, status: "queued", createdAt: new Date().toISOString() };
    if (files.length) doc.files = files;
    await DB.collection("jobs").doc(j.kind + "-" + Date.now()).set(doc);
    if (inp) inp.value = ""; if (fin) { fin.value = ""; fin.dispatchEvent(new Event("change")); }
  }
  catch (e) { showErr(e); btn.disabled = false; if (st) st.textContent = "Didn't upload. Try again."; }
}
async function cancelJob(id) { try { await DB.collection("jobs").doc(id).update({ status: "cancelled", finishedAt: new Date().toISOString() }); } catch (e) { showErr(e); } }
// Schedules (db schedules/): once, daily or weekly. The runner turns a due one into a job and sets its next run.
const DAYN = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const TZ = (() => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || "America/New_York"; } catch (e) { return "America/New_York"; } })();
const bySoon = (a, b) => String(a.nextRun || "9").localeCompare(String(b.nextRun || "9"));
function nextRunOf(r, after) {
  const [h, m] = String(r.time || "09:00").split(":").map(Number);
  if (r.freq === "once") { const [y, mo, d] = String(r.date || "").split("-").map(Number); if (!y) return null; const t = new Date(y, mo - 1, d, h, m); return t > after ? t.toISOString() : null; }
  for (let i = 0; i < 8; i++) { const t = new Date(after.getFullYear(), after.getMonth(), after.getDate() + i, h, m); if (t <= after) continue; if (r.freq === "daily" || (r.days || []).includes(t.getDay())) return t.toISOString(); }
  return null;
}
function timeStr(hm) { const [h, m] = String(hm || "").split(":").map(Number); return new Date(2000, 0, 1, h || 0, m || 0).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" }); }
function describeSched(r) {
  if (r.freq === "once") { const [y, mo, d] = String(r.date || "").split("-").map(Number); return "Once, " + new Date(y, mo - 1, d).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" }) + " at " + timeStr(r.time); }
  if (r.freq === "daily") return "Every day at " + timeStr(r.time);
  const ds = (r.days || []).slice().sort();
  return (ds.join() === "1,2,3,4,5" ? "Weekdays" : ds.map((x) => DAYN[x]).join(", ")) + " at " + timeStr(r.time);
}
function schedForm(j, inp) {
  const f = document.createElement("div"); f.className = "sform";
  const l1 = document.createElement("div"); l1.className = "line";
  const freq = document.createElement("select"); freq.setAttribute("aria-label", "How often");
  [["once", "Once"], ["daily", "Every day"], ["weekdays", "Weekdays"], ["weekly", "Some days each week"]].forEach(([v, t]) => { const o = document.createElement("option"); o.value = v; o.textContent = t; freq.appendChild(o); });
  const date = document.createElement("input"); date.type = "date"; date.setAttribute("aria-label", "Date"); date.value = ymd(new Date(Date.now() + 864e5));
  const time = document.createElement("input"); time.type = "time"; time.value = "09:00"; time.setAttribute("aria-label", "Time");
  l1.append(freq, date, document.createTextNode("at"), time);
  const days = document.createElement("div"); days.className = "line days";
  const boxes = DAYN.map((n, i) => { const lb = document.createElement("label"); const c = document.createElement("input"); c.type = "checkbox"; c.value = String(i); c.checked = i === 1; lb.append(c, document.createTextNode(n)); days.appendChild(lb); return c; });
  const note = document.createElement("div"); note.className = "st"; note.textContent = j.input ? "It uses what's in the box above each time it runs." : "";
  const warn = document.createElement("div"); warn.className = "warn";
  const l2 = document.createElement("div"); l2.className = "line";
  const save = document.createElement("button"); save.type = "button"; save.textContent = "Save schedule";
  const cancel = document.createElement("button"); cancel.type = "button"; cancel.className = "ghost"; cancel.textContent = "Cancel";
  l2.append(save, cancel);
  const sync = () => { date.hidden = freq.value !== "once"; days.hidden = freq.value !== "weekly"; };
  freq.addEventListener("change", sync); sync();
  cancel.addEventListener("click", () => { f.hidden = true; warn.textContent = ""; });
  save.addEventListener("click", async () => {
    warn.textContent = "";
    const input = inp ? inp.value.trim() : "";
    if (j.input && j.input.req && !input) { warn.textContent = "Fill in the box above first: it's what the job will use."; return; }
    if (!/^\d\d:\d\d$/.test(time.value)) { warn.textContent = "Pick a time."; return; }
    const r = { freq: freq.value === "weekdays" ? "weekly" : freq.value, time: time.value, tz: TZ };
    if (freq.value === "weekdays") r.days = [1, 2, 3, 4, 5];
    if (freq.value === "weekly") { r.days = boxes.filter((c) => c.checked).map((c) => Number(c.value)); if (!r.days.length) { warn.textContent = "Pick at least one day."; return; } }
    if (r.freq === "once") r.date = date.value;
    const next = nextRunOf(r, new Date());
    if (!next) { warn.textContent = "That time has already passed."; return; }
    save.disabled = true;
    try {
      await DB.collection("schedules").doc("s-" + j.kind + "-" + Date.now()).set(Object.assign({ kind: j.kind, title: j.title, input, enabled: true, nextRun: next, createdAt: new Date().toISOString() }, r));
      f.hidden = true; if (inp) inp.value = "";
    } catch (e) { showErr(e); }
    save.disabled = false;
  });
  f.append(l1, days, note, warn, l2);
  return f;
}
async function setSched(id, patch) { try { await DB.collection("schedules").doc(id).update(patch); } catch (e) { showErr(e); } }
async function delSched(id) {
  const s = ctlScheds.find((x) => x.id === id);
  try { const batch = await DB.collection("schedules").doc(id).delete(); toast("Deleted schedule “" + clip((s && (s.title || s.kind)) || "schedule") + "”.", batch); }
  catch (e) { showErr(e); }
}
function schedItem(s, withTitle) {
  const it = document.createElement("div"); it.className = "sitem";
  const t = document.createElement("span");
  const on = !!(s.enabled && s.nextRun), done = s.freq === "once" && !!s.lastRun;
  t.textContent = (withTitle ? String(s.title || s.kind) + ": " : "") + describeSched(s) + (on ? ", next " + whenStr(s.nextRun) : done ? ", ran " + whenStr(s.lastRun) : ", paused");
  if (!on) t.className = "off";
  if (s.input) t.title = String(s.input);
  it.appendChild(t);
  if (!done) {
    const tog = document.createElement("button"); tog.type = "button"; tog.textContent = on ? "Pause" : "Resume";
    tog.addEventListener("click", () => {
      if (on) return setSched(s.id, { enabled: false });
      const next = nextRunOf(s, new Date());
      if (!next) { t.textContent = describeSched(s) + ": that time has passed. Delete it and set a new one."; return; }
      setSched(s.id, { enabled: true, nextRun: next });
    });
    it.appendChild(tog);
  }
  const del = document.createElement("button"); del.type = "button"; del.textContent = "Delete"; del.addEventListener("click", () => delSched(s.id));
  it.appendChild(del);
  return it;
}
function buildControl() {
  const grid = $("ctl-grid"); grid.textContent = "";
  CTL.forEach((g) => {
    const sec = document.createElement("section"); sec.className = "ctl-sec"; 
    const h = document.createElement("h2"); h.textContent = g.name; sec.appendChild(h);
    g.jobs.forEach((j) => {
      const card = document.createElement("div"); card.className = "job";
      // Title only; the description stays hidden until the ? is pressed (Emmet, 2026-12-17). Hover shows it too.
      const head = document.createElement("div"); head.className = "jhead";
      const t = document.createElement("b"); t.textContent = j.title; t.title = j.desc;
      const p = document.createElement("p"); p.textContent = j.desc; p.id = "jd-" + j.kind; p.hidden = true;
      const info = document.createElement("button"); info.type = "button"; info.className = "jinfo"; info.textContent = "?";
      info.title = "What it does"; info.setAttribute("aria-label", "What " + j.title + " does");
      info.setAttribute("aria-expanded", "false"); info.setAttribute("aria-controls", p.id);
      info.addEventListener("click", () => { p.hidden = !p.hidden; info.setAttribute("aria-expanded", String(!p.hidden)); });
      head.append(t, info);
      card.append(head, p);
      let inp = null;
      if (j.input) { inp = document.createElement(j.input.multi ? "textarea" : "input"); if (!j.input.multi) inp.type = "text"; inp.placeholder = j.input.ph || ""; inp.setAttribute("aria-label", j.input.label); inp.id = "in-" + j.kind; card.appendChild(inp); }
      let fin = null;
      if (j.files) {
        // Screenshots: a picker (on a phone it opens Photos), and a line saying what's chosen.
        const fl = document.createElement("label"); fl.className = "pick";
        fin = document.createElement("input"); fin.type = "file"; fin.multiple = true; fin.accept = "image/*"; fin.id = "fi-" + j.kind;
        const ft = document.createElement("span"); ft.textContent = "+ Add screenshots";
        fl.append(fin, ft);
        const fn = document.createElement("div"); fn.className = "st picked";
        fin.addEventListener("change", () => { const n = fin.files ? fin.files.length : 0; ft.textContent = n ? "Change screenshots" : "+ Add screenshots"; fn.textContent = n ? n + " screenshot" + (n === 1 ? "" : "s") + " chosen: " + Array.from(fin.files).map((f) => f.name).join(", ") : ""; });
        if (!ASSETS) { fl.hidden = true; fn.textContent = "Screenshots can't be added right now."; }
        card.append(fl, fn);
      }
      const row = document.createElement("div"); row.className = "row";
      const run = document.createElement("button"); run.type = "button"; run.textContent = "Run"; run.id = "run-" + j.kind;
      run.addEventListener("click", () => queueJob(j, inp, run, fin));
      const st = document.createElement("span"); st.className = "st"; st.id = "st-" + j.kind;
      const sch = document.createElement("button"); sch.type = "button"; sch.className = "ghost"; sch.textContent = "Schedule"; sch.id = "sch-" + j.kind;
      if (j.noSched) sch.hidden = true;
      row.append(run, sch, st); card.appendChild(row);
      const form = schedForm(j, inp); form.hidden = true; card.appendChild(form);
      sch.addEventListener("click", () => { form.hidden = !form.hidden; });
      const sl = document.createElement("div"); sl.className = "slist"; sl.id = "sl-" + j.kind; card.appendChild(sl);
      sec.appendChild(card);
    });
    grid.appendChild(sec);
  });
  ctlBuilt = true;
}
function renderControl() {
  if (!ctlBuilt) buildControl();
  Object.keys(KINDS).forEach((k) => {
    const st = $("st-" + k), run = $("run-" + k); if (!st || !run) return;
    const last = ctlJobs.filter((x) => x.kind === k).sort(byNewest)[0];
    const busy = !!last && (last.status === "queued" || last.status === "running");
    run.disabled = busy; run.textContent = busy ? (last.status === "queued" ? "Waiting…" : "Working…") : "Run";
    st.textContent = "";
    if (last) { st.appendChild(chipEl(last.status)); st.appendChild(document.createTextNode(" " + whenStr(last.finishedAt || last.createdAt))); }
  });
  Object.keys(KINDS).forEach((k) => { const sl = $("sl-" + k); if (!sl) return; sl.textContent = ""; ctlScheds.filter((s) => s.kind === k).sort(bySoon).forEach((s) => sl.appendChild(schedItem(s, false))); });
  const up = $("ctl-up"); up.textContent = "";
  const soon = ctlScheds.filter((s) => s.enabled && s.nextRun).sort(bySoon);
  if (!soon.length) { const n = document.createElement("p"); n.className = "intro"; n.textContent = "Nothing scheduled. Press Schedule on any job to run it once later, every day or every week."; up.appendChild(n); }
  soon.forEach((s) => up.appendChild(schedItem(s, true)));
  const log = $("ctl-log"); log.textContent = "";
  const recent = ctlJobs.slice().sort(byNewest).slice(0, 15);
  if (!recent.length) { const n = document.createElement("p"); n.className = "intro"; n.textContent = "Nothing run yet."; log.appendChild(n); }
  recent.forEach((j) => {
    const ent = document.createElement("div"); ent.className = "ent";
    const top = document.createElement("div"); top.className = "top";
    const b = document.createElement("b"); b.textContent = String(j.title || (KINDS[j.kind] || {}).title || j.kind || "Job") + (j.scheduleId ? " (scheduled)" : "");
    const w = document.createElement("span"); w.className = "when"; w.textContent = whenStr(j.createdAt);
    top.append(b, chipEl(j.status), w); ent.appendChild(top);
    if (j.input) { const s = String(j.input); const i = document.createElement("div"); i.className = "in"; i.textContent = s.length > 140 ? s.slice(0, 140) + "…" : s; ent.appendChild(i); }
    if (j.result) { const r = document.createElement("div"); r.className = "res"; r.textContent = String(j.result); ent.appendChild(r); }
    if (safeLink(j.link)) ent.appendChild(linkEl(j.link, "Open ↗"));
    if (j.status === "queued") { const c = document.createElement("button"); c.type = "button"; c.textContent = "Cancel"; c.addEventListener("click", () => cancelJob(j.id)); ent.appendChild(c); }
    log.appendChild(ent);
  });
}
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !$("sheet").hidden) closeSheet(); });
