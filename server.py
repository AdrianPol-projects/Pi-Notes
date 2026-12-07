"""Pi Notes server: the web app, and the notebooks of every device, kept on the Pi.

Every API call needs the secret key (NOTES_KEY) as "Authorization: Bearer <key>". The app itself
(HTML, JavaScript) is public: it holds no notes, and asks for the key once on each device.

Storage (DATA_DIR, default /data):
  notebooks/<id>.json        the current version of each notebook
  history/<id>/<rev>.json    the versions before it (the last KEEP_VERSIONS of each)
  trash/<id>.json            deleted notebooks (kept, never removed by the server)
  assets/<sha256>            pictures and PDF pages the notebooks show (named by their SHA-256)

Every save says which revision it was based on. If the notebook changed on the server since then
(another device saved it), the save is refused with 409 and the app keeps its version as a copy,
so nothing anybody wrote is lost.
"""

import hashlib
import hmac
import json
import os
import re
import time
from pathlib import Path

from aiohttp import web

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


def check_key(request):
    ip = client_ip(request)
    now = time.time()
    times = [t for t in failures.get(ip, []) if now - t < 60]
    failures[ip] = times
    if len(times) >= 8:
        raise web.HTTPTooManyRequests(text="Too many wrong keys, wait a minute")
    auth = request.headers.get("Authorization", "")
    given = auth[7:] if auth.startswith("Bearer ") else ""
    if not KEY or not given or not hmac.compare_digest(given.encode(), KEY.encode()):
        times.append(now)
        raise web.HTTPUnauthorized(text="Wrong key")


def nb_path(nid):
    return DATA_DIR / "notebooks" / f"{nid}.json"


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
    check_key(request)
    return web.json_response({"ok": True, "time": time.time()})


async def api_index(request):
    check_key(request)
    out = []
    for path in sorted((DATA_DIR / "notebooks").glob("*.json")):
        nb = read_json(path)
        if nb and "id" in nb:
            out.append(summary(nb))
    for path in sorted((DATA_DIR / "trash").glob("*.json")):
        nb = read_json(path)
        if nb and "id" in nb:
            s = summary(nb)
            s["deleted"] = True
            out.append(s)
    return web.json_response({"notebooks": out})


async def api_get(request):
    check_key(request)
    nid = valid_id(request.match_info["id"])
    nb = read_json(nb_path(nid))
    if nb is None:
        raise web.HTTPNotFound(text="No such notebook")
    return web.json_response(nb)


async def api_put(request):
    check_key(request)
    nid = valid_id(request.match_info["id"])
    body = await request.json()
    base = int(body.get("baseRev", 0))
    nb = body.get("notebook")
    if not isinstance(nb, dict) or nb.get("id") != nid:
        raise web.HTTPBadRequest(text="Bad notebook")
    path = nb_path(nid)
    current = read_json(path)
    cur_rev = current.get("rev", 0) if current else 0
    trashed = read_json(DATA_DIR / "trash" / f"{nid}.json")
    if current is None:
        # new here, or deleted on another device while this one changed it: it comes back
        cur_rev = trashed.get("rev", 0) if trashed else 0
    elif cur_rev != base:
        return web.json_response({"conflict": True, "rev": cur_rev}, status=409)
    if current is not None:
        write_json(DATA_DIR / "history" / nid / f"{cur_rev}.json", current)
        prune_history(nid)
    nb["rev"] = cur_rev + 1
    nb["serverTime"] = time.time()
    nb.pop("deleted", None)
    write_json(path, nb)
    try:
        (DATA_DIR / "trash" / f"{nid}.json").unlink()
    except OSError:
        pass
    return web.json_response({"rev": nb["rev"]})


async def api_delete(request):
    check_key(request)
    nid = valid_id(request.match_info["id"])
    path = nb_path(nid)
    current = read_json(path)
    if current is not None:
        current["deleted"] = True
        current["rev"] = current.get("rev", 0) + 1
        write_json(DATA_DIR / "trash" / f"{nid}.json", current)
        path.unlink()
    return web.json_response({"ok": True})


async def api_history(request):
    check_key(request)
    nid = valid_id(request.match_info["id"])
    revs = []
    for p in (DATA_DIR / "history" / nid).glob("*.json"):
        try:
            revs.append({"rev": int(p.stem), "saved": p.stat().st_mtime})
        except ValueError:
            pass
    return web.json_response({"versions": sorted(revs, key=lambda r: -r["rev"])})


async def api_history_get(request):
    check_key(request)
    nid = valid_id(request.match_info["id"])
    rev = int(request.match_info["rev"])
    nb = read_json(DATA_DIR / "history" / nid / f"{rev}.json")
    if nb is None:
        raise web.HTTPNotFound(text="No such version")
    return web.json_response(nb)


def asset_path(h):
    if not HASH_RE.match(h):
        raise web.HTTPBadRequest(text="Bad asset name")
    return DATA_DIR / "assets" / h


async def api_asset_get(request):
    check_key(request)
    path = asset_path(request.match_info["hash"])
    if not path.exists():
        raise web.HTTPNotFound(text="No such asset")
    resp = web.FileResponse(path)
    resp.content_type = "application/octet-stream"
    resp.headers["Cache-Control"] = "private, max-age=31536000, immutable"
    return resp


async def api_asset_head(request):
    check_key(request)
    path = asset_path(request.match_info["hash"])
    return web.Response(status=200 if path.exists() else 404)


async def api_asset_put(request):
    check_key(request)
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


def prune_history(nid):
    files = []
    for p in (DATA_DIR / "history" / nid).glob("*.json"):
        try:
            files.append((int(p.stem), p))
        except ValueError:
            pass
    files.sort()
    for _, p in files[:-KEEP_VERSIONS]:
        p.unlink()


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
    app.router.add_static("/", STATIC_DIR, show_index=False)
    return app


if __name__ == "__main__":
    if not KEY:
        print("NOTES_KEY is not set: every API call will be refused")
    for d in ("notebooks", "history", "trash", "assets"):
        (DATA_DIR / d).mkdir(parents=True, exist_ok=True)
    web.run_app(make_app(), port=PORT, access_log=None)
