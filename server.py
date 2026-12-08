"""Pi Notes server: the web app, and the notebooks of every device, kept on the Pi.

Every API call needs a key as "Authorization: Bearer <key>": the main key (NOTES_KEY, the admin) or a
key the admin made for someone (accounts.py). The app itself (HTML, JavaScript) is public: it holds no
notes, and asks for the key once on each device.

Storage (DATA_DIR, default /data):
  notebooks/<id>.json        the current version of each notebook
  history/<id>/<rev>.json    the versions before it (the last KEEP_VERSIONS of each)
  trash/<id>.json            deleted notebooks (kept, never removed by the server)
  assets/<sha256>            pictures and PDF pages the notebooks show (named by their SHA-256)
  inbox/<id>.bin, .json      files sent from the share sheet (an iOS Shortcut), waiting for the app
  inbox/taken/               the same once an app took them (kept a week, in case)
  pres/, pres-trash/         presentations (slides.py: edited live by several people, shared by links)
  accounts.json              the other people's accounts (their keys' hashes, names, permissions)
  users/<id>/                each person's own notebooks, history, trash, inbox and folders (as above);
                             the admin's are the ones at the top

Every save says which revision it was based on. If the notebook changed on the server since then
(another device saved it), the save is refused with 409 and the app keeps its version as a copy,
so nothing anybody wrote is lost.
"""

import hashlib
import json
import os
import io
import re
import zipfile
import secrets
import time
from pathlib import Path

from aiohttp import web

import accounts
import slides

KEY = os.environ.get("NOTES_KEY", "")
DATA_DIR = Path(os.environ.get("DATA_DIR", "/data"))
STATIC_DIR = Path(__file__).resolve().parent / "static"
PORT = int(os.environ.get("PORT", "8080"))
KEEP_VERSIONS = int(os.environ.get("KEEP_VERSIONS", "40"))
MAX_NOTEBOOK_BYTES = 60 * 1024 * 1024

ID_RE = re.compile(r"^[A-Za-z0-9_-]{6,64}$")
HASH_RE = re.compile(r"^[0-9a-f]{64}$")
MAX_ASSET_BYTES = 30 * 1024 * 1024

# wrong keys: a few tries a minute per address, then a pause
failures = {}


def client_ip(request):
    return request.headers.get("CF-Connecting-IP") or request.headers.get("X-Forwarded-For", "").split(",")[0].strip() or request.remote or "?"


def check_key(request, notes=False):
    """The account of the request's key (its public view), or 401. notes: it must have notebooks."""
    ip = client_ip(request)
    now = time.time()
    times = [t for t in failures.get(ip, []) if now - t < 60]
    failures[ip] = times
    if len(times) >= 8:
        raise web.HTTPTooManyRequests(text="Too many wrong keys, wait a minute")
    auth = request.headers.get("Authorization", "")
    given = auth[7:] if auth.startswith("Bearer ") else ""
    acct = accounts.identify(given) if KEY and given else None
    if not acct:
        times.append(now)
        raise web.HTTPUnauthorized(text="Wrong key")
    if notes and not acct["perms"]["notes"]:
        raise web.HTTPForbidden(text="This key has no notebooks")
    return acct


def check_admin(request):
    acct = check_key(request)
    if not acct["admin"]:
        raise web.HTTPForbidden(text="Only the main key can do that")
    return acct


def base(acct):
    """Where an account's notebooks live: the admin's at the top, everyone else's in users/<id>/."""
    return DATA_DIR if acct["admin"] else DATA_DIR / "users" / acct["id"]


def nb_path(acct, nid):
    return base(acct) / "notebooks" / f"{nid}.json"


def read_json(path):
    try:
        return json.loads(path.read_text())
    except (OSError, ValueError):
        return None


def write_json(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(data, separators=(",", ":")))
    os.replace(tmp, path)


def summary(nb):
    return {
        "id": nb["id"],
        "rev": nb.get("rev", 0),
        "title": nb.get("title", ""),
        "updated": nb.get("updated", 0),
        "deleted": bool(nb.get("deleted")),
        "pages": len(nb.get("pages", [])),
    }


def valid_id(nid):
    if not ID_RE.match(nid):
        raise web.HTTPBadRequest(text="Bad notebook id")
    return nid


