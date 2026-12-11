#!/usr/bin/env python3
"""ITC Hub helper for an agent (a chief of staff, Instinct). Python 3 standard library only, macOS.

The agent's password is made here, kept in this Mac's login Keychain (service "itc-hub", account = the agent's
email), and read only by this program. It is never printed. Only a bcrypt hash of it is printed, once, by setup.

  python3 hub.py setup  <agent-email>      make the password, save it in the Keychain, print its bcrypt hash
  python3 hub.py whoami                    check the login works
  python3 hub.py list   [--owner Roman] [--table plan]
  python3 hub.py get    <id> [--table plan]
  python3 hub.py add    [--table plan]     stdin: {"id":..., "data":{...}} or a list of them (skips ids taken)
  python3 hub.py import                    stdin: {"tasks":[{id,data}...], "plan":[{id,data}...]}
                                           tasks with data.private == true go in as private (write-only)
  python3 hub.py patch  <id> [--table plan] stdin: {"field": value, ...} merged into data
  python3 hub.py done   <id>
  python3 hub.py delete <id> [<id> ...] [--table plan]   kept 30 days; Undo on the site
  python3 hub.py week   <Person>           stdin: {"meetings":[{date,time,title,where,link}...]}; refreshes that
                                           person's Home "This week" (briefs/week-<Person>), keeping priorities

Set HUB_EMAIL to the agent's email (or pass --as <email>). The hub: https://emmetsandberg-wq.github.io/itc-hub/
"""
import json, os, secrets, subprocess, sys, urllib.error, urllib.request
from datetime import datetime, timezone

URL = "https://zwxytgpqcktiwzveafpb.supabase.co"
KEY = "sb_publishable_EcKzjscgMRclO6LYSoQpqg_HQV4hue2"  # public by design; the database's rules decide access
SERVICE = "itc-hub"
SECURITY = "/usr/bin/security"


def die(msg):
    print(json.dumps({"ok": False, "error": msg}))
    sys.exit(1)


def keychain_has(email):
    return subprocess.run([SECURITY, "find-generic-password", "-s", SERVICE, "-a", email],
                          capture_output=True).returncode == 0


def keychain_password(email):
    f = os.environ.get("HUB_PASSWORD_FILE")  # for testing only
    if f:
        return open(f).read().strip()
    r = subprocess.run([SECURITY, "find-generic-password", "-s", SERVICE, "-a", email, "-w"],
                       capture_output=True, text=True)
    if r.returncode != 0:
        die(f"no password for {email} in the Keychain; run: python3 hub.py setup {email}")
    return r.stdout.strip()


def setup(email):
    if keychain_has(email):
        die(f"{email} already has a password in the Keychain. Delete it in Keychain Access (search itc-hub) to start over.")
    pw = secrets.token_urlsafe(32)
    subprocess.run([SECURITY, "-i"], input=f"add-generic-password -U -s {SERVICE} -a {email} -w {pw}\n",
                   capture_output=True, text=True)
    if not keychain_has(email):
        die("could not save the password in the Keychain")
    r = subprocess.run(["/usr/sbin/htpasswd", "-niBC", "12", "x"], input=pw + "\n", capture_output=True, text=True)
    h = r.stdout.strip().split(":", 1)[-1]
    if r.returncode != 0 or not h.startswith("$2"):
        die("could not make the hash (htpasswd)")
    print(json.dumps({"ok": True, "email": email, "bcrypt_hash": h,
                      "next": "send only this hash to Emmet's chief of staff; the password stays in the Keychain"}))


def call(method, path, body=None, token=None, prefer=None):
    req = urllib.request.Request(URL + path, method=method,
                                 data=None if body is None else json.dumps(body).encode())
    req.add_header("apikey", KEY)
    req.add_header("Content-Type", "application/json")
    if token:
        req.add_header("Authorization", "Bearer " + token)
    if prefer:
        req.add_header("Prefer", prefer)
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            raw = r.read()
            return json.loads(raw) if raw else None
    except urllib.error.HTTPError as e:
        die(f"{e.code}: {e.read().decode()[:400]}")


