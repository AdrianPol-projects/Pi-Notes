"""Pi Notes slides: presentations that several people edit at the same time.

A presentation is a Yjs document. Everyone who has it open is connected by a WebSocket; the server
keeps the document itself (pycrdt: Yjs in Rust), checks and saves every change, and passes it on to
the others. A change that doesn't read as one is refused, so nobody can break the file.

Storage (DATA_DIR/pres/<id>/):
  meta.json          title, dates, the share links' secrets
  doc.bin            the document (a Yjs update holding all of it)
  log.bin            the changes since doc.bin was written ([u32 length][update] each)
  history/<ms>.bin   earlier states: one per 20 minutes of work, the last 40
  assets/<sha256>    pictures (PNG, JPEG, GIF, WebP only)
  thumb.jpg          the first slide, small (for the library)
Deleted presentations move to DATA_DIR/pres-trash/<id>/ and can come back (DELETE ?forever=1 there ends them).

Who can do what:
  the owner (the notes key)  everything, every presentation
  an edit link (/s/<token>)  this presentation only: see it, change it, add pictures
  a view link                this presentation only: see it
A link never opens anything else: no notebooks, no other presentation, no other file.

The WebSocket speaks y-protocols (the format of y-websocket): binary frames [0 sync][step 0/1/2]
and [1 awareness]. The first frame is JSON: {"t":"auth","key":...,"pres":id} or {"t":"auth",
"token":...}; the server answers {"t":"hello","role":...} and then syncs.
"""

import asyncio
import hashlib
import hmac
import json
import os
import re
import secrets
import shutil
import struct
import time
from pathlib import Path

from aiohttp import web, WSMsgType
from pycrdt import Doc, Map

ID_RE = re.compile(r"^[A-Za-z0-9_-]{6,64}$")
TOKEN_RE = re.compile(r"^[A-Za-z0-9_-]{20,64}$")
HASH_RE = re.compile(r"^[0-9a-f]{64}$")
MAX_UPDATE = 6 * 1024 * 1024          # one change (a whole imported deck fits)
MAX_DOC = 60 * 1024 * 1024            # a presentation's text, shapes and drawings
MAX_ASSET = 15 * 1024 * 1024          # one picture
MAX_ASSETS = 400 * 1024 * 1024        # all of a presentation's pictures
MAX_THUMB = 400 * 1024
KEEP_HISTORY = 40
HISTORY_EVERY = 20 * 60
LOG_COMPACT_N = 400
LOG_COMPACT_BYTES = 1024 * 1024
OUT_QUEUE_BYTES = 24 * 1024 * 1024    # a reader this far behind is dropped (it syncs again)

CSP = ("default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; "
       "font-src 'self'; connect-src 'self' {ws}; media-src 'self' blob:; worker-src 'self' blob:; "
       "object-src 'none'; frame-src 'none'; child-src 'self' blob:; base-uri 'none'; form-action 'none'; "
       "frame-ancestors 'none'")

ctx = {}            # set by setup(): data_dir, key, failures, client_ip, static_dir
TOKENS = {}         # share token -> (presentation id, "edit" | "view")
ROOMS = {}          # presentation id -> Room (while someone has it open, and a minute after)


def data_dir():
    return ctx["data_dir"]


def pres_dir(pid):
    return data_dir() / "pres" / pid


def trash_dir(pid):
    return data_dir() / "pres-trash" / pid


def valid_pid(pid):
    if not ID_RE.match(pid or ""):
        raise web.HTTPBadRequest(text="Bad presentation id")
    return pid


def read_meta(d):
    try:
        return json.loads((d / "meta.json").read_text())
    except (OSError, ValueError):
        return None


def write_meta(d, meta):
    d.mkdir(parents=True, exist_ok=True)
    tmp = d / "meta.json.tmp"
    tmp.write_text(json.dumps(meta, separators=(",", ":")))
    os.replace(tmp, d / "meta.json")