@web.middleware
async def no_cache_api(request, handler):
    resp = await handler(request)
    if resp.prepared:                      # a WebSocket, already answered
        return resp
    if request.path.startswith("/api/"):
        resp.headers["Cache-Control"] = "no-store"
    elif request.path.startswith("/lib/") or request.path.startswith("/icons/"):
        resp.headers["Cache-Control"] = "public, max-age=86400"
    else:
        # the app's own files: always ask whether there is a newer one (Cloudflare and browsers
        # would otherwise keep an old app.js for hours next to a new index.html)
        resp.headers["Cache-Control"] = "no-cache"
    resp.headers["X-Content-Type-Options"] = "nosniff"
    return resp


async def api_check(request):
    acct = check_key(request)
    return web.json_response({"ok": True, "time": time.time(), "me": acct})


async def api_index(request):
    acct = check_key(request, notes=True)
    out = []
    for path in sorted((base(acct) / "notebooks").glob("*.json")):
        nb = read_json(path)
        if nb and "id" in nb:
            out.append(summary(nb))
    for path in sorted((base(acct) / "trash").glob("*.json")):
        nb = read_json(path)
        if nb and "id" in nb:
            s = summary(nb)
            s["deleted"] = True
            out.append(s)
    return web.json_response({"notebooks": out})


async def api_get(request):
    acct = check_key(request, notes=True)
    nid = valid_id(request.match_info["id"])
    nb = read_json(nb_path(acct, nid))
    if nb is None:
        raise web.HTTPNotFound(text="No such notebook")
    return web.json_response(nb)


async def api_put(request):
    acct = check_key(request, notes=True)
    B = base(acct)
    nid = valid_id(request.match_info["id"])
    body = await request.json()
    base_rev = int(body.get("baseRev", 0))
    nb = body.get("notebook")
    if not isinstance(nb, dict) or nb.get("id") != nid:
        raise web.HTTPBadRequest(text="Bad notebook")
    path = nb_path(acct, nid)
    current = read_json(path)
    cur_rev = current.get("rev", 0) if current else 0
    trashed = read_json(B / "trash" / f"{nid}.json")
    if current is None:
        # new here, or deleted on another device while this one changed it: it comes back
        cur_rev = trashed.get("rev", 0) if trashed else 0
    elif cur_rev != base_rev:
        return web.json_response({"conflict": True, "rev": cur_rev}, status=409)
    if current is not None:
        write_json(B / "history" / nid / f"{cur_rev}.json", current)
        prune_history(B, nid)
    nb["rev"] = cur_rev + 1
    nb["serverTime"] = time.time()
    nb.pop("deleted", None)
    write_json(path, nb)
    try:
        (B / "trash" / f"{nid}.json").unlink()
    except OSError:
        pass
    return web.json_response({"rev": nb["rev"]})


async def api_delete(request):
    acct = check_key(request, notes=True)
    nid = valid_id(request.match_info["id"])
    path = nb_path(acct, nid)
    current = read_json(path)
    if current is not None:
        current["deleted"] = True
        current["rev"] = current.get("rev", 0) + 1
        write_json(base(acct) / "trash" / f"{nid}.json", current)
        path.unlink()
    return web.json_response({"ok": True})


async def api_history(request):
    acct = check_key(request, notes=True)
    nid = valid_id(request.match_info["id"])
    revs = []
    for p in (base(acct) / "history" / nid).glob("*.json"):
        try:
            revs.append({"rev": int(p.stem), "saved": p.stat().st_mtime})
        except ValueError:
            pass
    return web.json_response({"versions": sorted(revs, key=lambda r: -r["rev"])})


async def api_history_get(request):
    acct = check_key(request, notes=True)
    nid = valid_id(request.match_info["id"])
    rev = int(request.match_info["rev"])
    nb = read_json(base(acct) / "history" / nid / f"{rev}.json")
    if nb is None:
        raise web.HTTPNotFound(text="No such version")
    return web.json_response(nb)


def asset_path(h):
    if not HASH_RE.match(h):
        raise web.HTTPBadRequest(text="Bad asset name")
    return DATA_DIR / "assets" / h