def sign_in(email):
    out = call("POST", "/auth/v1/token?grant_type=password",
               {"email": email, "password": keychain_password(email)})
    return out["access_token"]


def now():
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def docs_from_stdin():
    d = json.load(sys.stdin)
    d = d if isinstance(d, list) else [d]
    for x in d:
        if not isinstance(x, dict) or not x.get("id") or not isinstance(x.get("data"), dict):
            die("each item needs an id and a data object")
    return d


def insert(tok, table, docs):
    public = [{"id": x["id"], "data": x["data"]} for x in docs if not (table == "tasks" and x["data"].get("private") is True)]
    private = [x for x in docs if table == "tasks" and x["data"].get("private") is True]
    added = 0
    for i in range(0, len(public), 200):
        out = call("POST", f"/rest/v1/{table}?on_conflict=id", public[i:i + 200], tok,
                   "resolution=ignore-duplicates,return=representation")
        added += len(out or [])
    added_private = call("POST", "/rest/v1/rpc/hub_add_private", {"docs": private}, tok) if private else 0
    return {"added": added, "added_private": added_private,
            "skipped_ids_taken": len(public) + len(private) - added - (added_private or 0)}


def main(argv):
    table = "tasks"
    email = os.environ.get("HUB_EMAIL")
    owner = None
    args = []
    it = iter(argv)
    for a in it:
        if a == "--table": table = next(it)
        elif a == "--as": email = next(it)
        elif a == "--owner": owner = next(it)
        else: args.append(a)
    if table not in ("tasks", "plan", "briefs"):
        die("--table is tasks, plan or briefs")
    if not args:
        print(__doc__); return
    cmd, rest = args[0], args[1:]
    if cmd == "setup":
        if not rest: die("usage: hub.py setup <agent-email>")
        return setup(rest[0].lower())
    if not email:
        die("set HUB_EMAIL to the agent's email, or pass --as <email>")
    tok = sign_in(email.lower())
    if cmd == "whoami":
        out = call("POST", "/rest/v1/rpc/hub_me", {}, tok)
    elif cmd == "list":
        q = f"/rest/v1/{table}?select=id,data&order=id"
        if owner and table == "tasks": q += f"&owner=eq.{owner}"
        out = call("GET", q, None, tok)
    elif cmd == "get":
        out = call("GET", f"/rest/v1/{table}?select=id,data&id=eq.{rest[0]}", None, tok)
    elif cmd == "add":
        docs = docs_from_stdin()
        for x in docs: x["data"].setdefault("createdAt", now())
        out = insert(tok, table, docs)
    elif cmd == "import":
        d = json.load(sys.stdin)
        out = {t: insert(tok, t, d.get(t) or []) for t in ("plan", "tasks")}
    elif cmd == "patch":
        out = call("POST", "/rest/v1/rpc/patch_doc", {"tbl": table, "doc_id": rest[0], "patch": json.load(sys.stdin)}, tok)
    elif cmd == "done":
        out = call("POST", "/rest/v1/rpc/patch_doc",
                   {"tbl": "tasks", "doc_id": rest[0], "patch": {"done": True, "doneAt": now()}}, tok)
    elif cmd == "week":
        if not rest: die("usage: hub.py week <Person>   stdin: {\"meetings\": [...]}")
        doc_id, d = "week-" + rest[0], json.load(sys.stdin)
        patch = {"meetings": d.get("meetings") or [], "updatedAt": now()}
        have = call("GET", f"/rest/v1/briefs?select=id&id=eq.{doc_id}", None, tok)
        if have:
            out = call("POST", "/rest/v1/rpc/patch_doc", {"tbl": "briefs", "doc_id": doc_id, "patch": patch}, tok)
        else:
            out = insert(tok, "briefs", [{"id": doc_id, "data": dict(patch, priorities=[])}])
    elif cmd == "delete":
        if table == "briefs": die("briefs can't be deleted from here")
        out = {"batch": call("POST", "/rest/v1/rpc/hub_delete", {"tbl": table, "ids": rest}, tok)}
    else:
        die(f"unknown command {cmd}")
    print(json.dumps({"ok": True, "result": out}, ensure_ascii=False))


if __name__ == "__main__":
    main(sys.argv[1:])
