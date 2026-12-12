// ITC Hub. Classic scripts share one global scope; index.html loads them in this order: core, list, plan, home, views, brief, control, boot.
// Plan view: phases > projects > linked to-dos on a timeline. Plan docs: {title, kind: phase|project, parent, start, end, owner, order, notes}; a task joins a project with plan: "<projectId>".
let plan = [];
function renderPlan() {
  const box = $("plan"); box.innerHTML = "";
  if (!plan.length) { const p = document.createElement("p"); p.className = "pnote"; p.textContent = "No plan yet."; box.appendChild(p); return; }
  ui.plan = ui.plan || {};
  const mk = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
  const starts = plan.map((p) => p.start).filter(Boolean).sort(), ends = plan.map((p) => p.end).filter(Boolean).sort();
  let a = parse(starts[0]); a = new Date(a.getFullYear(), a.getMonth(), 1);
  let b = parse(ends[ends.length - 1]); b = new Date(b.getFullYear(), b.getMonth() + 1, 1);
  const span = b - a, A = ymd(a), B = ymd(b), t0 = today();
  const pct = (s) => Math.max(0, Math.min(100, (parse(s) - a) / span * 100));
  const short = (s) => { const d = parse(s); return d.toLocaleDateString(undefined, { month: "short", day: "numeric" }); };
  const isOpenP = (p) => (p.id in ui.plan) ? ui.plan[p.id] : p.kind === "phase";
  const flip = (p) => { ui.plan[p.id] = !isOpenP(p); saveUi(); renderPlan(); };
  const linked = (id) => tasks.filter((t) => t.plan === id).sort((x, y) => (x.done - y.done) || (x.due || "9999").localeCompare(y.due || "9999") || byOrder(x, y));
  function track(header) {
    const tr = mk("div", "ptrack");
    for (let d = new Date(a); d < b; d.setDate(d.getDate() + 1)) {
      const s = ymd(d);
      if (d.getDate() === 1 || d.getDay() === 1) { const g = mk("div", "pgrid" + (d.getDate() === 1 ? " m" : "")); g.style.left = pct(s) + "%"; tr.appendChild(g); }
      if (header && d.getDate() === 1) { const m = mk("div", "pmonth", d.toLocaleDateString(undefined, { month: "short" }) + (d.getMonth() === 0 || s === A ? " " + d.getFullYear() : "")); m.style.left = pct(s) + "%"; tr.appendChild(m); }
    }
    if (t0 >= A && t0 < B) { const l = mk("div", "ptoday"); l.style.left = pct(t0) + "%"; tr.appendChild(l); if (header) { const tl = mk("div", "ptoday-lab", "Today"); tl.style.left = pct(t0) + "%"; tr.appendChild(tl); } }
    return tr;
  }
  function tog(p, can) {
    const t = mk("button", "tog" + (can ? "" : " none") + (isOpenP(p) ? "" : " shut"), "▾"); t.type = "button";
    t.setAttribute("aria-label", (isOpenP(p) ? "Collapse " : "Expand ") + p.title); t.setAttribute("aria-expanded", String(isOpenP(p)));
    if (can) t.addEventListener("click", () => flip(p)); else t.tabIndex = -1;
    return t;
  }
  function bar(tr, p, done, total) {
    const s = p.start || p.end, e = p.end || p.start; if (!s) return;
    const bt = mk("button", "pbar"); bt.type = "button";
    bt.style.left = pct(s) + "%"; bt.style.width = Math.max(0.5, pct(addDays(e, 1)) - pct(s)) + "%";
    bt.title = p.title + ": " + short(s) + " to " + short(e) + (total ? ", " + done + " of " + total + " done" : "") + (p.notes ? "\n" + p.notes : "");
    bt.setAttribute("aria-label", bt.title);
    if (total) { const f = mk("span", "pfill"); f.style.width = (done / total * 100) + "%"; bt.appendChild(f); }
    bt.addEventListener("click", () => flip(p));
    tr.appendChild(bt);
  }
  function dot(tr, t) {
    if (!t.due || t.due < "1900") return;
    const d = mk("span", "pdot" + (t.done ? " done" : t.due < t0 ? " late" : "")); d.style.left = pct(t.due) + "%"; d.title = t.title + " (" + short(t.due) + ")"; tr.appendChild(d);
  }
  // Legend + counters at the top: owner swatches with project counts, dot key, overall done count.
  const projAll = plan.filter((p) => p.kind === "project"), tAll = tasks.filter((t) => t.plan && projAll.some((p) => p.id === t.plan));
  const lg = mk("div", "plegend"); lg.setAttribute("aria-label", "Legend");
  [["Emmet", "Emmet"], ["Roman", "Roman"], ["Both", "Both"]].forEach(([o, lab]) => {
    const n = projAll.filter((p) => (p.owner || "Both") === o).length;
    const k = mk("span", "lk o-" + o); k.append(mk("span", "lsw"), document.createTextNode(lab + " · " + n)); lg.appendChild(k);
  });
  const kd = (cls, lab) => { const k = mk("span", "lk"); k.append(mk("span", "ldot " + cls), document.createTextNode(lab)); return k; };
  lg.append(kd("", "Due"), kd("late", "Late"), kd("done", "Done"));
  const kt = mk("span", "lk"); kt.append(mk("span", "lline"), document.createTextNode("Today")); lg.appendChild(kt);
  const late = tAll.filter((t) => !t.done && t.due && t.due < t0).length;
  lg.appendChild(mk("span", "lcount", tAll.filter((t) => t.done).length + " of " + tAll.length + " to-dos done" + (late ? " · " + late + " late" : "")));
  box.appendChild(lg);
  const head = mk("div", "prow head"); head.append(mk("div", "plab pcount", "Phase / project"), track(true)); box.appendChild(head);
  const phases = plan.filter((p) => p.kind === "phase").sort(byOrder);
  phases.forEach((ph) => {
    const projs = plan.filter((p) => p.parent === ph.id).sort(byOrder);
    const all = projs.flatMap((p) => linked(p.id));
    const r = mk("div", "prow phase");
    const lab = mk("div", "plab"); lab.append(tog(ph, projs.length > 0), mk("span", "ptitle", ph.title));
    if (ph.start && ph.end) lab.appendChild(mk("span", "pcount", short(ph.start) + " – " + short(ph.end)));
    const tr = track(false); bar(tr, ph, all.filter((t) => t.done).length, all.length);
    r.append(lab, tr); box.appendChild(r);
    if (!isOpenP(ph)) return;
    projs.forEach((p) => {
      const ts = linked(p.id), own = "o-" + (p.owner || "Both");
      const pr = mk("div", "prow proj " + own);
      const pl = mk("div", "plab"); pl.append(tog(p, true), mk("span", "ptitle", p.title), mk("span", "pown", p.owner || "Both"));
      if (ts.length) pl.appendChild(mk("span", "pcount", ts.filter((t) => t.done).length + "/" + ts.length));
      const ptr = track(false); bar(ptr, p, ts.filter((t) => t.done).length, ts.length); ts.forEach((t) => dot(ptr, t));
      pr.append(pl, ptr); box.appendChild(pr);
      if (!isOpenP(p)) return;
      ts.forEach((t) => {
        const tr2 = mk("div", "prow task " + own + (t.done ? " done" : ""));
        const tl = mk("div", "plab"); const ti = mk("span", "ptitle", t.title); ti.title = t.title + (t.notes ? "\n" + t.notes : "");
        tl.append(checkbox(t), ti, dateEl(t));
        const ttr = track(false); dot(ttr, t); tr2.append(tl, ttr); box.appendChild(tr2);
      });
      const ar = mk("div", "prow addp"); const al = mk("div", "plab");
      const inp = document.createElement("input"); inp.id = "padd-" + p.id; inp.placeholder = "+ Add a to-do"; inp.maxLength = 200; inp.setAttribute("aria-label", "Add a to-do to " + p.title);
      inp.addEventListener("keydown", async (e) => {
        if (e.key !== "Enter") return; const title = inp.value.trim(); if (!title || !col) return; inp.value = "";
        const section = (p.start || "") <= t0 && t0 <= (p.end || "") ? "now" : "later";
        try { await col.add({ title, notes: "", section, parent: null, due: null, time: null, done: false, doneAt: null, createdAt: new Date().toISOString(), order: Date.now(), plan: p.id, owner: p.owner || "Both", private: false }); } catch (err) { showErr(err); }
      });
      al.appendChild(inp); ar.append(al, track(false)); box.appendChild(ar);
    });
  });
  const n = mk("p", "pnote", "Click a bar or arrow to open it; the shaded part of a bar is what's done. To-dos stay in the list too."); box.appendChild(n);
}