async def api_asset_get(request):
    check_key(request, notes=True)
    path = asset_path(request.match_info["hash"])
    if not path.exists():
        raise web.HTTPNotFound(text="No such asset")
    resp = web.FileResponse(path)
    resp.content_type = "application/octet-stream"
    resp.headers["Cache-Control"] = "private, max-age=31536000, immutable"
    return resp


async def api_asset_head(request):
    check_key(request, notes=True)
    path = asset_path(request.match_info["hash"])
    return web.Response(status=200 if path.exists() else 404)


async def api_asset_put(request):
    check_key(request, notes=True)
    h = request.match_info["hash"]
    path = asset_path(h)
    data = await request.read()
    if len(data) > MAX_ASSET_BYTES:
        raise web.HTTPRequestEntityTooLarge(max_size=MAX_ASSET_BYTES, actual_size=len(data))
    if hashlib.sha256(data).hexdigest() != h:
        raise web.HTTPBadRequest(text="The data doesn't match its name")
    if not path.exists():
        path.parent.mkdir(parents=True, exist_ok=True)
        tmp = path.with_suffix(".tmp")
        tmp.write_bytes(data)
        os.replace(tmp, path)
    return web.json_response({"ok": True})


# ---- the inbox: the share sheet (an iOS Shortcut, or anything) POSTs a PDF or picture here; the
# app takes it at its next sync and makes a notebook of it.

INBOX_ID_RE = re.compile(r"^[0-9]{13}-[0-9a-f]{8}$")


def inbox_dir(acct):
    return base(acct) / "inbox"


def office_kind(data):
    """A Word document or an Excel workbook (both are zip files), by what is inside."""
    try:
        with zipfile.ZipFile(io.BytesIO(data)) as z:
            names = z.namelist()
    except (zipfile.BadZipFile, ValueError, OSError):
        return ""
    if "word/document.xml" in names:
        return "docx"
    if "xl/workbook.xml" in names:
        return "xlsx"
    return ""


async def api_inbox_post(request):
    acct = check_key(request, notes=True)
    name = request.query.get("name", "")
    ctype = request.content_type or ""
    data = None
    if ctype.startswith("multipart/"):
        reader = await request.multipart()
        async for part in reader:
            if part.filename or part.name in ("file", "File", "Shortcut Input", "input"):
                name = name or part.filename or ""
                ctype = part.headers.get("Content-Type", "")
                data = await part.read(decode=False)
                break
    else:
        data = await request.read()
    if not data:
        raise web.HTTPBadRequest(text="No file came with it")
    if len(data) > MAX_ASSET_BYTES * 3:
        raise web.HTTPRequestEntityTooLarge(max_size=MAX_ASSET_BYTES * 3, actual_size=len(data))
    kind = "pdf" if data[:5] == b"%PDF-" else "image" if data[:3] == b"\xff\xd8\xff" or data[:8] == b"\x89PNG\r\n\x1a\n" or data[4:12] in (b"ftypheic", b"ftypheix", b"ftypmif1") else ""
    if not kind and data[:4] == b"PK\x03\x04":
        kind = office_kind(data)
    low = name.lower()
    if not kind and (low.endswith((".csv", ".tsv")) or "csv" in ctype or "tab-separated" in ctype):
        kind = "csv"
    if not kind and (low.endswith((".txt", ".md")) or ctype.startswith("text/plain") or ctype.startswith("text/markdown")):
        kind = "text"
    if not kind and ctype.startswith("image/"):
        kind = "image"
    if not kind:
        raise web.HTTPUnsupportedMediaType(text="Send a PDF, a picture, a Word or Excel file, or a CSV")
    iid = "%013d-%s" % (int(time.time() * 1000), secrets.token_hex(4))
    d = inbox_dir(acct)
    d.mkdir(parents=True, exist_ok=True)
    (d / (iid + ".bin")).write_bytes(data)
    name = re.sub(r"[\x00-\x1f/\\]", "", name)[:120] or {"pdf": "Shared PDF", "docx": "Shared document", "xlsx": "Shared spreadsheet", "csv": "Shared table", "text": "Shared text"}.get(kind, "Shared picture")
    write_json(d / (iid + ".json"), {"id": iid, "name": name, "kind": kind, "type": ctype, "size": len(data), "time": time.time()})
    return web.json_response({"ok": True, "id": iid, "message": "Sent to Pi Notes: it opens as a notebook at the next sync"})


