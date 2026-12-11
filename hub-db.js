// ITC Hub: the page's connection to Supabase.
//
// It offers the same small db the old Claude artifact had (collection(name).add / doc(id).set / update / delete /
// onSnapshot), so the page's code carries over. Each collection is a table with one document per row in `data`.
// Live updates come from Supabase Realtime; on any change the collection reloads (the tables are small), and the
// database's own rules decide what comes back, so a private task never reaches someone it isn't for.
//
// window.HUB.start() signs in (Google) and resolves to { db, me, assets, signOut } once the account is on the list.
// Deletes go through the database's hub_delete(), which keeps a copy for 30 days; db.restore(batch) is the Undo.

(function () {
  const cfg = window.HUB_CONFIG || {};
  const ready = !!(cfg.url && cfg.anonKey && window.supabase);
  const sb = ready ? window.supabase.createClient(cfg.url, cfg.anonKey, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: "pkce" },
  }) : null;
  const TABLES = ["tasks", "plan", "jobs", "schedules", "briefs", "briefchecks", "handles"];
  const PAGE = 1000;

  const newId = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2, 10));
  const wrapErr = (e) => { const x = new Error((e && e.message) || "That didn't save."); x.code = e && (e.code || e.status); return x; };

  function collection(name) {
    if (TABLES.indexOf(name) < 0) throw new Error("Unknown collection " + name);
    const c = collections[name] || (collections[name] = makeCollection(name));
    return c.api;
  }
  const collections = {};

  function makeCollection(name) {
    const listeners = new Set();
    let rows = null, chan = null, timer = null, poll = null, loading = false, again = false;

    function snap() {
      const list = (rows || []).map((r) => ({ id: r.id, data: () => r.data || {} }));
      return { docs: list, metadata: { fromCache: false } };
    }
    function emit() { const s = snap(); listeners.forEach((l) => { try { l.cb(s); } catch (e) { console.error(e); } }); }
    function fail(e) { listeners.forEach((l) => { if (l.err) try { l.err(e); } catch (x) {} }); }

    async function load() {
      if (loading) { again = true; return; }
      loading = true;
      try {
        const out = [];
        for (let from = 0; ; from += PAGE) {
          const { data, error } = await sb.from(name).select("id,data").order("id").range(from, from + PAGE - 1);
          if (error) throw error;
          out.push(...data);
          if (data.length < PAGE) break;
        }
        rows = out; emit();
      } catch (e) { fail(wrapErr(e)); }
      finally { loading = false; if (again) { again = false; load(); } }
    }
    function refresh(delay) { clearTimeout(timer); timer = setTimeout(load, delay == null ? 120 : delay); }

    function start() {
      if (chan) return;
      chan = sb.channel("hub-" + name)
        .on("postgres_changes", { event: "*", schema: "public", table: name }, () => refresh())
        .subscribe((status) => { if (status === "SUBSCRIBED") refresh(0); });
      // A backstop in case a live update is missed (laptop asleep, network blip).
      poll = setInterval(() => { if (document.visibilityState === "visible") refresh(0); }, 60000);
      document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") refresh(0); });
      refresh(0);
    }

    // Apply a change here at once, so the page doesn't wait for the round trip; the reload then confirms it.
    function local(id, fn) {
      if (!rows) return;
      const i = rows.findIndex((r) => r.id === id);
      const next = fn(i >= 0 ? rows[i] : null);
      if (next === undefined) return;
      if (next === null) { if (i >= 0) rows.splice(i, 1); }
      else if (i >= 0) rows[i] = next; else rows.push(next);
      emit();
    }

    const api = {
      onSnapshot(cb, err) {
        const l = { cb, err }; listeners.add(l); start();
        if (rows) setTimeout(() => cb(snap()), 0);
        return () => listeners.delete(l);
      },
      async add(doc) {
        const id = newId();
        local(id, () => ({ id, data: doc }));
        const { error } = await sb.from(name).insert({ id, data: doc });
        if (error) { refresh(0); throw wrapErr(error); }
        refresh();
        return { id };
      },
      doc(id) {
        return {
          id,
          async get() {
            const { data, error } = await sb.from(name).select("id,data").eq("id", id).maybeSingle();
            if (error) throw wrapErr(error);
            return { id, exists: !!data, data: () => (data ? data.data : undefined) };
          },
          async set(doc) {
            local(id, () => ({ id, data: doc }));
            const { error } = await sb.from(name).upsert({ id, data: doc }, { onConflict: "id" });
            if (error) { refresh(0); throw wrapErr(error); }
            refresh();
          },
          async update(patch) {
            local(id, (r) => (r ? { id, data: Object.assign({}, r.data, patch) } : undefined));
            const { error } = await sb.rpc("patch_doc", { tbl: name, doc_id: id, patch });
            if (error) { refresh(0); throw wrapErr(error); }
            refresh();
          },
          // Resolves to the delete's batch id, which restore(batch) puts back.
          delete() { return api.deleteMany([id]); },
        };
      },
      // Delete several documents in one go (a to-do and its sub-items). The database keeps a copy for 30 days.
      async deleteMany(ids) {
        ids.forEach((id) => local(id, () => null));
        const { data, error } = await sb.rpc("hub_delete", { tbl: name, ids });
        if (error) { refresh(0); throw wrapErr(error); }
        refresh();
        return data;
      },
    };
    return { api };
  }

  // Control center screenshots go to the private "uploads" bucket; a job keeps each file's path as its id.
  const assets = {
    async upload(file) {
      const safe = String(file.name || "file").replace(/[^\w.\-]+/g, "_").slice(-80);
      const path = new Date().toISOString().slice(0, 10) + "/" + newId() + "-" + safe;
      const { error } = await sb.storage.from("uploads").upload(path, file, { contentType: file.type || undefined, upsert: false });
      if (error) throw wrapErr(error);
      return { id: path };
    },
  };

  // Undo: put a whole delete back.
  async function restore(batch) {
    const { data, error } = await sb.rpc("hub_restore", { b: batch });
    if (error) throw wrapErr(error);
    return data;
  }

  // Recently deleted (newest first, last 30 days), live. cb gets rows {id, batch, tbl, doc_id, data, deleted_by, deleted_at}.
  function watchTrash(cb) {
    let timer = null;
    async function load() {
      const { data, error } = await sb.from("trash").select("id,batch,tbl,doc_id,data,deleted_by,deleted_at")
        .order("deleted_at", { ascending: false }).limit(300);
      if (!error) cb(data || []);
    }
    const again = () => { clearTimeout(timer); timer = setTimeout(load, 150); };
    sb.channel("hub-trash").on("postgres_changes", { event: "*", schema: "public", table: "trash" }, again).subscribe();
    document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") again(); });
    load();
  }

  // Everyone on the list, so the page can say who deleted something.
  async function members() {
    const { data, error } = await sb.from("members").select("email,person,role,label");
    return error ? [] : (data || []);
  }

  async function signIn() {
    const back = location.origin + location.pathname;
    const { error } = await sb.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: back, queryParams: { prompt: "select_account" } },
    });
    if (error) throw wrapErr(error);
  }
  async function signOut() { try { await sb.auth.signOut(); } finally { location.reload(); } }

  // Resolves with the signed-in member. Until then it calls onGate("signin" | "notlisted" | "setup", email).
  async function start(onGate) {
    if (!ready) { onGate("setup"); return new Promise(() => {}); }
    const { data: { session } } = await sb.auth.getSession();
    if (!session) { onGate("signin"); return new Promise(() => {}); }
    const { data: me, error } = await sb.rpc("hub_me");
    if (error) throw wrapErr(error);
    if (!me) { onGate("notlisted", session.user && session.user.email); return new Promise(() => {}); }
    // Keep the live connection on the fresh token after it renews.
    sb.auth.onAuthStateChange((ev, s) => {
      if (ev === "SIGNED_OUT") location.reload();
      if (s && s.access_token) sb.realtime.setAuth(s.access_token);
    });
    return { db: { collection, restore, watchTrash, members }, me, assets, signOut };
  }

  window.HUB = { start, signIn, signOut, client: sb };
})();