def write_atomic(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_name(path.name + ".tmp")
    tmp.write_bytes(data)
    os.replace(tmp, path)


def load_tokens():
    TOKENS.clear()
    root = data_dir() / "pres"
    if not root.exists():
        return
    for d in root.iterdir():
        meta = read_meta(d)
        if not meta:
            continue
        for role in ("edit", "view"):
            if meta.get(role):
                TOKENS[meta[role]] = (meta["id"], role)


# ---- who is asking -------------------------------------------------------------------------------

def _limit(ip):
    now = time.time()
    times = [t for t in ctx["failures"].get(ip, []) if now - t < 60]
    ctx["failures"][ip] = times
    if len(times) >= 8:
        raise web.HTTPTooManyRequests(text="Too many wrong keys or links, wait a minute")
    return times, now


def resolve(ip, key=None, token=None, pid=None):
    """The role of a key or link: ("owner", pid), ("edit"|"view", its pid) - or None (counted)."""
    times, now = _limit(ip)
    owner_key = ctx["key"]
    if key and owner_key and hmac.compare_digest(key.encode(), owner_key.encode()):
        return "owner", pid
    if token and TOKEN_RE.match(token):
        hit = TOKENS.get(token)
        if hit and (pid is None or hit[0] == pid):
            return hit[1], hit[0]
    times.append(now)
    return None


def bearer(request):
    auth = request.headers.get("Authorization", "")
    return auth[7:] if auth.startswith("Bearer ") else ""


def auth(request, pid, need="view"):
    """For a request about presentation pid: the role, or 401. need: view < edit < owner."""
    given = bearer(request)
    got = resolve(ctx["client_ip"](request), key=given, token=given, pid=pid)
    if not got:
        raise web.HTTPUnauthorized(text="Wrong key or link")
    role = got[0]
    rank = {"view": 0, "edit": 1, "owner": 2}
    if rank[role] < rank[need]:
        raise web.HTTPForbidden(text="This link can only look")
    return role


def owner(request):
    given = bearer(request)
    got = resolve(ctx["client_ip"](request), key=given)
    if not got:
        raise web.HTTPUnauthorized(text="Wrong key")


# ---- y-protocols -------------------------------------------------------------------------------

def read_varuint(b, i):
    n = shift = 0
    while True:
        if i >= len(b):
            raise ValueError("short")
        x = b[i]
        i += 1
        n |= (x & 0x7F) << shift
        if x < 0x80:
            return n, i
        shift += 7
        if shift > 63:
            raise ValueError("long varuint")


def varuint(n):
    out = bytearray()
    while n > 0x7F:
        out.append((n & 0x7F) | 0x80)
        n >>= 7
    out.append(n)
    return bytes(out)


def read_bytes(b, i):
    n, i = read_varuint(b, i)
    if i + n > len(b):
        raise ValueError("short")
    return b[i:i + n], i + n


def var_bytes(data):
    return varuint(len(data)) + data


def sync_msg(kind, payload):           # kind 0 step1 (state vector), 1 step2 (update), 2 update
    return b"\x00" + varuint(kind) + var_bytes(payload)


def awareness_msg(entries):            # [(client id, clock, state json string)]
    body = varuint(len(entries))
    for cid, clock, state in entries:
        body += varuint(cid) + varuint(clock) + var_bytes(state.encode())
    return b"\x01" + var_bytes(body)


def parse_awareness(data):
    n, i = read_varuint(data, 0)
    out = []
    for _ in range(min(n, 64)):
        cid, i = read_varuint(data, i)
        clock, i = read_varuint(data, i)
        state, i = read_bytes(data, i)
        out.append((cid, clock, state.decode("utf-8", "replace")))
    return out


# ---- a presentation while it is open ---------------------------------------------------------------

class Conn:
    def __init__(self, ws, role, token):
        self.ws = ws
        self.role = role
        self.token = token
        self.cids = set()                  # awareness client ids this connection speaks for
        self.queue = asyncio.Queue()
        self.queued = 0
        self.closed = False
        self.window = (time.time(), 0)     # messages in the last 10 seconds
        self.writer = asyncio.ensure_future(self.write_loop())

    def send(self, data):
        if self.closed:
            return
        size = len(data) if isinstance(data, (bytes, bytearray)) else 100
        if self.queued + size > OUT_QUEUE_BYTES:
            self.closed = True
            asyncio.ensure_future(self.ws.close(code=4008, message=b"too slow"))
            return
        self.queued += size
        self.queue.put_nowait(data)

    async def write_loop(self):
        try:
            while True:
                data = await self.queue.get()
                if data is None:
                    return
                self.queued -= len(data) if isinstance(data, (bytes, bytearray)) else 100
                if isinstance(data, (bytes, bytearray)):
                    await self.ws.send_bytes(bytes(data))
                else:
                    await self.ws.send_str(json.dumps(data))
        except (ConnectionError, RuntimeError, asyncio.CancelledError):
            return
        except Exception:
            return

    def stop(self):
        self.closed = True
        self.queue.put_nowait(None)


class Room:
    def __init__(self, pid):
        self.pid = pid
        self.dir = pres_dir(pid)
        self.conns = set()
        self.pending = []
        self.log_n = 0
        self.log_bytes = 0
        self.size = 0                      # roughly: the document's size
        self.changed = False               # since doc.bin
        self.hist_changed = False          # since the last history copy
        self.unload = None
        self.aw = {}                       # awareness client id -> [clock, state json, conn]
        self.load()

    def load(self):
        self.doc = Doc()
        base = self.dir / "doc.bin"
        if base.exists():
            data = base.read_bytes()
            self.doc.apply_update(data)
            self.size = len(data)
        log = self.dir / "log.bin"
        if log.exists():
            data = log.read_bytes()
            i = good = 0
            while i + 4 <= len(data):
                (n,) = struct.unpack_from("<I", data, i)
                if i + 4 + n > len(data):
                    break
                upd = data[i + 4:i + 4 + n]
                try:
                    self.doc.apply_update(upd)
                except Exception:
                    break
                i += 4 + n
                good = i
                self.log_n += 1
                self.size += n
            self.log_bytes = good
            if good != len(data):            # a half-written last change (power cut): cut it off
                with open(log, "r+b") as f:
                    f.truncate(good)
            if self.log_n:
                self.changed = self.hist_changed = True

    # -- changes
    def apply(self, update):
        """Apply a change; False if it doesn't read as one (the document is reloaded if it might be hurt)."""
        before = self.doc.get_state()
        try:
            self.doc.apply_update(update)
        except Exception:
            return False
        except BaseException as e:           # a panic in the Rust code: reload from disk
            if isinstance(e, (asyncio.CancelledError, KeyboardInterrupt, SystemExit)):
                raise
            self.flush()
            self.load()
            return False
        if self.doc.get_state() == before:
            return True                      # nothing new (already had it)
        self.pending.append(bytes(update))
        self.size += len(update)
        self.changed = self.hist_changed = True
        return True

    def server_change(self, fn):
        before = self.doc.get_state()
        with self.doc.transaction():
            fn(self.doc)
        upd = self.doc.get_update(before)
        if self.doc.get_state() != before:
            self.pending.append(bytes(upd))
            self.size += len(upd)
            self.changed = self.hist_changed = True
            self.broadcast(sync_msg(2, upd), None)

    def broadcast(self, msg, source):
        for c in list(self.conns):
            if c is not source:
                c.send(msg)

    def flush(self):
        if self.pending:
            self.dir.mkdir(parents=True, exist_ok=True)
            with open(self.dir / "log.bin", "ab") as f:
                for u in self.pending:
                    f.write(struct.pack("<I", len(u)))
                    f.write(u)
                    self.log_n += 1
                    self.log_bytes += 4 + len(u)
            self.pending = []
            self.touch_meta()
        if self.log_n > LOG_COMPACT_N or self.log_bytes > LOG_COMPACT_BYTES:
            self.compact()

    def compact(self):
        self.flush_pending_only()
        if not self.changed:
            return
        state = self.doc.get_update()
        write_atomic(self.dir / "doc.bin", state)
        try:
            (self.dir / "log.bin").unlink()
        except FileNotFoundError:
            pass
        self.log_n = self.log_bytes = 0
        self.size = len(state)
        self.changed = False
        self.history(state)
        self.touch_meta()

    def flush_pending_only(self):
        if self.pending:
            p, self.pending = self.pending, []
            self.dir.mkdir(parents=True, exist_ok=True)
            with open(self.dir / "log.bin", "ab") as f:
                for u in p:
                    f.write(struct.pack("<I", len(u)))
                    f.write(u)
                    self.log_n += 1
                    self.log_bytes += 4 + len(u)

    def history(self, state, force=False):
        if not self.hist_changed and not force:
            return
        h = self.dir / "history"
        files = sorted(h.glob("*.bin"), key=lambda p: int(p.stem)) if h.exists() else []
        now = int(time.time() * 1000)
        if files and not force and now - int(files[-1].stem) < HISTORY_EVERY * 1000:
            return
        write_atomic(h / f"{now}.bin", state)
        self.hist_changed = False
        files.append(h / f"{now}.bin")
        for p in files[:-KEEP_HISTORY]:
            p.unlink()

    def info(self):
        try:
            title = str(self.doc.get("meta", type=Map).get("title") or "")
        except Exception:
            title = ""
        try:
            slides = len(self.doc.get("slides", type=Map))
        except Exception:
            slides = 0
        return title[:200], slides

    def touch_meta(self):
        meta = read_meta(self.dir)
        if not meta:
            return
        title, slides = self.info()
        meta.update(title=title or meta.get("title", ""), slides=slides, updated=int(time.time() * 1000))
        try:    # a design that was resized: the library shows its new shape
            size = self.doc.get("meta", type=Map).get("size")
            if size is not None and not isinstance(size, (str, bytes)):
                size = [int(v) for v in list(size)[:2]]
                if len(size) == 2 and all(50 <= v <= 8000 for v in size):
                    meta["size"] = size
        except Exception:
            pass
        write_meta(self.dir, meta)

    # -- people
    def join(self, conn):
        if self.unload:
            self.unload.cancel()
            self.unload = None
        self.conns.add(conn)

    def leave(self, conn):
        self.conns.discard(conn)
        gone = [(cid, self.aw[cid][0] + 1, "null") for cid in conn.cids if cid in self.aw and self.aw[cid][2] is conn]
        for cid, _, _ in gone:
            del self.aw[cid]
        if gone:
            self.broadcast(awareness_msg(gone), conn)
        conn.stop()
        if not self.conns:
            self.unload = asyncio.get_event_loop().call_later(60, self.close)

    def close(self):
        if self.conns:
            return
        try:
            self.flush()
            self.compact()
        finally:
            if ROOMS.get(self.pid) is self:
                del ROOMS[self.pid]

    def awareness(self, conn, data):
        try:
            entries = parse_awareness(data)
        except (ValueError, UnicodeDecodeError):
            return
        out = []
        for cid, clock, state in entries:
            have = self.aw.get(cid)
            if have and have[2] is not conn:
                continue                       # somebody else's: can't be changed from here
            if have and clock < have[0]:
                continue
            if state == "null":
                if have:
                    del self.aw[cid]
                conn.cids.discard(cid)
                out.append((cid, clock, state))
                continue
            if len(state) > 8192:
                continue
            try:
                s = json.loads(state)
                if not isinstance(s, dict):
                    continue
                user = s.get("user") if isinstance(s.get("user"), dict) else {}
                name = str(user.get("name") or "Guest")[:40]
                color = str(user.get("color") or "")
                if not re.match(r"^#[0-9a-fA-F]{6}$", color):
                    color = "#7a7f8c"
                s["user"] = {"name": name, "color": color, "role": conn.role}
                state = json.dumps(s, separators=(",", ":"))
            except ValueError:
                continue
            conn.cids.add(cid)
            self.aw[cid] = [clock, state, conn]
            out.append((cid, clock, state))
        if out:
            self.broadcast(awareness_msg(out), conn)

    def kick(self, test, why, code):
        for c in list(self.conns):
            if test(c):
                c.send({"t": "error", "error": why})
                c.closed = True
                asyncio.ensure_future(c.ws.close(code=code))


def room_for(pid):
    room = ROOMS.get(pid)
    if room is None:
        if not (pres_dir(pid) / "meta.json").exists():
            return None
        room = ROOMS[pid] = Room(pid)
    return room


async def flush_loop(app):
    try:
        while True:
            await asyncio.sleep(1.5)
            for room in list(ROOMS.values()):
                try:
                    room.flush()
                except OSError as e:
                    print("slides: can't save", room.pid, e)
    except asyncio.CancelledError:
        pass


async def on_startup(app):
    load_tokens()
    app["slides_flush"] = asyncio.ensure_future(flush_loop(app))


async def on_shutdown(app):
    for room in list(ROOMS.values()):
        for c in list(room.conns):
            await c.ws.close(code=1001, message=b"restarting")


async def on_cleanup(app):
    app["slides_flush"].cancel()
    for room in list(ROOMS.values()):
        room.flush()
        room.compact()


# ---- the WebSocket -----------------------------------------------------------------------------

async def ws_handler(request):
    ws = web.WebSocketResponse(max_msg_size=MAX_UPDATE + 1024, heartbeat=30)
    await ws.prepare(request)
    ip = ctx["client_ip"](request)
    try:
        first = await asyncio.wait_for(ws.receive(), 15)
    except asyncio.TimeoutError:
        await ws.close(code=4400)
        return ws
    try:
        hello = json.loads(first.data) if first.type == WSMsgType.TEXT else None
        assert isinstance(hello, dict) and hello.get("t") == "auth"
    except (ValueError, AssertionError, TypeError):
        await ws.close(code=4400)
        return ws
    pid = hello.get("pres")
    if pid is not None and not ID_RE.match(str(pid)):
        pid = None
    try:
        got = resolve(ip, key=hello.get("key"), token=hello.get("token"), pid=pid)
    except web.HTTPTooManyRequests:
        await ws.send_json({"t": "error", "error": "wait"})
        await ws.close(code=4429)
        return ws
    if not got or not got[1]:
        await ws.send_json({"t": "error", "error": "link"})
        await ws.close(code=4401)
        return ws
    role, pid = got
    room = room_for(pid)
    if room is None:
        await ws.send_json({"t": "error", "error": "gone"})
        await ws.close(code=4404)
        return ws
    token = hello.get("token") if role != "owner" else None
    conn = Conn(ws, role, token)
    room.join(conn)
    try:
        title, slides = room.info()
        conn.send({"t": "hello", "role": role, "pres": pid, "title": title, "full": room.size > MAX_DOC})
        conn.send(sync_msg(0, room.doc.get_state()))
        if room.aw:
            conn.send(awareness_msg([(cid, v[0], v[1]) for cid, v in room.aw.items()]))
        async for msg in ws:
            if msg.type == WSMsgType.TEXT:
                continue                        # nothing to say in words after the start
            if msg.type != WSMsgType.BINARY:
                break
            t0, n = conn.window
            now = time.time()
            if now - t0 > 10:
                conn.window = (now, 1)
            elif n > 4000:
                break                           # far more than a person types or draws
            else:
                conn.window = (t0, n + 1)
            data = msg.data
            try:
                kind, i = read_varuint(data, 0)
                if kind == 0:
                    step, i = read_varuint(data, i)
                    payload, i = read_bytes(data, i)
                    if step == 0:               # their state: send what they miss
                        conn.send(sync_msg(1, room.doc.get_update(payload)))
                    elif step in (1, 2):
                        if role == "view":
                            continue
                        if role != "owner" and room.size > MAX_DOC:
                            conn.send({"t": "full"})
                            continue
                        if len(payload) > MAX_UPDATE or not room.apply(payload):
                            conn.send({"t": "refused"})
                            continue
                        room.broadcast(sync_msg(2, payload), conn)
                elif kind == 1:
                    payload, i = read_bytes(data, i)
                    room.awareness(conn, payload)
            except ValueError:
                continue
    finally:
        room.leave(conn)
    return ws


# ---- REST ----------------------------------------------------------------------------------------

def summary(d, deleted=False):
    meta = read_meta(d)
    if not meta:
        return None
    return {
        "id": meta["id"], "title": meta.get("title", ""), "created": meta.get("created", 0),
        "updated": meta.get("updated", 0), "slides": meta.get("slides", 0), "deleted": deleted,
        "thumb": (d / "thumb.jpg").exists(), "edit": bool(meta.get("edit")), "view": bool(meta.get("view")),
        "kind": meta.get("kind", "slides"), "size": meta.get("size"),
    }


async def api_list(request):
    owner(request)
    out = []
    for root, deleted in ((data_dir() / "pres", False), (data_dir() / "pres-trash", True)):
        if root.exists():
            for d in sorted(root.iterdir()):
                s = summary(d, deleted)
                if s:
                    out.append(s)
    return web.json_response({"presentations": out})


def new_id():
    while True:
        pid = secrets.token_urlsafe(9)
        if not pres_dir(pid).exists() and not trash_dir(pid).exists():
            return pid


async def api_create(request):
    owner(request)
    try:
        body = await request.json()
    except ValueError:
        body = {}
    body = body if isinstance(body, dict) else {}
    kind = "design" if body.get("kind") == "design" else "slides"
    title = str(body.get("title") or ("Untitled design" if kind == "design" else "Untitled presentation"))[:200]
    size = body.get("size")
    if not (isinstance(size, list) and len(size) == 2 and all(isinstance(v, (int, float)) and 50 <= v <= 8000 for v in size)):
        size = None
    else:
        size = [round(float(size[0]), 2), round(float(size[1]), 2)]
    pid = new_id()
    d = pres_dir(pid)
    now = int(time.time() * 1000)
    src = body.get("copy")
    if src:
        src = valid_pid(str(src))
        if not pres_dir(src).exists():
            raise web.HTTPNotFound(text="No such presentation")
        room = ROOMS.get(src)
        if room:
            room.flush()
            room.compact()
        d.mkdir(parents=True)
        for name in ("doc.bin", "log.bin", "thumb.jpg"):
            if (pres_dir(src) / name).exists():
                shutil.copy2(pres_dir(src) / name, d / name)
        if (pres_dir(src) / "assets").exists():
            shutil.copytree(pres_dir(src) / "assets", d / "assets")
        src_meta = read_meta(pres_dir(src)) or {}
        kind = src_meta.get("kind", "slides")
        size = size or src_meta.get("size")
    write_meta(d, {"id": pid, "title": title, "created": now, "updated": now, "slides": 0, "edit": None, "view": None, "kind": kind, "size": size})
    room = room_for(pid)

    def set_title(doc):
        m = doc.get("meta", type=Map)
        m["title"] = title
        if kind == "design":
            m["kind"] = "design"
        if size and not src:
            m["size"] = size
    room.server_change(set_title)
    room.flush()
    room.compact()
    if not room.conns:
        room.close()
    return web.json_response(summary(d))


async def api_rename(request):
    owner(request)
    pid = valid_pid(request.match_info["id"])
    body = await request.json()
    title = str(body.get("title") or "").strip()[:200] if isinstance(body, dict) else ""
    if not title:
        raise web.HTTPBadRequest(text="No title")
    room = room_for(pid)
    if room is None:
        raise web.HTTPNotFound(text="No such presentation")

    def set_title(doc):
        doc.get("meta", type=Map)["title"] = title
    room.server_change(set_title)
    room.flush()
    room.touch_meta()
    if not room.conns and not room.unload:
        room.unload = asyncio.get_event_loop().call_later(60, room.close)
    return web.json_response(summary(pres_dir(pid)))


async def api_delete(request):
    owner(request)
    pid = valid_pid(request.match_info["id"])
    d = pres_dir(pid)
    if request.query.get("forever") == "1":
        # only one already in the deleted ones goes for good
        if d.exists() or not trash_dir(pid).exists():
            raise web.HTTPNotFound(text="Not in the deleted ones")
        shutil.rmtree(trash_dir(pid))
        return web.json_response({"ok": True})
    if not d.exists():
        raise web.HTTPNotFound(text="No such presentation")
    room = ROOMS.pop(pid, None)
    if room:
        room.kick(lambda c: True, "gone", 4404)
        room.flush()
        room.compact()
    meta = read_meta(d) or {}
    for role in ("edit", "view"):
        TOKENS.pop(meta.get(role) or "", None)
    trash_dir(pid).parent.mkdir(parents=True, exist_ok=True)
    if trash_dir(pid).exists():
        shutil.rmtree(trash_dir(pid))
    os.replace(d, trash_dir(pid))
    return web.json_response({"ok": True})


async def api_restore(request):
    owner(request)
    pid = valid_pid(request.match_info["id"])
    if not trash_dir(pid).exists():
        raise web.HTTPNotFound(text="Not in the deleted ones")
    if pres_dir(pid).exists():
        raise web.HTTPConflict(text="Already there")
    pres_dir(pid).parent.mkdir(parents=True, exist_ok=True)
    os.replace(trash_dir(pid), pres_dir(pid))
    load_tokens()
    return web.json_response(summary(pres_dir(pid)))


async def api_share_get(request):
    owner(request)
    pid = valid_pid(request.match_info["id"])
    meta = read_meta(pres_dir(pid))
    if not meta:
        raise web.HTTPNotFound(text="No such presentation")
    return web.json_response({"edit": meta.get("edit"), "view": meta.get("view")})


async def api_share_set(request):
    """{kind: "edit"|"view", action: "new"|"off"}: a new link (the old one stops working) or none."""
    owner(request)
    pid = valid_pid(request.match_info["id"])
    body = await request.json()
    kind, action = body.get("kind"), body.get("action")
    if kind not in ("edit", "view") or action not in ("new", "off"):
        raise web.HTTPBadRequest(text="Say edit or view, and new or off")
    d = pres_dir(pid)
    meta = read_meta(d)
    if not meta:
        raise web.HTTPNotFound(text="No such presentation")
    old = meta.get(kind)
    if old:
        TOKENS.pop(old, None)
        room = ROOMS.get(pid)
        if room:
            room.kick(lambda c: c.token == old, "link-off", 4403)
    meta[kind] = secrets.token_urlsafe(18) if action == "new" else None
    if meta[kind]:
        TOKENS[meta[kind]] = (pid, kind)
    write_meta(d, meta)
    return web.json_response({"edit": meta.get("edit"), "view": meta.get("view")})


async def api_thumb_put(request):
    pid = valid_pid(request.match_info["id"])
    auth(request, pid, "edit")
    data = await request.read()
    if len(data) > MAX_THUMB or not data.startswith(b"\xff\xd8\xff"):
        raise web.HTTPBadRequest(text="A small JPEG, please")
    if not pres_dir(pid).exists():
        raise web.HTTPNotFound(text="No such presentation")
    write_atomic(pres_dir(pid) / "thumb.jpg", data)
    return web.json_response({"ok": True})


async def api_thumb_get(request):
    owner(request)
    pid = valid_pid(request.match_info["id"])
    for d in (pres_dir(pid), trash_dir(pid)):
        if (d / "thumb.jpg").exists():
            resp = web.FileResponse(d / "thumb.jpg")
            resp.content_type = "image/jpeg"
            return resp
    raise web.HTTPNotFound(text="No picture yet")


async def api_versions(request):
    owner(request)
    pid = valid_pid(request.match_info["id"])
    room = ROOMS.get(pid)
    if room:
        room.flush()
    h = pres_dir(pid) / "history"
    out = []
    if h.exists():
        for p in sorted(h.glob("*.bin"), key=lambda p: int(p.stem), reverse=True):
            out.append({"t": int(p.stem), "size": p.stat().st_size})
    return web.json_response({"versions": out})


async def api_version_get(request):
    owner(request)
    pid = valid_pid(request.match_info["id"])
    t = request.match_info["t"]
    if not t.isdigit():
        raise web.HTTPBadRequest(text="Bad version")
    p = pres_dir(pid) / "history" / f"{t}.bin"
    if not p.exists():
        raise web.HTTPNotFound(text="No such version")
    return web.Response(body=p.read_bytes(), content_type="application/octet-stream")


async def api_snapshot(request):
    """Keep the current state as a version now (before a restore, or when asked)."""
    owner(request)
    pid = valid_pid(request.match_info["id"])
    room = room_for(pid)
    if room is None:
        raise web.HTTPNotFound(text="No such presentation")
    room.flush()
    room.history(room.doc.get_update(), force=True)
    if not room.conns and not room.unload:
        room.unload = asyncio.get_event_loop().call_later(60, room.close)
    return web.json_response({"ok": True})


IMAGE_TYPES = ((b"\x89PNG\r\n\x1a\n", "image/png"), (b"\xff\xd8\xff", "image/jpeg"), (b"GIF87a", "image/gif"), (b"GIF89a", "image/gif"))


def image_type(head):
    for magic, mime in IMAGE_TYPES:
        if head.startswith(magic):
            return mime
    if head[:4] == b"RIFF" and head[8:12] == b"WEBP":
        return "image/webp"
    return None


def asset_file(pid, h):
    if not HASH_RE.match(h):
        raise web.HTTPBadRequest(text="Bad picture name")
    return pres_dir(pid) / "assets" / h


async def api_asset_get(request):
    pid = valid_pid(request.match_info["id"])
    auth(request, pid, "view")
    path = asset_file(pid, request.match_info["hash"])
    if not path.exists():
        raise web.HTTPNotFound(text="No such picture")
    with open(path, "rb") as f:
        mime = image_type(f.read(16)) or "application/octet-stream"
    resp = web.FileResponse(path)
    resp.content_type = mime
    resp.headers["Cache-Control"] = "private, max-age=31536000, immutable"
    resp.headers["Content-Security-Policy"] = "default-src 'none'; sandbox"
    return resp


async def api_asset_head(request):
    pid = valid_pid(request.match_info["id"])
    auth(request, pid, "view")
    return web.Response(status=200 if asset_file(pid, request.match_info["hash"]).exists() else 404)


def assets_size(pid):
    d = pres_dir(pid) / "assets"
    return sum(e.stat().st_size for e in os.scandir(d)) if d.exists() else 0


async def api_asset_put(request):
    pid = valid_pid(request.match_info["id"])
    auth(request, pid, "edit")
    h = request.match_info["hash"]
    path = asset_file(pid, h)
    if not pres_dir(pid).exists():
        raise web.HTTPNotFound(text="No such presentation")
    data = await request.read()
    if len(data) > MAX_ASSET:
        raise web.HTTPRequestEntityTooLarge(max_size=MAX_ASSET, actual_size=len(data))
    if hashlib.sha256(data).hexdigest() != h:
        raise web.HTTPBadRequest(text="The data doesn't match its name")
    if not image_type(data[:16]):
        raise web.HTTPUnsupportedMediaType(text="Pictures only: PNG, JPEG, GIF or WebP")
    if not path.exists():
        if assets_size(pid) + len(data) > MAX_ASSETS:
            raise web.HTTPRequestEntityTooLarge(max_size=MAX_ASSETS, actual_size=len(data))
        write_atomic(path, data)
    return web.json_response({"ok": True})


async def api_asset_from_notes(request):
    """The owner puts a notebook's picture in a presentation without sending it again."""
    owner(request)
    pid = valid_pid(request.match_info["id"])
    h = request.match_info["hash"]
    path = asset_file(pid, h)
    src = data_dir() / "assets" / h
    if not src.exists() or not pres_dir(pid).exists():
        raise web.HTTPNotFound(text="No such picture")
    with open(src, "rb") as f:
        if not image_type(f.read(16)):
            raise web.HTTPUnsupportedMediaType(text="Not a picture")
    if not path.exists():
        path.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(src, path)
    return web.json_response({"ok": True})


# ---- the page --------------------------------------------------------------------------------------

def page_headers(request, resp):
    host = request.headers.get("Host", "")
    if not re.match(r"^[A-Za-z0-9.-]+(:[0-9]+)?$", host):
        host = ""
    ws = f"wss://{host} ws://{host}" if host else ""
    resp.headers["Content-Security-Policy"] = CSP.format(ws=ws)
    resp.headers["Referrer-Policy"] = "no-referrer"
    resp.headers["X-Robots-Tag"] = "noindex, nofollow"
    resp.headers["X-Frame-Options"] = "DENY"
    return resp


def page_for(pid):
    """design.html for a design, slides.html for a presentation."""
    meta = read_meta(pres_dir(pid)) if pid else None
    return "design.html" if meta and meta.get("kind") == "design" else "slides.html"


async def shared_page(request):
    token = request.match_info["token"]
    if not TOKEN_RE.match(token):
        raise web.HTTPNotFound(text="No such link")
    hit = TOKENS.get(token)
    resp = web.FileResponse(ctx["static_dir"] / page_for(hit[0] if hit else None))
    resp.content_type = "text/html"
    return page_headers(request, resp)


async def own_page(request):
    resp = web.FileResponse(ctx["static_dir"] / "slides.html")
    resp.content_type = "text/html"
    return page_headers(request, resp)


async def design_page(request):
    resp = web.FileResponse(ctx["static_dir"] / "design.html")
    resp.content_type = "text/html"
    return page_headers(request, resp)


def setup(app, *, data_dir_path, key, failures, client_ip, static_dir):
    ctx.update(data_dir=Path(data_dir_path), key=key, failures=failures, client_ip=client_ip, static_dir=Path(static_dir))
    for d in ("pres", "pres-trash"):
        (ctx["data_dir"] / d).mkdir(parents=True, exist_ok=True)
    r = app.router
    r.add_get("/api/ws", ws_handler)
    r.add_get("/api/pres", api_list)
    r.add_post("/api/pres", api_create)
    r.add_patch("/api/pres/{id}", api_rename)
    r.add_delete("/api/pres/{id}", api_delete)
    r.add_post("/api/pres/{id}/restore", api_restore)
    r.add_get("/api/pres/{id}/share", api_share_get)
    r.add_post("/api/pres/{id}/share", api_share_set)
    r.add_get("/api/pres/{id}/thumb", api_thumb_get)
    r.add_put("/api/pres/{id}/thumb", api_thumb_put)
    r.add_get("/api/pres/{id}/versions", api_versions)
    r.add_post("/api/pres/{id}/versions", api_snapshot)
    r.add_get("/api/pres/{id}/versions/{t}", api_version_get)
    r.add_get("/api/pres/{id}/assets/{hash}", api_asset_get, allow_head=False)
    r.add_route("HEAD", "/api/pres/{id}/assets/{hash}", api_asset_head)
    r.add_put("/api/pres/{id}/assets/{hash}", api_asset_put)
    r.add_post("/api/pres/{id}/assets/{hash}/from-notes", api_asset_from_notes)
    r.add_get("/s/{token}", shared_page)
    r.add_get("/slides.html", own_page)
    r.add_get("/slides", own_page)
    r.add_get("/design.html", design_page)
    r.add_get("/design", design_page)
    app.on_startup.append(on_startup)
    app.on_shutdown.append(on_shutdown)
    app.on_cleanup.append(on_cleanup)