# ---- folders: one list for every device ({ rev, folders: [{ id, name, created }] }). A save names the
# revision it was based on; if another device saved in between, the app merges and tries again.

async def api_folders_get(request):
    acct = check_key(request, notes=True)
    return web.json_response(read_json(base(acct) / "folders.json") or {"rev": 0, "folders": []})


async def api_folders_put(request):
    acct = check_key(request, notes=True)
    body = await request.json()
    path = base(acct) / "folders.json"
    current = read_json(path) or {"rev": 0, "folders": []}
    if int(body.get("baseRev", 0)) != current["rev"]:
        return web.json_response(current, status=409)
    folders = body.get("folders")
    if not isinstance(folders, list) or len(folders) > 500:
        raise web.HTTPBadRequest(text="Bad folders")
    data = {"rev": current["rev"] + 1, "folders": folders}
    write_json(path, data)
    return web.json_response(data)


async def api_inbox_list(request):
    acct = check_key(request, notes=True)
    items = []
    for p in sorted(inbox_dir(acct).glob("*.json")):
        meta = read_json(p)
        if meta and (inbox_dir(acct) / (meta["id"] + ".bin")).exists():
            items.append(meta)
    # taken more than a week ago: gone
    for p in (inbox_dir(acct) / "taken").glob("*"):
        try:
            if time.time() - p.stat().st_mtime > 7 * 86400:
                p.unlink()
        except OSError:
            pass
    return web.json_response({"items": items})


async def api_inbox_take(request):
    """Hands the file to one app: the first to ask gets it (two devices never both import it)."""
    acct = check_key(request, notes=True)
    iid = request.match_info["id"]
    if not INBOX_ID_RE.match(iid):
        raise web.HTTPBadRequest(text="Bad inbox id")
    d = inbox_dir(acct)
    taken = d / "taken"
    taken.mkdir(parents=True, exist_ok=True)
    try:
        os.replace(d / (iid + ".bin"), taken / (iid + ".bin"))
    except OSError:
        raise web.HTTPNotFound(text="Already taken")
    try:
        os.replace(d / (iid + ".json"), taken / (iid + ".json"))
    except OSError:
        pass
    resp = web.FileResponse(taken / (iid + ".bin"))
    resp.content_type = "application/octet-stream"
    return resp


def prune_history(B, nid):
    files = []
    for p in (B / "history" / nid).glob("*.json"):
        try:
            files.append((int(p.stem), p))
        except ValueError:
            pass
    files.sort()
    for _, p in files[:-KEEP_VERSIONS]:
        p.unlink()


# ---- accounts: the main key makes keys for other people (accounts.py) ------------------------------

async def api_me(request):
    return web.json_response(check_key(request))


async def api_me_patch(request):
    """Anyone can change their own name and colour (others see them next to what they do)."""
    acct = check_key(request)
    body = await request.json()
    if not isinstance(body, dict):
        raise web.HTTPBadRequest(text="Bad change")
    patch = {k: body[k] for k in ("name", "color") if k in body}
    me = accounts.update_admin(patch) if acct["admin"] else accounts.update(acct["id"], patch)
    return web.json_response(me)


async def api_people(request):
    check_key(request)
    return web.json_response({"people": accounts.people()})


def dir_size(d):
    total = 0
    for root, _, files in os.walk(d):
        for f in files:
            try:
                total += os.path.getsize(os.path.join(root, f))
            except OSError:
                pass
    return total


async def api_accounts(request):
    check_admin(request)
    online = slides.online_ids()
    out = []
    for u in accounts.users():
        d = DATA_DIR / "users" / u["id"]
        u["notebooks"] = len(list((d / "notebooks").glob("*.json"))) if (d / "notebooks").exists() else 0
        u["bytes"] = dir_size(d) if d.exists() else 0
        u["online"] = u["id"] in online
        u["access"] = slides.access_of(u["id"])
        out.append(u)
    return web.json_response({"accounts": out, "admin": accounts.public(None, admin=True), "adminOnline": "admin" in online})


async def api_account_create(request):
    check_admin(request)
    body = await request.json()
    if not isinstance(body, dict) or not str(body.get("name") or "").strip():
        raise web.HTTPBadRequest(text="A name, please")
    if len(accounts.users()) >= 200:
        raise web.HTTPBadRequest(text="That's a lot of people already")
    acct, key = accounts.create(body.get("name"), body.get("perms"), body.get("color"))
    return web.json_response({"account": acct, "key": key})


def account_id(request):
    uid = request.match_info["id"]
    if not re.match(r"^u[0-9a-f]{10}$", uid) or not accounts.user(uid):
        raise web.HTTPNotFound(text="No such person")
    return uid


async def api_account_patch(request):
    check_admin(request)
    uid = account_id(request)
    body = await request.json()
    if not isinstance(body, dict):
        raise web.HTTPBadRequest(text="Bad change")
    patch = {k: body[k] for k in ("name", "color", "perms", "disabled") if k in body}
    return web.json_response(accounts.update(uid, patch))


async def api_account_key(request):
    """A new key for someone (the old one stops working at once)."""
    check_admin(request)
    uid = account_id(request)
    return web.json_response({"key": accounts.new_key(uid)})


async def api_account_delete(request):
    """The account goes; its notebooks are kept aside (users-deleted/), its presentations become the admin's."""
    check_admin(request)
    uid = account_id(request)
    accounts.delete(uid)
    slides.forget_user(uid)
    d = DATA_DIR / "users" / uid
    if d.exists():
        (DATA_DIR / "users-deleted").mkdir(parents=True, exist_ok=True)
        os.replace(d, DATA_DIR / "users-deleted" / f"{uid}-{int(time.time())}")
    return web.json_response({"ok": True})


async def index(request):
    return web.FileResponse(STATIC_DIR / "index.html")


async def health(request):
    return web.json_response({"ok": True, "key_set": bool(KEY)})


def make_app():
    app = web.Application(client_max_size=MAX_NOTEBOOK_BYTES, middlewares=[no_cache_api])
    app.router.add_get("/", index)
    app.router.add_get("/healthz", health)
    app.router.add_get("/api/check", api_check)
    app.router.add_get("/api/notebooks", api_index)
    app.router.add_get("/api/notebooks/{id}", api_get)
    app.router.add_put("/api/notebooks/{id}", api_put)
    app.router.add_delete("/api/notebooks/{id}", api_delete)
    app.router.add_get("/api/notebooks/{id}/versions", api_history)
    app.router.add_get("/api/notebooks/{id}/versions/{rev}", api_history_get)
    app.router.add_get("/api/assets/{hash}", api_asset_get, allow_head=False)
    app.router.add_route("HEAD", "/api/assets/{hash}", api_asset_head)
    app.router.add_put("/api/assets/{hash}", api_asset_put)
    app.router.add_get("/api/folders", api_folders_get)
    app.router.add_put("/api/folders", api_folders_put)
    app.router.add_post("/api/inbox", api_inbox_post)
    app.router.add_get("/api/inbox", api_inbox_list)
    app.router.add_post("/api/inbox/{id}/take", api_inbox_take)
    app.router.add_get("/api/me", api_me)
    app.router.add_patch("/api/me", api_me_patch)
    app.router.add_get("/api/people", api_people)
    app.router.add_get("/api/accounts", api_accounts)
    app.router.add_post("/api/accounts", api_account_create)
    app.router.add_patch("/api/accounts/{id}", api_account_patch)
    app.router.add_delete("/api/accounts/{id}", api_account_delete)
    app.router.add_post("/api/accounts/{id}/key", api_account_key)
    accounts.setup(DATA_DIR, KEY)
    slides.setup(app, data_dir_path=DATA_DIR, key=KEY, failures=failures, client_ip=client_ip, static_dir=STATIC_DIR)
    app.router.add_static("/", STATIC_DIR, show_index=False)
    return app


if __name__ == "__main__":
    if not KEY:
        print("NOTES_KEY is not set: every API call will be refused")
    for d in ("notebooks", "history", "trash", "assets", "inbox", "inbox/taken"):
        (DATA_DIR / d).mkdir(parents=True, exist_ok=True)
    web.run_app(make_app(), port=PORT, access_log=None)
